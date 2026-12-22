import { describe, expect, it } from 'vitest';
import {
  REF_GPU,
  simulateCpuVsGpu,
  simulatePcieBridge,
  simulateWarpLatencyHiding,
  simulate1DVectorGrid,
  simulate2DImageGrid,
  simulateGridStride,
  rowMajorAddress,
  simulateWarpDivergence,
  simulateWarpCompaction,
  simulateBlockScheduling,
  simulateCoalescing,
  simulate2DMatrixWarpLoad,
  simulateTranspose,
  simulateAosVsSoa,
  simulateSharedBankAccess,
  simulateStridedSharedAccess,
  simulateSharedTileColumnRead,
  simulateTiledSyncRaces,
  simulateBranchDeadlock,
  evaluateRoofline,
  computeSmOccupancy,
  simulateMatmul,
  NAIVE_MATMUL_CONFIG,
  simulateReduction,
  simulateAtomicHistogram,
  simulateAsyncStreams,
  encodeFloatFormat,
  simulateTensorCoreVsScalar,
  simulateDoubleBuffering,
  profileCapstoneKernel,
  INITIAL_CAPSTONE_OPTS,
} from '../index';

describe('Virtual GPU Hardware & Execution Model', () => {
  it('models CPU winning on small or heavily serial tasks and GPU dominating large parallel tasks', () => {
    const tiny = simulateCpuVsGpu(64, 0.0);
    expect(tiny.winner).toBe('cpu');

    const serialHeavy = simulateCpuVsGpu(1_000_000, 0.85);
    expect(serialHeavy.winner).toBe('cpu');

    const massiveParallel = simulateCpuVsGpu(1_000_000, 0.0);
    expect(massiveParallel.winner).toBe('gpu');
    expect(massiveParallel.speedup).toBeGreaterThan(10);
  });

  it('models PCIe bridge tax dominating low-FLOP tiny transfers and amortizing on heavy compute', () => {
    const light = simulatePcieBridge(1024, 1);
    expect(light.pcieTaxPct).toBeGreaterThan(70);
    expect(light.amortized).toBe(false);

    const heavy = simulatePcieBridge(4_000_000, 8000);
    expect(heavy.amortized).toBe(true);
    expect(heavy.computeSharePct).toBeGreaterThan(50);
  });

  it('hides memory latency as active warps increase on an SM', () => {
    const oneWarp = simulateWarpLatencyHiding(1, 12, 3, 36);
    const sixWarps = simulateWarpLatencyHiding(6, 12, 3, 36);
    expect(oneWarp.aluUtilizationPct).toBeLessThan(40);
    expect(sixWarps.aluUtilizationPct).toBeGreaterThan(85);
    expect(sixWarps.latencyFullyHidden).toBe(true);
  });
});

describe('Indexing, Bounds Safety & Grid-Stride', () => {
  it('detects out-of-bounds crashes on odd N without guard and clears them with guard', () => {
    const unsafe = simulate1DVectorGrid(29, 8, 4, false);
    expect(unsafe.totalThreads).toBe(32);
    expect(unsafe.oobCrashCount).toBe(3);
    expect(unsafe.isSafeAndComplete).toBe(false);

    const safe = simulate1DVectorGrid(29, 8, 4, true);
    expect(safe.oobCrashCount).toBe(0);
    expect(safe.oobGuardedCount).toBe(3);
    expect(safe.isSafeAndComplete).toBe(true);

    const short = simulate1DVectorGrid(29, 8, 3, true);
    expect(short.uncoveredElements).toBe(5);
    expect(short.isSafeAndComplete).toBe(false);
  });

  it('computes 2D grid dimensions, edge waste, and row-major byte offsets', () => {
    const grid = simulate2DImageGrid(20, 14, 8, 4);
    expect(grid.gridX).toBe(3);
    expect(grid.gridY).toBe(4);
    expect(grid.isWarpMultiple).toBe(true);
    expect(grid.wastedThreads).toBe(3 * 4 * 32 - 280);

    const addr = rowMajorAddress(3, 5, 16, 4);
    expect(addr.linearIndex).toBe(53);
    expect(addr.byteOffset).toBe(212);
    expect(addr.cacheLineIndex).toBe(1); // 212 / 128 = 1
  });

  it('covers entire array in waves with grid-stride loop', () => {
    const gs = simulateGridStride(25, 8);
    expect(gs.waveCount).toBe(4);
    const allIndices = gs.waves.flatMap((w) => w.assignments.map((a) => a.elementIdx));
    expect(allIndices.length).toBe(25);
    expect(allIndices[24]).toBe(24);
  });
});

describe('Warps, Divergence & Independent Block Scheduling', () => {
  it('penalizes intra-warp divergence (2x cycles) while warp-boundary branching costs 0 divergence', () => {
    const evenOdd = simulateWarpDivergence('even-odd', 2, 4, 4);
    expect(evenOdd.divergedWarpCount).toBe(2);
    expect(evenOdd.totalCycles).toBe(8);
    expect(evenOdd.overallEfficiencyPct).toBe(50);

    const warpBoundary = simulateWarpDivergence('warp-boundary', 2, 4, 4);
    expect(warpBoundary.divergedWarpCount).toBe(0);
    expect(warpBoundary.totalCycles).toBe(4);
    expect(warpBoundary.overallEfficiencyPct).toBe(100);

    const singleOutlier = simulateWarpDivergence('single-outlier', 1, 4, 4);
    expect(singleOutlier.divergedWarpCount).toBe(1);
    expect(singleOutlier.totalCycles).toBe(8);
  });

  it('compacts scattered lanes into homogeneous warps to cut cycles in half', () => {
    const scattered = Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 'A' : 'B')) as ('A' | 'B')[];
    const compacted = [
      ...Array.from({ length: 32 }, () => 'A' as const),
      ...Array.from({ length: 32 }, () => 'B' as const),
    ];
    expect(simulateWarpCompaction(scattered, false).cycles).toBe(8);
    expect(simulateWarpCompaction(compacted, false).cycles).toBe(4);
    expect(simulateWarpCompaction(scattered, true).cycles).toBe(5);
  });

  it('exposes cross-block dependency races under hardware block dispatch shuffling', () => {
    const broken = simulateBlockScheduling(8, 3, 42, true);
    expect(broken.allCorrect).toBe(false);
    expect(broken.corruptedBlocks.length).toBeGreaterThan(0);

    const independent = simulateBlockScheduling(8, 3, 42, false);
    expect(independent.allCorrect).toBe(true);
  });
});

describe('Global Memory Coalescing, Transpose & AoS vs SoA', () => {
  it('packs 32 contiguous floats into 1 cache line (4 sectors, 100%) vs 32 cache lines for stride-32', () => {
    const coalesced = simulate2DMatrixWarpLoad(64, 'tx-col');
    expect(coalesced.uniqueCacheLines128B).toBe(1);
    expect(coalesced.uniqueSectors32B).toBe(4);
    expect(coalesced.sectorEfficiencyPct).toBe(100);
    expect(coalesced.isFullyCoalesced).toBe(true);

    const strided = simulate2DMatrixWarpLoad(64, 'tx-row');
    expect(strided.uniqueCacheLines128B).toBe(32);
    expect(strided.uniqueSectors32B).toBe(32);
    expect(strided.sectorEfficiencyPct).toBe(12.5);
    expect(strided.isFullyCoalesced).toBe(false);
  });

  it('proves shared-memory padded transpose achieves coalesced read+write AND 0 bank conflicts', () => {
    const naiveR = simulateTranspose(64, 'naive-read-coalesced');
    expect(naiveR.readCoalescing.isFullyCoalesced).toBe(true);
    expect(naiveR.writeCoalescing.isFullyCoalesced).toBe(false);

    const unpadded = simulateTranspose(64, 'shared-unpadded');
    expect(unpadded.sharedBankConflictWay).toBe(32);

    const padded = simulateTranspose(64, 'shared-padded');
    expect(padded.readCoalescing.isFullyCoalesced).toBe(true);
    expect(padded.writeCoalescing.isFullyCoalesced).toBe(true);
    expect(padded.sharedBankConflictWay).toBe(1);
    expect(padded.effectiveBandwidthGBs).toBeGreaterThan(unpadded.effectiveBandwidthGBs);
  });

  it('shows SoA eliminates AoS stride waste', () => {
    const aos = simulateAosVsSoa('aos', 4, 0);
    const soa = simulateAosVsSoa('soa', 4, 0);
    expect(aos.coalescing.uniqueSectors32B).toBe(16);
    expect(soa.coalescing.uniqueSectors32B).toBe(4);
    expect(soa.speedupVsAos).toBe(4);
  });

  it('handles unaligned warp accesses crossing cache line boundary', () => {
    // Shift by 1 float (4 bytes): crosses into 2 cache lines and 5 sectors!
    const shifted = simulateCoalescing(
      Array.from({ length: 32 }, (_, i) => (i + 1) * 4)
    );
    expect(shifted.uniqueCacheLines128B).toBe(2);
    expect(shifted.uniqueSectors32B).toBe(5);
  });
});

describe('Shared Memory 32-Bank Conflicts, Broadcast & __syncthreads() Races', () => {
  it('models 1-way, 2-way, 32-way conflicts, broadcast rule, and +1 padding fix', () => {
    expect(simulateStridedSharedAccess(1).maxConflictWay).toBe(1);
    expect(simulateStridedSharedAccess(2).maxConflictWay).toBe(2);
    expect(simulateStridedSharedAccess(32).maxConflictWay).toBe(32);

    // Broadcast rule: all 32 threads reading the EXACT same word -> 1 cycle (0 conflict!)
    const broadcast = simulateStridedSharedAccess(0, true);
    expect(broadcast.maxConflictWay).toBe(1);
    expect(broadcast.isConflictFree).toBe(true);
    expect(broadcast.broadcastBankCount).toBe(1);

    // Tile [32][32] column read -> 32-way; Tile [32][33] column read -> 1-way conflict-free!
    expect(simulateSharedTileColumnRead(0).maxConflictWay).toBe(32);
    expect(simulateSharedTileColumnRead(1).maxConflictWay).toBe(1);

    // Direct custom bank test: 4 threads hitting 4 distinct words in bank 0 -> 4-way
    const custom = simulateSharedBankAccess([0, 32, 64, 96]);
    expect(custom.maxConflictWay).toBe(4);
  });

  it('detects RAW and WAR shared-memory data races when barriers are removed', () => {
    const safe = simulateTiledSyncRaces(true, true, 3, 1);
    expect(safe.raceType).toBe('none');
    expect(safe.corruptedCount).toBe(0);

    const rawOnly = simulateTiledSyncRaces(false, true, 3, 1);
    expect(rawOnly.raceType).toBe('RAW');
    expect(rawOnly.corruptedCount).toBeGreaterThan(0);

    const warOnly = simulateTiledSyncRaces(true, false, 3, 1);
    expect(warOnly.raceType).toBe('WAR');
    expect(warOnly.corruptedCount).toBeGreaterThan(0);

    const both = simulateTiledSyncRaces(false, false, 3, 1);
    expect(both.raceType).toBe('RAW+WAR');
  });

  it('detects __syncthreads() deadlock inside a divergent branch', () => {
    const deadlocked = simulateBranchDeadlock('inside-if', 16, 32);
    expect(deadlocked.deadlocked).toBe(true);
    expect(deadlocked.arrivedCount).toBe(16);

    const clean = simulateBranchDeadlock('outside-after', 16, 32);
    expect(clean.deadlocked).toBe(false);
    expect(clean.arrivedCount).toBe(32);
  });
});

describe('Roofline, SM Occupancy, Matmul Optimization Climb & Parallel Patterns', () => {
  it('computes exact FP32 ridge point (20 FLOP/B) and Tensor Core ridge point (160 FLOP/B)', () => {
    const memBound = evaluateRoofline('VecAdd', 1, 12, false);
    expect(memBound.ridgePoint).toBe(20);
    expect(memBound.regime).toBe('memory-bound');

    const compBound = evaluateRoofline('HighAI', 100, 1, false);
    expect(compBound.regime).toBe('compute-bound');
    expect(compBound.attainableGflops).toBe(REF_GPU.peakFp32Gflops);

    const tc = evaluateRoofline('TC', 200, 1, true);
    expect(tc.ridgePoint).toBe(160);
    expect(tc.attainableGflops).toBe(REF_GPU.peakTensorFp16Gflops);
  });

  it('computes 4-limiter SM occupancy and detects register spilling past 255 regs/thread', () => {
    const balanced = computeSmOccupancy(256, 32, 0);
    expect(balanced.occupancyPct).toBe(100);

    const regLimited = computeSmOccupancy(256, 128, 0);
    expect(regLimited.limiter).toBe('registers');
    expect(regLimited.occupancyPct).toBeLessThan(100);

    const sharedLimited = computeSmOccupancy(256, 32, 48 * 1024);
    expect(sharedLimited.limiter).toBe('shared-memory');
    expect(sharedLimited.activeBlocksPerSm).toBe(2);

    const spilled = computeSmOccupancy(128, 300, 0);
    expect(spilled.isRegisterSpilling).toBe(true);
    expect(spilled.spilledRegsPerThread).toBe(45);
  });

  it('climbs monotonically through Coalescing -> Tiling -> Register Blocking -> float4 -> Tensor Cores, and crashes on spill/misalign/shared-overflow', () => {
    const s0 = simulateMatmul(NAIVE_MATMUL_CONFIG);
    const s1 = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, coalesced: true });
    const s2 = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, coalesced: true, useSharedTiling: true, tileSize: 32 });
    const s3 = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, coalesced: true, useSharedTiling: true, tileSize: 32, regTileM: 4, regTileN: 4, sharedPadding: true });
    const s4 = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, coalesced: true, useSharedTiling: true, tileSize: 32, regTileM: 4, regTileN: 4, sharedPadding: true, useFloat4: true, aligned16B: true });
    const s5 = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, coalesced: true, useSharedTiling: true, tileSize: 32, regTileM: 4, regTileN: 4, sharedPadding: true, useFloat4: true, aligned16B: true, doubleBuffered: true, useTensorCores: true });

    expect(s1.achievedGflops).toBeGreaterThan(s0.achievedGflops * 3);
    expect(s2.achievedGflops).toBeGreaterThan(s1.achievedGflops * 3);
    expect(s3.achievedGflops).toBeGreaterThan(s2.achievedGflops * 2);
    expect(s4.achievedGflops).toBeGreaterThan(s3.achievedGflops);
    expect(s5.achievedGflops).toBeGreaterThan(s4.achievedGflops * 4);

    // Register spill at 16x16 per thread (> 255 regs/thread!)
    const spilled = simulateMatmul({ ...s3, regTileM: 16, regTileN: 16, coalesced: true, useSharedTiling: true, tileSize: 16, sharedPadding: true, N: 1024, useFloat4: false, aligned16B: true, doubleBuffered: false, useTensorCores: false });
    expect(spilled.isRegisterSpilling).toBe(true);
    expect(spilled.achievedGflops).toBeLessThan(s3.achievedGflops);

    // Misaligned float4 fault
    const misaligned = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, coalesced: true, useSharedTiling: true, tileSize: 32, regTileM: 4, regTileN: 4, sharedPadding: true, useFloat4: true, aligned16B: false });
    expect(misaligned.alignmentFault).toBe(true);
    expect(misaligned.achievedGflops).toBeLessThan(s4.achievedGflops * 0.3);
  });

  it('models 4-stage parallel reduction speedup and warp-shuffle barrier elimination', () => {
    const r1 = simulateReduction('interleaved-divergent', 1024);
    const r2 = simulateReduction('sequential-contiguous', 1024);
    const r4 = simulateReduction('warp-shuffle', 1024);
    expect(r2.totalCycles).toBeLessThan(r1.totalCycles);
    expect(r4.totalCycles).toBeLessThan(r2.totalCycles);
    expect(r4.syncBarriers).toBeLessThan(r2.syncBarriers);
    expect(r4.divergentSteps).toBe(0);
  });

  it('models global atomic histogram contention vs shared-memory privatization', () => {
    const globalHist = simulateAtomicHistogram('global-atomic', 1024, 8, 90);
    const sharedHist = simulateAtomicHistogram('shared-privatized', 1024, 8, 90);
    expect(sharedHist.speedupVsGlobal).toBeGreaterThan(5);
    expect(sharedHist.globalAtomicsCount).toBeLessThan(globalHist.globalAtomicsCount);
  });
});

describe('Async Streams, IEEE-754 Precision, Tensor Cores & Capstone Profiler', () => {
  it('requires pinned memory AND multiple streams for overlap speedup', () => {
    const pageable4 = simulateAsyncStreams(4, false);
    expect(pageable4.overlapAchieved).toBe(false);
    expect(pageable4.speedup).toBe(1.0);

    const pinned4 = simulateAsyncStreams(4, true);
    expect(pinned4.overlapAchieved).toBe(true);
    expect(pinned4.speedup).toBeGreaterThan(1.8);
  });

  it('reproduces FP16 overflow > 65504 while BF16 and FP32 stay finite', () => {
    const fp16Over = encodeFloatFormat(80000, 'FP16');
    expect(fp16Over.overflow).toBe(true);
    expect(fp16Over.reconstructed).toBe(Infinity);

    const bf16Ok = encodeFloatFormat(80000, 'BF16');
    expect(bf16Ok.overflow).toBe(false);
    expect(bf16Ok.reconstructed).toBeGreaterThan(79000);

    const tcOverflow = simulateTensorCoreVsScalar('tensor-fp16-acc16', 4096, 24);
    expect(tcOverflow.overflowed).toBe(true);

    const tcSafe = simulateTensorCoreVsScalar('tensor-fp16-acc32', 4096, 24);
    expect(tcSafe.overflowed).toBe(false);
    expect(tcSafe.speedupVsScalar).toBeGreaterThan(7);
  });

  it('overlaps next tile load behind compute in double buffering', () => {
    const single = simulateDoubleBuffering(4, 10, 10, false);
    const dbl = simulateDoubleBuffering(4, 10, 10, true);
    expect(dbl.totalCycles).toBeLessThan(single.totalCycles);
    expect(dbl.speedup).toBeGreaterThan(1.4);
  });

  it('profiles all 3 Capstone kernels and reaches target speedup with clean .cu generation', () => {
    const fullOpts = {
      coalescedIndexing: true,
      sharedCaching: true,
      bankPadding: true,
      registerOrWarpOpt: true,
      vectorizedFloat4: true,
      asyncOrTensorBoost: true,
    };
    for (const kernelId of ['matmul', 'conv2d', 'softmax'] as const) {
      const naive = profileCapstoneKernel(kernelId, INITIAL_CAPSTONE_OPTS);
      const opt = profileCapstoneKernel(kernelId, fullOpts);
      expect(naive.targetReached).toBe(false);
      expect(opt.targetReached).toBe(true);
      expect(opt.speedupVsNaive).toBeGreaterThan(naive.speedupVsNaive * 10);
      expect(opt.generatedCudaCode).toContain('__global__');
    }
  });
});
