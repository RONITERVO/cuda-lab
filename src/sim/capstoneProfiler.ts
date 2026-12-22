import { GPU_PROFILES, type GpuProfileId } from './gpuProfiles';
import { simulateMatmul } from './matmulClimb';
import { evaluateRooflineOnGpu } from './roofline';
import type { RooflinePoint } from './types';

export type CapstoneKernelId = 'matmul' | 'conv2d' | 'softmax' | 'flash_attn';

export interface CapstoneOptimizations {
  coalescedIndexing: boolean;
  sharedCaching: boolean;
  bankPadding: boolean;
  registerOrWarpOpt: boolean; // Register blocking (matmul/conv2d) or Warp Shuffle (softmax)
  vectorizedFloat4: boolean;
  asyncOrTensorBoost: boolean; // Double-buffered Tensor Core (matmul) or Double-buffered/Fused (conv2d/softmax)
}

export interface CapstoneProfilerTelemetry {
  kernelId: CapstoneKernelId;
  kernelTitle: string;
  solMemoryPct: number;
  solComputePct: number;
  coalescingPct: number;
  bankConflictWay: number;
  occupancyPct: number;
  achievedGflops: number;
  effectiveBandwidthGBs: number;
  speedupVsNaive: number;
  targetSpeedup: number;
  targetReached: boolean;
  stalls: {
    longScoreboardHbm: number;
    shortScoreboardShared: number;
    barrierWait: number;
    mathPipe: number;
    divergenceOrAtomic: number;
  };
  roofline: RooflinePoint;
  primaryBottleneck: string;
  recommendedNextHint: string;
  generatedCudaCode: string;
}

export const INITIAL_CAPSTONE_OPTS: CapstoneOptimizations = {
  coalescedIndexing: false,
  sharedCaching: false,
  bankPadding: false,
  registerOrWarpOpt: false,
  vectorizedFloat4: false,
  asyncOrTensorBoost: false,
};

export function profileCapstoneKernel(
  kernelId: CapstoneKernelId,
  opts: CapstoneOptimizations,
  gpuId: GpuProfileId = 'ref_ampere'
): CapstoneProfilerTelemetry {
  const gpu = GPU_PROFILES[gpuId];
  if (kernelId === 'matmul') {
    const res = simulateMatmul(
      {
        N: 1024,
        coalesced: opts.coalescedIndexing,
        useSharedTiling: opts.sharedCaching,
        tileSize: 32,
        sharedPadding: opts.bankPadding,
        regTileM: opts.registerOrWarpOpt ? 4 : 1,
        regTileN: opts.registerOrWarpOpt ? 4 : 1,
        useFloat4: opts.vectorizedFloat4,
        aligned16B: true,
        doubleBuffered: opts.asyncOrTensorBoost,
        useTensorCores: opts.asyncOrTensorBoost,
      },
      gpu
    );

    const solComputePct = Math.min(98, Math.round(res.roofline.utilizationPct));
    const solMemoryPct = !opts.coalescedIndexing
      ? 92
      : !opts.sharedCaching
        ? 89
        : !opts.registerOrWarpOpt
          ? 74
          : 42;

    const stalls = !opts.coalescedIndexing
      ? { longScoreboardHbm: 78, shortScoreboardShared: 4, barrierWait: 2, mathPipe: 8, divergenceOrAtomic: 8 }
      : !opts.sharedCaching
        ? { longScoreboardHbm: 68, shortScoreboardShared: 6, barrierWait: 4, mathPipe: 18, divergenceOrAtomic: 4 }
        : !opts.registerOrWarpOpt
          ? { longScoreboardHbm: 22, shortScoreboardShared: 48, barrierWait: 12, mathPipe: 16, divergenceOrAtomic: 2 }
          : !opts.vectorizedFloat4
            ? { longScoreboardHbm: 18, shortScoreboardShared: 22, barrierWait: 16, mathPipe: 40, divergenceOrAtomic: 4 }
            : { longScoreboardHbm: 10, shortScoreboardShared: 8, barrierWait: 8, mathPipe: 72, divergenceOrAtomic: 2 };

    const targetSpeedup = 150;
    const hint = !opts.coalescedIndexing
      ? 'Long Scoreboard (HBM) stalls dominate at 12.5% coalescing — fix thread-to-column indexing first.'
      : !opts.sharedCaching
        ? 'Still trapped on the Memory Bandwidth slope (AI = 0.25) — stage reusable tiles in Shared Memory.'
        : !opts.registerOrWarpOpt
          ? 'Short Scoreboard stalls show Shared Memory load pressure — add 4x4 Register Blocking.'
          : !opts.bankPadding
            ? '32-way Shared Bank Conflicts slow tile reads — add +1 column padding.'
            : !opts.vectorizedFloat4
              ? 'Instruction issue overhead limits loads — enable 128-bit float4 vectorized loads.'
              : !opts.asyncOrTensorBoost
                ? 'Scalar FP32 math pipe is saturated — unlock Double-Buffered Tensor Cores.'
                : 'Peak hardware performance achieved. Export your clean .cu kernel.';

    return {
      kernelId,
      kernelTitle: 'SGEMM Matrix Multiply (1024x1024)',
      solMemoryPct,
      solComputePct,
      coalescingPct: res.coalescingEfficiencyPct,
      bankConflictWay: opts.sharedCaching && !opts.bankPadding ? 16 : 1,
      occupancyPct: res.occupancyPct,
      achievedGflops: res.achievedGflops,
      effectiveBandwidthGBs: Number((solMemoryPct * 9.5).toFixed(0)),
      speedupVsNaive: res.speedupVsNaive,
      targetSpeedup,
      targetReached: res.speedupVsNaive >= targetSpeedup,
      stalls,
      roofline: res.roofline,
      primaryBottleneck: res.dominantBottleneck,
      recommendedNextHint: hint,
      generatedCudaCode: generateMatmulCu(opts),
    };
  }

  if (kernelId === 'conv2d') {
    // 5x5 2D Stencil Convolution over 1024x1024 image: 50 FLOPs per pixel, 25 neighbor reads per pixel naively!
    const N = 1024 * 1024;
    const totalFlops = N * 50;
    const naiveBytes = N * 26 * 4; // 25 reads + 1 write per pixel (uncoalesced -> 4x sector waste)
    const coalescingFactor = opts.coalescedIndexing ? 1.0 : 4.2;
    const sharedReuse = opts.sharedCaching ? 14.0 : 1.0; // Halo tile caching eliminates ~14x redundant HBM reads
    const bankFactor = opts.sharedCaching && !opts.bankPadding ? 0.82 : 1.0;
    const regBoost = opts.registerOrWarpOpt ? 1.55 : 1.0; // Unrolled 2x2 output per thread in registers
    const vecBoost = opts.vectorizedFloat4 ? 1.25 : 1.0;
    const asyncBoost = opts.asyncOrTensorBoost ? 1.18 : 1.0;

    const bytes = (naiveBytes / sharedReuse) * coalescingFactor;
    const roof = evaluateRooflineOnGpu('Conv2D 5x5', totalFlops, bytes, false, 1.0, gpu);
    const rawEff = Math.min(
      0.92,
      (opts.coalescedIndexing ? 0.42 : 0.14) *
        (opts.sharedCaching ? 1.35 : 0.85) *
        bankFactor *
        regBoost *
        vecBoost *
        asyncBoost
    );
    const achievedGflops = Number((roof.attainableGflops * rawEff).toFixed(1));
    roof.achievedGflops = achievedGflops;
    roof.utilizationPct = Number(((achievedGflops / roof.peakGflops) * 100).toFixed(2));

    const naiveRoof = evaluateRooflineOnGpu('Conv2D Naive', totalFlops, naiveBytes * 4.2, false, 0.14 * 0.85, gpu);
    const speedupVsNaive = Number((achievedGflops / Math.max(0.5, naiveRoof.achievedGflops)).toFixed(1));
    const targetSpeedup = 18;

    const solMemoryPct = !opts.sharedCaching ? 94 : !opts.vectorizedFloat4 ? 66 : 48;
    const solComputePct = Math.min(95, Math.round((achievedGflops / gpu.peakFp32Gflops) * 100));

    const stalls = !opts.coalescedIndexing
      ? { longScoreboardHbm: 80, shortScoreboardShared: 2, barrierWait: 2, mathPipe: 10, divergenceOrAtomic: 6 }
      : !opts.sharedCaching
        ? { longScoreboardHbm: 74, shortScoreboardShared: 4, barrierWait: 4, mathPipe: 14, divergenceOrAtomic: 4 }
        : !opts.registerOrWarpOpt
          ? { longScoreboardHbm: 20, shortScoreboardShared: 44, barrierWait: 16, mathPipe: 16, divergenceOrAtomic: 4 }
          : { longScoreboardHbm: 14, shortScoreboardShared: 14, barrierWait: 10, mathPipe: 60, divergenceOrAtomic: 2 };

    const primaryBottleneck = !opts.coalescedIndexing
      ? 'Uncoalesced 2D Halo Loads (Swap threadIdx.x to image columns)'
      : !opts.sharedCaching
        ? '25x Redundant Neighbor Fetches from Global HBM (Load Halo Tile into Shared Memory)'
        : !opts.bankPadding
          ? 'Shared Memory Bank Conflicts on Halo Stencil Stride'
          : !opts.registerOrWarpOpt
            ? 'Shared Read Pressure per Pixel (Coarsen to 2x2 Register Output)'
            : !opts.vectorizedFloat4
              ? 'Scalar 32-bit Halo Load Instructions (Pack with float4)'
              : 'Near Peak Stencil Throughput.';

    return {
      kernelId,
      kernelTitle: '2D Image Convolution Stencil (5x5, 1024x1024)',
      solMemoryPct,
      solComputePct,
      coalescingPct: opts.coalescedIndexing ? 100 : 25,
      bankConflictWay: opts.sharedCaching && !opts.bankPadding ? 8 : 1,
      occupancyPct: opts.registerOrWarpOpt ? 62.5 : 87.5,
      achievedGflops,
      effectiveBandwidthGBs: Number((solMemoryPct * 9.8).toFixed(0)),
      speedupVsNaive,
      targetSpeedup,
      targetReached: speedupVsNaive >= targetSpeedup,
      stalls,
      roofline: roof,
      primaryBottleneck,
      recommendedNextHint: primaryBottleneck,
      generatedCudaCode: generateConv2DCu(opts),
    };
  }

  if (kernelId === 'flash_attn') {
    // Fused FlashAttention (SeqLen = 4096, HeadDim = 64): 4 * N^2 * d FLOPs
    const seq = 4096;
    const d = 64;
    const totalFlops = 4 * seq * seq * d;
    const coalescingWaste = opts.coalescedIndexing ? 1.0 : 4.0;
    // Without SRAM Q/K/V tiling + online fusion, materializes N x N attention matrix in HBM!
    const hbmBytes = opts.sharedCaching && opts.asyncOrTensorBoost
      ? 6 * seq * d * 2 * coalescingWaste
      : opts.sharedCaching
        ? (1.8 * seq * seq * 2 + 6 * seq * d * 2) * coalescingWaste
        : (4 * seq * seq * 2 + 4 * seq * d * 2) * coalescingWaste;

    const useTc = opts.asyncOrTensorBoost;
    const roof = evaluateRooflineOnGpu('FlashAttention', totalFlops, hbmBytes, useTc, 1.0, gpu);
    const bankFactor = opts.sharedCaching && !opts.bankPadding ? 0.82 : 1.0;
    const onlineWarpFactor = opts.registerOrWarpOpt ? 1.38 : 0.74;
    const vecFactor = opts.vectorizedFloat4 ? 1.2 : 0.92;
    const eff = Math.min(
      0.91,
      (opts.coalescedIndexing ? 0.56 : 0.18) * bankFactor * onlineWarpFactor * vecFactor
    );
    const achievedGflops = Number((roof.attainableGflops * eff).toFixed(1));
    roof.achievedGflops = achievedGflops;
    roof.utilizationPct = Number(((achievedGflops / roof.peakGflops) * 100).toFixed(2));

    const naiveBase = evaluateRooflineOnGpu(
      'Naive Attn',
      totalFlops,
      (4 * seq * seq * 2 + 4 * seq * d * 2) * 4.0,
      false,
      0.18 * 0.74 * 0.92,
      gpu
    );
    const speedupVsNaive = Number((achievedGflops / Math.max(1, naiveBase.achievedGflops)).toFixed(1));
    const targetSpeedup = 35;

    const stalls = !opts.coalescedIndexing
      ? { longScoreboardHbm: 82, shortScoreboardShared: 4, barrierWait: 4, mathPipe: 6, divergenceOrAtomic: 4 }
      : !opts.sharedCaching || !opts.asyncOrTensorBoost
        ? { longScoreboardHbm: 68, shortScoreboardShared: 8, barrierWait: 10, mathPipe: 12, divergenceOrAtomic: 2 }
        : !opts.registerOrWarpOpt
          ? { longScoreboardHbm: 18, shortScoreboardShared: 26, barrierWait: 32, mathPipe: 20, divergenceOrAtomic: 4 }
          : { longScoreboardHbm: 12, shortScoreboardShared: 10, barrierWait: 8, mathPipe: 68, divergenceOrAtomic: 2 };

    const primaryBottleneck = !opts.coalescedIndexing
      ? 'Strided Q/K/V Head Loads (Coalesce across head_dim)'
      : !opts.sharedCaching
        ? 'O(N^2) Attention Matrix Spilled to HBM (Tile Q, K, V in Shared SRAM)'
        : !opts.bankPadding
          ? 'Shared SRAM Bank Conflicts on K^T Transpose Read'
          : !opts.registerOrWarpOpt
            ? 'Slow Shared-Memory Row Max/Sum (Use Warp Shuffle Online Rescaling)'
            : !opts.vectorizedFloat4
              ? 'Scalar 16-bit Tile Loads (Pack 8x FP16 per 128-bit load)'
              : !opts.asyncOrTensorBoost
                ? 'Unfused Softmax Pass + Scalar FMA (Fuse Online Softmax + Tensor Core MMA)'
                : 'Fused FlashAttention Near Tensor Core Speed of Light.';

    return {
      kernelId,
      kernelTitle: 'Fused FlashAttention (N=4096, d=64)',
      solMemoryPct: opts.asyncOrTensorBoost && opts.sharedCaching ? 44 : 93,
      solComputePct: Math.min(94, Math.round(roof.utilizationPct)),
      coalescingPct: opts.coalescedIndexing ? 100 : 25,
      bankConflictWay: opts.sharedCaching && !opts.bankPadding ? 16 : 1,
      occupancyPct: 62.5,
      achievedGflops,
      effectiveBandwidthGBs: Number((gpu.peakBandwidthGBs * 0.84).toFixed(0)),
      speedupVsNaive,
      targetSpeedup,
      targetReached: speedupVsNaive >= targetSpeedup,
      stalls,
      roofline: roof,
      primaryBottleneck,
      recommendedNextHint: primaryBottleneck,
      generatedCudaCode: generateFlashAttnCu(opts),
    };
  }

  // Row-wise Softmax (4096 rows x 1024 cols) — Memory-bound ML Attention workhorse!
  const rows = 4096;
  const cols = 1024;
  const totalFlops = rows * cols * 5; // max, sub, exp, sum, div
  // Naive: 3 separate global passes (max pass, sum pass, norm pass) + uncoalesced column-major warps!
  const passes = opts.asyncOrTensorBoost ? 1.05 : opts.sharedCaching ? 1.5 : 3.0; // Online/Fused Softmax = 1 pass!
  const coalescingWaste = opts.coalescedIndexing ? 1.0 : 8.0;
  const totalBytes = rows * cols * 4 * (passes + 1) * coalescingWaste;
  const roof = evaluateRooflineOnGpu('Row Softmax', totalFlops, totalBytes, false, 1.0, gpu);

  const warpShuffleBoost = opts.registerOrWarpOpt ? 1.48 : 0.72; // __shfl_down_sync kills shared barriers!
  const vecBoost = opts.vectorizedFloat4 ? 1.28 : 0.92;
  const bankBoost = !opts.sharedCaching || opts.bankPadding || opts.registerOrWarpOpt ? 1.0 : 0.85;
  const rawEff = Math.min(
    0.94,
    (opts.coalescedIndexing ? 0.52 : 0.16) * warpShuffleBoost * vecBoost * bankBoost
  );

  const achievedGflops = Number((roof.attainableGflops * rawEff).toFixed(1));
  roof.achievedGflops = achievedGflops;
  roof.utilizationPct = Number(((achievedGflops / roof.peakGflops) * 100).toFixed(2));

  const naiveSoftBase = evaluateRooflineOnGpu('SoftNaive', totalFlops, rows * cols * 4 * 4 * 8, false, 0.16 * 0.72 * 0.92, gpu);
  const speedupVsNaive = Number((achievedGflops / Math.max(0.2, naiveSoftBase.achievedGflops)).toFixed(1));
  const targetSpeedup = 20;

  const effectiveBandwidthGBs = Number(
    Math.min(gpu.peakBandwidthGBs * 0.91, (achievedGflops / 5) * 8).toFixed(0)
  );
  const solMemoryPct = Math.min(94, Math.round((effectiveBandwidthGBs / gpu.peakBandwidthGBs) * 100));
  const solComputePct = Math.min(90, Math.round((achievedGflops / gpu.peakFp32Gflops) * 100 * 8));

  const stalls = !opts.coalescedIndexing
    ? { longScoreboardHbm: 76, shortScoreboardShared: 4, barrierWait: 10, mathPipe: 4, divergenceOrAtomic: 6 }
    : !opts.registerOrWarpOpt
      ? { longScoreboardHbm: 36, shortScoreboardShared: 18, barrierWait: 32, mathPipe: 8, divergenceOrAtomic: 6 }
      : !opts.asyncOrTensorBoost
        ? { longScoreboardHbm: 58, shortScoreboardShared: 8, barrierWait: 10, mathPipe: 20, divergenceOrAtomic: 4 }
        : { longScoreboardHbm: 48, shortScoreboardShared: 6, barrierWait: 4, mathPipe: 40, divergenceOrAtomic: 2 };

  const primaryBottleneck = !opts.coalescedIndexing
    ? 'Strided Row Reads (Assign warp lanes across row columns)'
    : !opts.sharedCaching
      ? '3 Full HBM Passes Over Row Data (Cache Row in Shared/Registers)'
      : !opts.registerOrWarpOpt
        ? 'Heavy __syncthreads() Reduction Stalls (Replace with Warp Shuffle __shfl_down_sync)'
        : !opts.vectorizedFloat4
          ? 'Scalar Load Bottleneck (Vectorize row loads with float4)'
          : !opts.asyncOrTensorBoost
            ? 'Two-Pass Max + Sum Traffic (Fuse into Online Single-Pass Softmax)'
            : 'Memory-Bandwidth Ceiling Reached (~90% HBM Speed of Light)';

  return {
    kernelId,
    kernelTitle: 'Fused Row-Wise Softmax (4096 x 1024)',
    solMemoryPct,
    solComputePct,
    coalescingPct: opts.coalescedIndexing ? 100 : 12.5,
    bankConflictWay: opts.sharedCaching && !opts.bankPadding && !opts.registerOrWarpOpt ? 16 : 1,
    occupancyPct: 75,
    achievedGflops,
    effectiveBandwidthGBs,
    speedupVsNaive,
    targetSpeedup,
    targetReached: speedupVsNaive >= targetSpeedup,
    stalls,
    roofline: roof,
    primaryBottleneck,
    recommendedNextHint: primaryBottleneck,
    generatedCudaCode: generateSoftmaxCu(opts),
  };
}

function generateMatmulCu(o: CapstoneOptimizations): string {
  const pad = o.bankPadding ? ' + 1' : '';
  const rowExpr = o.coalescedIndexing
    ? 'blockIdx.y * blockDim.y + threadIdx.y'
    : 'blockIdx.x * blockDim.x + threadIdx.x';
  const colExpr = o.coalescedIndexing
    ? 'blockIdx.x * blockDim.x + threadIdx.x'
    : 'blockIdx.y * blockDim.y + threadIdx.y';

  if (o.asyncOrTensorBoost && o.sharedCaching) {
    return `// CUDA Lab Export — Double-Buffered Tensor Core Matmul (WMMA)
#include <mma.h>
using namespace nvcuda;

__global__ void matmul_tensor_opt(const half* __restrict__ A,
                                  const half* __restrict__ B,
                                  float* __restrict__ C, int N) {
  // Ping-pong shared staging buffers${o.bankPadding ? ' (padded to avoid bank conflicts)' : ''}
  __shared__ half As[2][32][32${pad}];
  __shared__ half Bs[2][32][32${pad}];
  wmma::fragment<wmma::matrix_a, 16, 16, 16, half, wmma::row_major> a_frag;
  wmma::fragment<wmma::matrix_b, 16, 16, 16, half, wmma::row_major> b_frag;
  wmma::fragment<wmma::accumulator, 16, 16, 16, float> c_frag;
  wmma::fill_fragment(c_frag, 0.0f);

  // Double-buffered async tile loop (Load k+1 while Tensor Cores compute k)
  for (int tile = 0; tile < N; tile += 32) {
    int stage = (tile / 32) & 1;
    // ${o.vectorizedFloat4 ? '128-bit vectorized float4/cp.async global load' : 'tile load'} -> As[stage], Bs[stage]
    __syncthreads();
    wmma::load_matrix_sync(a_frag, &As[stage][0][0], 32${pad});
    wmma::load_matrix_sync(b_frag, &Bs[stage][0][0], 32${pad});
    wmma::mma_sync(c_frag, a_frag, b_frag, c_frag); // FP16 inputs -> FP32 accumulate
  }
  int row = ${rowExpr};
  int col = ${colExpr};
  if (row < N && col < N) wmma::store_matrix_sync(&C[row * N + col], c_frag, N, wmma::mem_row_major);
}`;
  }

  return `// CUDA Lab Export — SGEMM Matmul Kernel
__global__ void matmul_kernel(const float* __restrict__ A,
                              const float* __restrict__ B,
                              float* __restrict__ C, int N) {
  int row = ${rowExpr}; // ${o.coalescedIndexing ? 'Coalesced: threadIdx.x walks columns' : 'WARNING: Strided'}
  int col = ${colExpr};
${
  o.sharedCaching
    ? `  __shared__ float As[32][32${pad}];\n  __shared__ float Bs[32][32${pad}];`
    : '  // No shared memory tiling — reading straight from Global HBM.'
}
${
  o.registerOrWarpOpt
    ? '  float acc[4][4] = {0.0f}; // 4x4 Register Blocking outer-product accumulators'
    : '  float acc = 0.0f;'
}
  for (int k = 0; k < N; k += ${o.sharedCaching ? '32' : '1'}) {
${
  o.sharedCaching
    ? `    // ${o.vectorizedFloat4 ? 'LDG.128 float4 vectorized load' : 'Scalar float load'} into shared tiles\n    As[threadIdx.y][threadIdx.x] = A[row * N + (k + threadIdx.x)];\n    Bs[threadIdx.y][threadIdx.x] = B[(k + threadIdx.y) * N + col];\n    __syncthreads(); // Barrier 1: prevent RAW race\n    for (int i = 0; i < 32; ++i) {\n      ${o.registerOrWarpOpt ? '/* 4x4 outer product FMAs in registers */' : 'acc += As[threadIdx.y][i] * Bs[i][threadIdx.x];'}\n    }\n    __syncthreads(); // Barrier 2: prevent WAR race`
    : '    acc += A[row * N + k] * B[k * N + col];'
}
  }
  if (row < N && col < N) C[row * N + col] = ${o.registerOrWarpOpt ? 'acc[0][0]' : 'acc'};
}`;
}

function generateConv2DCu(o: CapstoneOptimizations): string {
  const pad = o.bankPadding ? ' + 1' : '';
  return `// CUDA Lab Export — 2D 5x5 Image Convolution Kernel
__constant__ float K[25];

__global__ void conv2d_5x5(const float* __restrict__ img,
                           float* __restrict__ out, int W, int H) {
  int col = ${o.coalescedIndexing ? 'blockIdx.x * blockDim.x + threadIdx.x' : 'blockIdx.y * blockDim.y + threadIdx.y'};
  int row = ${o.coalescedIndexing ? 'blockIdx.y * blockDim.y + threadIdx.y' : 'blockIdx.x * blockDim.x + threadIdx.x'};
${o.sharedCaching ? `  __shared__ float tile[20][20${pad}]; // 16x16 interior + 2px halo apron\n  // ${o.vectorizedFloat4 ? 'Vectorized float4 halo load' : 'Scalar halo load'}\n  __syncthreads();` : '  // Reading 25 neighbors directly from Global HBM per pixel.'}
  float sum${o.registerOrWarpOpt ? '[2][2] = {0.0f}' : ' = 0.0f'};
  #pragma unroll
  for (int dy = -2; dy <= 2; ++dy)
    for (int dx = -2; dx <= 2; ++dx)
      ${o.sharedCaching ? 'sum += tile[threadIdx.y + 2 + dy][threadIdx.x + 2 + dx] * K[(dy+2)*5 + (dx+2)];' : 'sum += img[(row + dy) * W + (col + dx)] * K[(dy+2)*5 + (dx+2)];'}
  if (row < H && col < W) out[row * W + col] = ${o.registerOrWarpOpt ? 'sum[0][0]' : 'sum'};
}`;
}

function generateSoftmaxCu(o: CapstoneOptimizations): string {
  return `// CUDA Lab Export — Row-Wise Softmax Kernel
__global__ void row_softmax(const float* __restrict__ X,
                            float* __restrict__ Y, int cols) {
  int row = blockIdx.x;
  int tid = threadIdx.x; // ${o.coalescedIndexing ? 'Coalesced along row columns' : 'WARNING: Strided across rows.'}
${o.sharedCaching ? `  __shared__ float srow[1024${o.bankPadding ? ' + 32' : ''}]; // On-chip row cache` : '  // Multiple global HBM passes.'}
  float localMax = -1e38f, localSum = 0.0f;
  // ${o.vectorizedFloat4 ? 'float4 vectorized row scan' : 'Scalar row scan'}${o.asyncOrTensorBoost ? ' (Online single-pass max + exp-sum)' : ''}
${
  o.registerOrWarpOpt
    ? `  // Warp-level register reduction (zero shared memory, zero __syncthreads!)\n  for (int offset = 16; offset > 0; offset >>= 1) {\n    localMax = fmaxf(localMax, __shfl_down_sync(0xffffffff, localMax, offset));\n    localSum += __shfl_down_sync(0xffffffff, localSum, offset);\n  }`
    : '  // Shared memory tree reduction with __syncthreads() per level\n  __syncthreads();'
}
  Y[row * cols + tid] = expf(X[row * cols + tid] - localMax) / localSum;
}`;
}

function generateFlashAttnCu(o: CapstoneOptimizations): string {
  const pad = o.bankPadding ? ' + 8' : '';
  return `// CUDA Lab Export — Fused Online FlashAttention Kernel (Q*K^T -> Online Softmax -> P*V)
#include <mma.h>
using namespace nvcuda;

__global__ void flash_attention_fwd(const half* __restrict__ Q,
                                    const half* __restrict__ K,
                                    const half* __restrict__ V,
                                    half* __restrict__ O, int N, int d) {
  int qTile = blockIdx.x;
  int lane = ${o.coalescedIndexing ? 'threadIdx.x' : 'threadIdx.y'}; // ${o.coalescedIndexing ? 'Coalesced along head_dim' : 'WARNING: Strided'}
${o.sharedCaching ? `  __shared__ half sQ[64][64${pad}], sK[64][64${pad}], sV[64][64${pad}];` : '  // WARNING: Materializing full N x N matrix in Global HBM.'}
  float m_i = -1e38f, l_i = 0.0f;
  float o_acc[64] = {0.0f}; // Running output row in registers (zero HBM writes!)

  for (int kv = 0; kv < N; kv += 64) {
    // ${o.vectorizedFloat4 ? '128-bit float4 / cp.async tile load' : 'Scalar half load'} of K_j, V_j into SRAM
    __syncthreads();
    // 1. Compute S_ij = Q_i * K_j^T ${o.asyncOrTensorBoost ? 'on Tensor Cores (wmma::mma_sync)' : 'on scalar FMAs'}
    // 2. ${o.registerOrWarpOpt ? 'Warp-shuffle (__shfl_xor_sync) row max m_new & online rescale expf(m_i - m_new)' : 'Shared-memory tree max + __syncthreads()'}
    // 3. Rescale o_acc *= expf(m_i - m_new) and accumulate P_ij * V_j in SRAM!
    __syncthreads();
  }
  // Single coalesced write of normalized O_i = o_acc / l_i to Global HBM!
  O[qTile * 64 * d + lane] = __float2half(o_acc[0] / l_i);
}`;
}
