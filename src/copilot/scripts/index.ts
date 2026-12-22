import type { LabCopilotScript, RampCopilotScript, StandaloneCopilotClip } from '../types';
import { GLOBAL_CLIPS, RAMP_SCRIPTS, TEACHER_DIRECTION, TEACHER_VOICE } from './globalAndRamps';
import { LABS_M1_TO_M3 } from './labsM1toM3';
import { LABS_M4_TO_M6 } from './labsM4toM6';
import { LABS_M7_TO_M9 } from './labsM7toM9';

export { TEACHER_VOICE, TEACHER_DIRECTION, GLOBAL_CLIPS, RAMP_SCRIPTS };

export const ALL_LAB_SCRIPTS: LabCopilotScript[] = [
  ...LABS_M1_TO_M3,
  ...LABS_M4_TO_M6,
  ...LABS_M7_TO_M9,
];

export const LAB_SCRIPT_BY_ID: Record<string, LabCopilotScript> = Object.fromEntries(
  ALL_LAB_SCRIPTS.map((s) => [s.labId, s])
);

export const RAMP_SCRIPT_BY_ID: Record<string, RampCopilotScript> = Object.fromEntries(
  RAMP_SCRIPTS.map((r) => [r.rampId, r])
);

/**
 * Expands every structured script (global, 6 refreshers, and 36 labs x 6 nodes)
 * into flat, deterministically addressable SyncVoice clips (234 total).
 */
export function buildAllCopilotClips(): StandaloneCopilotClip[] {
  const clips: StandaloneCopilotClip[] = [...GLOBAL_CLIPS];

  // Add Concept Map overview clip so visiting the Curriculum Map also gets bespoke spoken guidance
  clips.push({
    id: 'map.overview',
    scene: 'map',
    title: 'How the 9 Modules Connect',
    direction: TEACHER_DIRECTION,
    text: 'Here is the whole road ahead. Modules 1 through 5 teach how threads march and share fast memory, then Module 6 climbs matrix multiply while Module 7 unlocks streams and shuffles, all meeting in Tensor Cores and modern AI clusters at the bottom. Tap any lab chip to jump straight in.',
  });

  for (const r of RAMP_SCRIPTS) {
    clips.push(
      {
        id: `${r.rampId}.eli5`,
        scene: r.rampId,
        title: 'Explain Like I Am 5',
        direction: TEACHER_DIRECTION,
        text: r.eli5,
      },
      {
        id: `${r.rampId}.guide`,
        scene: r.rampId,
        title: 'Hands-On Walkthrough',
        direction: TEACHER_DIRECTION,
        text: r.guide,
      }
    );
  }

  for (const lab of ALL_LAB_SCRIPTS) {
    clips.push(
      {
        id: `${lab.labId}.eli5`,
        scene: lab.labId,
        title: '5-Year-Old Story',
        direction: TEACHER_DIRECTION,
        text: lab.eli5,
      },
      {
        id: `${lab.labId}.s1.guide`,
        scene: lab.labId,
        title: 'Stage 1 Walkthrough',
        direction: TEACHER_DIRECTION,
        text: lab.s1Guide,
        highlightToken: lab.s1Token,
      },
      {
        id: `${lab.labId}.s2.trap`,
        scene: lab.labId,
        title: 'What Just Broke & Why',
        direction: TEACHER_DIRECTION,
        text: lab.s2Trap,
        highlightToken: lab.s2Token,
      },
      {
        id: `${lab.labId}.s3.fix`,
        scene: lab.labId,
        title: 'Mastering the Fix',
        direction: TEACHER_DIRECTION,
        text: lab.s3Fix,
        highlightToken: lab.s3Token,
      },
      {
        id: `${lab.labId}.bridge`,
        scene: lab.labId,
        title: 'From Story to Real Silicon',
        direction: TEACHER_DIRECTION,
        text: lab.bridge,
        highlightToken: lab.bridgeToken,
      },
      {
        id: `${lab.labId}.aha`,
        scene: lab.labId,
        title: 'Breakthrough Takeaway',
        direction: TEACHER_DIRECTION,
        text: lab.aha,
      }
    );
  }

  return clips.sort((a, b) => a.id.localeCompare(b.id));
}

export const ALL_COPILOT_CLIPS: StandaloneCopilotClip[] = buildAllCopilotClips();

export const COPILOT_CLIP_BY_ID: Record<string, StandaloneCopilotClip> = Object.fromEntries(
  ALL_COPILOT_CLIPS.map((c) => [c.id, c])
);

/**
 * Explicit mapping from all 64 hardware misconception diagnostic codes
 * across the 36 labs to their exact bespoke rescue voice clip.
 */
export const MISCONCEPTION_TO_NODE: Record<string, string> = {
  // M1
  'launch-overhead': 'lab-01.s1.guide',
  'keep-n-large': 'lab-01.s2.trap',
  'amdahl-serial': 'lab-01.s3.fix',
  'pcie-bound': 'lab-02.s1.guide',
  'avoid-d2h': 'lab-02.s3.fix',
  'hbm-starvation': 'lab-03.s2.trap',
  'stage-to-sram': 'lab-03.s3.fix',
  'single-warp-stall': 'lab-04.s1.guide',
  'not-enough-warps': 'lab-04.s2.trap',
  'too-many-warps': 'lab-04.s3.fix',
  // M2
  'short-grid': 'lab-05.s1.guide',
  'oob-crash': 'lab-05.s2.trap',
  'master-oob': 'lab-05.s3.fix',
  'master-short': 'lab-05.s3.fix',
  'non-warp-multiple': 'lab-06.s2.trap',
  'align-to-32': 'lab-06.s3.fix',
  'edge-overhang': 'lab-06.s3.fix',
  'single-shot-missed': 'lab-07.s2.trap',
  'missing-malloc': 'lab-08.s2.trap',
  'h2d-after-launch': 'lab-08.s2.trap',
  'd2h-before-launch': 'lab-08.s2.trap',
  'incomplete-pipeline': 'lab-08.s3.fix',
  // M3
  'warp-diverged': 'lab-09.s1.guide',
  'single-outlier-penalty': 'lab-09.s2.trap',
  'still-diverged': 'lab-09.s3.fix',
  'scrambled-warps': 'lab-10.s1.guide',
  'single-contamination': 'lab-10.s2.trap',
  'cross-block-race': 'lab-11.s1.guide',
  'sm-scaling-bug': 'lab-11.s2.trap',
  'remove-dep': 'lab-11.s3.fix',
  // M4
  'find-cell-2-3': 'lab-12.s3.fix',
  'strided-bus': 'lab-13.s1.guide',
  'unaligned-split': 'lab-13.s2.trap',
  'perfect-coalesce': 'lab-13.s3.fix',
  'transpose-tie': 'lab-14.s1.guide',
  'enable-shared-preview': 'lab-14.s3.fix',
  'aos-stride-waste': 'lab-15.s1.guide',
  'aos-8-field-crash': 'lab-15.s2.trap',
  // M5
  'raw-caught': 'lab-16.s1.guide',
  'war-caught': 'lab-16.s2.trap',
  'need-both-barriers': 'lab-16.s3.fix',
  'deadlock-triggered': 'lab-17.s1.guide',
  'masked-deadlock': 'lab-17.s2.trap',
  'still-deadlocked': 'lab-17.s3.fix',
  'bank-32-way': 'lab-18.s1.guide',
  'unpadded-col-read': 'lab-18.s3.fix',
  'transpose-missing-sync': 'lab-19.s2.trap',
  'transpose-32-bank-conflict': 'lab-19.s2.trap',
  'add-pad-transpose': 'lab-19.s3.fix',
  // M6
  'tensor-wasted-on-membound': 'lab-20.s2.trap',
  'below-tensor-ridge': 'lab-20.s3.fix',
  'redundant-hbm-reads': 'lab-21.s2.trap',
  'matmul-strided-b': 'lab-22.s1.guide',
  'shared-limit-exceeded': 'lab-23.s2.trap',
  'tile-too-big': 'lab-23.s3.fix',
  'register-spill-alarm': 'lab-24.s2.trap',
  'fix-spill': 'lab-24.s3.fix',
  'float4-misaligned': 'lab-25.s2.trap',
  'fix-align-16': 'lab-25.s3.fix',
  // M7
  'occ-spill': 'lab-26.s3.fix',
  'modulo-reduction': 'lab-27.s1.guide',
  'hot-bin-jam': 'lab-28.s1.guide',
  'pageable-serializes': 'lab-29.s1.guide',
  'enable-pinned': 'lab-29.s2.trap',
  'need-pinned-master': 'lab-29.s3.fix',
  // M8
  'fp16-acc-overflow': 'lab-30.s2.trap',
  'fix-tc-overflow': 'lab-30.s3.fix',
  'single-buffer-bubbles': 'lab-31.s1.guide',
  // M9
  'attn-n2-explosion': 'lab-33.s1.guide',
  'oom-on-standard-attn': 'lab-33.s3.fix',
  'unfused-dequant-trap': 'lab-34.s2.trap',
  'laptop-7b-oom': 'lab-34.s3.fix',
  'single-stage-ring-starve': 'lab-35.s2.trap',
  'ps-gpu0-bottleneck': 'lab-36.s1.guide',
};
