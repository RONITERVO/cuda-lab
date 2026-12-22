import { useEffect, useState } from 'react';
import { simulateMatmul, NAIVE_MATMUL_CONFIG } from '../../sim/matmulClimb';
import { CycleScrubber } from '../../components/CycleScrubber';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab23ClimbTiled({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [useTiling, setUseTiling] = useState(false);
  const [tileSize, setTileSize] = useState(16);
  const [padding, setPadding] = useState(false);
  const [phase, setPhase] = useState(0); // Tile slide index 0..3
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setPhase(0);
    if (stageIndex === 0) {
      setUseTiling(false);
      setTileSize(16);
      setPadding(false);
    } else if (stageIndex === 1) {
      setUseTiling(true);
      setTileSize(32);
      setPadding(false);
    } else {
      setUseTiling(true);
      setTileSize(16);
      setPadding(false);
    }
  }, [stageIndex]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setPhase((p) => (p >= 3 ? 0 : p + 1)), 600);
    return () => window.clearInterval(id);
  }, [playing]);

  const sim = simulateMatmul({
    ...NAIVE_MATMUL_CONFIG,
    coalesced: true,
    useSharedTiling: useTiling,
    tileSize,
    sharedPadding: padding,
  });

  useEffect(() => {
    onUpdateRoofline?.(sim.roofline);
  }, [useTiling, tileSize, padding]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (useTiling && tileSize >= 16 && phase >= 2 && sim.sharedFitsInBlockLimit) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (useTiling && !sim.sharedFitsInBlockLimit) {
        onTriggerMisconception(
          'shared-limit-exceeded',
          `Launch failed: A ${tileSize}x${tileSize} tile pair needs ${(sim.sharedBytesPerBlock / 1024).toFixed(1)} KB of SRAM, exceeding the 48 KB/block hardware cap.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (useTiling && tileSize === 32 && padding && sim.sharedFitsInBlockLimit) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (!sim.sharedFitsInBlockLimit) {
        onTriggerMisconception(
          'tile-too-big',
          `Tile T=${tileSize} overflows 48 KB/block. Dial back to T = 32 with +1 Bank Padding.`
        );
      }
    }
  }, [useTiling, tileSize, padding, phase, sim.sharedFitsInBlockLimit, sim.sharedBytesPerBlock, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const sharedKb = sim.sharedBytesPerBlock / 1024;
  const sramPct = Math.min(100, (sharedKb / 48) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Sliding T x T Tile Window Visual */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            SLIDING TILE PHASE {phase + 1}/4 ({useTiling ? `${tileSize}x${tileSize} SRAM` : 'NO TILING'})
          </span>
          <span className="mono" style={{ fontWeight: 800, color: !sim.sharedFitsInBlockLimit ? 'var(--c-err)' : 'var(--c-ok)' }}>
            {!sim.sharedFitsInBlockLimit ? 'LAUNCH FAIL' : `${sim.achievedGflops.toLocaleString()} GF/s`}
          </span>
        </div>

        {/* 4x4 Super-Tile Grid representing A, B, and C */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          {/* Matrix A sliding right along row 1 */}
          <div style={{ padding: 6, borderRadius: 6, background: '#121212', border: '1px solid var(--border-trace)' }}>
            <div className="mono" style={{ fontSize: 9.5, color: 'var(--c-reg)', textAlign: 'center', marginBottom: 4 }}>A Tile[1,{phase}]</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2 }}>
              {Array.from({ length: 16 }, (_, i) => {
                const r = Math.floor(i / 4);
                const c = i % 4;
                const active = useTiling && r === 1 && c === phase;
                const done = useTiling && r === 1 && c < phase;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 3,
                      background: active ? '#2fb59a' : done ? 'rgba(118,185,0,0.28)' : '#232323',
                      border: active ? '1.5px solid #d4eaa8' : 'none',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Matrix B sliding down along col 2 */}
          <div style={{ padding: 6, borderRadius: 6, background: '#121212', border: '1px solid var(--border-trace)' }}>
            <div className="mono" style={{ fontSize: 9.5, color: 'var(--c-shared)', textAlign: 'center', marginBottom: 4 }}>B Tile[{phase},2]</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2 }}>
              {Array.from({ length: 16 }, (_, i) => {
                const r = Math.floor(i / 4);
                const c = i % 4;
                const active = useTiling && c === 2 && r === phase;
                const done = useTiling && c === 2 && r < phase;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 3,
                      background: active ? '#2fb59a' : done ? 'rgba(118,185,0,0.28)' : '#232323',
                      border: active ? '1.5px solid #d4eaa8' : 'none',
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Matrix C accumulating into Tile[1,2] */}
          <div style={{ padding: 6, borderRadius: 6, background: '#121212', border: '1px solid var(--border-trace)' }}>
            <div className="mono" style={{ fontSize: 9.5, color: 'var(--c-warn)', textAlign: 'center', marginBottom: 4 }}>C Output Tile</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2 }}>
              {Array.from({ length: 16 }, (_, i) => {
                const r = Math.floor(i / 4);
                const c = i % 4;
                const target = r === 1 && c === 2;
                return (
                  <div
                    key={i}
                    style={{
                      aspectRatio: '1',
                      borderRadius: 3,
                      background: target ? '#f2b134' : '#232323',
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Shared SRAM 48 KB Hardware Tank */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
            <span style={{ color: 'var(--text-secondary)' }}>Block Shared Memory Tank (As + Bs)</span>
            <span className="mono" style={{ color: sim.sharedFitsInBlockLimit ? 'var(--c-shared)' : 'var(--c-err)', fontWeight: 700 }}>
              {sharedKb.toFixed(1)} KB / 48.0 KB
            </span>
          </div>
          <div style={{ height: 10, background: '#232323', borderRadius: 2, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${sramPct}%`,
                background: sim.sharedFitsInBlockLimit ? '#2fb59a' : '#f25c54',
                transition: 'width 0.2s',
              }}
            />
          </div>
        </div>
      </div>

      <CycleScrubber
        cycle={phase}
        maxCycle={3}
        playing={playing}
        label="Tile Phase"
        onTogglePlay={() => setPlaying((p) => !p)}
        onChangeCycle={(p) => { setPlaying(false); setPhase(p); onHighlightToken('slide'); }}
        onReset={() => { setPlaying(false); setPhase(0); }}
      />

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">HBM Reduction</span>
          <span className="metric-value ok">{sim.globalTrafficReductionFactor}x less</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Throughput</span>
          <span className={`metric-value ${sim.sharedFitsInBlockLimit ? 'reg' : 'err'}`}>
            {sim.achievedGflops} GF/s
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">vs. Naive</span>
          <span className="metric-value ok">{sim.speedupVsNaive}x</span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">New AI</span>
            <span className="metric-value warn">{sim.roofline.arithmeticIntensity} FLOP/B</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${useTiling ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setUseTiling((v) => !v); onHighlightToken('sram'); }}
          >
            Shared Tiling: {useTiling ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`chip-btn ${padding ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setPadding((v) => !v); onHighlightToken('sram'); }}
          >
            +1 Bank Pad: {padding ? 'ON' : 'OFF'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Tile Width T:</span>
          <div className="seg-group">
            {[8, 16, 32, 96].map((t) => (
              <button
                key={t}
                type="button"
                className={`seg-btn ${tileSize === t ? 'active' : ''}`}
                onClick={() => { setTileSize(t); setUseTiling(true); }}
              >
                T={t}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
