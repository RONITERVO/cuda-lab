import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Code2,
  Cpu,
  FlaskConical,
  Lightbulb,
  X,
  Zap,
} from 'lucide-react';
import { getLabById, getModuleById, getNextLabId, getPrevLabId, LABS, RAMPS } from '../curriculum/catalog';
import { useCourse } from '../curriculum/state';
import type { RampId } from '../curriculum/types';
import { GPU_PROFILE_LIST } from '../sim/gpuProfiles';
import type { DepthLevel, RooflinePoint } from '../sim/types';
import { LAB_REGISTRY } from '../labs';
import { AppHeader } from './AppHeader';
import { CodeMirrorPanel } from './CodeMirrorPanel';
import { RooflineHud } from './RooflineHud';
import { InlineCodeText } from './InlineCodeText';
import { useCopilotTelemetry } from '../copilot/telemetryContext';

interface LabWorkbenchProps {
  labId: string;
  onGoHome: () => void;
  onOpenLab: (id: string) => void;
  onOpenReport: () => void;
}

interface ActiveDiagnostic {
  code: string;
  message: string;
  suggestedRamp?: RampId;
}

const DEPTH_LABELS: { id: DepthLevel; label: string; desc: string }[] = [
  { id: 'intuition', label: 'Intuition', desc: 'Plain-language mental model' },
  { id: 'mechanism', label: 'Mechanism', desc: 'Hardware counters and CUDA detail' },
  { id: 'silicon', label: 'Silicon', desc: 'Byte-level math and SASS' },
];

const STAGE_KICKERS = ['Stage 1', 'Stage 2', 'Stage 3'];

export function LabWorkbench({
  labId,
  onGoHome,
  onOpenLab,
  onOpenReport,
}: LabWorkbenchProps) {
  const lab = getLabById(labId);
  const mod = lab ? getModuleById(lab.moduleId) : undefined;
  const {
    state,
    activeGpu,
    setDepth,
    setSelectedGpuId,
    setActiveRamp,
    setLastVisitedLab,
    markStageComplete,
    markFastTrack,
    recordMisconception,
    addLabSeconds,
    recordRooflinePoint,
    getLabProgress,
    isLabMastered,
  } = useCourse();

  const [stageIndex, setStageIndex] = useState(0);
  const [sandboxMode, setSandboxMode] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [highlightedToken, setHighlightedToken] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<ActiveDiagnostic | null>(null);
  const [liveRoofline, setLiveRoofline] = useState<RooflinePoint | null>(null);
  const [mobileSheet, setMobileSheet] = useState<'code' | 'roofline' | null>(null);
  const [hadStage0Mistake, setHadStage0Mistake] = useState(false);
  const { updateTelemetry, registerCallbacks } = useCopilotTelemetry();

  // Sync lab visit + reset per-lab local UI state on lab change
  useEffect(() => {
    if (!lab) return;
    setLastVisitedLab(lab.id);
    const prog = getLabProgress(lab.id);
    const firstIncomplete = [0, 1, 2].find((s) => !prog.stagesCompleted.includes(s)) ?? 0;
    setStageIndex(firstIncomplete);
    setSandboxMode(false);
    setShowHint(false);
    setHighlightedToken(null);
    setDiagnostic(null);
    setLiveRoofline(null);
    setMobileSheet(null);
    setHadStage0Mistake(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [lab?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track active study seconds (every 10s while open)
  useEffect(() => {
    if (!lab) return;
    const timer = window.setInterval(() => {
      addLabSeconds(lab.id, 10);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [lab, addLabSeconds]);

  // Close the mobile sheet with Escape
  useEffect(() => {
    if (!mobileSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSheet(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileSheet]);

  const handleStageComplete = useCallback(
    (completedStage: number) => {
      if (!lab) return;
      markStageComplete(lab.id, completedStage);
    },
    [lab, markStageComplete]
  );

  const handleTriggerMisconception = useCallback(
    (code: string, message: string, suggestedRamp?: RampId) => {
      if (!lab) return;
      recordMisconception(lab.id, code);
      if (stageIndex === 0) setHadStage0Mistake(true);
      setDiagnostic({ code, message, suggestedRamp });
    },
    [lab, recordMisconception, stageIndex]
  );

  const handleClearDiagnostic = useCallback(() => {
    setDiagnostic(null);
  }, []);

  const handleUpdateRoofline = useCallback(
    (pt: RooflinePoint) => {
      setLiveRoofline(pt);
      recordRooflinePoint(pt);
    },
    [recordRooflinePoint]
  );

  const progress = lab ? getLabProgress(lab.id) : null;
  const currentStageDone = progress ? progress.stagesCompleted.includes(stageIndex) : false;
  const labMastered = lab ? isLabMastered(lab.id) : false;
  const nextLabId = lab ? getNextLabId(lab.id) : null;
  const prevLabId = lab ? getPrevLabId(lab.id) : null;

  const advanceNext = useCallback(() => {
    setDiagnostic(null);
    setShowHint(false);
    if (stageIndex < 2) {
      setStageIndex(stageIndex + 1);
    } else if (nextLabId) {
      onOpenLab(nextLabId);
    } else {
      onOpenReport();
    }
  }, [stageIndex, nextLabId, onOpenLab, onOpenReport]);

  // Stream live lab telemetry + workbench actions to the overscreen Silicon Pet Copilot
  useEffect(() => {
    if (!lab) return;
    updateTelemetry({
      surface: 'lab',
      labId: lab.id,
      stageIndex,
      sandboxMode,
      currentStageDone,
      labMastered,
      diagnosticCode: diagnostic?.code ?? null,
    });
  }, [lab, stageIndex, sandboxMode, currentStageDone, labMastered, diagnostic?.code, updateTelemetry]);

  useEffect(() => {
    registerCallbacks({
      onAdvanceStage: advanceNext,
      onOpenLab,
      onOpenRamp: (rampId) => setActiveRamp(rampId),
      onToggleSandbox: () => {
        setSandboxMode((v) => !v);
        setDiagnostic(null);
      },
      onHighlightToken: setHighlightedToken,
    });
  }, [advanceNext, onOpenLab, registerCallbacks, setActiveRamp]);

  if (!lab || !mod || !progress) {
    return (
      <>
        <AppHeader onBrandClick={onGoHome} />
        <div style={{ padding: 48, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
          <p className="text-secondary" style={{ margin: 0 }}>This lab doesn&rsquo;t exist.</p>
          <button type="button" className="btn-primary" onClick={onGoHome}>
            Back to course
          </button>
        </div>
      </>
    );
  }

  const LabComponent = LAB_REGISTRY[lab.id];
  const currentStage = lab.stages[stageIndex];
  const nextLab = nextLabId ? getLabById(nextLabId) : undefined;
  const showGpuBar = Boolean(lab.supportsMultiGpu || sandboxMode);
  const depthMeta = DEPTH_LABELS.find((d) => d.id === state.depth) ?? DEPTH_LABELS[0];

  const showFastTrack =
    stageIndex === 0 &&
    currentStageDone &&
    !hadStage0Mistake &&
    !labMastered;

  const goToStage = (idx: number) => {
    setSandboxMode(false);
    setStageIndex(idx);
    setDiagnostic(null);
    setShowHint(false);
  };

  const nextLabel =
    stageIndex < 2
      ? `Continue to ${lab.stages[stageIndex + 1].label}`
      : nextLab
        ? `Next lab: ${nextLab.shortTitle}`
        : 'View progress report';

  const recommendedRamp = lab.recommendedRamps[0] ?? 'ramp-bytes';

  return (
    <>
      <AppHeader
        onBrandClick={onGoHome}
        compactBrand
        actions={
          <>
            <button
              type="button"
              className="icon-btn ghost hide-narrow"
              onClick={onGoHome}
            >
              <BookOpen size={16} />
              <span>Course outline</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenReport}
              aria-label="Progress report"
              title="Progress report"
            >
              <BarChart3 size={16} />
            </button>
          </>
        }
      >
        <div className="crumb">
          <span className="crumb-kicker">
            Module {mod.number} · {mod.title}
          </span>
          <span className="crumb-title">
            Lab {lab.number} <span className="text-muted" style={{ fontWeight: 400 }}>/ {LABS.length}</span> · {lab.title}
          </span>
        </div>
      </AppHeader>

      <main className="workbench-layout">
        <div className="workbench-main">
          {/* Stage stepper + sandbox */}
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
            <nav className="stepper" style={{ flex: 1 }} aria-label="Lab stages">
              {lab.stages.map((st, idx) => {
                const done = progress.stagesCompleted.includes(idx);
                const curr = !sandboxMode && stageIndex === idx;
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={`step ${curr ? 'current' : ''} ${done ? 'done' : ''}`}
                    aria-current={curr ? 'step' : undefined}
                    onClick={() => goToStage(idx)}
                  >
                    <span className="step-index">
                      {done ? <CheckCircle2 size={14} strokeWidth={2.5} /> : idx + 1}
                    </span>
                    <span className="step-text">
                      <span className="step-kicker">{STAGE_KICKERS[idx]}</span>
                      <span className="step-label">
                        {st.label === 'Break & Diagnose' ? (
                          <>
                            <span className="hide-narrow">Break &amp; Diagnose</span>
                            <span className="show-narrow">Diagnose</span>
                          </>
                        ) : (
                          st.label
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              className={`icon-btn ${sandboxMode ? 'active' : ''}`}
              style={{ minHeight: 'auto', padding: '0 14px' }}
              aria-pressed={sandboxMode}
              onClick={() => {
                setSandboxMode((v) => !v);
                setDiagnostic(null);
              }}
              title="Free exploration: no objectives, all controls unlocked"
            >
              <FlaskConical size={15} />
              <span className="hide-narrow">Sandbox</span>
            </button>
          </div>

          {/* Task card */}
          <section className={`task-card ${currentStageDone && !sandboxMode ? 'solved' : ''}`} aria-label="Current task">
            <div className="task-main">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <span className="step-kicker" style={{ color: currentStageDone && !sandboxMode ? 'var(--brand)' : undefined }}>
                  {sandboxMode
                    ? 'Sandbox · Free exploration'
                    : currentStageDone
                      ? `${currentStage.label} · Complete`
                      : `${STAGE_KICKERS[stageIndex]} · ${currentStage.label}`}
                </span>
                {!sandboxMode && (
                  <button
                    type="button"
                    className={`btn-link ${showHint ? 'brand' : ''}`}
                    onClick={() => setShowHint((h) => !h)}
                    aria-expanded={showHint}
                    aria-label="Toggle hint"
                  >
                    <Lightbulb size={14} />
                    {showHint ? 'Hide hint' : 'Hint'}
                  </button>
                )}
              </div>
              <div className="task-objective">
                {sandboxMode ? (
                  <span>
                    Change any parameter or GPU profile and observe how <em>{lab.instrumentName}</em> responds. Objectives are paused.
                  </span>
                ) : (
                  <InlineCodeText text={currentStage.objective} />
                )}
              </div>
            </div>

            {showHint && !sandboxMode && (
              <div className="hint-box">
                <Lightbulb size={14} />
                <span><InlineCodeText text={currentStage.hint} /></span>
              </div>
            )}

            <div className="task-foot" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="depth-label">Explanation depth</span>
                <div className="seg-group" role="group" aria-label="Explanation depth">
                  {DEPTH_LABELS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`seg-btn ${state.depth === d.id ? 'active' : ''}`}
                      style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                      aria-pressed={state.depth === d.id}
                      onClick={() => setDepth(d.id)}
                      title={d.desc}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
              <div
                style={{
                  color: 'var(--text-secondary)',
                  fontFamily: state.depth === 'silicon' ? 'var(--font-mono)' : undefined,
                  fontSize: state.depth === 'silicon' ? 12.5 : 13.5,
                }}
                aria-label={depthMeta.label}
              >
                <InlineCodeText text={lab.depthNotes[state.depth]} />
              </div>
            </div>
          </section>

          {/* Target GPU selector */}
          {showGpuBar && (
            <div className="gpu-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, minWidth: 0 }}>
                <Cpu size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <span style={{ fontWeight: 600 }}>Target GPU</span>
                <span className="mono text-muted" style={{ fontSize: 12 }}>
                  {activeGpu.peakBandwidthGBs.toLocaleString()} GB/s · {(activeGpu.peakTensorFp16Gflops / 1000).toFixed(0)} TFLOP/s FP16
                </span>
              </div>
              <div className="seg-group" role="group" aria-label="Target GPU profile">
                {GPU_PROFILE_LIST.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`seg-btn ${state.selectedGpuId === g.id ? 'active' : ''}`}
                    style={{ minHeight: 28, padding: '3px 9px', fontSize: 12 }}
                    aria-pressed={state.selectedGpuId === g.id}
                    onClick={() => setSelectedGpuId(g.id)}
                    title={g.name}
                  >
                    {g.shortName}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Lab instrument */}
          {LabComponent ? (
            <LabComponent
              lab={lab}
              stageIndex={stageIndex}
              depth={state.depth}
              sandboxMode={sandboxMode}
              gpu={activeGpu}
              gpuId={state.selectedGpuId}
              onSelectGpu={setSelectedGpuId}
              highlightedToken={highlightedToken}
              onHighlightToken={setHighlightedToken}
              onStageComplete={handleStageComplete}
              onTriggerMisconception={handleTriggerMisconception}
              onClearDiagnostic={handleClearDiagnostic}
              onUpdateRoofline={handleUpdateRoofline}
            />
          ) : (
            <div className="diag-banner err">This lab&rsquo;s instrument failed to load ({lab.id}).</div>
          )}

          {/* Diagnostic feedback */}
          {diagnostic && (
            <div className="diag-banner err" role="status">
              <AlertTriangle size={17} style={{ marginTop: 2 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 0 }}>
                <span><InlineCodeText text={diagnostic.message} /></span>
                {diagnostic.suggestedRamp && (
                  <button
                    type="button"
                    className="btn-link brand"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => setActiveRamp(diagnostic.suggestedRamp!)}
                  >
                    <BookOpen size={14} />
                    Open refresher: {RAMPS.find((r) => r.id === diagnostic.suggestedRamp)?.title}
                    <ArrowRight size={13} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Stage complete */}
          {!sandboxMode && currentStageDone && (
            <div className="solved-bar solved-celebrate" role="status">
              <div className="solved-text">
                <CheckCircle2 size={18} />
                <span>
                  {stageIndex < 2 ? `Stage ${stageIndex + 1} complete` : `Lab ${lab.number} complete`}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {showFastTrack && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      markFastTrack(lab.id);
                      if (nextLabId) onOpenLab(nextLabId);
                    }}
                    title="You solved Stage 1 without mistakes — skip the remaining stages"
                  >
                    <Zap size={14} />
                    Skip ahead
                  </button>
                )}
                <button type="button" className="btn-primary" onClick={advanceNext}>
                  {nextLabel}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Lab navigation */}
          <div className="lab-pager">
            <button
              type="button"
              className="pager-btn"
              disabled={!prevLabId}
              onClick={() => prevLabId && onOpenLab(prevLabId)}
            >
              <ArrowLeft size={15} />
              <span>
                <span className="pager-kicker">Previous</span>
                <span className="pager-title">{prevLabId ? getLabById(prevLabId)?.shortTitle : '—'}</span>
              </span>
            </button>
            <button
              type="button"
              className="pager-btn next"
              disabled={!nextLabId}
              onClick={() => nextLabId && onOpenLab(nextLabId)}
            >
              <span>
                <span className="pager-kicker">Next</span>
                <span className="pager-title">{nextLab ? nextLab.shortTitle : '—'}</span>
              </span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>

        {/* Desktop inspector */}
        <aside className="workbench-side" aria-label="Inspector">
          <CodeMirrorPanel
            labId={lab.id}
            lines={lab.codeMirror}
            highlightedToken={highlightedToken}
            onSelectToken={setHighlightedToken}
          />
          {lab.showRoofline && (
            <RooflineHud
              current={liveRoofline}
              trail={state.rooflineHistory}
              showTensorRoof={lab.number >= 20}
              gpu={activeGpu}
            />
          )}
          <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="panel-title">
              <BookOpen size={15} />
              <span>Refreshers</span>
            </div>
            <div className="chip-row">
              {RAMPS.map((r) => {
                const rec = lab.recommendedRamps.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`chip-btn ${rec ? 'active' : ''}`}
                    onClick={() => setActiveRamp(r.id)}
                    title={rec ? `${r.title} — recommended for this lab` : r.title}
                  >
                    {r.shortTitle}
                  </button>
                );
              })}
            </div>
            {lab.recommendedRamps.length > 0 && (
              <span className="text-muted" style={{ fontSize: 12 }}>Highlighted refreshers are recommended for this lab.</span>
            )}
          </div>
        </aside>
      </main>

      {/* Mobile dock */}
      <nav className="mobile-dock" aria-label="Lab tools">
        <button
          type="button"
          className={`icon-btn ${mobileSheet === 'code' ? 'active' : ''}`}
          style={{ flex: 1 }}
          onClick={() => setMobileSheet(mobileSheet === 'code' ? null : 'code')}
        >
          <Code2 size={16} />
          <span>Code</span>
        </button>

        {lab.showRoofline && (
          <button
            type="button"
            className={`icon-btn ${mobileSheet === 'roofline' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => setMobileSheet(mobileSheet === 'roofline' ? null : 'roofline')}
          >
            <Activity size={16} />
            <span>Roofline</span>
          </button>
        )}

        <button
          type="button"
          className="icon-btn"
          style={{ flex: 1 }}
          onClick={() => setActiveRamp(recommendedRamp)}
        >
          <BookOpen size={16} />
          <span>Refresher</span>
        </button>

        <button
          type="button"
          className={currentStageDone ? 'btn-primary' : 'icon-btn'}
          style={{ flex: 1.2 }}
          onClick={advanceNext}
        >
          <span>{stageIndex < 2 ? `Stage ${stageIndex + 2}` : nextLabId ? `Lab ${lab.number + 1}` : 'Finish'}</span>
          <ArrowRight size={15} />
        </button>
      </nav>

      {/* Mobile inspector sheet */}
      {mobileSheet && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={mobileSheet === 'code' ? 'Code inspector' : 'Roofline'}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSheet(null);
          }}
        >
          <div className="sheet-panel">
            <div className="sheet-header">
              <div>
                <div className="sheet-title">{mobileSheet === 'code' ? 'Code inspector' : 'Roofline'}</div>
                <div className="sheet-sub">
                  {mobileSheet === 'code'
                    ? 'CUDA C++ and the SASS it compiles to. Tap a line to trace it.'
                    : `Performance of the current kernel on ${activeGpu.name}.`}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn ghost"
                onClick={() => setMobileSheet(null)}
                aria-label="Close inspector"
              >
                <X size={18} />
              </button>
            </div>
            {mobileSheet === 'code' ? (
              <CodeMirrorPanel
                labId={lab.id}
                lines={lab.codeMirror}
                highlightedToken={highlightedToken}
                onSelectToken={setHighlightedToken}
                bare
              />
            ) : (
              <RooflineHud
                current={liveRoofline}
                trail={state.rooflineHistory}
                showTensorRoof={lab.number >= 20}
                gpu={activeGpu}
                bare
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
