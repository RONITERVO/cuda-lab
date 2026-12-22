import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  Cpu,
  GitBranch,
  Layers,
  MonitorSmartphone,
  Play,
} from 'lucide-react';
import { LABS, MODULES, RAMPS } from '../curriculum/catalog';
import { useCourse } from '../curriculum/state';
import type { LearnerProfile, RampId } from '../curriculum/types';
import { computeMasteryRank, getAdaptiveRecommendation } from '../backend/adaptiveEngine';
import { AppHeader } from './AppHeader';

interface HomeViewProps {
  onOpenLab: (labId: string) => void;
  onOpenMap: () => void;
  onOpenReport: () => void;
}

const PROFILES: { id: LearnerProfile; title: string; level: string; desc: string }[] = [
  {
    id: 'beginner',
    title: 'New to GPUs',
    level: 'Intuition',
    desc: 'Visual mental models first, with short refreshers when a concept needs background.',
  },
  {
    id: 'coder',
    title: 'Comfortable with code',
    level: 'Mechanism',
    desc: 'Hardware counters alongside the CUDA C++ that produces them.',
  },
  {
    id: 'systems',
    title: 'Systems / performance',
    level: 'Silicon',
    desc: 'Byte offsets, SASS, roofline math and multi-GPU trade-offs.',
  },
];

const OBJECTIVES = [
  'Explain why GPUs trade single-thread latency for massive throughput',
  'Map grids, blocks and threads onto 1D and 2D data with correct bounds',
  'Diagnose warp divergence, uncoalesced access and shared-memory bank conflicts',
  'Climb a matrix multiply from naive to tiled, register-blocked and vectorized',
  'Reason about occupancy, streams, Tensor Cores and the roofline model',
  'Understand FlashAttention, INT4 quantization, Hopper TMA and NVLink all-reduce',
];

function formatMinutes(mins: number) {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function HomeView({ onOpenLab, onOpenMap, onOpenReport }: HomeViewProps) {
  const { state, selectProfile, isLabMastered, setActiveRamp } = useCourse();

  const masteredCount = LABS.filter((l) => isLabMastered(l.id)).length;
  const pct = Math.round((masteredCount / LABS.length) * 100);
  const resumeLab =
    LABS.find((l) => l.id === state.lastVisitedLabId) ??
    LABS.find((l) => !isLabMastered(l.id)) ??
    LABS[0];
  const resumeModuleId = resumeLab.moduleId;

  const rank = computeMasteryRank(masteredCount, LABS.length);
  const recommendation = getAdaptiveRecommendation(
    state.labs,
    state.rampsCompleted,
    LABS.map((l) => l.id),
    state.lastVisitedLabId
  );

  const totalMinutes = MODULES.reduce((s, m) => s + m.estimatedMinutes, 0);
  const [openModules, setOpenModules] = useState<Set<string>>(() => new Set([resumeModuleId]));
  const allOpen = openModules.size === MODULES.length;

  const toggleModule = (id: string) => {
    setOpenModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const started =
    masteredCount > 0 ||
    state.rampsCompleted.length > 0 ||
    Object.values(state.labs).some((e) => e.stagesCompleted.length > 0 || e.fastTracked);

  const recommendedLab =
    recommendation.kind !== 'ramp' ? LABS.find((l) => l.id === recommendation.targetId) : undefined;
  const recommendedHeadline = recommendedLab
    ? started
      ? `Lab ${recommendedLab.number}: ${recommendedLab.title}`
      : `Start Lab ${recommendedLab.number}: ${recommendedLab.title}`
    : recommendation.headline;

  return (
    <>
      <AppHeader
        actions={
          <>
            <button type="button" className="icon-btn ghost" onClick={onOpenMap}>
              <GitBranch size={16} />
              <span className="hide-narrow">Curriculum map</span>
            </button>
            <button type="button" className="icon-btn" onClick={onOpenReport} aria-label="Progress report">
              <BarChart3 size={16} />
              <span className="hide-narrow">Progress</span>
            </button>
          </>
        }
      />

      <main style={{ flex: 1 }}>
        {/* Hero */}
        <section style={{ borderBottom: '1px solid var(--border-trace)', background: '#0d0d0d' }}>
          <div className="page home-hero">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
              <div className="eyebrow">Self-paced course · Interactive simulation</div>
              <h1 className="home-title">GPU Architecture &amp; CUDA Optimization</h1>
              <p className="home-lede">
                Learn how GPUs actually execute code — warps, memory coalescing, shared-memory tiling, Tensor
                Cores and multi-GPU communication — by operating simulated hardware directly in your browser.
                No GPU, installation or typing required.
              </p>

              <dl className="course-facts">
                <div>
                  <dt><Clock size={14} /> Duration</dt>
                  <dd>~{Math.round(totalMinutes / 60)} hours</dd>
                </div>
                <div>
                  <dt><Layers size={14} /> Content</dt>
                  <dd>{LABS.length} interactive labs</dd>
                </div>
                <div>
                  <dt><Cpu size={14} /> Hardware</dt>
                  <dd>5 GPU profiles</dd>
                </div>
                <div>
                  <dt><MonitorSmartphone size={14} /> Format</dt>
                  <dd>Desktop or mobile</dd>
                </div>
              </dl>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
                <button type="button" className="btn-primary" style={{ minHeight: 44, padding: '10px 22px' }} onClick={() => onOpenLab(resumeLab.id)}>
                  <Play size={16} fill="currentColor" />
                  {started ? `Resume Lab ${resumeLab.number}: ${resumeLab.shortTitle}` : `Start Lab 1: ${LABS[0].shortTitle}`}
                </button>
                <button type="button" className="btn-secondary" style={{ minHeight: 44 }} onClick={onOpenMap}>
                  View curriculum map
                </button>
              </div>
            </div>

            {/* Progress panel */}
            <aside className="hw-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, alignSelf: 'start' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span className="panel-title">Your progress</span>
                <span className="text-muted" style={{ fontSize: 12.5 }}>{rank.title}</span>
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
                  <span style={{ fontSize: 34, fontWeight: 650, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
                  <span className="text-secondary" style={{ fontSize: 13 }}>
                    {masteredCount} of {LABS.length} labs complete
                  </span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (recommendation.kind === 'ramp') setActiveRamp(recommendation.targetId as RampId);
                  else onOpenLab(recommendation.targetId);
                }}
                className="next-up"
              >
                <div style={{ minWidth: 0 }}>
                  <div className="step-kicker">{started ? 'Recommended next' : 'First lab'}</div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>{recommendedHeadline}</div>
                  <div className="text-secondary" style={{ fontSize: 12.5, marginTop: 2 }}>{recommendation.reason}</div>
                </div>
                <ArrowRight size={16} className="row-chevron" />
              </button>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, background: 'var(--border-trace)', border: '1px solid var(--border-trace)', borderRadius: 6, overflow: 'hidden' }}>
                <div className="metric-tile">
                  <span className="metric-label">Refreshers</span>
                  <span className="metric-value" style={{ fontSize: 15 }}>{state.rampsCompleted.length} / {RAMPS.length}</span>
                </div>
                <div className="metric-tile">
                  <span className="metric-label">GPUs explored</span>
                  <span className="metric-value" style={{ fontSize: 15 }}>{state.gpusExplored.length} / 5</span>
                </div>
              </div>

              <button type="button" className="btn-link brand" onClick={onOpenReport} style={{ alignSelf: 'flex-start' }}>
                View full report <ArrowRight size={14} />
              </button>
            </aside>
          </div>
        </section>

        <div className="page" style={{ display: 'flex', flexDirection: 'column', gap: 48, padding: '40px 20px 56px' }}>
          {/* What you'll learn + depth */}
          <section className="two-col">
            <div>
              <h2 className="section-title">What you&rsquo;ll learn</h2>
              <ul className="objective-list">
                {OBJECTIVES.map((o) => (
                  <li key={o}>
                    <Check size={16} />
                    <span>{o}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="section-title">Starting depth</h2>
              <p className="section-sub">Sets the default level of detail in every lab. You can change it at any time.</p>
              <div role="radiogroup" aria-label="Starting depth" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
                {PROFILES.map((p) => {
                  const selected = state.profile === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => selectProfile(p.id)}
                      className={`option-card ${selected ? 'selected' : ''}`}
                    >
                      <span className="radio-dot" />
                      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{p.title}</span>
                          <span className="tag">{p.level}</span>
                        </span>
                        <span className="text-secondary" style={{ fontSize: 13 }}>{p.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Course outline */}
          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
              <div>
                <h2 className="section-title">Course outline</h2>
                <p className="section-sub">
                  {MODULES.length} modules · {LABS.length} labs · {formatMinutes(totalMinutes)}. Each lab has three stages: Discover, Break &amp; Diagnose, Master.
                </p>
              </div>
              <button
                type="button"
                className="btn-link"
                onClick={() => setOpenModules(allOpen ? new Set() : new Set(MODULES.map((m) => m.id)))}
              >
                {allOpen ? 'Collapse all' : 'Expand all'}
              </button>
            </div>

            <div className="outline">
              {MODULES.map((mod) => {
                const modLabs = mod.labIds.map((id) => LABS.find((l) => l.id === id)!).filter(Boolean);
                const doneCount = modLabs.filter((l) => isLabMastered(l.id)).length;
                const open = openModules.has(mod.id);
                const complete = doneCount === modLabs.length;

                return (
                  <div key={mod.id} className={`outline-module ${open ? 'open' : ''}`}>
                    <button
                      type="button"
                      className="outline-head"
                      aria-expanded={open}
                      onClick={() => toggleModule(mod.id)}
                    >
                      <span className="outline-num mono">{String(mod.number).padStart(2, '0')}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span className="outline-title">{mod.title}</span>
                        <span className="outline-sub">{mod.subtitle}</span>
                      </span>
                      <span className="outline-meta">
                        <span className="hide-narrow">{modLabs.length} labs · {formatMinutes(mod.estimatedMinutes)}</span>
                        <span className={`mono ${complete ? 'brand-text' : ''}`}>{doneCount}/{modLabs.length}</span>
                      </span>
                      <ChevronDown size={18} className="outline-chevron" />
                    </button>

                    {open && (
                      <div className="outline-body">
                        {modLabs.map((lab) => {
                          const prog = state.labs[lab.id];
                          const mastered = isLabMastered(lab.id);
                          const stagesDone = prog?.stagesCompleted.length ?? 0;
                          const isResume = lab.id === resumeLab.id && !mastered;
                          return (
                            <button key={lab.id} type="button" className="list-row" onClick={() => onOpenLab(lab.id)}>
                              <span
                                className={`status-circle ${mastered ? 'done' : stagesDone > 0 ? 'partial' : ''}`}
                                style={{ ['--pct' as string]: `${(stagesDone / 3) * 100}%` }}
                                aria-label={mastered ? 'Complete' : `${stagesDone} of 3 stages`}
                              >
                                {mastered && <Check size={12} strokeWidth={3} />}
                              </span>
                              <span className="mono text-muted" style={{ fontSize: 12, width: 44, flexShrink: 0 }}>
                                Lab {lab.number}
                              </span>
                              <span style={{ flex: 1, minWidth: 0 }}>
                                <span className="row-title">{lab.title}</span>
                                <span className="row-sub">{lab.instrumentName}</span>
                              </span>
                              {isResume && <span className="tag brand hide-narrow">Up next</span>}
                              <span className="text-muted hide-narrow" style={{ fontSize: 12.5, flexShrink: 0 }}>
                                {lab.estimatedMinutes} min
                              </span>
                              <ArrowRight size={15} className="row-chevron" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Refreshers */}
          <section>
            <h2 className="section-title">Prerequisite refreshers</h2>
            <p className="section-sub">
              Short, optional visual primers. Labs suggest the relevant one automatically when you hit a concept gap.
            </p>
            <div className="ramp-grid">
              {RAMPS.map((r) => {
                const done = state.rampsCompleted.includes(r.id);
                return (
                  <button key={r.id} type="button" className="ramp-card" onClick={() => setActiveRamp(r.id)}>
                    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>{r.title}</span>
                      {done ? (
                        <span className="tag brand"><Check size={12} /> Done</span>
                      ) : (
                        <span className="text-muted" style={{ fontSize: 12.5, flexShrink: 0 }}>{r.estimatedMinutes} min</span>
                      )}
                    </span>
                    <span className="text-secondary" style={{ fontSize: 13 }}>{r.subtitle}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="site-footer">
          <div className="page" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <span>CUDA Lab · Open-source educational simulator (MIT)</span>
            <span>Hardware figures are simplified teaching models. Not affiliated with or endorsed by NVIDIA.</span>
          </div>
        </footer>
      </main>
    </>
  );
}
