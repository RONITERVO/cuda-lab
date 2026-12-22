export type RaceType = 'none' | 'RAW' | 'WAR' | 'RAW+WAR';

export interface TileCellRaceState {
  index: number;
  expectedValue: number;
  actualValue: number;
  corrupted: boolean;
  hazard: 'clean' | 'RAW' | 'WAR';
}

export interface SyncRaceResult {
  barrierAfterLoad: boolean;
  barrierAfterCompute: boolean;
  warp0Speed: number; // 1 (slow) .. 3 (fast)
  warp1Speed: number;
  raceType: RaceType;
  cells: TileCellRaceState[];
  corruptedCount: number;
  timelineEvents: {
    tick: number;
    warpId: 0 | 1;
    phase: 'load-t0' | 'wait-b1' | 'compute-t0' | 'wait-b2' | 'load-t1' | 'compute-t1';
    hazardTriggered?: 'RAW' | 'WAR';
  }[];
  diagnosis: string;
}

/**
 * Deterministic 2-warp tiled shared-memory execution simulator.
 * Tile has 8 cells: Warp 0 loads cells 0..3, Warp 1 loads cells 4..7.
 * Both warps READ all 8 cells during Compute to accumulate sums.
 *
 * - Without Barrier 1 (post-load): a faster warp enters Compute(T0) before the
 *   slower warp finishes Load(T0) -> Read-After-Write (RAW) reads uninitialized 0s!
 * - Without Barrier 2 (post-compute): a faster warp finishes Compute(T0) and starts
 *   Load(T1), overwriting shared cells while the slower warp is still computing T0
 *   -> Write-After-Read (WAR) reads future T1 values!
 */
export function simulateTiledSyncRaces(
  barrierAfterLoad: boolean,
  barrierAfterCompute: boolean,
  warp0Speed: number,
  warp1Speed: number
): SyncRaceResult {
  // Duration (in ticks) inversely proportional to speed
  const dur = (speed: number) => (speed >= 3 ? 1 : speed === 2 ? 2 : 4);
  const d0 = dur(warp0Speed);
  const d1 = dur(warp1Speed);

  const load0End = d0;
  const load1End = d1;

  // Barrier 1 aligns compute start to max(load0End, load1End)
  const b1Tick = Math.max(load0End, load1End);
  const comp0Start = barrierAfterLoad ? b1Tick : load0End;
  const comp1Start = barrierAfterLoad ? b1Tick : load1End;

  const comp0End = comp0Start + d0;
  const comp1End = comp1Start + d1;

  // Barrier 2 aligns Tile 1 load start to max(comp0End, comp1End)
  const b2Tick = Math.max(comp0End, comp1End);
  const loadT1_0Start = barrierAfterCompute ? b2Tick : comp0End;
  const loadT1_1Start = barrierAfterCompute ? b2Tick : comp1End;

  const rawHappens =
    !barrierAfterLoad && (comp0Start < load1End || comp1Start < load0End);
  const warHappens =
    !barrierAfterCompute && (loadT1_0Start < comp1End || loadT1_1Start < comp0End);

  const raceType: RaceType =
    rawHappens && warHappens
      ? 'RAW+WAR'
      : rawHappens
        ? 'RAW'
        : warHappens
          ? 'WAR'
          : 'none';

  // Build 8 concrete tile output cells comparing expected vs corrupted values
  const tile0Data = [2, 4, 6, 8, 3, 5, 7, 9];
  const tile1Data = [20, 40, 60, 80, 30, 50, 70, 90];
  const cells: TileCellRaceState[] = [];

  for (let i = 0; i < 8; i++) {
    const ownerWarp: 0 | 1 = i < 4 ? 0 : 1;
    const expected = tile0Data[i] + tile1Data[i];
    let actual = expected;
    let hazard: TileCellRaceState['hazard'] = 'clean';

    // Fast warp reads slow warp's cells before they're loaded (RAW -> reads garbage 0)
    if (rawHappens) {
      if (ownerWarp === 0 && comp0Start < load1End) {
        actual = 0 + tile1Data[i];
        hazard = 'RAW';
      } else if (ownerWarp === 1 && comp1Start < load0End) {
        actual = 0 + tile1Data[i];
        hazard = 'RAW';
      }
    }

    // Fast warp overwrites T0 with T1 while slow warp is still computing T0 (WAR -> double-counts T1)
    if (warHappens) {
      if (ownerWarp === 1 && loadT1_0Start < comp1End) {
        actual = tile1Data[i] + tile1Data[i];
        hazard = 'WAR';
      } else if (ownerWarp === 0 && loadT1_1Start < comp0End) {
        actual = tile1Data[i] + tile1Data[i];
        hazard = 'WAR';
      }
    }

    cells.push({
      index: i,
      expectedValue: expected,
      actualValue: actual,
      corrupted: hazard !== 'clean',
      hazard,
    });
  }

  const timelineEvents: SyncRaceResult['timelineEvents'] = [
    { tick: 0, warpId: 0, phase: 'load-t0' },
    { tick: 0, warpId: 1, phase: 'load-t0' },
  ];
  if (barrierAfterLoad) {
    timelineEvents.push({ tick: b1Tick, warpId: 0, phase: 'wait-b1' });
    timelineEvents.push({ tick: b1Tick, warpId: 1, phase: 'wait-b1' });
  }
  timelineEvents.push({
    tick: comp0Start,
    warpId: 0,
    phase: 'compute-t0',
    hazardTriggered: !barrierAfterLoad && comp0Start < load1End ? 'RAW' : undefined,
  });
  timelineEvents.push({
    tick: comp1Start,
    warpId: 1,
    phase: 'compute-t0',
    hazardTriggered: !barrierAfterLoad && comp1Start < load0End ? 'RAW' : undefined,
  });
  if (barrierAfterCompute) {
    timelineEvents.push({ tick: b2Tick, warpId: 0, phase: 'wait-b2' });
    timelineEvents.push({ tick: b2Tick, warpId: 1, phase: 'wait-b2' });
  }
  timelineEvents.push({
    tick: loadT1_0Start,
    warpId: 0,
    phase: 'load-t1',
    hazardTriggered:
      !barrierAfterCompute && loadT1_0Start < comp1End ? 'WAR' : undefined,
  });
  timelineEvents.push({
    tick: loadT1_1Start,
    warpId: 1,
    phase: 'load-t1',
    hazardTriggered:
      !barrierAfterCompute && loadT1_1Start < comp0End ? 'WAR' : undefined,
  });

  let diagnosis = 'Both barriers protect every tile phase — zero data races.';
  if (raceType === 'RAW+WAR') {
    diagnosis =
      'Double hazard! Fast warp reads uninitialized shared data (RAW) AND overwrites tiles before slow warp finishes (WAR).';
  } else if (raceType === 'RAW') {
    diagnosis =
      'Read-After-Write (RAW) race: fast warp started multiplying before slow warp finished loading Tile 0 into shared memory.';
  } else if (raceType === 'WAR') {
    diagnosis =
      'Write-After-Read (WAR) race: fast warp loaded Tile 1 on top of Tile 0 while slow warp was still reading Tile 0!';
  } else if (!barrierAfterLoad || !barrierAfterCompute) {
    diagnosis =
      'Hidden race! Matching warp speeds masked the missing barrier — vary warp speeds to expose the real-world hardware bug!';
  }

  return {
    barrierAfterLoad,
    barrierAfterCompute,
    warp0Speed,
    warp1Speed,
    raceType,
    cells,
    corruptedCount: cells.filter((c) => c.corrupted).length,
    timelineEvents,
    diagnosis,
  };
}

export type BarrierPlacement = 'inside-if' | 'inside-else' | 'outside-after';

export interface DeadlockResult {
  placement: BarrierPlacement;
  threshold: number; // e.g., tid < threshold
  blockSize: number;
  arrivedCount: number;
  skippedCount: number;
  deadlocked: boolean;
  laneStates: ('waiting-forever' | 'exited-skipped' | 'passed')[];
  diagnosis: string;
}

export function simulateBranchDeadlock(
  placement: BarrierPlacement,
  threshold = 16,
  blockSize = 32
): DeadlockResult {
  const laneStates: DeadlockResult['laneStates'] = [];
  let arrivedCount = 0;
  let skippedCount = 0;

  if (placement === 'outside-after') {
    for (let i = 0; i < blockSize; i++) laneStates.push('passed');
    return {
      placement,
      threshold,
      blockSize,
      arrivedCount: blockSize,
      skippedCount: 0,
      deadlocked: false,
      laneStates,
      diagnosis:
        'All threads in the block converge and reach __syncthreads() together — barrier releases cleanly!',
    };
  }

  for (let i = 0; i < blockSize; i++) {
    const takesIf = i < threshold;
    const hitsBarrier = placement === 'inside-if' ? takesIf : !takesIf;
    if (hitsBarrier) arrivedCount++;
    else skippedCount++;
  }

  const deadlocked = arrivedCount > 0 && arrivedCount < blockSize;

  for (let i = 0; i < blockSize; i++) {
    const takesIf = i < threshold;
    const hitsBarrier = placement === 'inside-if' ? takesIf : !takesIf;
    if (!deadlocked) {
      laneStates.push('passed');
    } else {
      laneStates.push(hitsBarrier ? 'waiting-forever' : 'exited-skipped');
    }
  }

  return {
    placement,
    threshold,
    blockSize,
    arrivedCount,
    skippedCount,
    deadlocked,
    laneStates,
    diagnosis: deadlocked
      ? `DEADLOCK! ${arrivedCount} threads are frozen forever at __syncthreads() waiting for ${skippedCount} threads that bypassed the branch.`
      : 'Every thread took the same branch here, so no hang happened — but placing __syncthreads() inside conditional branches is unsafe whenever threads diverge.',
  };
}
