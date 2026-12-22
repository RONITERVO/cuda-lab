import { useEffect, useState } from 'react';
import { simulateDoubleBuffering } from '../../sim/tensorCores';
import { evaluateRoofline } from '../../sim/roofline';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab31DoubleBuffering({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [doubleBuffered, setDoubleBuffered] = useState(false);
  const [tileCount, setTileCount] = useState(4);
  const [loadCycles, setLoadCycles] = useState(10);
  const [computeCycles, setComputeCycles] = useState(10);

  useEffect(() => {
    if (stageIndex === 0) {
      setDoubleBuffered(false);
      setTileCount(4);
      setLoadCycles(10);
      setComputeCycles(10);
    } else if (stageIndex === 1) {
      setDoubleBuffered(false);
      setTileCount(4);
    } else {
      setDoubleBuffered(true);
      setTileCount(3);
      setLoadCycles(10);
      setComputeCycles(10);
    }
  }, [stageIndex]);

  const sim = simulateDoubleBuffering(tileCount, loadCycles, computeCycles, doubleBuffered);
  const maxCyc = sim.singleBufferCycles;

  useEffect(() => {
    onUpdateRoofline?.(
      evaluateRoofline(
        doubleBuffered ? 'Double-Buffered MMA' : 'Single-Buffer MMA',
        200,
        1,
        true,
        sim.computeUtilizationPct / 100
      )
    );
  }, [doubleBuffered, sim.computeUtilizationPct]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (!doubleBuffered && sim.computeUtilizationPct <= 55) {
        onTriggerMisconception(
          'single-buffer-bubbles',
          `Single-buffer tiling leaves Tensor Cores idle ${(100 - sim.computeUtilizationPct).toFixed(0)}% of the time waiting on each global load.`
        );
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (doubleBuffered && sim.speedup >= 1.4) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (doubleBuffered && tileCount >= 6 && sim.computeUtilizationPct >= 80) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [doubleBuffered, tileCount, sim.computeUtilizationPct, sim.speedup, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Ping-Pong Dual Buffer Conveyor Gantt */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            {doubleBuffered ? 'PING-PONG DUAL BUFFER (cp.async + MMA)' : 'SINGLE BUFFER (SEQUENTIAL LOAD -> COMPUTE)'}
          </span>
          <span className="mono" style={{ fontWeight: 800, color: doubleBuffered ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.totalCycles} cyc ({sim.speedup}x)
          </span>
        </div>

        {/* Track 1: Global -> Buffer 0 Load */}
        {[
          { label: 'SRAM Buf 0', kind: 'load', slot: 0, color: '#4ea8de' },
          ...(doubleBuffered
            ? [{ label: 'SRAM Buf 1', kind: 'load', slot: 1, color: '#a77ee6' }]
            : []),
          { label: 'Tensor ALU', kind: 'compute', slot: -1, color: '#f2b134' },
        ].map((row) => (
          <div key={row.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ width: 68, fontSize: 10, fontWeight: 700, color: row.color }}>
              {row.label}
            </span>
            <div
              style={{
                flex: 1,
                height: 30,
                position: 'relative',
                background: '#111111',
                border: '1px solid var(--border-trace)',
                borderRadius: 7,
                overflow: 'hidden',
              }}
            >
              {sim.stages
                .filter((st) => row.kind === 'compute' || st.bufferSlot === row.slot)
                .map((st) => {
                  const start = row.kind === 'compute' ? st.computeStart : st.loadStart;
                  const end = row.kind === 'compute' ? st.computeEnd : st.loadEnd;
                  const leftPct = (start / maxCyc) * 100;
                  const widthPct = ((end - start) / maxCyc) * 100;
                  return (
                    <div
                      key={`${row.label}-${st.tileIdx}`}
                      className="mono"
                      style={{
                        position: 'absolute',
                        left: `${leftPct}%`,
                        width: `${Math.max(4, widthPct - 0.5)}%`,
                        top: 3,
                        bottom: 3,
                        borderRadius: 5,
                        background: `${row.color}34`,
                        border: `1.5px solid ${row.color}`,
                        color: '#f2f2f2',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 9.5,
                        fontWeight: 800,
                      }}
                    >
                      {row.kind === 'compute' ? `C${st.tileIdx}` : `L${st.tileIdx}`}
                    </div>
                  );
                })}
            </div>
          </div>
        ))}

        <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
          <span>0 cyc</span>
          <span style={{ color: doubleBuffered ? 'var(--c-ok)' : 'var(--c-err)' }}>
            Tensor ALU Busy: {sim.computeUtilizationPct}%
          </span>
          <span>{maxCyc} cyc</span>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Total Cycles</span>
          <span className={`metric-value ${doubleBuffered ? 'ok' : 'err'}`}>{sim.totalCycles}</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">ALU Busy</span>
          <span className={`metric-value ${sim.computeUtilizationPct >= 80 ? 'ok' : 'warn'}`}>
            {sim.computeUtilizationPct}%
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Speedup</span>
          <span className="metric-value reg">{sim.speedup}x</span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">SRAM Cost</span>
            <span className="metric-value shared">{doubleBuffered ? '2x SRAM' : '1x SRAM'}</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${!doubleBuffered ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setDoubleBuffered(false); onHighlightToken('pipe'); }}
          >
            Single Buffer (1x SRAM)
          </button>
          <button
            type="button"
            className={`chip-btn ${doubleBuffered ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setDoubleBuffered(true); onHighlightToken('buf2'); }}
          >
            Double Buffer cp.async (2x SRAM)
          </button>
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Tile Count (K loop iterations)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{tileCount} tiles</span>
          </div>
          <input
            type="range"
            min={2}
            max={8}
            value={tileCount}
            onChange={(e) => setTileCount(Number(e.target.value))}
          />
        </div>
      </div>
    </div>
  );
}
