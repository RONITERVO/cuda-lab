import { describe, expect, it } from 'vitest';
import { LABS, RAMPS } from '../../curriculum/catalog';
import {
  ALL_COPILOT_CLIPS,
  COPILOT_CLIP_BY_ID,
  LAB_SCRIPT_BY_ID,
  MISCONCEPTION_TO_NODE,
  RAMP_SCRIPT_BY_ID,
} from '../scripts';
import {
  defaultNodeForContext,
  nodeForMisconception,
  resolveCopilotMoment,
} from '../mindReader';
import { buildFallbackCues } from '../audioSync';

describe('ELI5 Voice Copilot Script Coverage & Spoken Quality', () => {
  it('provides complete 6-node pedagogical coverage for all 36 labs and 2-node coverage for all 6 refreshers', () => {
    expect(ALL_COPILOT_CLIPS.length).toBe(235);

    for (const lab of LABS) {
      expect(LAB_SCRIPT_BY_ID[lab.id]).toBeDefined();
      for (const suffix of ['eli5', 's1.guide', 's2.trap', 's3.fix', 'bridge', 'aha']) {
        const clip = COPILOT_CLIP_BY_ID[`${lab.id}.${suffix}`];
        expect(clip, `Missing clip ${lab.id}.${suffix}`).toBeDefined();
        expect(clip.text.split(/\s+/).length).toBeGreaterThanOrEqual(15);
        // Ensure zero raw C++ triple-chevrons or hex masks that sound robotic in TTS
        expect(clip.text).not.toContain('<<<');
        expect(clip.text).not.toContain('0xFF');
      }
    }

    for (const ramp of RAMPS) {
      expect(RAMP_SCRIPT_BY_ID[ramp.id]).toBeDefined();
      expect(COPILOT_CLIP_BY_ID[`${ramp.id}.eli5`]).toBeDefined();
      expect(COPILOT_CLIP_BY_ID[`${ramp.id}.guide`]).toBeDefined();
    }
  });

  it('maps all 64 hardware misconception triggers to valid pre-scripted rescue clips', () => {
    const codes = Object.keys(MISCONCEPTION_TO_NODE);
    expect(codes.length).toBeGreaterThanOrEqual(64);
    for (const code of codes) {
      const targetId = MISCONCEPTION_TO_NODE[code];
      expect(COPILOT_CLIP_BY_ID[targetId], `Invalid node for misconception ${code}`).toBeDefined();
    }
    expect(nodeForMisconception('lab-13', 'unaligned-split', 1)).toBe('lab-13.s2.trap');
    expect(nodeForMisconception('lab-16', 'raw-caught', 0)).toBe('lab-16.s1.guide');
  });

  it('enforces 1..3 zero-typing choices across every surface, lab, stage, and solved state', () => {
    // Home & Map
    for (const surface of ['home', 'map'] as const) {
      const def = defaultNodeForContext({ surface, activeRamp: null, resumeLabId: 'lab-01' });
      const moment = resolveCopilotMoment(def.nodeId, def.reason, {
        surface,
        activeRamp: null,
        resumeLabId: 'lab-01',
      });
      expect(moment.choices.length).toBeGreaterThanOrEqual(1);
      expect(moment.choices.length).toBeLessThanOrEqual(3);
    }

    // All 6 Refreshers
    for (const ramp of RAMPS) {
      for (const suffix of ['eli5', 'guide']) {
        const moment = resolveCopilotMoment(`${ramp.id}.${suffix}`, 'eli5', {
          surface: 'lab',
          activeRamp: ramp.id,
          resumeLabId: 'lab-01',
          labId: 'lab-13',
          stageIndex: 0,
        });
        expect(moment.choices.length).toBeGreaterThanOrEqual(1);
        expect(moment.choices.length).toBeLessThanOrEqual(3);
      }
    }

    // All 36 Labs x 3 Stages x (unsolved / solved) x all 6 nodes
    for (const lab of LABS) {
      for (const stageIndex of [0, 1, 2]) {
        for (const currentStageDone of [false, true]) {
          for (const suffix of ['eli5', 's1.guide', 's2.trap', 's3.fix', 'bridge', 'aha']) {
            const moment = resolveCopilotMoment(`${lab.id}.${suffix}`, 'eli5', {
              surface: 'lab',
              activeRamp: null,
              resumeLabId: lab.id,
              labId: lab.id,
              stageIndex,
              currentStageDone,
              labMastered: stageIndex === 2 && currentStageDone,
            });
            expect(moment.choices.length).toBeGreaterThanOrEqual(1);
            expect(moment.choices.length).toBeLessThanOrEqual(3);
            for (const c of moment.choices) {
              expect(c.label.length).toBeGreaterThan(3);
            }
          }
        }
      }
    }
  });

  it('builds contiguous character-accurate fallback transcript cues covering 100% of text', () => {
    const sample = COPILOT_CLIP_BY_ID['lab-01.eli5'].text;
    const cues = buildFallbackCues(sample, 10000);
    expect(cues.length).toBeGreaterThan(15);
    expect(cues[0].startChar).toBe(0);
    expect(cues[cues.length - 1].endChar).toBe(sample.length);
    const reconstructed = cues.map((c) => sample.slice(c.startChar, c.endChar)).join('');
    expect(reconstructed).toBe(sample);
  });
});
