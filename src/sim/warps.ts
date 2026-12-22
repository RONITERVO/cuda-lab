import { REF_GPU } from './hardware';

export type WarpPredicateId =
  | 'all-true'
  | 'even-odd'
  | 'half-warp'
  | 'quarter-stride'
  | 'warp-boundary'
  | 'single-outlier';

export interface WarpDivergenceResult {
  warpCount: number;
  perWarp: {
    warpId: number;
    pathAMask: boolean[]; // 32 lanes
    pathBMask: boolean[]; // 32 lanes
    diverged: boolean;
    cycles: number;
    activeEfficiencyPct: number;
  }[];
  totalCycles: number;
  divergedWarpCount: number;
  overallEfficiencyPct: number;
}

export function evaluatePredicate(
  predicate: WarpPredicateId,
  globalTid: number
): boolean {
  switch (predicate) {
    case 'all-true':
      return true;
    case 'even-odd':
      return globalTid % 2 === 0;
    case 'half-warp':
      return globalTid % 32 < 16;
    case 'quarter-stride':
      return globalTid % 4 === 0;
    case 'warp-boundary':
      return globalTid < 32; // Warp 0 all true, Warp 1 all false -> ZERO divergence!
    case 'single-outlier':
      return globalTid !== 0; // Even 1 differing lane in a warp serializes all 32 lanes!
  }
}

export function simulateWarpDivergence(
  predicate: WarpPredicateId,
  warpCount = 2,
  branchACycles = 4,
  branchBCycles = 4
): WarpDivergenceResult {
  const perWarp: WarpDivergenceResult['perWarp'] = [];
  let divergedWarpCount = 0;
  let totalLaneWork = 0;
  let totalLaneSlots = 0;

  for (let w = 0; w < warpCount; w++) {
    const pathAMask: boolean[] = [];
    const pathBMask: boolean[] = [];
    let countA = 0;
    let countB = 0;

    for (let lane = 0; lane < REF_GPU.warpSize; lane++) {
      const gid = w * REF_GPU.warpSize + lane;
      const takeA = evaluatePredicate(predicate, gid);
      pathAMask.push(takeA);
      pathBMask.push(!takeA);
      if (takeA) countA++;
      else countB++;
    }

    const diverged = countA > 0 && countB > 0;
    if (diverged) divergedWarpCount++;

    const cycles =
      (countA > 0 ? branchACycles : 0) + (countB > 0 ? branchBCycles : 0);

    const usefulLaneCycles = countA * branchACycles + countB * branchBCycles;
    const totalWarpLaneCycles = REF_GPU.warpSize * cycles;
    totalLaneWork += usefulLaneCycles;
    totalLaneSlots += totalWarpLaneCycles;

    perWarp.push({
      warpId: w,
      pathAMask,
      pathBMask,
      diverged,
      cycles,
      activeEfficiencyPct: Number(
        ((usefulLaneCycles / Math.max(1, totalWarpLaneCycles)) * 100).toFixed(1)
      ),
    });
  }

  // Max cycles across concurrent warps
  const totalCycles = Math.max(...perWarp.map((w) => w.cycles));
  const overallEfficiencyPct = Number(
    ((totalLaneWork / Math.max(1, totalLaneSlots)) * 100).toFixed(1)
  );

  return {
    warpCount,
    perWarp,
    totalCycles,
    divergedWarpCount,
    overallEfficiencyPct,
  };
}

export type LaneTaskType = 'A' | 'B';

export interface CompactionResult {
  lanes: LaneTaskType[]; // 64 lanes = 2 warps
  warp0Diverged: boolean;
  warp1Diverged: boolean;
  cycles: number;
  efficiencyPct: number;
}

export function simulateWarpCompaction(
  lanes: LaneTaskType[],
  useBranchlessSelect: boolean,
  branchCycles = 4
): CompactionResult {
  if (useBranchlessSelect) {
    // Predicated arithmetic / select executes both tiny expressions in 1 unified pass (slightly more ALU, 0 stall/replay)
    return {
      lanes,
      warp0Diverged: false,
      warp1Diverged: false,
      cycles: branchCycles + 1,
      efficiencyPct: 100,
    };
  }

  const w0 = lanes.slice(0, 32);
  const w1 = lanes.slice(32, 64);
  const w0A = w0.filter((x) => x === 'A').length;
  const w1A = w1.filter((x) => x === 'A').length;
  const warp0Diverged = w0A > 0 && w0A < 32;
  const warp1Diverged = w1A > 0 && w1A < 32;

  const w0Cycles = warp0Diverged ? branchCycles * 2 : branchCycles;
  const w1Cycles = warp1Diverged ? branchCycles * 2 : branchCycles;
  const cycles = Math.max(w0Cycles, w1Cycles);

  const avgEff =
    ((warp0Diverged ? 50 : 100) + (warp1Diverged ? 50 : 100)) / 2;

  return {
    lanes,
    warp0Diverged,
    warp1Diverged,
    cycles,
    efficiencyPct: avgEff,
  };
}

export interface BlockScheduleEvent {
  blockId: number;
  smId: number;
  startTick: number;
  endTick: number;
  corrupted: boolean;
  dependsOn: number | null;
}

export function simulateBlockScheduling(
  numBlocks: number,
  smCount: number,
  seed: number,
  hasCrossBlockDependency: boolean
): {
  events: BlockScheduleEvent[];
  corruptedBlocks: number[];
  allCorrect: boolean;
} {
  // Deterministic seeded shuffle of block dispatch order (models unpredictable hardware SM scheduler)
  const order = Array.from({ length: numBlocks }, (_, i) => i);
  if (seed > 0) {
    let s = seed * 2654435761;
    for (let i = order.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
  }

  const smClock = new Array<number>(Math.max(1, smCount)).fill(0);
  const rawEvents: BlockScheduleEvent[] = [];

  for (const blockId of order) {
    // Pick earliest free SM
    let bestSm = 0;
    for (let m = 1; m < smClock.length; m++) {
      if (smClock[m] < smClock[bestSm]) bestSm = m;
    }
    const startTick = smClock[bestSm];
    const duration = 2 + ((blockId * 7 + seed) % 3); // 2..4 ticks
    const endTick = startTick + duration;
    smClock[bestSm] = endTick;

    rawEvents.push({
      blockId,
      smId: bestSm,
      startTick,
      endTick,
      corrupted: false,
      dependsOn: hasCrossBlockDependency && blockId > 0 ? blockId - 1 : null,
    });
  }

  const byBlock = new Map(rawEvents.map((e) => [e.blockId, e]));
  const corruptedBlocks: number[] = [];

  if (hasCrossBlockDependency) {
    for (const ev of rawEvents) {
      if (ev.dependsOn !== null) {
        const producer = byBlock.get(ev.dependsOn);
        // Race if consumer starts before producer finishes!
        if (producer && ev.startTick < producer.endTick) {
          ev.corrupted = true;
          corruptedBlocks.push(ev.blockId);
        }
      }
    }
  }

  return {
    events: rawEvents,
    corruptedBlocks,
    allCorrect: corruptedBlocks.length === 0,
  };
}
