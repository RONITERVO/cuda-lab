import { REF_GPU } from './hardware';
import { computeSmOccupancy } from './occupancy';
import { evaluateRooflineOnGpu } from './roofline';
import type { GpuHardwareSpec, RooflinePoint } from './types';

export interface MatmulConfig {
  N: number; // Matrix dimension N x N (default 1024)
  coalesced: boolean; // Fix 1: threadIdx.x -> col
  useSharedTiling: boolean; // Fix 2: shared-memory tiling
  tileSize: number; // T = 8 | 16 | 32 | 64 | 96
  sharedPadding: boolean; // Avoid bank conflicts in shared tiles
  regTileM: number; // Fix 3: Register blocking TM (1, 4, 8, 16)
  regTileN: number; // Fix 3: Register blocking TN (1, 4, 8, 16)
  useFloat4: boolean; // Fix 4: 128-bit vectorized loads
  aligned16B: boolean; // Alignment check for float4
  doubleBuffered: boolean; // Software pipelining cp.async
  useTensorCores: boolean; // Tensor Core MMA FP16->FP32
}

export interface MatmulSimResult {
  totalFlops: number;
  globalBytesLoaded: number;
  globalTrafficReductionFactor: number;
  sharedBytesPerBlock: number;
  sharedFitsInBlockLimit: boolean;
  sharedReadsPerFma: number;
  regsPerThread: number;
  isRegisterSpilling: boolean;
  spilledRegs: number;
  occupancyPct: number;
  coalescingEfficiencyPct: number;
  instructionPressureFactor: number; // 1.0 scalar -> 0.25 with float4
  alignmentFault: boolean;
  achievedGflops: number;
  speedupVsNaive: number;
  roofline: RooflinePoint;
  dominantBottleneck: string;
}

export const NAIVE_MATMUL_CONFIG: MatmulConfig = {
  N: 1024,
  coalesced: false,
  useSharedTiling: false,
  tileSize: 16,
  sharedPadding: false,
  regTileM: 1,
  regTileN: 1,
  useFloat4: false,
  aligned16B: true,
  doubleBuffered: false,
  useTensorCores: false,
};

export function simulateMatmul(
  config: MatmulConfig,
  gpu: GpuHardwareSpec = REF_GPU
): MatmulSimResult {
  const N = Math.max(64, config.N);
  const totalFlops = 2 * N * N * N; // 2*N^3 FLOPs (mul + add)
  const elemBytes = config.useTensorCores ? 2 : 4; // FP16 inputs for Tensor Cores, FP32 otherwise

  // Naive: every output cell loads N floats from A + N floats from B = 2*N^3 floats = 8*N^3 bytes
  const naiveGlobalBytes = 2 * N * N * N * 4;

  // Tiling reduces global memory traffic by factor ~BM*BN/(BM+BN)*2.
  // With 2D register blocking (e.g. 16x16 threads x TM*TN) or Tensor Core WMMA (128x128 block tiles),
  // block tile dimensions grow while BK stays compact (e.g. 16-32), keeping shared SRAM <= 48 KB
  // while pushing Arithmetic Intensity past the 20 FLOP/B (FP32) and 160 FLOP/B (Tensor) ridge points!
  const effectiveTile = config.useSharedTiling ? Math.max(4, config.tileSize) : 1;
  const tileK = config.useSharedTiling
    ? config.useTensorCores
      ? Math.min(32, effectiveTile)
      : config.regTileM * config.regTileN > 1
        ? Math.min(16, effectiveTile)
        : effectiveTile
    : 1;
  const blockTileM = config.useSharedTiling
    ? config.useTensorCores
      ? 128
      : Math.max(effectiveTile, Math.min(128, config.regTileM * 16))
    : 1;
  const blockTileN = config.useSharedTiling
    ? config.useTensorCores
      ? 128
      : Math.max(effectiveTile, Math.min(128, config.regTileN * 16))
    : 1;

  // Shared bytes needed for A tile (blockTileM x tileK) + B tile (tileK x blockTileN)
  const padCols = config.sharedPadding ? 1 : 0;
  const bufferMultiplier = config.doubleBuffered ? 2 : 1;
  const sharedBytesPerBlock = config.useSharedTiling
    ? bufferMultiplier *
      (blockTileM * (tileK + padCols) + tileK * (blockTileN + padCols)) *
      elemBytes
    : 0;
  const sharedFitsInBlockLimit =
    sharedBytesPerBlock <= gpu.maxSharedMemPerBlock;

  // Global bytes loaded: per tileK step, block loads (BM*tileK + tileK*BN) elements for 2*BM*BN*tileK FLOPs
  const globalTrafficReductionFactor = config.useSharedTiling
    ? Number(((2 * blockTileM * blockTileN) / (blockTileM + blockTileN)).toFixed(1))
    : 1;

  const coalescingPenalty = config.coalesced ? 1.0 : 8.0; // Strided B reads waste ~8x sectors
  const idealGlobalBytes =
    (2 * N * N * N * elemBytes) / Math.max(1, globalTrafficReductionFactor);
  const globalBytesLoaded = idealGlobalBytes * coalescingPenalty;

  // Shared memory read pressure: 1 thread computes TM*TN FMAs using TM+TN shared loads per k-step
  const tm = Math.max(1, config.regTileM);
  const tn = Math.max(1, config.regTileN);
  const sharedReadsPerFma = config.useSharedTiling
    ? Number(((tm + tn) / (tm * tn)).toFixed(3))
    : 2.0;

  // Register estimate per thread: TM*TN accumulators + TM + TN fragments + 24 loop/addr regs
  const regsPerThread = config.useTensorCores
    ? Math.min(128, 40 + tm * tn)
    : 24 + tm * tn + tm + tn;

  const threadsPerBlock = config.useSharedTiling
    ? Math.min(256, Math.max(64, Math.floor((blockTileM * blockTileN) / (tm * tn))))
    : 256;

  const occ = computeSmOccupancy(
    threadsPerBlock,
    regsPerThread,
    Math.min(sharedBytesPerBlock, gpu.maxSharedMemPerBlock),
    1.0,
    gpu
  );

  const alignmentFault = config.useFloat4 && !config.aligned16B;
  const instructionPressureFactor = config.useFloat4 && !alignmentFault ? 0.25 : 1.0;
  const coalescingEfficiencyPct = config.coalesced ? 100 : 12.5;

  // Compute realistic achieved efficiency against Roofline ceiling
  const baseRoofline = evaluateRooflineOnGpu(
    'Matmul',
    totalFlops,
    idealGlobalBytes,
    config.useTensorCores,
    1.0,
    gpu
  );

  let efficiency = 1.0;
  let dominantBottleneck = 'Near Hardware Peak (Compute-Bound)';

  if (!sharedFitsInBlockLimit) {
    efficiency = 0.0;
    dominantBottleneck = `Launch Failed: Shared memory (${Math.round(sharedBytesPerBlock / 1024)} KB) exceeds 48 KB/block hardware limit!`;
  } else if (alignmentFault) {
    efficiency = 0.12;
    dominantBottleneck = 'Misaligned float4 (LDG.128) — pointer must be 16-byte aligned!';
  } else if (!config.coalesced) {
    efficiency = 0.14;
    dominantBottleneck = 'Uncoalesced Global Memory Loads (32x sector waste on matrix B)';
  } else if (!config.useSharedTiling) {
    efficiency = 0.72;
    dominantBottleneck = 'Global HBM Bandwidth Bound (Every float fetched N times — AI = 0.25 FLOP/B)';
  } else if (occ.isRegisterSpilling) {
    efficiency = 0.18;
    dominantBottleneck = `Register Spilling! (${regsPerThread} regs/thread > 255 cap -> spilling to slow Local/Global DRAM)`;
  } else {
    // Tiled performance: bounded by shared-memory bandwidth & instruction issue unless register-blocked & vectorized
    const sharedIssueEfficiency =
      tm * tn === 1
        ? 0.22 // 2 shared reads per FMA stalls on shared memory / MIO pipe
        : tm * tn <= 4
          ? 0.48
          : tm * tn <= 16
            ? 0.72
            : 0.86;
    const vectorBoost = config.useFloat4 ? 1.16 : 0.94;
    const bankPenalty = config.sharedPadding ? 1.0 : 0.88;
    const pipelineBoost = config.doubleBuffered ? 1.12 : 0.95;
    const occFactor = Math.min(1.0, 0.45 + 0.55 * Math.sqrt(occ.occupancyPct / 50));

    efficiency = Math.min(
      0.93,
      sharedIssueEfficiency * vectorBoost * bankPenalty * pipelineBoost * occFactor
    );

    if (tm * tn === 1 && !config.useTensorCores) {
      dominantBottleneck = 'Shared Memory Bandwidth & FMA-to-Load Ratio (Add Register Blocking!)';
    } else if (!config.useFloat4 && !config.useTensorCores) {
      dominantBottleneck = 'Load Instruction Issue Overhead (Upgrade to float4 128-bit loads)';
    } else if (!config.sharedPadding) {
      dominantBottleneck = 'Shared Memory Bank Conflicts (Add +1 column padding)';
    } else if (!config.doubleBuffered) {
      dominantBottleneck = 'Tile-Boundary Barrier Stall Bubbles (Overlap with Double Buffering)';
    } else if (!config.useTensorCores) {
      dominantBottleneck = 'Scalar FP32 Compute Ceiling Reached (Switch to Tensor Cores for 8x peak!)';
    }
  }

  const achievedGflops = Number(
    (baseRoofline.attainableGflops * efficiency).toFixed(1)
  );

  // Baseline naive uncoalesced GFLOP/s for speedup computation
  const naiveRoof = evaluateRooflineOnGpu('Naive', totalFlops, naiveGlobalBytes, false, 0.14, gpu);
  const speedupVsNaive = Number(
    (achievedGflops / Math.max(0.1, naiveRoof.achievedGflops)).toFixed(1)
  );

  const roofline = evaluateRooflineOnGpu(
    config.useTensorCores
      ? 'Tensor Core Matmul'
      : config.useFloat4
        ? 'float4 + RegBlock'
        : tm * tn > 1
          ? `RegBlock ${tm}x${tn}`
          : config.useSharedTiling
            ? `Tiled T=${effectiveTile}`
            : config.coalesced
              ? 'Coalesced Naive'
              : 'Uncoalesced Naive',
    totalFlops,
    globalBytesLoaded,
    config.useTensorCores,
    Math.min(1, achievedGflops / Math.max(0.1, baseRoofline.attainableGflops)),
    gpu
  );
  // Keep achievedGflops exact on returned roofline point
  roofline.achievedGflops = achievedGflops;
  roofline.utilizationPct = Number(
    ((achievedGflops / roofline.peakGflops) * 100).toFixed(2)
  );

  return {
    totalFlops,
    globalBytesLoaded,
    globalTrafficReductionFactor,
    sharedBytesPerBlock,
    sharedFitsInBlockLimit,
    sharedReadsPerFma,
    regsPerThread,
    isRegisterSpilling: occ.isRegisterSpilling,
    spilledRegs: occ.spilledRegsPerThread,
    occupancyPct: occ.occupancyPct,
    coalescingEfficiencyPct,
    instructionPressureFactor,
    alignmentFault,
    achievedGflops,
    speedupVsNaive,
    roofline,
    dominantBottleneck,
  };
}
