import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { DepthLevel, RooflinePoint } from '../sim/types';
import { GPU_PROFILES, type ExtendedGpuProfile, type GpuProfileId } from '../sim/gpuProfiles';
import { mirrorStateToIndexedDb, recoverStateFromIndexedDb } from '../backend/storageEngine';
import type { CodeViewMode, LearnerProfile, RampId } from './types';

export interface LabProgressEntry {
  stagesCompleted: number[]; // subset of [0, 1, 2]
  misconceptionsEncountered: string[];
  fastTracked: boolean;
  timeSpentSec: number;
  lastStageIndex: number;
}

export interface PersistedCourseState {
  version: number;
  profile: LearnerProfile | null;
  depth: DepthLevel;
  codeViewMode: CodeViewMode;
  selectedGpuId: GpuProfileId;
  gpusExplored: GpuProfileId[];
  lastVisitedLabId: string;
  rampsCompleted: RampId[];
  labs: Record<string, LabProgressEntry>;
  rooflineHistory: RooflinePoint[];
}

const STORAGE_KEY = 'cuda-lab-progress-v1';

const DEFAULT_STATE: PersistedCourseState = {
  version: 2,
  profile: null,
  depth: 'intuition',
  codeViewMode: 'cuda',
  selectedGpuId: 'ref_ampere',
  gpusExplored: ['ref_ampere'],
  lastVisitedLabId: 'lab-01',
  rampsCompleted: [],
  labs: {},
  rooflineHistory: [],
};

function sanitizeLoadedState(parsed: Partial<PersistedCourseState>): PersistedCourseState {
  const gpuId: GpuProfileId =
    parsed.selectedGpuId && parsed.selectedGpuId in GPU_PROFILES
      ? parsed.selectedGpuId
      : 'ref_ampere';
  return {
    ...DEFAULT_STATE,
    ...parsed,
    version: 2,
    selectedGpuId: gpuId,
    codeViewMode: parsed.codeViewMode === 'sass' ? 'sass' : 'cuda',
    gpusExplored:
      Array.isArray(parsed.gpusExplored) && parsed.gpusExplored.length > 0
        ? parsed.gpusExplored
        : [gpuId],
    labs: parsed.labs ?? {},
    rampsCompleted: parsed.rampsCompleted ?? [],
    rooflineHistory: parsed.rooflineHistory ?? [],
  };
}

function loadInitialState(): PersistedCourseState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedCourseState>;
    return sanitizeLoadedState(parsed);
  } catch {
    return DEFAULT_STATE;
  }
}

interface CourseContextValue {
  state: PersistedCourseState;
  activeGpu: ExtendedGpuProfile;
  activeRamp: RampId | null;
  setActiveRamp: (ramp: RampId | null) => void;
  setDepth: (depth: DepthLevel) => void;
  setCodeViewMode: (mode: CodeViewMode) => void;
  setSelectedGpuId: (gpuId: GpuProfileId) => void;
  selectProfile: (profile: LearnerProfile) => void;
  setLastVisitedLab: (labId: string) => void;
  markStageComplete: (labId: string, stageIndex: number) => void;
  markFastTrack: (labId: string) => void;
  recordMisconception: (labId: string, code: string) => void;
  addLabSeconds: (labId: string, seconds: number) => void;
  markRampComplete: (ramp: RampId) => void;
  recordRooflinePoint: (point: RooflinePoint) => void;
  exportProgressJson: () => string;
  importProgressJson: (json: string) => boolean;
  resetProgress: () => void;
  getLabProgress: (labId: string) => LabProgressEntry;
  isLabMastered: (labId: string) => boolean;
}

const CourseContext = createContext<CourseContextValue | null>(null);

const EMPTY_ENTRY: LabProgressEntry = {
  stagesCompleted: [],
  misconceptionsEncountered: [],
  fastTracked: false,
  timeSpentSec: 0,
  lastStageIndex: 0,
};

export function CourseProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedCourseState>(loadInitialState);
  const [activeRamp, setActiveRamp] = useState<RampId | null>(null);

  // Automatic recovery from IndexedDB if localStorage was wiped on mobile
  useEffect(() => {
    const hasLocalProgress = Object.keys(state.labs).length > 0;
    if (!hasLocalProgress) {
      recoverStateFromIndexedDb<PersistedCourseState>().then((recovered) => {
        if (recovered && Object.keys(recovered.labs ?? {}).length > 0) {
          setState((curr) =>
            Object.keys(curr.labs).length === 0 ? sanitizeLoadedState(recovered) : curr
          );
        }
      });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Dual-write to localStorage (sync) + IndexedDB (resilient offline mirror)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
    void mirrorStateToIndexedDb(state);
  }, [state]);

  const setDepth = useCallback((depth: DepthLevel) => {
    setState((prev) => ({ ...prev, depth }));
  }, []);

  const setCodeViewMode = useCallback((codeViewMode: CodeViewMode) => {
    setState((prev) => ({ ...prev, codeViewMode }));
  }, []);

  const setSelectedGpuId = useCallback((selectedGpuId: GpuProfileId) => {
    setState((prev) => ({
      ...prev,
      selectedGpuId,
      gpusExplored: prev.gpusExplored.includes(selectedGpuId)
        ? prev.gpusExplored
        : [...prev.gpusExplored, selectedGpuId],
    }));
  }, []);

  const selectProfile = useCallback((profile: LearnerProfile) => {
    const defaultDepth: DepthLevel =
      profile === 'beginner'
        ? 'intuition'
        : profile === 'coder'
          ? 'mechanism'
          : 'silicon';
    const defaultCode: CodeViewMode = profile === 'systems' ? 'sass' : 'cuda';
    setState((prev) => ({ ...prev, profile, depth: defaultDepth, codeViewMode: defaultCode }));
  }, []);

  const setLastVisitedLab = useCallback((labId: string) => {
    setState((prev) =>
      prev.lastVisitedLabId === labId ? prev : { ...prev, lastVisitedLabId: labId }
    );
  }, []);

  const markStageComplete = useCallback((labId: string, stageIndex: number) => {
    setState((prev) => {
      const current = prev.labs[labId] ?? EMPTY_ENTRY;
      if (current.stagesCompleted.includes(stageIndex)) return prev;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try { navigator.vibrate?.(12); } catch { /* ignore */ }
      }
      return {
        ...prev,
        labs: {
          ...prev.labs,
          [labId]: {
            ...current,
            stagesCompleted: [...current.stagesCompleted, stageIndex].sort((a, b) => a - b),
            lastStageIndex: Math.max(current.lastStageIndex, stageIndex),
          },
        },
      };
    });
  }, []);

  const markFastTrack = useCallback((labId: string) => {
    setState((prev) => {
      const current = prev.labs[labId] ?? EMPTY_ENTRY;
      return {
        ...prev,
        labs: {
          ...prev.labs,
          [labId]: {
            ...current,
            stagesCompleted: [0, 1, 2],
            fastTracked: true,
            lastStageIndex: 2,
          },
        },
      };
    });
  }, []);

  const recordMisconception = useCallback((labId: string, code: string) => {
    setState((prev) => {
      const current = prev.labs[labId] ?? EMPTY_ENTRY;
      if (current.misconceptionsEncountered.includes(code)) return prev;
      return {
        ...prev,
        labs: {
          ...prev.labs,
          [labId]: {
            ...current,
            misconceptionsEncountered: [...current.misconceptionsEncountered, code],
          },
        },
      };
    });
  }, []);

  const addLabSeconds = useCallback((labId: string, seconds: number) => {
    setState((prev) => {
      const current = prev.labs[labId] ?? EMPTY_ENTRY;
      return {
        ...prev,
        labs: {
          ...prev.labs,
          [labId]: {
            ...current,
            timeSpentSec: current.timeSpentSec + seconds,
          },
        },
      };
    });
  }, []);

  const markRampComplete = useCallback((ramp: RampId) => {
    setState((prev) =>
      prev.rampsCompleted.includes(ramp)
        ? prev
        : { ...prev, rampsCompleted: [...prev.rampsCompleted, ramp] }
    );
  }, []);

  const recordRooflinePoint = useCallback((point: RooflinePoint) => {
    setState((prev) => {
      const existingIdx = prev.rooflineHistory.findIndex((p) => p.label === point.label);
      const next = [...prev.rooflineHistory];
      if (existingIdx >= 0) next[existingIdx] = point;
      else next.push(point);
      return { ...prev, rooflineHistory: next.slice(-14) };
    });
  }, []);

  const exportProgressJson = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const importProgressJson = useCallback((json: string): boolean => {
    try {
      const parsed = JSON.parse(json) as Partial<PersistedCourseState>;
      if (typeof parsed !== 'object' || !parsed || !parsed.labs) return false;
      setState(sanitizeLoadedState(parsed));
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetProgress = useCallback(() => {
    setState(DEFAULT_STATE);
    void mirrorStateToIndexedDb(DEFAULT_STATE);
  }, []);

  const getLabProgress = useCallback(
    (labId: string) => state.labs[labId] ?? EMPTY_ENTRY,
    [state.labs]
  );

  const isLabMastered = useCallback(
    (labId: string) => {
      const entry = state.labs[labId];
      if (!entry) return false;
      return entry.fastTracked || entry.stagesCompleted.length >= 3;
    },
    [state.labs]
  );

  const activeGpu = GPU_PROFILES[state.selectedGpuId] ?? GPU_PROFILES.ref_ampere;

  return (
    <CourseContext.Provider
      value={{
        state,
        activeGpu,
        activeRamp,
        setActiveRamp,
        setDepth,
        setCodeViewMode,
        setSelectedGpuId,
        selectProfile,
        setLastVisitedLab,
        markStageComplete,
        markFastTrack,
        recordMisconception,
        addLabSeconds,
        markRampComplete,
        recordRooflinePoint,
        exportProgressJson,
        importProgressJson,
        resetProgress,
        getLabProgress,
        isLabMastered,
      }}
    >
      {children}
    </CourseContext.Provider>
  );
}

export function useCourse() {
  const ctx = useContext(CourseContext);
  if (!ctx) throw new Error('useCourse must be used inside CourseProvider');
  return ctx;
}
