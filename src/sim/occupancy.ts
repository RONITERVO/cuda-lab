import { REF_GPU } from './hardware';
import type { GpuHardwareSpec } from './types';

export type OccupancyLimiter = 'warps' | 'blocks' | 'registers' | 'shared-memory';

export interface OccupancyResult {
  threadsPerBlock: number;
  warpsPerBlock: number;
  regsPerThread: number;
  sharedBytesPerBlock: number;
  blocksLimitedByWarps: number;
  blocksLimitedBySmMax: number;
  blocksLimitedByRegs: number;
  blocksLimitedByShared: number;
  activeBlocksPerSm: number;
  activeWarpsPerSm: number;
  occupancyPct: number;
  limiter: OccupancyLimiter;
  isRegisterSpilling: boolean;
  spilledRegsPerThread: number;
  estimatedThroughputScore: number; // Shows nuance: moderate occupancy + register reuse can beat 100% occupancy!
}

export function computeSmOccupancy(
  threadsPerBlock: number,
  regsPerThread: number,
  sharedBytesPerBlock: number,
  ilpReuseFactor = 1.0,
  gpu: GpuHardwareSpec = REF_GPU
): OccupancyResult {
  const tpb = Math.max(32, Math.min(gpu.maxThreadsPerBlock, threadsPerBlock));
  const warpsPerBlock = Math.ceil(tpb / gpu.warpSize);
  const requestedRegs = Math.max(8, regsPerThread);

  const isRegisterSpilling = requestedRegs > gpu.maxRegistersPerThread;
  const spilledRegsPerThread = Math.max(
    0,
    requestedRegs - gpu.maxRegistersPerThread
  );
  const allocatedRegsPerThread = Math.min(
    gpu.maxRegistersPerThread,
    requestedRegs
  );

  // Realistic NVIDIA register allocation granularity: align registers/warp to 256-register chunks
  const regsPerWarp =
    Math.ceil((allocatedRegsPerThread * gpu.warpSize) / 256) * 256;
  const regsPerBlock = regsPerWarp * warpsPerBlock;

  const blocksLimitedByWarps = Math.floor(gpu.maxWarpsPerSm / warpsPerBlock);
  const blocksLimitedBySmMax = gpu.maxBlocksPerSm;
  const blocksLimitedByRegs = Math.floor(gpu.registersPerSm / Math.max(1, regsPerBlock));
  const blocksLimitedByShared =
    sharedBytesPerBlock > 0
      ? sharedBytesPerBlock > gpu.maxSharedMemPerBlock
        ? 0
        : Math.floor(gpu.sharedMemBytesPerSm / sharedBytesPerBlock)
      : gpu.maxBlocksPerSm;

  const activeBlocksPerSm = Math.min(
    blocksLimitedByWarps,
    blocksLimitedBySmMax,
    blocksLimitedByRegs,
    blocksLimitedByShared
  );

  const activeWarpsPerSm = activeBlocksPerSm * warpsPerBlock;
  const occupancyPct = Number(
    ((activeWarpsPerSm / gpu.maxWarpsPerSm) * 100).toFixed(1)
  );

  let limiter: OccupancyLimiter = 'warps';
  if (activeBlocksPerSm === blocksLimitedByShared && sharedBytesPerBlock > 0) {
    limiter = 'shared-memory';
  } else if (activeBlocksPerSm === blocksLimitedByRegs && blocksLimitedByRegs < blocksLimitedByWarps) {
    limiter = 'registers';
  } else if (activeBlocksPerSm === blocksLimitedBySmMax && blocksLimitedBySmMax < blocksLimitedByWarps) {
    limiter = 'blocks';
  } else {
    limiter = 'warps';
  }

  // Nuanced throughput score: latency hiding saturates around ~50% occupancy (32 warps/SM),
  // register reuse (ilpReuseFactor) boosts throughput, while register spilling tanks it via Local/Global DRAM!
  const latencyHidingFactor =
    activeWarpsPerSm === 0
      ? 0
      : Math.min(1.0, 0.28 + 0.72 * Math.sqrt(activeWarpsPerSm / 32));
  const spillPenalty = isRegisterSpilling
    ? 1 / (1 + spilledRegsPerThread * 0.08)
    : 1.0;

  const estimatedThroughputScore = Number(
    (latencyHidingFactor * ilpReuseFactor * spillPenalty * 100).toFixed(1)
  );

  return {
    threadsPerBlock: tpb,
    warpsPerBlock,
    regsPerThread: requestedRegs,
    sharedBytesPerBlock,
    blocksLimitedByWarps,
    blocksLimitedBySmMax,
    blocksLimitedByRegs,
    blocksLimitedByShared,
    activeBlocksPerSm,
    activeWarpsPerSm,
    occupancyPct,
    limiter,
    isRegisterSpilling,
    spilledRegsPerThread,
    estimatedThroughputScore,
  };
}
