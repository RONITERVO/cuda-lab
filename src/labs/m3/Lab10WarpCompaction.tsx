import { useEffect, useState } from 'react';
import { ArrowDownUp, Shuffle, Zap } from 'lucide-react';
import { simulateWarpCompaction, type LaneTaskType } from '../../sim/warps';
import type { LabRuntimeProps } from '../../curriculum/types';

const SCRAMBLED_64: LaneTaskType[] = Array.from({ length: 64 }, (_, i) =>
  (i * 7 + (i >> 2)) % 2 === 0 ? 'A' : 'B'
);
const COMPACTED_64: LaneTaskType[] = [
  ...Array.from({ length: 32 }, () => 'A' as const),
  ...Array.from({ length: 32 }, () => 'B' as const),
];

export function Lab10WarpCompaction({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [lanes, setLanes] = useState<LaneTaskType[]>(SCRAMBLED_64);
  const [branchless, setBranchless] = useState(false);

  useEffect(() => {
    setBranchless(false);
    if (stageIndex === 0) setLanes([...SCRAMBLED_64]);
    else if (stageIndex === 1) setLanes([...COMPACTED_64]);
    else setLanes([...SCRAMBLED_64]);
  }, [stageIndex]);

  const sim = simulateWarpCompaction(lanes, branchless, 4);

  const flipLane = (idx: number) => {
    setLanes((prev) => {
      const next = [...prev];
      next[idx] = next[idx] === 'A' ? 'B' : 'A';
      return next;
    });
  };

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (!branchless && !sim.warp0Diverged && !sim.warp1Diverged) {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (sim.warp0Diverged || sim.warp1Diverged) {
        onTriggerMisconception(
          'scrambled-warps',
          'Mixed A & B items inside the same warp force 2x execution cycles. Tap Compact by Type (or tap lanes) to separate A and B into clean warps.'
        );
      }
    } else if (stageIndex === 1) {
      if (!branchless && (sim.warp0Diverged || sim.warp1Diverged)) {
        onTriggerMisconception(
          'single-contamination',
          `Just 1 mismatched item contaminated a clean warp and immediately doubled its execution time to ${sim.cycles} cycles`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      const scrambled = sim.lanes.slice(0, 32).includes('A') && sim.lanes.slice(0, 32).includes('B');
      if (branchless && scrambled) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [lanes, branchless, sim.warp0Diverged, sim.warp1Diverged, sim.cycles, sim.lanes, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)' }}>
          <span>TAP ANY LANE TO FLIP WORK TYPE (A ↔ B)</span>
          <span className="mono" style={{ color: sim.cycles <= 5 ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.cycles} cycles
          </span>
        </div>

        {[0, 1].map((warpId) => {
          const slice = lanes.slice(warpId * 32, warpId * 32 + 32);
          const diverged = warpId === 0 ? sim.warp0Diverged : sim.warp1Diverged;
          const countA = slice.filter((x) => x === 'A').length;
          return (
            <div
              key={warpId}
              style={{
                padding: 8,
                borderRadius: 6,
                background: '#141414',
                border: `1.5px solid ${diverged ? 'var(--c-err)' : 'var(--c-ok)'}`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 11 }}>
                <span className="mono" style={{ fontWeight: 700, color: diverged ? 'var(--c-err)' : 'var(--c-ok)' }}>
                  WARP {warpId} • {countA}A / {32 - countA}B
                </span>
                <span className="mono" style={{ color: 'var(--text-muted)' }}>
                  {branchless ? 'PREDICATED (selp)' : diverged ? 'DIVERGED (8 cyc)' : 'CLEAN (4 cyc)'}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 3 }}>
                {slice.map((type, lane) => {
                  const globalIdx = warpId * 32 + lane;
                  return (
                    <button
                      key={lane}
                      type="button"
                      onClick={() => flipLane(globalIdx)}
                      className="mono"
                      style={{
                        minHeight: 28,
                        borderRadius: 5,
                        fontSize: 10.5,
                        fontWeight: 800,
                        background: type === 'A' ? 'rgba(78,168,222,0.22)' : 'rgba(242,177,52,0.22)',
                        border: `1px solid ${type === 'A' ? '#4ea8de' : '#f2b134'}`,
                        color: type === 'A' ? '#e3f0fa' : '#faefd2',
                      }}
                    >
                      {type}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Cycles</span>
          <span className={`metric-value ${sim.cycles <= 5 ? 'ok' : 'err'}`}>{sim.cycles} cyc</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Efficiency</span>
          <span className={`metric-value ${sim.efficiencyPct === 100 ? 'ok' : 'warn'}`}>
            {sim.efficiencyPct}%
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Execution Mode</span>
            <span className="metric-value reg">{branchless ? 'PTX selp' : 'Branch'}</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="chip-row">
          <button
            type="button"
            className="chip-btn ok"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setLanes([...COMPACTED_64]);
              onHighlightToken('compact');
            }}
          >
            <ArrowDownUp size={15} />
            Compact by Type (Sort)
          </button>
          <button
            type="button"
            className="chip-btn"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setLanes([...SCRAMBLED_64]);
              onHighlightToken('divergent');
            }}
          >
            <Shuffle size={15} />
            Scramble Input
          </button>
        </div>

        <button
          type="button"
          className={`chip-btn ${branchless ? 'active' : ''}`}
          style={{ width: '100%', justifyContent: 'center', minHeight: 44 }}
          onClick={() => {
            setBranchless((b) => !b);
            onHighlightToken('branchless');
          }}
        >
          <Zap size={15} color={branchless ? '#4ea8de' : '#a3a3a3'} />
          <span>
            Branchless Predicated Select (<span className="mono">isA ? valA : valB</span>):{' '}
            {branchless ? 'ON (0 Divergence)' : 'OFF'}
          </span>
        </button>
      </div>
    </div>
  );
}
