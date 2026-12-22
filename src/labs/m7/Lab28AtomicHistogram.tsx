import { useEffect, useState } from 'react';
import { simulateAtomicHistogram, type HistogramMode } from '../../sim/parallelPatterns';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab28AtomicHistogram({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [mode, setMode] = useState<HistogramMode>('global-atomic');
  const [skewPct, setSkewPct] = useState(20);
  const [testedUniform, setTestedUniform] = useState(false);

  useEffect(() => {
    setTestedUniform(false);
    if (stageIndex === 0) {
      setMode('global-atomic');
      setSkewPct(20);
    } else if (stageIndex === 1) {
      setMode('global-atomic');
      setSkewPct(90);
    } else {
      setMode('global-atomic');
      setSkewPct(90);
    }
  }, [stageIndex]);

  const sim = simulateAtomicHistogram(mode, 1024, 8, skewPct, 8);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (mode === 'global-atomic' && skewPct >= 90) {
        onTriggerMisconception(
          'hot-bin-jam',
          `Atomic contention: ${sim.hottestBinQueueDepth} threads lined up single-file on Global Bin 0 (${sim.serializedCycles.toLocaleString()} serialized HBM cycles).`
        );
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (skewPct === 0) setTestedUniform(true);
      if (mode === 'global-atomic' && testedUniform && skewPct >= 90) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (mode === 'shared-privatized' && skewPct >= 90 && sim.speedupVsGlobal >= 8) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [mode, skewPct, testedUniform, sim.hottestBinQueueDepth, sim.serializedCycles, sim.speedupVsGlobal, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 8-Bin Histogram Queue Visualizer */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            {mode === 'global-atomic'
              ? 'GLOBAL HBM ATOMIC QUEUES (1,024 THREADS -> 1 SHARED TABLE)'
              : 'PRIVATIZED SHARED SRAM BINS (8 BLOCKS TALLY LOCALLY, MERGE ONCE)'}
          </span>
          <span className="mono" style={{ fontWeight: 800, color: mode === 'shared-privatized' ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.speedupVsGlobal}x
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 5, alignItems: 'end', height: 112 }}>
          {sim.binCounts.map((count, binIdx) => {
            const perBinQueue = mode === 'global-atomic' ? count : Math.ceil(count / 8);
            const hPct = Math.min(100, (perBinQueue / 1024) * 100);
            const isHot = binIdx === 0 && skewPct >= 50;
            return (
              <div
                key={binIdx}
                style={{
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                <span className="mono" style={{ fontSize: 9, color: isHot && mode === 'global-atomic' ? '#f25c54' : 'var(--text-secondary)' }}>
                  {perBinQueue}
                </span>
                <div
                  style={{
                    width: '100%',
                    height: `${Math.max(10, hPct)}%`,
                    borderRadius: '3px 3px 0 0',
                    background:
                      mode === 'shared-privatized'
                        ? '#76b900'
                        : isHot
                          ? '#f25c54'
                          : '#a77ee6',
                    transition: 'height 0.2s',
                  }}
                />
                <span className="mono" style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>B{binIdx}</span>
              </div>
            );
          })}
        </div>

        {depth !== 'intuition' && (
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
            Global HBM atomics issued: <strong style={{ color: mode === 'shared-privatized' ? 'var(--c-ok)' : 'var(--c-err)' }}>{sim.globalAtomicsCount}</strong> (vs 1,024 naive)
          </div>
        )}
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Max Queue</span>
          <span className={`metric-value ${mode === 'shared-privatized' ? 'ok' : 'err'}`}>
            {sim.hottestBinQueueDepth}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Cycles</span>
          <span className={`metric-value ${mode === 'shared-privatized' ? 'ok' : 'err'}`}>
            {sim.serializedCycles.toLocaleString()}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Speedup</span>
          <span className="metric-value reg">{sim.speedupVsGlobal}x</span>
        </div>
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${mode === 'global-atomic' ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setMode('global-atomic'); onHighlightToken('merge'); }}
          >
            Direct Global atomicAdd
          </button>
          <button
            type="button"
            className={`chip-btn ${mode === 'shared-privatized' ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setMode('shared-privatized'); onHighlightToken('shared'); }}
          >
            Privatized Shared SRAM + Merge
          </button>
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Hot-Bin Data Skew (0% Uniform → 95% Skewed)</span>
            <span className="mono" style={{ color: skewPct >= 70 ? 'var(--c-err)' : 'var(--c-reg)' }}>
              {skewPct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={95}
            step={5}
            value={skewPct}
            onChange={(e) => setSkewPct(Number(e.target.value))}
          />
        </div>
      </div>
    </div>
  );
}
