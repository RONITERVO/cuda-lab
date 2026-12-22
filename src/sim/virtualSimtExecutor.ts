/**
 * Real Numerical Virtual SIMT & Modern AI Kernel Execution Engine.
 * Executes actual float tensors, procedural 2D images, Online FlashAttention tiles,
 * INT4 weight bit-packing/dequantization, Hopper TMA Producer-Consumer ring pipelines,
 * and Multi-GPU NVLink Ring AllReduce numerically!
 */

import { GPU_PROFILES, type GpuProfileId } from './gpuProfiles';
import { evaluateRooflineOnGpu } from './roofline';
import type { RooflinePoint } from './types';

// ==================== 1. REAL PROCEDURAL 2D IMAGE CONVOLUTION ====================
export type ConvFilterId = 'identity' | 'edge-sobel' | 'sharpen' | 'gaussian-blur';

const CONV_KERNELS_3X3: Record<ConvFilterId, number[][]> = {
  identity: [
    [0, 0, 0],
    [0, 1, 0],
    [0, 0, 0],
  ],
  'edge-sobel': [
    [-1, -1, -1],
    [-1, 8, -1],
    [-1, -1, -1],
  ],
  sharpen: [
    [0, -1, 0],
    [-1, 5, -1],
    [0, -1, 0],
  ],
  'gaussian-blur': [
    [1 / 16, 2 / 16, 1 / 16],
    [2 / 16, 4 / 16, 2 / 16],
    [1 / 16, 2 / 16, 1 / 16],
  ],
};

/**
 * Generates a crisp deterministic procedural silicon test pattern image (W x H floats in 0..1):
 * Concentric ring + diagonal circuit trace + bright chip die rectangle.
 */
export function generateProceduralImage(width: number, height: number): number[] {
  const img = new Array<number>(width * height);
  const cx = width * 0.45;
  const cy = height * 0.5;
  const rMax = Math.min(width, height) * 0.36;

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const dx = c - cx;
      const dy = r - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const ring = Math.abs(dist - rMax) < 1.35 ? 0.95 : 0.0;
      const box =
        c >= Math.floor(width * 0.65) &&
        c <= Math.floor(width * 0.88) &&
        r >= Math.floor(height * 0.2) &&
        r <= Math.floor(height * 0.78)
          ? 0.8
          : 0.0;
      const diag = Math.abs(r * 1.3 - c * 0.85) < 0.9 ? 0.6 : 0.08;
      img[r * width + c] = Math.min(1, Math.max(0.05, Math.max(ring, box, diag)));
    }
  }
  return img;
}

export function executeSimtImageFilter(
  input: number[],
  width: number,
  height: number,
  filterId: ConvFilterId
): number[] {
  const K = CONV_KERNELS_3X3[filterId];
  const out = new Array<number>(width * height).fill(0);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      let acc = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const rr = Math.min(height - 1, Math.max(0, r + ky));
          const cc = Math.min(width - 1, Math.max(0, c + kx));
          acc += input[rr * width + cc] * K[ky + 1][kx + 1];
        }
      }
      out[r * width + c] = Math.min(1, Math.max(0, acc));
    }
  }
  return out;
}

// ==================== 2. FLASHATTENTION ONLINE TILED SOFTMAX ====================
export interface FlashAttentionSimResult {
  seqLen: number;
  headDim: number;
  tileSize: number;
  fusedOnlineSoftmax: boolean;
  attentionMatrixHbmMB: number;
  totalHbmTrafficMB: number;
  fitsInVram: boolean;
  sramTileKB: number;
  sramFitsOnSm: boolean;
  achievedTflops: number;
  speedupVsStandard: number;
  maxNumericalDiff: number; // Real online vs standard softmax numerical verification!
  onlineSteps: {
    tileIdx: number;
    tileMax: number;
    runningMax: number;
    rescaleFactor: number;
    runningSum: number;
  }[];
  roofline: RooflinePoint;
}

/**
 * Numerically executes BOTH Standard 3-Pass Softmax AND Online Tiled FlashAttention
 * on a deterministic attention row vector to prove exact mathematical equivalence (diff < 1e-6),
 * while computing exact O(N^2) vs O(N) HBM traffic!
 */
export function simulateFlashAttention(
  seqLen: number,
  headDim = 64,
  tileSize = 64,
  fusedOnlineSoftmax = false,
  gpuId: GpuProfileId = 'ref_ampere'
): FlashAttentionSimResult {
  const gpu = GPU_PROFILES[gpuId];
  const N = Math.max(256, seqLen);
  const d = Math.max(32, headDim);
  const B = Math.max(16, tileSize);

  // FLOPs for Q*K^T (2 * N^2 * d) + P*V (2 * N^2 * d) = 4 * N^2 * d
  const totalFlops = 4 * N * N * d;

  // Standard Attention materializes S (N x N) and P (N x N) in Global HBM (FP16 = 2 bytes):
  // Read Q,K -> Write S -> Read S -> Write P -> Read P,V -> Write O => ~4 * N^2 * 2 bytes + 4*N*d*2
  const standardAttnMatBytes = 2 * N * N * 2; // S and P stored in HBM
  const attentionMatrixHbmMB = Number(
    (fusedOnlineSoftmax ? 0 : standardAttnMatBytes / (1024 * 1024)).toFixed(1)
  );

  const standardTrafficBytes = 4 * N * N * 2 + 4 * N * d * 2;
  // FlashAttention reads Q, K, V from HBM in tiles (outer K/V loop, inner/block Q): ~ (2*N*d + 2*(N/B)*N*d) small factor -> ~ 4..8 * N * d * 2 bytes!
  const flashPasses = Math.max(1, Math.ceil(d / 64));
  const flashTrafficBytes = (4 + 2 * flashPasses) * N * d * 2;

  const actualTrafficBytes = fusedOnlineSoftmax ? flashTrafficBytes : standardTrafficBytes;
  const totalHbmTrafficMB = Number((actualTrafficBytes / (1024 * 1024)).toFixed(2));

  // For batch=16, heads=32 in real LLM training, N=16384 standard N^2 exceeds VRAM!
  const batchHeadsFactor = 32; // 32 attention heads active simultaneously
  const fitsInVram =
    (fusedOnlineSoftmax ? 0.2 : (standardAttnMatBytes * batchHeadsFactor) / 1e9) <
    gpu.vramGB * 0.85;

  // On-chip SRAM required for Q_tile (B x d) + K_tile (B x d) + V_tile (B x d) in FP16 (2B)
  const sramBytes = 3 * B * d * 2;
  const sramTileKB = Number((sramBytes / 1024).toFixed(1));
  const sramFitsOnSm = sramBytes <= gpu.sharedMemBytesPerSm;

  // Real numerical proof on a 16-element sample score row split into 4 tiles of 4!
  const sampleScores = [1.2, 0.5, -0.4, 2.1, 0.8, 3.4, 1.9, 0.1, -0.8, 2.7, 4.1, 1.5, 0.3, 1.0, 2.2, 0.9];
  const sampleValues = [0.5, 1.0, -0.5, 2.0, 1.5, 0.8, -0.2, 0.4, 1.1, -0.7, 2.5, 0.3, 0.9, 1.2, -0.4, 0.6];

  // Exact 3-pass reference output
  const globalMax = Math.max(...sampleScores);
  const expScores = sampleScores.map((s) => Math.exp(s - globalMax));
  const globalSum = expScores.reduce((a, b) => a + b, 0);
  const exactOut = expScores.reduce((acc, e, i) => acc + (e / globalSum) * sampleValues[i], 0);

  // Single-pass Online Softmax rescaling across 4 tiles of 4 elements!
  let mRunning = -Infinity;
  let lRunning = 0;
  let oRunning = 0;
  const onlineSteps: FlashAttentionSimResult['onlineSteps'] = [];

  for (let t = 0; t < 4; t++) {
    const sliceS = sampleScores.slice(t * 4, t * 4 + 4);
    const sliceV = sampleValues.slice(t * 4, t * 4 + 4);
    const mTile = Math.max(...sliceS);
    const mNew = Math.max(mRunning, mTile);
    const rescale = mRunning === -Infinity ? 0 : Math.exp(mRunning - mNew);
    let tileSum = 0;
    let tileOut = 0;
    for (let j = 0; j < 4; j++) {
      const p = Math.exp(sliceS[j] - mNew);
      tileSum += p;
      tileOut += p * sliceV[j];
    }
    lRunning = lRunning * rescale + tileSum;
    oRunning = oRunning * rescale + tileOut;
    mRunning = mNew;

    onlineSteps.push({
      tileIdx: t,
      tileMax: Number(mTile.toFixed(2)),
      runningMax: Number(mNew.toFixed(2)),
      rescaleFactor: Number(rescale.toFixed(4)),
      runningSum: Number(lRunning.toFixed(3)),
    });
  }
  const onlineFinalOut = oRunning / lRunning;
  const maxNumericalDiff = Number(Math.abs(exactOut - onlineFinalOut).toExponential(2));

  const eff = !fitsInVram || !sramFitsOnSm ? 0.05 : fusedOnlineSoftmax ? 0.78 : 0.42;
  const roof = evaluateRooflineOnGpu(
    fusedOnlineSoftmax ? 'FlashAttention (Fused)' : 'Standard Attention (3-Pass)',
    totalFlops,
    actualTrafficBytes,
    true,
    eff,
    gpu
  );

  const stdRoof = evaluateRooflineOnGpu('Std', totalFlops, standardTrafficBytes, true, 0.42, gpu);
  const speedupVsStandard =
    !fitsInVram && !fusedOnlineSoftmax
      ? 0
      : Number((roof.achievedGflops / Math.max(1, stdRoof.achievedGflops)).toFixed(2));

  return {
    seqLen: N,
    headDim: d,
    tileSize: B,
    fusedOnlineSoftmax,
    attentionMatrixHbmMB,
    totalHbmTrafficMB,
    fitsInVram,
    sramTileKB,
    sramFitsOnSm,
    achievedTflops: Number((roof.achievedGflops / 1000).toFixed(1)),
    speedupVsStandard,
    maxNumericalDiff,
    onlineSteps,
    roofline: roof,
  };
}

// ==================== 3. QUANTIZED INT4 -> FP16 WEIGHT DEQUANTIZER ====================
export type WeightQuantFormat = 'FP16' | 'INT8' | 'INT4';

export interface QuantDequantResult {
  format: WeightQuantFormat;
  bitsPerWeight: number;
  weightsPer32BitReg: number;
  fusedInRegisterDequant: boolean;
  modelBytesGB: number; // For a 7B parameter LLM layer/model
  tokensPerSec: number;
  speedupVsFp16: number;
  packedHex32: string;
  unpackedPreview: { nibbleInt: number; dequantFp16: number; exactWeight: number }[];
}

export function simulateInt4WeightDequant(
  format: WeightQuantFormat,
  fusedInRegisterDequant: boolean,
  gpuId: GpuProfileId = 'ref_ampere'
): QuantDequantResult {
  const gpu = GPU_PROFILES[gpuId];
  const bits = format === 'FP16' ? 16 : format === 'INT8' ? 8 : 4;
  const weightsPer32BitReg = 32 / bits;

  // 7B parameter LLM weight footprint
  const params = 7e9;
  const scaleOverhead = format === 'INT4' ? 1.125 : format === 'INT8' ? 1.03 : 1.0;
  const modelBytesGB = Number(((params * (bits / 8) * scaleOverhead) / 1e9).toFixed(2));

  // If unfused, dequantizing writes an intermediate FP16 weight buffer to HBM first (destroying the speedup!)
  const effectiveBytesRead = fusedInRegisterDequant || format === 'FP16'
    ? modelBytesGB
    : modelBytesGB + (params * 2) / 1e9 * 2; // Unfused: read INT4 + write FP16 + read FP16!

  const tokensPerSec = Number(
    ((gpu.peakBandwidthGBs * 0.85) / Math.max(0.5, effectiveBytesRead)).toFixed(1)
  );
  const fp16BaseToks = (gpu.peakBandwidthGBs * 0.85) / ((params * 2) / 1e9);
  const speedupVsFp16 = Number((tokensPerSec / fp16BaseToks).toFixed(2));

  // Real bit-packing preview of 8 weights into one 32-bit hex register!
  const rawWeights = [-0.75, -0.25, 0.0, 0.25, 0.5, 0.88, -0.5, 1.0];
  const scale = 0.125;
  const zeroPoint = 8;
  let packed = 0;
  const unpackedPreview = rawWeights.map((w, idx) => {
    const q = Math.max(0, Math.min(15, Math.round(w / scale + zeroPoint)));
    packed = (packed | ((q & 0xf) << (idx * 4))) >>> 0;
    const deq = Number(((q - zeroPoint) * scale).toFixed(3));
    return { nibbleInt: q, dequantFp16: deq, exactWeight: w };
  });

  return {
    format,
    bitsPerWeight: bits,
    weightsPer32BitReg,
    fusedInRegisterDequant,
    modelBytesGB,
    tokensPerSec,
    speedupVsFp16,
    packedHex32: '0x' + packed.toString(16).toUpperCase().padStart(8, '0'),
    unpackedPreview,
  };
}

// ==================== 4. HOPPER TMA & WARP-SPECIALIZED PRODUCER-CONSUMER ====================
export type HopperPipelineMode = 'symmetric-legacy' | 'tma-only' | 'warp-specialized-tma';

export interface WarpSpecResult {
  mode: HopperPipelineMode;
  producerWarps: number;
  consumerWarps: number;
  ringStages: number;
  addrRegsPerThread: number;
  mathPipeUtilizationPct: number;
  achievedTflops: number;
  speedupVsLegacy: number;
  diagnosis: string;
}

export function simulateWarpSpecialization(
  mode: HopperPipelineMode,
  ringStages = 3,
  gpuId: GpuProfileId = 'h100'
): WarpSpecResult {
  const gpu = GPU_PROFILES[gpuId];
  const peakTensorTf = gpu.peakTensorFp16Gflops / 1000;
  const stages = Math.max(1, Math.min(4, ringStages));

  if (mode === 'symmetric-legacy') {
    const util = 54;
    return {
      mode,
      producerWarps: 8,
      consumerWarps: 8,
      ringStages: 1,
      addrRegsPerThread: 28,
      mathPipeUtilizationPct: util,
      achievedTflops: Number(((peakTensorTf * util) / 100).toFixed(0)),
      speedupVsLegacy: 1.0,
      diagnosis:
        'Symmetric warps do BOTH pointer math and MMA: burns 28 regs/thread on address calculation and stalls at barriers.',
    };
  }

  if (mode === 'tma-only') {
    const util = 71;
    const baseTf = (peakTensorTf * 54) / 100;
    const ach = (peakTensorTf * util) / 100;
    return {
      mode,
      producerWarps: 8,
      consumerWarps: 8,
      ringStages: Math.min(2, stages),
      addrRegsPerThread: 6,
      mathPipeUtilizationPct: util,
      achievedTflops: Number(ach.toFixed(0)),
      speedupVsLegacy: Number((ach / baseTf).toFixed(2)),
      diagnosis:
        'TMA hardware unit offloads multi-D address math & bounds checks, freeing 22 registers/thread — now split Producer & Consumer warps.',
    };
  }

  // warp-specialized-tma
  const stageFactor = stages >= 3 ? 0.91 : stages === 2 ? 0.81 : 0.62;
  const util = Math.round(stageFactor * 100);
  const baseTf = (peakTensorTf * 54) / 100;
  const ach = (peakTensorTf * util) / 100;

  return {
    mode,
    producerWarps: 2,
    consumerWarps: 6,
    ringStages: stages,
    addrRegsPerThread: 4,
    mathPipeUtilizationPct: util,
    achievedTflops: Number(ach.toFixed(0)),
    speedupVsLegacy: Number((ach / baseTf).toFixed(2)),
    diagnosis:
      stages >= 3
        ? '2 lightweight TMA Producer Warps keep the 3-stage SRAM ring full while 6 Consumer Warps feed WGMMA non-stop at >90% Tensor Core SOL.'
        : 'Increase SRAM Ring Stages to 3+ so Producer Warps stay ahead of hungry Tensor Core Consumer Warps.',
  };
}

// ==================== 5. MULTI-GPU NVLINK RING ALLREDUCE ====================
export type InterconnectTopology = 'pcie-parameter-server' | 'pcie-ring' | 'nvlink-ring';

export interface MultiGpuRingResult {
  topology: InterconnectTopology;
  numGpus: number;
  gradientPayloadMB: number;
  stepsRequired: number; // 2 * (G - 1) for ring
  linkBandwidthGBs: number;
  allReduceTimeMs: number;
  busUtilizationPct: number;
  speedupVsServer: number;
  stepFrames: {
    step: number;
    phase: 'Reduce-Scatter' | 'All-Gather';
    transfers: { fromGpu: number; toGpu: number; shardId: number }[];
  }[];
}

export function simulateMultiGpuAllReduce(
  topology: InterconnectTopology,
  numGpus = 4,
  gradientPayloadMB = 512
): MultiGpuRingResult {
  const G = Math.max(2, Math.min(8, numGpus));
  const payloadGB = gradientPayloadMB / 1024;

  // Parameter-Server over PCIe: GPU 0 receives (G-1) full copies and sends (G-1) full copies over 32 GB/s PCIe!
  const psTimeMs = ((2 * (G - 1) * payloadGB) / 32) * 1000;

  let linkBandwidthGBs = 32;
  let allReduceTimeMs = psTimeMs;
  let busUtilizationPct = 33;

  // Ring AllReduce sends 2 * ((G - 1) / G) * payloadGB across EVERY link simultaneously!
  const ringDataPerLinkGB = 2 * ((G - 1) / G) * payloadGB;

  if (topology === 'pcie-ring') {
    linkBandwidthGBs = 32;
    allReduceTimeMs = (ringDataPerLinkGB / linkBandwidthGBs) * 1000;
    busUtilizationPct = 88;
  } else if (topology === 'nvlink-ring') {
    linkBandwidthGBs = 900; // H100 NVLink 4.0
    allReduceTimeMs = 0.04 + (ringDataPerLinkGB / linkBandwidthGBs) * 1000;
    busUtilizationPct = 95;
  }

  const stepFrames: MultiGpuRingResult['stepFrames'] = [];
  const totalSteps = 2 * (G - 1);
  for (let s = 0; s < totalSteps; s++) {
    const isScatter = s < G - 1;
    const transfers = Array.from({ length: G }, (_, g) => ({
      fromGpu: g,
      toGpu: (g + 1) % G,
      shardId: ((g - s) % G + G) % G,
    }));
    stepFrames.push({
      step: s,
      phase: isScatter ? 'Reduce-Scatter' : 'All-Gather',
      transfers,
    });
  }

  return {
    topology,
    numGpus: G,
    gradientPayloadMB,
    stepsRequired: topology === 'pcie-parameter-server' ? 2 * (G - 1) : totalSteps,
    linkBandwidthGBs,
    allReduceTimeMs: Number(allReduceTimeMs.toFixed(2)),
    busUtilizationPct,
    speedupVsServer: Number((psTimeMs / Math.max(0.01, allReduceTimeMs)).toFixed(1)),
    stepFrames,
  };
}
