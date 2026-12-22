import type { LabProgressEntry } from '../curriculum/state';
import type { RampId } from '../curriculum/types';

export interface SkillAxisScore {
  id: string;
  shortLabel: string;
  fullLabel: string;
  labIds: string[];
  scorePct: number; // 0..100
  color: string;
}

export const SKILL_AXES_CONFIG: Omit<SkillAxisScore, 'scorePct'>[] = [
  {
    id: 'exec',
    shortLabel: 'Silicon',
    fullLabel: 'Execution & Latency',
    labIds: ['lab-01', 'lab-02', 'lab-03', 'lab-04'],
    color: '#4ea8de',
  },
  {
    id: 'index',
    shortLabel: 'Indexing',
    fullLabel: 'Spatial Grids & Bounds',
    labIds: ['lab-05', 'lab-06', 'lab-07', 'lab-08'],
    color: '#4ea8de',
  },
  {
    id: 'simt',
    shortLabel: 'Warps',
    fullLabel: 'SIMT & Divergence',
    labIds: ['lab-09', 'lab-10', 'lab-11'],
    color: '#8c95e8',
  },
  {
    id: 'coal',
    shortLabel: 'Coalesce',
    fullLabel: 'Memory Coalescing',
    labIds: ['lab-12', 'lab-13', 'lab-14', 'lab-15'],
    color: '#a77ee6',
  },
  {
    id: 'sram',
    shortLabel: 'SRAM',
    fullLabel: 'Shared SRAM & Sync',
    labIds: ['lab-16', 'lab-17', 'lab-18', 'lab-19'],
    color: '#2fb59a',
  },
  {
    id: 'climb',
    shortLabel: 'Roofline',
    fullLabel: 'Roofline & Matmul Climb',
    labIds: ['lab-20', 'lab-21', 'lab-22', 'lab-23', 'lab-24', 'lab-25'],
    color: '#e0a43a',
  },
  {
    id: 'patterns',
    shortLabel: 'Streams',
    fullLabel: 'Shuffles, Atomics & Streams',
    labIds: ['lab-26', 'lab-27', 'lab-28', 'lab-29'],
    color: '#d670a8',
  },
  {
    id: 'ai',
    shortLabel: 'Tensor/AI',
    fullLabel: 'Tensor Cores & AI Systems',
    labIds: ['lab-30', 'lab-31', 'lab-32', 'lab-33', 'lab-34', 'lab-35', 'lab-36'],
    color: '#f2b134',
  },
];

export function computeSkillRadar(
  labsProgress: Record<string, LabProgressEntry>
): SkillAxisScore[] {
  return SKILL_AXES_CONFIG.map((axis) => {
    const maxStages = axis.labIds.length * 3;
    let earnedStages = 0;
    for (const id of axis.labIds) {
      const entry = labsProgress[id];
      if (!entry) continue;
      earnedStages += entry.fastTracked ? 3 : Math.min(3, entry.stagesCompleted.length);
    }
    return {
      ...axis,
      scorePct: Math.round((earnedStages / Math.max(1, maxStages)) * 100),
    };
  });
}

export function computeMasteryRank(masteredCount: number, totalLabs: number): {
  title: string;
  tierColor: string;
  nextMilestone: number;
} {
  const ratio = masteredCount / Math.max(1, totalLabs);
  if (ratio >= 0.95) {
    return { title: 'CUDA Systems Architect', tierColor: '#f2b134', nextMilestone: totalLabs };
  }
  if (ratio >= 0.7) {
    return { title: 'Roofline Strategist', tierColor: '#76b900', nextMilestone: totalLabs };
  }
  if (ratio >= 0.45) {
    return { title: 'SRAM & Tiling Engineer', tierColor: '#2fb59a', nextMilestone: Math.ceil(totalLabs * 0.7) };
  }
  if (ratio >= 0.2) {
    return { title: 'Warp Navigator', tierColor: '#4ea8de', nextMilestone: Math.ceil(totalLabs * 0.45) };
  }
  return { title: 'Silicon Explorer', tierColor: '#4ea8de', nextMilestone: Math.ceil(totalLabs * 0.2) };
}

export interface AdaptiveRecommendation {
  kind: 'ramp' | 'continue-lab' | 'strengthen-axis';
  targetId: string;
  headline: string;
  reason: string;
}

/**
 * Analyzes misconception telemetry + axis gaps to recommend the highest-leverage next action.
 */
export function getAdaptiveRecommendation(
  labsProgress: Record<string, LabProgressEntry>,
  rampsCompleted: RampId[],
  allLabIds: string[],
  lastVisitedLabId: string
): AdaptiveRecommendation {
  const allCodes = Object.values(labsProgress).flatMap(
    (e) => e.misconceptionsEncountered ?? []
  );

  // Check recurring misconception clusters -> suggest unvisited visual micro-ramp!
  const hasBitOrBankConfusion = allCodes.some((c) =>
    /bank|warp-diverged|non-warp-multiple|modulo/.test(c)
  );
  if (hasBitOrBankConfusion && !rampsCompleted.includes('ramp-bits')) {
    return {
      kind: 'ramp',
      targetId: 'ramp-bits',
      headline: '5-Min Visual Ramp: Binary & Warp Bitmasks',
      reason: 'Based on warp/bank index slips — see how powers of 2 turn % 32 into instant bitmasks.',
    };
  }

  const hasLatencyVsBwConfusion = allCodes.some((c) =>
    /pcie|single-warp-stall|tensor-wasted/.test(c)
  );
  if (hasLatencyVsBwConfusion && !rampsCompleted.includes('ramp-pipe')) {
    return {
      kind: 'ramp',
      targetId: 'ramp-pipe',
      headline: '5-Min Visual Ramp: Latency vs. Bandwidth Pipe',
      reason: 'Clarify why adding warps hides long pipe delay while coalescing widens pipe flow.',
    };
  }

  const hasByteAlignConfusion = allCodes.some((c) =>
    /strided|unaligned|float4-misaligned|aos/.test(c)
  );
  if (hasByteAlignConfusion && !rampsCompleted.includes('ramp-bytes')) {
    return {
      kind: 'ramp',
      targetId: 'ramp-bytes',
      headline: '5-Min Visual Ramp: Bytes & 128B Cache Lines',
      reason: 'Lock in byte alignment & 32-float cache-line packing visually.',
    };
  }

  // Otherwise recommend continuing current in-progress lab or next unmastered lab
  const currentEntry = labsProgress[lastVisitedLabId];
  const currentDone =
    currentEntry && (currentEntry.fastTracked || currentEntry.stagesCompleted.length >= 3);
  if (!currentDone && allLabIds.includes(lastVisitedLabId)) {
    return {
      kind: 'continue-lab',
      targetId: lastVisitedLabId,
      headline: `Resume ${lastVisitedLabId.toUpperCase()}`,
      reason: `${currentEntry?.stagesCompleted.length ?? 0}/3 progressive hardware stages solved.`,
    };
  }

  const nextUnmastered =
    allLabIds.find((id) => {
      const e = labsProgress[id];
      return !e || (!e.fastTracked && e.stagesCompleted.length < 3);
    }) ?? allLabIds[0];

  return {
    kind: 'strengthen-axis',
    targetId: nextUnmastered,
    headline: `Advance to ${nextUnmastered.toUpperCase()}`,
    reason: 'Next unlocked silicon bottleneck in your optimization climb.',
  };
}

// ==================== STATELESS SIGNED SCHOOL MASTERY RECEIPTS ====================
export interface MasteryReceiptPayload {
  v: 2;
  masteredLabs: number;
  totalLabs: number;
  stagesSolved: number;
  totalStages: number;
  rampsDone: number;
  bugsCaught: number;
  activeMinutes: number;
  gpusTested: number;
  issuedDate: string; // YYYY-MM-DD
  axisScores: number[]; // 8 integers 0..100
  sig: string; // Deterministic integrity signature
}

const RECEIPT_SALT = 'CUDA_LAB_OPEN_SILICON_V2_2026';

function fnv1aHex(input: string, seed = 0x811c9dc5): string {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, '0');
}

export function computeReceiptSignature(
  data: Omit<MasteryReceiptPayload, 'sig'>
): string {
  const canonical = [
    RECEIPT_SALT,
    data.v,
    data.masteredLabs,
    data.totalLabs,
    data.stagesSolved,
    data.totalStages,
    data.rampsDone,
    data.bugsCaught,
    data.activeMinutes,
    data.gpusTested,
    data.issuedDate,
    data.axisScores.join(','),
  ].join('|');
  const h1 = fnv1aHex(canonical, 0x811c9dc5);
  const h2 = fnv1aHex(canonical + '#' + h1, 0x9e3779b9);
  return `CLAB-${h1.slice(0, 4)}-${h2.slice(0, 4)}`;
}

export function createMasteryReceipt(params: {
  masteredLabs: number;
  totalLabs: number;
  stagesSolved: number;
  totalStages: number;
  rampsDone: number;
  bugsCaught: number;
  activeMinutes: number;
  gpusTested: number;
  axisScores: number[];
  issuedDate?: string;
}): MasteryReceiptPayload {
  const base: Omit<MasteryReceiptPayload, 'sig'> = {
    v: 2,
    masteredLabs: params.masteredLabs,
    totalLabs: params.totalLabs,
    stagesSolved: params.stagesSolved,
    totalStages: params.totalStages,
    rampsDone: params.rampsDone,
    bugsCaught: params.bugsCaught,
    activeMinutes: params.activeMinutes,
    gpusTested: params.gpusTested,
    issuedDate: params.issuedDate ?? new Date().toISOString().slice(0, 10),
    axisScores: params.axisScores,
  };
  return {
    ...base,
    sig: computeReceiptSignature(base),
  };
}

export function verifyMasteryReceipt(
  receipt: MasteryReceiptPayload
): { valid: boolean; expectedSig: string } {
  if (!receipt || receipt.v !== 2 || !Array.isArray(receipt.axisScores)) {
    return { valid: false, expectedSig: 'INVALID' };
  }
  const { sig, ...rest } = receipt;
  const expectedSig = computeReceiptSignature(rest);
  return {
    valid: sig === expectedSig,
    expectedSig,
  };
}

export function encodeReceiptToUrlToken(receipt: MasteryReceiptPayload): string {
  const json = JSON.stringify(receipt);
  const b64 = btoa(encodeURIComponent(json));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeReceiptFromUrlToken(token: string): MasteryReceiptPayload | null {
  try {
    const padded = token.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const full = padded + '='.repeat(padLen);
    const decoded = decodeURIComponent(atob(full));
    return JSON.parse(decoded) as MasteryReceiptPayload;
  } catch {
    return null;
  }
}
