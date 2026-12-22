import { useEffect, useState } from 'react';
import { simulateMatmul, NAIVE_MATMUL_CONFIG } from '../../sim/matmulClimb';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab22ClimbCoalesced({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [coalesced, setCoalesced] = useState(false);
  const [inspectedA, setInspectedA] = useState(false);

  useEffect(() => {
    setInspectedA(false);
    if (stageIndex === 0) setCoalesced(false);
    else if (stageIndex === 1) setCoalesced(true);
    else setCoalesced(false);
  }, [stageIndex]);

  const sim = simulateMatmul({ ...NAIVE_MATMUL_CONFIG, coalesced });

  useEffect(() => {
    onUpdateRoofline?.(sim.roofline);
  }, [coalesced]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (coalesced) {
        onClearDiagnostic();
        onStageComplete(0);
      } else {
        onTriggerMisconception(
          'matmul-strided-b',
          'Warp 0 walks vertically down Matrix C -> every lane reads a DIFFERENT row of B (stride N -> 12.5% coalescing).'
        );
      }
    } else if (stageIndex === 1) {
      if (coalesced && inspectedA) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (coalesced && sim.speedupVsNaive >= 4) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [coalesced, inspectedA, sim.speedupVsNaive, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Visual Warp Stamp Over Matrices A, B, C */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            WARP 0 ACCESS PATTERN (32 LANES AT k = 2)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: coalesced ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.achievedGflops} GF/s ({sim.speedupVsNaive}x)
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          {/* Matrix A (Tappable L1 Broadcast Inspector) */}
          <button
            type="button"
            onClick={() => { setInspectedA(true); onHighlightToken('row'); }}
            style={{
              padding: 7,
              borderRadius: 6,
              background: '#141414',
              border: `1.5px solid ${inspectedA ? '#f2b134' : coalesced ? '#f2b134' : '#f25c54'}`,
              textAlign: 'left',
            }}
          >
            <div className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: coalesced ? '#f2b134' : '#f25c54', marginBottom: 4 }}>
              A[row][k] (Inspect)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2 }}>
              {Array.from({ length: 36 }, (_, i) => {
                const r = Math.floor(i / 6);
                const c = i % 6;
                const lit = coalesced ? r === 1 && c === 2 : c === 2;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 2,
                      background: lit ? (coalesced ? '#f2b134' : '#f25c54') : '#1d1d1d',
                    }}
                  />
                );
              })}
            </div>
            <div className="mono" style={{ fontSize: 9, color: 'var(--text-secondary)', marginTop: 4 }}>
              {coalesced ? '1 word L1 Broadcast' : 'Strided column (32 sec)'}
            </div>
          </button>

          {/* Matrix B */}
          <div style={{ padding: 7, borderRadius: 6, background: '#141414', border: `1.5px solid ${coalesced ? '#76b900' : '#f25c54'}` }}>
            <div className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: coalesced ? '#76b900' : '#f25c54', marginBottom: 4 }}>
              B[k][col]
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2 }}>
              {Array.from({ length: 36 }, (_, i) => {
                const r = Math.floor(i / 6);
                const c = i % 6;
                const lit = coalesced ? r === 2 : r === 2 && c === 1;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 2,
                      background: lit ? (coalesced ? '#76b900' : '#f25c54') : '#1d1d1d',
                    }}
                  />
                );
              })}
            </div>
            <div className="mono" style={{ fontSize: 9, color: 'var(--text-secondary)', marginTop: 4 }}>
              {coalesced ? '100% Coalesced row' : 'Single col broadcast'}
            </div>
          </div>

          {/* Matrix C */}
          <div style={{ padding: 7, borderRadius: 6, background: '#141414', border: `1.5px solid ${coalesced ? '#76b900' : '#f25c54'}` }}>
            <div className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: coalesced ? '#76b900' : '#f25c54', marginBottom: 4 }}>
              C[row][col]
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2 }}>
              {Array.from({ length: 36 }, (_, i) => {
                const r = Math.floor(i / 6);
                const c = i % 6;
                const lit = coalesced ? r === 1 : c === 1;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 2,
                      background: lit ? (coalesced ? '#76b900' : '#f25c54') : '#1d1d1d',
                    }}
                  />
                );
              })}
            </div>
            <div className="mono" style={{ fontSize: 9, color: 'var(--text-secondary)', marginTop: 4 }}>
              {coalesced ? '100% Coalesced store' : 'Strided store (32 sec)'}
            </div>
          </div>
        </div>

        {inspectedA && coalesced && (
          <div className="diag-banner info" style={{ padding: '6px 9px', fontSize: 11.5 }}>
            <span>
              <strong>L1 Broadcast Bonus:</strong> Because <code className="inline-code">row</code> is identical across all 32 lanes of Warp 0, every lane requests the exact same <code className="inline-code">A[row][k]</code> — L1 broadcasts 1 single float to all 32 threads at zero extra HBM cost!
            </span>
          </div>
        )}
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Coalescing</span>
          <span className={`metric-value ${coalesced ? 'ok' : 'err'}`}>
            {sim.coalescingEfficiencyPct}%
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Throughput</span>
          <span className="metric-value reg">{sim.achievedGflops} GF/s</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Climb Speedup</span>
          <span className="metric-value ok">{sim.speedupVsNaive}x</span>
        </div>
      </div>

      {/* Zero-Typing Coordinate Binding Swap */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Swap Warp Indexing (<span className="mono">row</span> vs <span className="mono">col</span>):
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${!coalesced ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setCoalesced(false); onHighlightToken('row'); }}
          >
            <span className="mono">row = bx*B + tx</span> (Strided)
          </button>
          <button
            type="button"
            className={`chip-btn ${coalesced ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setCoalesced(true); onHighlightToken('fix'); }}
          >
            <span className="mono">col = bx*B + tx</span> (Coalesced)
          </button>
        </div>
        {depth === 'silicon' && (
          <div className="mono" style={{ fontSize: 11, color: '#f6e0a8' }}>
            Bottleneck next: {sim.dominantBottleneck}
          </div>
        )}
      </div>
    </div>
  );
}
