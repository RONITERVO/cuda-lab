export type ReductionStageId =
  | 'interleaved-divergent'
  | 'sequential-contiguous'
  | 'first-add-on-load'
  | 'warp-shuffle';

export interface ReductionLevel {
  step: number;
  activeThreads: number;
  stride: number;
  divergedWarps: number;
  bankConflictWay: number;
  usesSharedMem: boolean;
  usesSyncThreads: boolean;
}

export interface ReductionSimResult {
  stage: ReductionStageId;
  label: string;
  arraySize: number;
  levels: ReductionLevel[];
  totalCycles: number;
  sharedMemOps: number;
  syncBarriers: number;
  divergentSteps: number;
  speedupVsNaive: number;
  highlightNote: string;
}

export function simulateReduction(
  stage: ReductionStageId,
  arraySize = 1024
): ReductionSimResult {
  const N = arraySize;
  const levels: ReductionLevel[] = [];

  if (stage === 'interleaved-divergent') {
    // Classic naive: if (tid % (2*s) == 0) sdata[tid] += sdata[tid + s];
    let step = 0;
    for (let s = 1; s < N; s *= 2) {
      step++;
      const activeThreads = N / (2 * s);
      // Divergent whenever stride < 32 because modulo splits every single warp!
      const divergedWarps = s < 32 ? Math.ceil(N / 32) : Math.ceil(activeThreads / 32);
      const bankConflictWay = Math.min(32, Math.max(1, s * 2 <= 32 ? s * 2 : 32));
      levels.push({
        step,
        activeThreads,
        stride: s,
        divergedWarps,
        bankConflictWay,
        usesSharedMem: true,
        usesSyncThreads: true,
      });
    }
    const totalCycles = levels.reduce(
      (acc, l) => acc + 24 * l.bankConflictWay + (l.divergedWarps > 0 ? 18 : 6) + 20,
      0
    );
    return {
      stage,
      label: 'Stage 1: Interleaved (Modulo Branch)',
      arraySize: N,
      levels,
      totalCycles,
      sharedMemOps: levels.length * 3,
      syncBarriers: levels.length,
      divergentSteps: levels.length,
      speedupVsNaive: 1.0,
      highlightNote:
        'Modulo indexing splits every warp in half AND creates severe 2/4/8/16/32-way shared bank conflicts!',
    };
  }

  if (stage === 'sequential-contiguous') {
    // Reversed stride: for (s = blockDim/2; s > 0; s >>= 1) if (tid < s) sdata[tid] += sdata[tid + s];
    let step = 0;
    for (let s = N / 2; s >= 1; s = Math.floor(s / 2)) {
      step++;
      const activeThreads = s;
      // Only diverges once activeThreads < 32 (inside warp 0)!
      const divergedWarps = s < 32 ? 1 : 0;
      levels.push({
        step,
        activeThreads,
        stride: s,
        divergedWarps,
        bankConflictWay: 1, // Contiguous reads/writes -> 0 bank conflicts!
        usesSharedMem: true,
        usesSyncThreads: true,
      });
    }
    const totalCycles = levels.reduce(
      (acc, l) => acc + 26 + (l.divergedWarps > 0 ? 10 : 0) + 18,
      0
    );
    const naiveBase = simulateReduction('interleaved-divergent', N).totalCycles;
    return {
      stage,
      label: 'Stage 2: Sequential Addressing',
      arraySize: N,
      levels,
      totalCycles,
      sharedMemOps: levels.length * 3,
      syncBarriers: levels.length,
      divergentSteps: levels.filter((l) => l.divergedWarps > 0).length,
      speedupVsNaive: Number((naiveBase / totalCycles).toFixed(2)),
      highlightNote:
        'Zero bank conflicts and full warps retire cleanly — only the final 5 steps inside Warp 0 diverge.',
    };
  }

  if (stage === 'first-add-on-load') {
    // Halve block size: each thread loads TWO elements and adds immediately before shared memory
    let step = 0;
    for (let s = N / 4; s >= 1; s = Math.floor(s / 2)) {
      step++;
      const divergedWarps = s < 32 ? 1 : 0;
      levels.push({
        step,
        activeThreads: s,
        stride: s,
        divergedWarps,
        bankConflictWay: 1,
        usesSharedMem: true,
        usesSyncThreads: true,
      });
    }
    const totalCycles =
      14 +
      levels.reduce((acc, l) => acc + 22 + (l.divergedWarps > 0 ? 8 : 0) + 16, 0);
    const naiveBase = simulateReduction('interleaved-divergent', N).totalCycles;
    return {
      stage,
      label: 'Stage 3: First Add During Global Load',
      arraySize: N,
      levels,
      totalCycles,
      sharedMemOps: levels.length * 3,
      syncBarriers: levels.length,
      divergentSteps: levels.filter((l) => l.divergedWarps > 0).length,
      speedupVsNaive: Number((naiveBase / totalCycles).toFixed(2)),
      highlightNote:
        'Eliminates 50% of idle threads on the very first step by summing pairs on arrival from global memory.',
    };
  }

  // warp-shuffle: last 5 steps (offset 16, 8, 4, 2, 1) use __shfl_down_sync in registers!
  let step = 0;
  for (let s = N / 4; s >= 1; s = Math.floor(s / 2)) {
    step++;
    const inWarp = s < 32;
    levels.push({
      step,
      activeThreads: s,
      stride: s,
      divergedWarps: 0,
      bankConflictWay: 1,
      usesSharedMem: !inWarp,
      usesSyncThreads: !inWarp,
    });
  }
  const totalCycles =
    12 +
    levels.reduce(
      (acc, l) => acc + (l.usesSharedMem ? 34 : 3), // __shfl_down_sync takes ~2-3 register cycles!
      0
    );
  const naiveBase = simulateReduction('interleaved-divergent', N).totalCycles;

  return {
    stage,
    label: 'Stage 4: Warp Shuffle (__shfl_down_sync)',
    arraySize: N,
    levels,
    totalCycles,
    sharedMemOps: levels.filter((l) => l.usesSharedMem).length * 3,
    syncBarriers: levels.filter((l) => l.usesSyncThreads).length,
    divergentSteps: 0,
    speedupVsNaive: Number((naiveBase / totalCycles).toFixed(2)),
    highlightNote:
      'Final 5 folds pass values directly register-to-register across warp lanes: zero shared memory, zero __syncthreads()!',
  };
}

export type HistogramMode = 'global-atomic' | 'shared-privatized';

export interface HistogramSimResult {
  mode: HistogramMode;
  numThreads: number;
  numBins: number;
  skewPct: number; // 0 = uniform across bins, 100 = all threads hit Hot Bin 0
  binCounts: number[];
  hottestBinQueueDepth: number;
  globalAtomicsCount: number;
  serializedCycles: number;
  speedupVsGlobal: number;
}

export function simulateAtomicHistogram(
  mode: HistogramMode,
  numThreads = 1024,
  numBins = 8,
  skewPct = 80,
  blockCount = 8
): HistogramSimResult {
  const skew = Math.max(0, Math.min(100, skewPct)) / 100;
  const hotCount = Math.round(numThreads * skew);
  const rest = numThreads - hotCount;
  const binCounts = new Array<number>(numBins).fill(0);
  binCounts[0] = hotCount + Math.floor(rest / numBins);
  for (let b = 1; b < numBins; b++) {
    binCounts[b] = Math.floor(rest / numBins);
  }
  const remainder = numThreads - binCounts.reduce((a, b) => a + b, 0);
  binCounts[0] += remainder;

  const maxBinGlobal = Math.max(...binCounts);
  // Global atomic latency ~ 45 cycles per serialized contention step on the same HBM cache line
  const globalCycles = maxBinGlobal * 45;

  if (mode === 'global-atomic') {
    return {
      mode,
      numThreads,
      numBins,
      skewPct,
      binCounts,
      hottestBinQueueDepth: maxBinGlobal,
      globalAtomicsCount: numThreads,
      serializedCycles: globalCycles,
      speedupVsGlobal: 1.0,
    };
  }

  // Privatized shared-memory histogram: each block contends ONLY among its own threads in fast SRAM (~4 cyc),
  // then issues only `numBins` global atomics per block!
  const perBlockHot = Math.ceil(maxBinGlobal / Math.max(1, blockCount));
  const sharedPhaseCycles = perBlockHot * 5;
  const finalMergeCycles = blockCount * 45;
  const privatizedCycles = sharedPhaseCycles + finalMergeCycles;

  return {
    mode,
    numThreads,
    numBins,
    skewPct,
    binCounts,
    hottestBinQueueDepth: perBlockHot,
    globalAtomicsCount: blockCount * numBins,
    serializedCycles: privatizedCycles,
    speedupVsGlobal: Number((globalCycles / Math.max(1, privatizedCycles)).toFixed(2)),
  };
}
