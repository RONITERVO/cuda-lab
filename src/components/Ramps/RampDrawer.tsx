import { useEffect } from 'react';
import { BookOpen, Check, X } from 'lucide-react';
import { RAMPS } from '../../curriculum/catalog';
import { useCourse } from '../../curriculum/state';
import type { RampId } from '../../curriculum/types';
import { RampBytesAddresses } from './RampBytesAddresses';
import { RampPointersOffsets } from './RampPointersOffsets';
import { RampMatmulGeometry } from './RampMatmulGeometry';
import { RampFloatPrecision } from './RampFloatPrecision';
import { RampBinaryBitmasks } from './RampBinaryBitmasks';
import { RampLatencyBandwidthPipe } from './RampLatencyBandwidthPipe';

export function RampDrawer() {
  const { activeRamp, setActiveRamp, state, markRampComplete } = useCourse();

  useEffect(() => {
    if (!activeRamp) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveRamp(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeRamp, setActiveRamp]);

  if (!activeRamp) return null;

  const meta = RAMPS.find((r) => r.id === activeRamp) ?? RAMPS[0];
  const handleComplete = () => markRampComplete(activeRamp);

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Prerequisite refresher: ${meta.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) setActiveRamp(null);
      }}
    >
      <div className="sheet-panel">
        <div className="sheet-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <BookOpen size={14} style={{ color: 'var(--brand)' }} />
              <span className="step-kicker" style={{ color: 'var(--brand)' }}>
                Prerequisite refresher · {meta.estimatedMinutes} min
              </span>
            </div>
            <div className="sheet-title">{meta.title}</div>
            <div className="sheet-sub">{meta.subtitle}</div>
          </div>
          <button
            type="button"
            className="icon-btn ghost"
            onClick={() => setActiveRamp(null)}
            aria-label="Close refresher"
          >
            <X size={18} />
          </button>
        </div>

        <div className="chip-row" role="tablist" aria-label="Prerequisite refreshers">
          {RAMPS.map((r) => {
            const done = state.rampsCompleted.includes(r.id);
            const selected = activeRamp === r.id;
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`chip-btn ${selected ? 'active' : ''}`}
                onClick={() => setActiveRamp(r.id as RampId)}
              >
                {done && <Check size={13} strokeWidth={2.5} style={{ color: 'var(--brand)' }} />}
                <span>{r.shortTitle}</span>
              </button>
            );
          })}
        </div>

        {activeRamp === 'ramp-bytes' && <RampBytesAddresses onComplete={handleComplete} />}
        {activeRamp === 'ramp-pointers' && <RampPointersOffsets onComplete={handleComplete} />}
        {activeRamp === 'ramp-matmul' && <RampMatmulGeometry onComplete={handleComplete} />}
        {activeRamp === 'ramp-floats' && <RampFloatPrecision onComplete={handleComplete} />}
        {activeRamp === 'ramp-bits' && <RampBinaryBitmasks onComplete={handleComplete} />}
        {activeRamp === 'ramp-pipe' && <RampLatencyBandwidthPipe onComplete={handleComplete} />}

        <div style={{ borderTop: '1px solid var(--border-trace)', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span className="text-muted" style={{ fontSize: 12 }}>Your current lab state is preserved.</span>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setActiveRamp(null)}
          >
            Return to Lab
          </button>
        </div>
      </div>
    </div>
  );
}
