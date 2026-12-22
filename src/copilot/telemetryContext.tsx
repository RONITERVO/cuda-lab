import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { CodeViewMode, RampId } from '../curriculum/types';

export interface WorkbenchCallbacks {
  onAdvanceStage?: () => void;
  onOpenLab?: (labId: string) => void;
  onOpenRamp?: (rampId: RampId) => void;
  onCloseRamp?: () => void;
  onToggleSandbox?: () => void;
  onHighlightToken?: (token: string | null) => void;
  onSetCodeMode?: (mode: CodeViewMode) => void;
}

export interface CopilotTelemetryState {
  surface: 'home' | 'map' | 'lab' | 'verify';
  labId?: string;
  stageIndex: number;
  sandboxMode: boolean;
  currentStageDone: boolean;
  labMastered: boolean;
  diagnosticCode: string | null;
  diagnosticSeq: number;
  interactionLabel: string | null;
  interactionSeq: number;
}

interface CopilotTelemetryContextValue {
  telemetry: CopilotTelemetryState;
  updateTelemetry: (patch: Partial<CopilotTelemetryState>) => void;
  notifyObservation: (label: string) => void;
  registerCallbacks: (cbs: WorkbenchCallbacks) => void;
  getCallbacks: () => WorkbenchCallbacks;
}

const DEFAULT_TELEMETRY: CopilotTelemetryState = {
  surface: 'home',
  stageIndex: 0,
  sandboxMode: false,
  currentStageDone: false,
  labMastered: false,
  diagnosticCode: null,
  diagnosticSeq: 0,
  interactionLabel: null,
  interactionSeq: 0,
};

const CopilotTelemetryContext = createContext<CopilotTelemetryContextValue | null>(null);

export function CopilotTelemetryProvider({ children }: { children: React.ReactNode }) {
  const [telemetry, setTelemetry] = useState<CopilotTelemetryState>(DEFAULT_TELEMETRY);
  const callbacksRef = useRef<WorkbenchCallbacks>({});

  const updateTelemetry = useCallback((patch: Partial<CopilotTelemetryState>) => {
    setTelemetry((prev) => {
      const nextDiagChanged =
        patch.diagnosticCode !== undefined &&
        patch.diagnosticCode !== null &&
        patch.diagnosticCode !== prev.diagnosticCode;
      return {
        ...prev,
        ...patch,
        diagnosticSeq: nextDiagChanged ? prev.diagnosticSeq + 1 : prev.diagnosticSeq,
      };
    });
  }, []);

  const notifyObservation = useCallback((label: string) => {
    setTelemetry((prev) => ({
      ...prev,
      interactionLabel: label,
      interactionSeq: prev.interactionSeq + 1,
    }));
  }, []);

  const registerCallbacks = useCallback((cbs: WorkbenchCallbacks) => {
    callbacksRef.current = { ...callbacksRef.current, ...cbs };
  }, []);

  const getCallbacks = useCallback(() => callbacksRef.current, []);

  const value = useMemo(
    () => ({
      telemetry,
      updateTelemetry,
      notifyObservation,
      registerCallbacks,
      getCallbacks,
    }),
    [telemetry, updateTelemetry, notifyObservation, registerCallbacks, getCallbacks]
  );

  return (
    <CopilotTelemetryContext.Provider value={value}>
      {children}
    </CopilotTelemetryContext.Provider>
  );
}

export function useCopilotTelemetry() {
  const ctx = useContext(CopilotTelemetryContext);
  if (!ctx) throw new Error('useCopilotTelemetry must be used inside CopilotTelemetryProvider');
  return ctx;
}
