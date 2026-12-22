import { useEffect, useState } from 'react';
import { simulateWarpDivergence, type WarpPredicateId } from '../../sim/warps';
import type { LabRuntimeProps } from '../../curriculum/types';

const PREDICATES: { id: WarpPredicateId; label: string; code: string }[] = [
  { id: 'even-odd', label: 'tid % 2 == 0', code: 'if (tid % 2 == 0)' },
  { id: 'half-warp', label: 'tid % 32 < 16', code: 'if ((tid & 31) < 16)' },
  { id: 'single-outlier', label: 'tid != 0 (1 outlier)', code: 'if (tid != 0)' },
  { id: 'warp-boundary', label: 'tid < 32 (Warp Aligned)', code: 'if (tid < 32)' },
  { id: 'all-true', label: 'Uniform (All True)', code: 'if (true)' },
];

function maskToHex(mask: boolean[]): string {
  let val = 0;
  for (let i = 0; i < 32; i++) {
    if (mask[i]) val = (val | (1 << i)) >>> 0;
  }
  return '0x' + val.toString(16).toUpperCase().padStart(8, '0');
}

export function Lab09WarpLockstep({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [predicate, setPredicate] = useState<WarpPredicateId>('even-odd');
  const [passView, setPassView] = useState<'passA' | 'passB'>('passA');
  const [steppedBoth, setSteppedBoth] = useState(false);

  useEffect(() => {
    setPassView('passA');
    setSteppedBoth(false);
    if (stageIndex === 0) setPredicate('even-odd');
    else if (stageIndex === 1) setPredicate('half-warp');
    else setPredicate('even-odd');
  }, [stageIndex]);

  const sim = simulateWarpDivergence(predicate, 2, 4, 4);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (predicate === 'even-odd' && steppedBoth) {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (sim.divergedWarpCount > 0) {
        onTriggerMisconception(
          'warp-diverged',
          `Both warps diverged. Toggle Pass 1 (Path A) -> Pass 2 (Path B) above to watch masked lanes sit idle (2x cycles).`
        );
      }
    } else if (stageIndex === 1) {
      if (predicate === 'single-outlier') {
        onTriggerMisconception(
          'single-outlier-penalty',
          `1 lone thread (Lane 0) took Path B, forcing all 31 other lanes in Warp 0 to sit frozen for an extra 4 cycles.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (predicate === 'warp-boundary' && sim.divergedWarpCount === 0) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (sim.divergedWarpCount > 0) {
        onTriggerMisconception(
          'still-diverged',
          `${sim.divergedWarpCount} warp(s) still diverge (${sim.totalCycles} cycles). Align the branch to a 32-thread warp boundary.`
        );
      }
    }
  }, [predicate, steppedBoth, sim.divergedWarpCount, sim.totalCycles, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Dual 32-Lane Warp Lockstep Visualizer */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)' }}>
            SIMT EXECUTION MASK (2 WARPS = 64 LANES)
          </span>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${passView === 'passA' ? 'active' : ''}`}
              onClick={() => { setPassView('passA'); onHighlightToken('branchA'); }}
            >
              Pass 1: Path A
            </button>
            <button
              type="button"
              className={`seg-btn ${passView === 'passB' ? 'active' : ''}`}
              onClick={() => { setPassView('passB'); setSteppedBoth(true); onHighlightToken('branchB'); }}
            >
              Pass 2: Path B
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sim.perWarp.map((w) => {
            const activeMask = passView === 'passA' ? w.pathAMask : w.pathBMask;
            const activeCount = activeMask.filter(Boolean).length;
            const passSkipped = activeCount === 0;

            return (
              <div
                key={w.warpId}
                style={{
                  padding: 8,
                  borderRadius: 6,
                  background: '#141414',
                  border: `1.5px solid ${w.diverged ? 'var(--c-err)' : 'var(--c-ok)'}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, fontSize: 11 }}>
                  <span className="mono" style={{ fontWeight: 800, color: w.diverged ? 'var(--c-err)' : 'var(--c-ok)' }}>
                    WARP {w.warpId} (tid {w.warpId * 32}..{w.warpId * 32 + 31})
                  </span>
                  <span className="mono" style={{ color: 'var(--text-secondary)' }}>
                    {w.diverged ? `DIVERGED (${w.cycles} cyc)` : `UNIFORM (${w.cycles} cyc)`}
                  </span>
                </div>

                {/* 8x4 Mobile-Crisp 32-Lane Matrix */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 3 }}>
                  {activeMask.map((isOn, lane) => (
                    <div
                      key={lane}
                      className="mono"
                      style={{
                        height: 24,
                        borderRadius: 5,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 9.5,
                        fontWeight: 700,
                        background: isOn
                          ? passView === 'passA'
                            ? 'rgba(78,168,222,0.28)'
                            : 'rgba(242,177,52,0.28)'
                          : '#181818',
                        border: `1px solid ${
                          isOn
                            ? passView === 'passA'
                              ? '#4ea8de'
                              : '#f2b134'
                            : '#2e2e2e'
                        }`,
                        color: isOn ? '#f2f2f2' : '#3d3d3d',
                      }}
                    >
                      {isOn ? lane : '×'}
                    </div>
                  ))}
                </div>

                {depth !== 'intuition' && (
                  <div className="mono" style={{ fontSize: 10.5, marginTop: 6, color: passSkipped ? 'var(--c-ok)' : 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Mask: {maskToHex(activeMask)}</span>
                    <span>{passSkipped ? 'PASS SKIPPED (0 cyc)' : `${activeCount}/32 lanes active`}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Total Cycles</span>
          <span className={`metric-value ${sim.totalCycles === 4 ? 'ok' : 'err'}`}>
            {sim.totalCycles} cyc
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Diverged Warps</span>
          <span className={`metric-value ${sim.divergedWarpCount === 0 ? 'ok' : 'err'}`}>
            {sim.divergedWarpCount} / 2
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Lane Efficiency</span>
          <span className={`metric-value ${sim.overallEfficiencyPct === 100 ? 'ok' : 'warn'}`}>
            {sim.overallEfficiencyPct}%
          </span>
        </div>
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Select Branch Predicate:
        </div>
        <div className="chip-row">
          {PREDICATES.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`chip-btn ${predicate === p.id ? 'active' : ''}`}
              onClick={() => {
                setPredicate(p.id);
                onHighlightToken('tid');
              }}
            >
              <span className="mono" style={{ fontSize: 11.5 }}>{p.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
