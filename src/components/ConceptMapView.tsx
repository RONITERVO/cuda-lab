import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { LABS, MODULES } from '../curriculum/catalog';
import { useCourse } from '../curriculum/state';
import { AppHeader } from './AppHeader';

interface ConceptMapViewProps {
  onBack: () => void;
  onOpenLab: (labId: string) => void;
}

export function ConceptMapView({ onBack, onOpenLab }: ConceptMapViewProps) {
  const { isLabMastered, getLabProgress } = useCourse();

  const tiers: string[][] = [
    ['m1'],
    ['m2'],
    ['m3'],
    ['m4'],
    ['m5'],
    ['m6', 'm7'],
    ['m8'],
    ['m9'],
  ];

  return (
    <>
      <AppHeader
        onBrandClick={onBack}
        actions={
          <button type="button" className="icon-btn" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>Back to course</span>
          </button>
        }
      >
        <div className="crumb">
          <span className="crumb-kicker">Curriculum architecture</span>
          <span className="crumb-title">Concept &amp; Dependency Map</span>
        </div>
      </AppHeader>

      <main className="page" style={{ maxWidth: 960, padding: '32px 20px 56px', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div>
          <div className="eyebrow">9 modules · 36 labs</div>
          <h1 style={{ margin: '6px 0 8px', fontSize: 'clamp(22px, 4vw, 30px)', fontWeight: 700, lineHeight: 1.2 }}>
            CUDA Concept &amp; Bottleneck Map
          </h1>
          <p className="text-secondary" style={{ margin: 0, fontSize: 14.5, maxWidth: 720, lineHeight: 1.55 }}>
            All labs are unlocked from the start so you can jump straight to any bottleneck. Modules 6 (Matmul Climb)
            and 7 (Parallel Patterns &amp; Streams) branch after Shared Memory (M5), converge in the Capstone Profiler
            (M8), and feed into Modern AI &amp; Multi-GPU Systems (M9).
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {tiers.map((tier, tIdx) => {
            const prevWasBranch = tIdx > 0 && tiers[tIdx - 1].length > 1;
            const currIsBranch = tier.length > 1;

            return (
              <div key={tIdx} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                {tIdx > 0 && (
                  currIsBranch || prevWasBranch ? (
                    <div
                      aria-hidden="true"
                      style={{
                        width: '50%',
                        maxWidth: 420,
                        height: 24,
                        position: 'relative',
                      }}
                    >
                      <div style={{ position: 'absolute', left: '50%', top: 0, height: 12, width: 1, background: '#383838' }} />
                      <div style={{ position: 'absolute', left: '15%', right: '15%', top: 12, height: 1, background: '#383838' }} />
                      {currIsBranch ? (
                        <>
                          <div style={{ position: 'absolute', left: '15%', top: 12, height: 12, width: 1, background: '#383838' }} />
                          <div style={{ position: 'absolute', right: '15%', top: 12, height: 12, width: 1, background: '#383838' }} />
                        </>
                      ) : (
                        <>
                          <div style={{ position: 'absolute', left: '15%', top: 0, height: 12, width: 1, background: '#383838' }} />
                          <div style={{ position: 'absolute', right: '15%', top: 0, height: 12, width: 1, background: '#383838' }} />
                          <div style={{ position: 'absolute', left: '50%', top: 12, height: 12, width: 1, background: '#383838' }} />
                        </>
                      )}
                    </div>
                  ) : (
                    <div aria-hidden="true" style={{ width: 1, height: 20, background: '#383838' }} />
                  )
                )}

                <div
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: tier.length > 1 ? 'repeat(auto-fit, minmax(280px, 1fr))' : 'minmax(0, 680px)',
                    justifyContent: 'center',
                    gap: 14,
                  }}
                >
                  {tier.map((modId) => {
                    const mod = MODULES.find((m) => m.id === modId)!;
                    const modLabs = mod.labIds.map((id) => LABS.find((l) => l.id === id)!);
                    const mastered = modLabs.filter((l) => isLabMastered(l.id)).length;
                    const complete = mastered === modLabs.length;
                    const pct = Math.round((mastered / modLabs.length) * 100);

                    return (
                      <section
                        key={mod.id}
                        className="hw-card"
                        style={{
                          padding: 16,
                          borderLeft: `3px solid ${complete ? 'var(--brand)' : '#3d3d3d'}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                          <div>
                            <div className="mono text-muted" style={{ fontSize: 11.5 }}>
                              Module {String(mod.number).padStart(2, '0')} · {mod.estimatedMinutes} min
                            </div>
                            <h2 style={{ margin: '2px 0 2px', fontSize: 16, fontWeight: 650 }}>{mod.title}</h2>
                            <div className="text-secondary" style={{ fontSize: 13 }}>{mod.subtitle}</div>
                          </div>
                          <span className={`mono ${complete ? 'brand-text' : 'text-muted'}`} style={{ fontSize: 12.5, fontWeight: 600 }}>
                            {mastered}/{modLabs.length}
                          </span>
                        </div>

                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${pct}%` }} />
                        </div>

                        <div className="chip-row">
                          {modLabs.map((lab) => {
                            const done = isLabMastered(lab.id);
                            const stages = getLabProgress(lab.id).stagesCompleted.length;
                            return (
                              <button
                                key={lab.id}
                                type="button"
                                className={`chip-btn ${done ? 'ok' : stages > 0 ? 'active' : ''}`}
                                onClick={() => onOpenLab(lab.id)}
                              >
                                {done ? (
                                  <Check size={13} strokeWidth={2.5} style={{ color: 'var(--brand)' }} />
                                ) : (
                                  <span className="mono text-muted" style={{ fontSize: 11.5 }}>
                                    {lab.number}
                                  </span>
                                )}
                                <span>{done ? `${lab.number}. ${lab.shortTitle}` : lab.shortTitle}</span>
                                <ArrowRight size={12} style={{ color: 'var(--text-muted)' }} />
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </>
  );
}
