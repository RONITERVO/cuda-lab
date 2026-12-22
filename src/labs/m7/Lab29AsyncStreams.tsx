import { useEffect, useState } from 'react';
import { simulateAsyncStreams } from '../../sim/streams';
import type { LabRuntimeProps } from '../../curriculum/types';

const STREAM_COLORS = ['#4ea8de', '#2fb59a', '#a77ee6', '#f2b134'];

export function Lab29AsyncStreams({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [numStreams, setNumStreams] = useState(1);
  const [pinnedMemory, setPinnedMemory] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setNumStreams(1);
      setPinnedMemory(false);
    } else if (stageIndex === 1) {
      setNumStreams(4);
      setPinnedMemory(false);
    } else {
      setNumStreams(2);
      setPinnedMemory(false);
    }
  }, [stageIndex]);

  const sim = simulateAsyncStreams(numStreams, pinnedMemory, 12, 12, 12);
  const maxMs = sim.serialBaselineMs;

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (numStreams === 4 && !pinnedMemory) {
        onTriggerMisconception('pageable-serializes', sim.diagnosis);
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (pinnedMemory && numStreams >= 2 && sim.overlapAchieved) {
        onClearDiagnostic();
        onStageComplete(1);
      } else if (!pinnedMemory) {
        onTriggerMisconception('enable-pinned', sim.diagnosis);
      }
    } else if (stageIndex === 2) {
      if (pinnedMemory && numStreams === 4 && sim.speedup >= 1.9) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (!pinnedMemory) {
        onTriggerMisconception('need-pinned-master', 'Switch to Pinned Host Memory (cudaMallocHost) AND use 4 streams to hit 2.0x overlap speedup.');
      }
    }
  }, [numStreams, pinnedMemory, sim.overlapAchieved, sim.speedup, sim.diagnosis, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const tracks: { kind: 'H2D' | 'KERNEL' | 'D2H'; label: string }[] = [
    { kind: 'H2D', label: 'DMA H2D' },
    { kind: 'KERNEL', label: 'SM GPU' },
    { kind: 'D2H', label: 'DMA D2H' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Multi-Engine Async Gantt Waterfall */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            HARDWARE ENGINE TIMELINE (0 → {maxMs} ms)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.overlapAchieved ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.totalWallClockMs} ms ({sim.speedup}x)
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {tracks.map((tr) => {
            const segs = sim.segments.filter((s) => s.kind === tr.kind);
            return (
              <div key={tr.kind} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="mono" style={{ width: 58, fontSize: 10.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  {tr.label}
                </span>
                <div
                  style={{
                    flex: 1,
                    height: 32,
                    position: 'relative',
                    background: '#111111',
                    border: '1px solid var(--border-trace)',
                    borderRadius: 5,
                    overflow: 'hidden',
                  }}
                >
                  {segs.map((seg, i) => {
                    const leftPct = (seg.startMs / maxMs) * 100;
                    const widthPct = ((seg.endMs - seg.startMs) / maxMs) * 100;
                    const color = STREAM_COLORS[seg.streamId % STREAM_COLORS.length];
                    return (
                      <div
                        key={i}
                        className="mono"
                        style={{
                          position: 'absolute',
                          left: `${leftPct}%`,
                          width: `${Math.max(4, widthPct - 0.6)}%`,
                          top: 3,
                          bottom: 3,
                          borderRadius: 5,
                          background: `${color}35`,
                          border: `1.5px solid ${color}`,
                          color: '#f2f2f2',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 800,
                        }}
                      >
                        S{seg.streamId}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Finish Line Comparison */}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }} className="mono">
          <span>0 ms</span>
          <span style={{ color: sim.overlapAchieved ? 'var(--c-ok)' : 'var(--c-warn)' }}>
            Done @ {sim.totalWallClockMs} ms (saved {(maxMs - sim.totalWallClockMs).toFixed(0)} ms)
          </span>
          <span>{maxMs} ms</span>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Wall Time</span>
          <span className={`metric-value ${sim.overlapAchieved ? 'ok' : 'warn'}`}>
            {sim.totalWallClockMs} ms
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Speedup</span>
          <span className="metric-value reg">{sim.speedup}x</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Host Memory</span>
          <span className={`metric-value ${pinnedMemory ? 'ok' : 'err'}`}>
            {pinnedMemory ? 'Pinned' : 'Pageable'}
          </span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Async Engines</span>
            <span className="metric-value shared">{sim.overlapAchieved ? '3 Active' : '1 Serial'}</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>CUDA Streams (K chunks):</span>
          <div className="seg-group">
            {[1, 2, 3, 4].map((k) => (
              <button
                key={k}
                type="button"
                className={`seg-btn ${numStreams === k ? 'active' : ''}`}
                onClick={() => { setNumStreams(k); onHighlightToken('streams'); }}
              >
                {k} Stream{k > 1 ? 's' : ''}
              </button>
            ))}
          </div>
        </div>

        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${!pinnedMemory ? 'err' : ''}`}
            style={{ flex: 1, flexDirection: 'column', gap: 2, padding: '8px 10px' }}
            onClick={() => { setPinnedMemory(false); onHighlightToken('pinned'); }}
          >
            <span>Pageable Host RAM</span>
            <span className="mono" style={{ fontSize: 10.5, opacity: 0.85 }}>malloc()</span>
          </button>
          <button
            type="button"
            className={`chip-btn ${pinnedMemory ? 'ok' : ''}`}
            style={{ flex: 1, flexDirection: 'column', gap: 2, padding: '8px 10px' }}
            onClick={() => { setPinnedMemory(true); onHighlightToken('pinned'); }}
          >
            <span>Pinned Host RAM</span>
            <span className="mono" style={{ fontSize: 10.5, opacity: 0.85 }}>cudaMallocHost()</span>
          </button>
        </div>
      </div>
    </div>
  );
}
