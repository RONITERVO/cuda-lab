import { useEffect, useState } from 'react';
import { simulateMatmul, NAIVE_MATMUL_CONFIG } from '../../sim/matmulClimb';
import { CycleScrubber } from '../../components/CycleScrubber';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab21NaiveMatmulXray({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [cell, setCell] = useState<{ r: number; c: number }>({ r: 2, c: 3 });
  const [kStep, setKStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [heatmapAll, setHeatmapAll] = useState(false);
  const [scaleN, setScaleN] = useState(8);

  useEffect(() => {
    setPlaying(false);
    if (stageIndex === 0) {
      setHeatmapAll(false);
      setScaleN(8);
      setKStep(0);
    } else if (stageIndex === 1) {
      setHeatmapAll(false);
      setScaleN(8);
    } else {
      setHeatmapAll(true);
      setScaleN(8);
    }
  }, [stageIndex]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setKStep((k) => (k >= 7 ? 0 : k + 1)), 350);
    return () => window.clearInterval(id);
  }, [playing]);

  const sim = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, N: Math.max(64, scaleN), coalesced: true });
  const redundantFetchesPerFloat = scaleN;

  useEffect(() => {
    onUpdateRoofline?.(sim.roofline);
  }, [scaleN]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (kStep >= 5) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (heatmapAll) {
        onTriggerMisconception(
          'redundant-hbm-reads',
          `Every single float of A and B is dragged all the way from Global HBM ${redundantFetchesPerFloat} separate times by neighbor threads.`,
          'ramp-matmul'
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (scaleN >= 1024) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [kStep, heatmapAll, scaleN, redundantFetchesPerFloat, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const G = 8;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Live 8x8 Matrix A x B = C Redundancy X-Ray */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            {heatmapAll
              ? `ALL-THREADS HBM FETCH HEATMAP (${redundantFetchesPerFloat}x REDUNDANT READS)`
              : `TAP C CELL • ROW A[${cell.r},k] × COL B[k,${cell.c}]`}
          </span>
          <span className="mono" style={{ color: 'var(--c-err)', fontWeight: 700 }}>
            AI = 0.25 FLOP/B
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          {/* Matrix A */}
          <div>
            <div className="mono" style={{ fontSize: 9.5, textAlign: 'center', color: 'var(--c-reg)', marginBottom: 4 }}>A (Global HBM)</div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${G}, 1fr)`, gap: 1.5 }}>
              {Array.from({ length: G * G }, (_, i) => {
                const r = Math.floor(i / G);
                const c = i % G;
                const active = !heatmapAll && r === cell.r && c === kStep;
                const inRow = !heatmapAll && r === cell.r && c <= kStep;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 2,
                      background: heatmapAll
                        ? 'rgba(242,92,84,0.45)'
                        : active
                          ? '#4ea8de'
                          : inRow
                            ? 'rgba(78,168,222,0.28)'
                            : '#1c1c1c',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Matrix B */}
          <div>
            <div className="mono" style={{ fontSize: 9.5, textAlign: 'center', color: 'var(--c-global)', marginBottom: 4 }}>B (Global HBM)</div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${G}, 1fr)`, gap: 1.5 }}>
              {Array.from({ length: G * G }, (_, i) => {
                const r = Math.floor(i / G);
                const c = i % G;
                const active = !heatmapAll && c === cell.c && r === kStep;
                const inCol = !heatmapAll && c === cell.c && r <= kStep;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 2,
                      background: heatmapAll
                        ? 'rgba(167,126,230,0.52)'
                        : active
                          ? '#b99aec'
                          : inCol
                            ? 'rgba(167,126,230,0.3)'
                            : '#1c1c1c',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Matrix C (Tappable) */}
          <div>
            <div className="mono" style={{ fontSize: 9.5, textAlign: 'center', color: 'var(--c-warn)', marginBottom: 4 }}>C (Tap Output)</div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${G}, 1fr)`, gap: 1.5 }}>
              {Array.from({ length: G * G }, (_, i) => {
                const r = Math.floor(i / G);
                const c = i % G;
                const isTarget = r === cell.r && c === cell.c;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => { setCell({ r, c }); onHighlightToken('fetch'); }}
                    aria-label={`Select output C row ${r} col ${c}`}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 2,
                      padding: 0,
                      background: isTarget ? '#f2b134' : heatmapAll ? 'rgba(242,177,52,0.28)' : '#292929',
                      border: isTarget ? '1px solid #fff' : 'none',
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <CycleScrubber
        cycle={kStep}
        maxCycle={7}
        playing={playing}
        label="k-step"
        onTogglePlay={() => setPlaying((p) => !p)}
        onChangeCycle={(k) => { setPlaying(false); setKStep(k); onHighlightToken('loop'); }}
        onReset={() => { setPlaying(false); setKStep(0); }}
      />

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Redundant Reads</span>
          <span className="metric-value err">{redundantFetchesPerFloat}x / float</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Arithmetic Int.</span>
          <span className="metric-value global">0.25 FLOP/B</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Peak GPU Used</span>
          <span className="metric-value err">{sim.roofline.utilizationPct}%</span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Global Traffic</span>
            <span className="metric-value warn">
              {((2 * scaleN * scaleN * scaleN * 4) / 1e6).toFixed(1)} MB
            </span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          type="button"
          className={`chip-btn ${heatmapAll ? 'err' : ''}`}
          style={{ width: '100%', justifyContent: 'center' }}
          onClick={() => setHeatmapAll((h) => !h)}
        >
          {heatmapAll ? 'Heatmap: ALL Threads Hammering HBM' : 'Show Full-Grid Redundant HBM Heatmap'}
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Analyze Matrix Size N×N:</span>
          <div className="seg-group">
            {[8, 64, 256, 1024].map((n) => (
              <button
                key={n}
                type="button"
                className={`seg-btn ${scaleN === n ? 'active' : ''}`}
                onClick={() => setScaleN(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
