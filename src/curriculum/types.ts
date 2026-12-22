import type { DepthLevel, RooflinePoint } from '../sim/types';
import type { ExtendedGpuProfile, GpuProfileId } from '../sim/gpuProfiles';

export type RampId =
  | 'ramp-bytes'
  | 'ramp-pointers'
  | 'ramp-matmul'
  | 'ramp-floats'
  | 'ramp-bits'
  | 'ramp-pipe';

export type LearnerProfile = 'beginner' | 'coder' | 'systems';

export type CodeViewMode = 'cuda' | 'sass';

export interface CodeLineToken {
  code: string;
  tokenKey?: string;
  note: string;
}

export interface LabStageSpec {
  id: number; // 0 = Discover, 1 = Break & Diagnose, 2 = Master & Sandbox
  label: 'Discover' | 'Break & Diagnose' | 'Master';
  objective: string; // Strictly 1-2 short actionable sentences!
  hint: string;
}

export interface LabMeta {
  id: string; // 'lab-01' .. 'lab-36'
  number: number; // 1 .. 36
  moduleId: string; // 'm1' .. 'm9'
  title: string;
  shortTitle: string;
  estimatedMinutes: number;
  instrumentName: string; // Unique physical visual instrument name
  showRoofline: boolean;
  supportsMultiGpu?: boolean;
  recommendedRamps: RampId[];
  stages: [LabStageSpec, LabStageSpec, LabStageSpec];
  depthNotes: Record<DepthLevel, string>;
  codeMirror: CodeLineToken[];
}

export interface ModuleMeta {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  accentColor: string;
  prerequisites: string[]; // moduleIds
  labIds: string[];
}

export interface RampMeta {
  id: RampId;
  title: string;
  shortTitle: string;
  subtitle: string;
  estimatedMinutes: number;
}

export interface LabRuntimeProps {
  lab: LabMeta;
  stageIndex: number; // 0, 1, 2
  depth: DepthLevel;
  sandboxMode: boolean;
  gpu: ExtendedGpuProfile;
  gpuId: GpuProfileId;
  onSelectGpu: (id: GpuProfileId) => void;
  highlightedToken: string | null;
  onHighlightToken: (token: string | null) => void;
  onStageComplete: (stageIndex: number) => void;
  onTriggerMisconception: (code: string, message: string, suggestedRamp?: RampId) => void;
  onClearDiagnostic: () => void;
  onUpdateRoofline?: (point: RooflinePoint) => void;
}
