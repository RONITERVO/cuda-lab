import type { RampId } from '../curriculum/types';
import { getLabById, getNextLabId, LABS } from '../curriculum/catalog';
import {
  COPILOT_CLIP_BY_ID,
  LAB_SCRIPT_BY_ID,
  MISCONCEPTION_TO_NODE,
} from './scripts';
import type {
  CopilotChoice,
  CopilotTriggerReason,
  ResolvedCopilotMoment,
} from './types';

export interface MindReaderContext {
  surface: 'home' | 'map' | 'lab' | 'verify';
  activeRamp: RampId | null;
  resumeLabId: string;
  labId?: string;
  stageIndex?: number;
  sandboxMode?: boolean;
  currentStageDone?: boolean;
  labMastered?: boolean;
  diagnosticCode?: string | null;
}

export function defaultNodeForContext(ctx: MindReaderContext): {
  nodeId: string;
  reason: CopilotTriggerReason;
} {
  if (ctx.activeRamp) {
    return { nodeId: `${ctx.activeRamp}.eli5`, reason: 'eli5' };
  }
  if (ctx.surface === 'map') {
    return { nodeId: 'map.overview', reason: 'welcome' };
  }
  if (ctx.surface === 'lab' && ctx.labId) {
    const st = ctx.stageIndex ?? 0;
    if (st === 0) return { nodeId: `${ctx.labId}.eli5`, reason: 'eli5' };
    if (st === 1) return { nodeId: `${ctx.labId}.s2.trap`, reason: 'stage-entry' };
    return { nodeId: `${ctx.labId}.s3.fix`, reason: 'stage-entry' };
  }
  return { nodeId: 'home.welcome', reason: 'welcome' };
}

export function nodeForMisconception(
  labId: string,
  code: string,
  stageIndex: number
): string {
  const mapped = MISCONCEPTION_TO_NODE[code];
  if (mapped && COPILOT_CLIP_BY_ID[mapped]) return mapped;
  if (stageIndex === 0) return `${labId}.s1.guide`;
  if (stageIndex === 1) return `${labId}.s2.trap`;
  return `${labId}.s3.fix`;
}

export function stageGuideNode(labId: string, stageIndex: number): string {
  if (stageIndex === 0) return `${labId}.s1.guide`;
  if (stageIndex === 1) return `${labId}.s2.trap`;
  return `${labId}.s3.fix`;
}

function cap3(choices: CopilotChoice[]): CopilotChoice[] {
  return choices.slice(0, 3);
}

/**
 * Resolves any pre-recorded node + live telemetry state into the exact spoken
 * transcript and at most 3 zero-typing reactive choices.
 */
export function resolveCopilotMoment(
  nodeId: string,
  reason: CopilotTriggerReason,
  ctx: MindReaderContext
): ResolvedCopilotMoment {
  const fallbackId = defaultNodeForContext(ctx).nodeId;
  const clip = COPILOT_CLIP_BY_ID[nodeId] ?? COPILOT_CLIP_BY_ID[fallbackId] ?? COPILOT_CLIP_BY_ID['home.welcome'];
  const resumeLab = getLabById(ctx.resumeLabId) ?? LABS[0];

  // 1. Active Prerequisite Refresher Drawer
  if (ctx.activeRamp) {
    const rampEli5 = `${ctx.activeRamp}.eli5`;
    const rampGuide = `${ctx.activeRamp}.guide`;
    const isEli5 = clip.id === rampEli5;
    const choices: CopilotChoice[] = isEli5
      ? [
          {
            label: 'Show me what to tap here',
            icon: 'guide',
            primary: true,
            action: { kind: 'node', nodeId: rampGuide },
          },
          {
            label: ctx.surface === 'lab' ? 'Got it — back to my lab' : `Start Lab ${resumeLab.number}`,
            icon: 'next',
            action:
              ctx.surface === 'lab'
                ? { kind: 'close-ramp' }
                : { kind: 'open-lab', labId: resumeLab.id },
          },
        ]
      : [
          {
            label: ctx.surface === 'lab' ? 'Got it — return to my lab' : `Try Lab ${resumeLab.number} now`,
            icon: 'next',
            primary: true,
            action:
              ctx.surface === 'lab'
                ? { kind: 'close-ramp' }
                : { kind: 'open-lab', labId: resumeLab.id },
          },
          {
            label: 'Replay the 5-year-old story',
            icon: 'idea',
            action: { kind: 'node', nodeId: rampEli5 },
          },
        ];

    return {
      nodeId: clip.id,
      title: clip.title,
      text: clip.text,
      reason,
      highlightToken: clip.highlightToken,
      choices: cap3(choices),
    };
  }

  // 2. Concept Map View
  if (ctx.surface === 'map') {
    const choices: CopilotChoice[] = [
      {
        label: `Open Lab ${resumeLab.number}: ${resumeLab.shortTitle}`,
        icon: 'next',
        primary: true,
        action: { kind: 'open-lab', labId: resumeLab.id },
      },
      {
        label: "What is a GPU, like I'm 5?",
        icon: 'idea',
        action: { kind: 'node', nodeId: 'home.what-is-gpu' },
      },
      {
        label: 'How do the 3-stage labs work?',
        icon: 'guide',
        action: { kind: 'node', nodeId: 'home.how-it-works' },
      },
    ];
    return {
      nodeId: clip.id,
      title: clip.title,
      text: clip.text,
      reason,
      choices: cap3(choices),
    };
  }

  // 3. Lab Workbench (all 36 labs)
  if (ctx.surface === 'lab' && ctx.labId) {
    const lab = getLabById(ctx.labId);
    const script = LAB_SCRIPT_BY_ID[ctx.labId];
    const stageIdx = ctx.stageIndex ?? 0;
    const stageDone = Boolean(ctx.currentStageDone) && !ctx.sandboxMode;
    const nextLabId = lab ? getNextLabId(lab.id) : null;
    const nextLab = nextLabId ? getLabById(nextLabId) : undefined;
    const recRamp = lab?.recommendedRamps[0];
    const guideId = stageGuideNode(ctx.labId, stageIdx);

    const advanceChoice: CopilotChoice = {
      label:
        stageIdx < 2
          ? `Stage ${stageIdx + 1} done — move to Stage ${stageIdx + 2}`
          : nextLab
            ? `Next lab: ${nextLab.shortTitle}`
            : 'View mastery receipt',
      icon: 'next',
      primary: true,
      action: { kind: 'advance-stage' },
    };

    if (script && lab) {
      let choices: CopilotChoice[] = [];

      if (clip.id === `${lab.id}.eli5`) {
        if (stageDone) {
          choices = [
            advanceChoice,
            {
              label: 'Connect story to the real chip',
              icon: 'bridge',
              highlightToken: script.bridgeToken,
              action: { kind: 'node', nodeId: `${lab.id}.bridge` },
            },
            {
              label: script.whyQuestion,
              icon: 'bug',
              highlightToken: script.s2Token,
              action: { kind: 'node', nodeId: `${lab.id}.s2.trap` },
            },
          ];
        } else {
          choices = [
            {
              label: 'Show me what to move right now',
              icon: 'guide',
              primary: true,
              highlightToken: stageIdx === 0 ? script.s1Token : stageIdx === 1 ? script.s2Token : script.s3Token,
              action: { kind: 'node', nodeId: guideId },
            },
            {
              label: script.whyQuestion,
              icon: 'bug',
              highlightToken: script.s2Token,
              action: { kind: 'node', nodeId: `${lab.id}.s2.trap` },
            },
            {
              label: 'Connect story to the real chip',
              icon: 'bridge',
              highlightToken: script.bridgeToken,
              action: { kind: 'node', nodeId: `${lab.id}.bridge` },
            },
          ];
        }
      } else if (clip.id === `${lab.id}.s1.guide`) {
        choices = [
          stageDone
            ? advanceChoice
            : {
                label: script.whyQuestion,
                icon: 'bug',
                highlightToken: script.s2Token,
                action: { kind: 'node', nodeId: `${lab.id}.s2.trap` },
              },
          {
            label: 'Connect to real silicon & code',
            icon: 'bridge',
            highlightToken: script.bridgeToken,
            action: { kind: 'node', nodeId: `${lab.id}.bridge` },
          },
          {
            label: 'Tell me the 5-year-old story',
            icon: 'idea',
            action: { kind: 'node', nodeId: `${lab.id}.eli5` },
          },
        ];
      } else if (clip.id === `${lab.id}.s2.trap`) {
        choices = [
          stageDone
            ? advanceChoice
            : {
                label: 'How do we fix this for good?',
                icon: 'guide',
                primary: true,
                highlightToken: script.s3Token,
                action: { kind: 'node', nodeId: `${lab.id}.s3.fix` },
              },
          recRamp
            ? {
                label: 'Open 5-min visual refresher',
                icon: 'ramp',
                action: { kind: 'open-ramp', rampId: recRamp },
              }
            : {
                label: 'Connect to real silicon & code',
                icon: 'bridge',
                highlightToken: script.bridgeToken,
                action: { kind: 'node', nodeId: `${lab.id}.bridge` },
              },
          {
            label: 'Remind me of the 5-year-old story',
            icon: 'idea',
            action: { kind: 'node', nodeId: `${lab.id}.eli5` },
          },
        ];
      } else if (clip.id === `${lab.id}.s3.fix`) {
        choices = [
          stageDone
            ? stageIdx < 2
              ? advanceChoice
              : {
                  label: 'Solved — hear the big takeaway',
                  icon: 'idea',
                  primary: true,
                  action: { kind: 'node', nodeId: `${lab.id}.aha` },
                }
            : {
                label: 'Why did the naive way break?',
                icon: 'bug',
                highlightToken: script.s2Token,
                action: { kind: 'node', nodeId: `${lab.id}.s2.trap` },
              },
          {
            label: 'Connect to CUDA & SASS code',
            icon: 'bridge',
            highlightToken: script.bridgeToken,
            action: { kind: 'node', nodeId: `${lab.id}.bridge` },
          },
          {
            label: 'Replay the 5-year-old story',
            icon: 'idea',
            action: { kind: 'node', nodeId: `${lab.id}.eli5` },
          },
        ];
      } else if (clip.id === `${lab.id}.bridge`) {
        choices = [
          stageDone
            ? stageIdx < 2
              ? advanceChoice
              : {
                  label: 'Hear the breakthrough takeaway',
                  icon: 'idea',
                  primary: true,
                  action: { kind: 'node', nodeId: `${lab.id}.aha` },
                }
            : {
                label: 'Walk me through this stage',
                icon: 'guide',
                primary: true,
                action: { kind: 'node', nodeId: guideId },
              },
          {
            label: 'What is GPU SASS assembly?',
            icon: 'code',
            action: { kind: 'set-code-mode', mode: 'sass', nodeId: 'global.sass' },
          },
          lab.showRoofline
            ? {
                label: 'Explain the Roofline chart',
                icon: 'idea',
                action: { kind: 'node', nodeId: 'global.roofline' },
              }
            : {
                label: 'Tell me the 5-year-old story',
                icon: 'idea',
                action: { kind: 'node', nodeId: `${lab.id}.eli5` },
              },
        ];
      } else if (clip.id === `${lab.id}.aha`) {
        choices = [
          advanceChoice,
          {
            label: 'Connect what I did to GPU code',
            icon: 'bridge',
            highlightToken: script.bridgeToken,
            action: { kind: 'node', nodeId: `${lab.id}.bridge` },
          },
          {
            label: ctx.sandboxMode ? 'Back to guided stages' : 'Play freely in Sandbox mode',
            icon: 'guide',
            action: { kind: 'toggle-sandbox' },
          },
        ];
      } else {
        // Global inspector clip (global.sass / global.roofline / global.multigpu) while inside a lab
        choices = [
          stageDone
            ? advanceChoice
            : {
                label: 'Guide me through this stage',
                icon: 'guide',
                primary: true,
                action: { kind: 'node', nodeId: guideId },
              },
          {
            label: "Tell me this lab's 5-year-old story",
            icon: 'idea',
            action: { kind: 'node', nodeId: `${lab.id}.eli5` },
          },
          {
            label: 'Connect story to this lab',
            icon: 'bridge',
            highlightToken: script.bridgeToken,
            action: { kind: 'node', nodeId: `${lab.id}.bridge` },
          },
        ];
      }

      return {
        nodeId: clip.id,
        title: clip.title,
        text: clip.text,
        reason,
        highlightToken: clip.highlightToken,
        choices: cap3(choices),
      };
    }
  }

  // 4. Home / Verify / Default Orientation
  let homeChoices: CopilotChoice[];
  if (clip.id === 'home.what-is-gpu') {
    homeChoices = [
      {
        label: `Start Lab ${resumeLab.number}: ${resumeLab.shortTitle}`,
        icon: 'next',
        primary: true,
        action: { kind: 'open-lab', labId: resumeLab.id },
      },
      {
        label: 'How do these 3-stage labs work?',
        icon: 'guide',
        action: { kind: 'node', nodeId: 'home.how-it-works' },
      },
      {
        label: 'Back to welcome',
        icon: 'idea',
        action: { kind: 'node', nodeId: 'home.welcome' },
      },
    ];
  } else if (clip.id === 'home.how-it-works') {
    homeChoices = [
      {
        label: `Jump into Lab ${resumeLab.number} together`,
        icon: 'next',
        primary: true,
        action: { kind: 'open-lab', labId: resumeLab.id },
      },
      {
        label: "What is a GPU, like I'm 5?",
        icon: 'idea',
        action: { kind: 'node', nodeId: 'home.what-is-gpu' },
      },
      {
        label: 'Back to welcome',
        icon: 'guide',
        action: { kind: 'node', nodeId: 'home.welcome' },
      },
    ];
  } else {
    homeChoices = [
      {
        label: "Explain what a GPU is (like I'm 5)",
        icon: 'idea',
        primary: true,
        action: { kind: 'node', nodeId: 'home.what-is-gpu' },
      },
      {
        label: 'How do these interactive labs work?',
        icon: 'guide',
        action: { kind: 'node', nodeId: 'home.how-it-works' },
      },
      {
        label: `Start Lab ${resumeLab.number}: ${resumeLab.shortTitle}`,
        icon: 'next',
        action: { kind: 'open-lab', labId: resumeLab.id },
      },
    ];
  }

  return {
    nodeId: clip.id,
    title: clip.title,
    text: clip.text,
    reason,
    choices: cap3(homeChoices),
  };
}
