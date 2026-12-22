import type { RampId } from '../curriculum/types';

export interface TimedCharCue {
  startMs: number;
  endMs: number;
  startChar: number;
  endChar: number;
}

export interface SyncVoiceTranscriptPayload {
  version: 1;
  externalId: string;
  text: string;
  durationMs: number;
  cues: TimedCharCue[];
}

export type CopilotTriggerReason =
  | 'welcome'
  | 'eli5'
  | 'stage-entry'
  | 'spotted-bug'
  | 'gentle-nudge'
  | 'solved-aha'
  | 'context-shift'
  | 'choice';

export type PetMood =
  | 'idle'
  | 'observing'
  | 'speaking'
  | 'spotted-bug'
  | 'gentle-nudge'
  | 'cheering';

export type CopilotAction =
  | { kind: 'node'; nodeId: string }
  | { kind: 'advance-stage' }
  | { kind: 'open-lab'; labId: string }
  | { kind: 'open-ramp'; rampId: RampId }
  | { kind: 'close-ramp' }
  | { kind: 'toggle-sandbox' }
  | { kind: 'set-code-mode'; mode: 'cuda' | 'sass'; nodeId?: string };

export interface CopilotChoice {
  label: string;
  icon?: 'idea' | 'guide' | 'bug' | 'bridge' | 'next' | 'ramp' | 'code';
  highlightToken?: string;
  primary?: boolean;
  action: CopilotAction;
}

export interface StandaloneCopilotClip {
  id: string;
  scene: string;
  title: string;
  text: string;
  direction: string;
  highlightToken?: string;
}

export interface RampCopilotScript {
  rampId: RampId;
  eli5: string;
  guide: string;
}

export interface LabCopilotScript {
  labId: string;
  eli5: string;
  whyQuestion: string;
  s1Guide: string;
  s1Token?: string;
  s2Trap: string;
  s2Token?: string;
  s3Fix: string;
  s3Token?: string;
  bridge: string;
  bridgeToken?: string;
  aha: string;
}

export interface ResolvedCopilotMoment {
  nodeId: string;
  title: string;
  text: string;
  reason: CopilotTriggerReason;
  highlightToken?: string;
  /** Strictly 1..3 zero-typing clickable choices. */
  choices: CopilotChoice[];
}
