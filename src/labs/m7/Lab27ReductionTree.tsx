import { useEffect, useState } from 'react';
import { simulateReduction, type ReductionStageId } from '../../sim/parallelPatterns';
import type { LabRuntimeProps } from '../../curriculum/types';

const STAGES: { id: ReductionStageId; short: string }[] = [
  { id: 'interleaved-divergent', short: '1. Modulo' },
  { id: 'sequential-contiguous', short: '2. Sequential' },
  { id: 'first-add-on-load', short: '3. Load-Add' },
  { id: 'warp-shuffle', short: '4. __shfl_down' },
];

export function Lab27ReductionTree({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [redStage, setRedStage] = useState<ReductionStageId>('interleaved-divergent');

  useEffect(() => {
    if (stageIndex === 0) setRedStage('interleaved-divergent');
    else if (stageIndex === 1) setRedStage('sequential-contiguous');
    else setRedStage('first-add-on-load');
  }, [stageIndex]);

  const sim = simulateReduction(redStage, 1024);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (redStage === 'sequential-contiguous') {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (redStage === 'interleaved-divergent') {
        onTriggerMisconception(
          'modulo-reduction',
          'Interleaved modulo reduction diverges EVERY warp AND triggers up to 32-way shared bank conflicts. Morph to Stage 2 (Sequential).'
        );
      }
    } else if (stageIndex === 1) {
      if (redStage === 'first-add-on-load') {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (redStage === 'warp-shuffle') {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [redStage, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  // Visual 16-lane micro-tree preview showing exact fold geometry of each algorithm
  const lanes = 16;
  const foldSteps = [0, 1, 2, 3];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Morphing Reduction Tree SVG */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>{sim.label.toUpperCase()}</span>
          <span className="mono" style={{ fontWeight: 800, color: redStage === 'warp-shuffle' ? 'var(--c-reg)' : 'var(--c-ok)' }}>
            {sim.speedupVsNaive}x faster
          </span>
        </div>

        <svg viewBox="0 0 340 166" style={{ width: '100%', height: 'auto', display: 'block', background: '#0d0d0d', borderRadius: 6, border: '1px solid var(--border-trace)' }} role="img" aria-label="Parallel reduction tree diagram">
          {foldSteps.map((stepIdx) => {
            const y = 20 + stepIdx * 36;
            const stride =
              redStage === 'interleaved-divergent'
                ? 1 << stepIdx
                : lanes >> (stepIdx + 1);
            const isWarpShuffleRow = redStage === 'warp-shuffle' && stepIdx >= 1;

            return (
              <g key={stepIdx}>
                <text x="6" y={y + 4} fill="#7a7a7a" fontSize="8.5" fontFamily="monospace">
                  S{stepIdx + 1}
                </text>
                {Array.from({ length: lanes }, (_, i) => {
                  const x = 30 + i * 19.5;
                  const active =
                    redStage === 'interleaved-divergent'
                      ? i % (2 * stride) === 0
                      : i < stride;
                  const srcX = x + stride * 19.5;

                  return (
                    <g key={i}>
                      {active && i + stride < lanes && (
                        <path
                          d={`M ${srcX} ${y - 8} Q ${(x + srcX) / 2} ${y - 20} ${x} ${y - 6}`}
                          fill="none"
                          stroke={
                            redStage === 'interleaved-divergent'
                              ? '#f25c54'
                              : isWarpShuffleRow
                                ? '#4ea8de'
                                : '#2fb59a'
                          }
                          strokeWidth="1.4"
                          opacity="0.85"
                        />
                      )}
                      <rect
                        x={x - 6}
                        y={y - 6}
                        width="12"
                        height="12"
                        rx="3"
                        fill={
                          active
                            ? redStage === 'interleaved-divergent'
                              ? '#f25c54'
                              : isWarpShuffleRow
                                ? '#4ea8de'
                                : '#2fb59a'
                            : '#232323'
                        }
                      />
                    </g>
                  );
                })}
                {isWarpShuffleRow && (
                  <text x="334" y={y + 3} textAnchor="end" fill="#4ea8de" fontSize="8" fontWeight="700" fontFamily="monospace">
                    SHFL
                  </text>
                )}
              </g>
            );
          })}
          <text x="170" y="158" textAnchor="middle" fill="#a3a3a3" fontSize="9" fontFamily="monospace">
            {redStage === 'warp-shuffle'
              ? 'Cyan arcs = Register-to-register __shfl_down_sync (0 SRAM, 0 barriers)'
              : redStage === 'interleaved-divergent'
                ? 'Red scattered lanes = Severe warp divergence + bank conflicts.'
                : 'Green packed lanes = Zero bank conflicts, full warps retire early'}
          </text>
        </svg>

        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{sim.highlightNote}</div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Total Cycles</span>
          <span className={`metric-value ${redStage === 'warp-shuffle' ? 'ok' : redStage === 'interleaved-divergent' ? 'err' : 'reg'}`}>
            {sim.totalCycles}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">__syncthreads</span>
          <span className="metric-value shared">{sim.syncBarriers}</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Divergent Steps</span>
          <span className={`metric-value ${sim.divergentSteps === 0 ? 'ok' : 'err'}`}>
            {sim.divergentSteps}
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">SRAM Ops</span>
            <span className="metric-value warn">{sim.sharedMemOps}</span>
          </div>
        )}
      </div>

      {/* 4-Stage Morph Switch */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Morph Parallel Reduction Architecture:
        </div>
        <div className="chip-row">
          {STAGES.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`chip-btn ${redStage === st.id ? (st.id === 'interleaved-divergent' ? 'err' : 'ok') : ''}`}
              style={{ flex: '1 1 120px', justifyContent: 'center' }}
              onClick={() => {
                setRedStage(st.id);
                onHighlightToken(st.id === 'warp-shuffle' ? 'shfl' : 'loop');
              }}
            >
              {st.short}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
