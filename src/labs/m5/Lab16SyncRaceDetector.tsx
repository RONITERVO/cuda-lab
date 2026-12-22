import { useEffect, useState } from 'react';
import { Shield, ShieldAlert } from 'lucide-react';
import { simulateTiledSyncRaces } from '../../sim/barriersAndRaces';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab16SyncRaceDetector({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [barrier1, setBarrier1] = useState(true);
  const [barrier2, setBarrier2] = useState(true);
  const [warp0Speed, setWarp0Speed] = useState(3); // Fast
  const [warp1Speed, setWarp1Speed] = useState(1); // Slow

  useEffect(() => {
    if (stageIndex === 0) {
      setBarrier1(true);
      setBarrier2(true);
      setWarp0Speed(3);
      setWarp1Speed(1);
    } else if (stageIndex === 1) {
      setBarrier1(true);
      setBarrier2(true);
      setWarp0Speed(3);
      setWarp1Speed(1);
    } else {
      setBarrier1(false);
      setBarrier2(false);
      setWarp0Speed(3);
      setWarp1Speed(1);
    }
  }, [stageIndex]);

  const sim = simulateTiledSyncRaces(barrier1, barrier2, warp0Speed, warp1Speed);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (sim.raceType === 'RAW' || sim.raceType === 'RAW+WAR') {
        onTriggerMisconception('raw-caught', sim.diagnosis);
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (barrier1 && !barrier2 && sim.raceType === 'WAR') {
        onTriggerMisconception('war-caught', sim.diagnosis);
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (barrier1 && barrier2 && warp0Speed !== warp1Speed && sim.corruptedCount === 0) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (!barrier1 || !barrier2) {
        onTriggerMisconception('need-both-barriers', sim.diagnosis);
      }
    }
  }, [barrier1, barrier2, warp0Speed, warp1Speed, sim.raceType, sim.corruptedCount, sim.diagnosis, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Live Dual-Warp Shared Tile & Output Corruption Visualizer */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            2-WARP SHARED TILE OUTPUT CELLS (TILE 0 + TILE 1)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.corruptedCount === 0 ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.raceType === 'none' ? 'RACE-FREE' : `HAZARD: ${sim.raceType}!`}
          </span>
        </div>

        {/* 8 Tile Output Cells */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {sim.cells.map((cell) => (
            <div
              key={cell.index}
              style={{
                padding: '7px 6px',
                borderRadius: 6,
                background: cell.corrupted ? 'rgba(242,92,84,0.22)' : 'rgba(118,185,0,0.14)',
                border: `1.5px solid ${cell.corrupted ? '#f25c54' : '#2fb59a'}`,
                textAlign: 'center',
              }}
            >
              <div className="mono" style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                Cell[{cell.index}] ({cell.index < 4 ? 'W0' : 'W1'})
              </div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 800, color: cell.corrupted ? '#f7cfcc' : '#e6f3cc' }}>
                {cell.actualValue}
              </div>
              <div className="mono" style={{ fontSize: 9.5, fontWeight: 700, color: cell.corrupted ? '#f25c54' : '#76b900' }}>
                {cell.corrupted ? `${cell.hazard}! (exp ${cell.expectedValue})` : `OK (${cell.expectedValue})`}
              </div>
            </div>
          ))}
        </div>

        {/* Visual Phase Pipeline */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto 1fr', alignItems: 'center', gap: 4, fontSize: 10 }}>
          <div className="mono" style={{ padding: '6px 4px', borderRadius: 7, background: '#222222', border: '1px solid #4ea8de', textAlign: 'center', color: '#e3f0fa' }}>
            Load T0
          </div>
          <div className="mono" style={{ padding: '6px 5px', borderRadius: 7, background: barrier1 ? 'rgba(118,185,0,0.2)' : 'rgba(242,92,84,0.25)', border: `1.5px solid ${barrier1 ? '#76b900' : '#f25c54'}`, color: barrier1 ? '#d4eaa8' : '#f7cfcc', fontWeight: 800 }}>
            {barrier1 ? 'B1 ON' : 'NO B1'}
          </div>
          <div className="mono" style={{ padding: '6px 4px', borderRadius: 7, background: '#11221e', border: '1px solid #2fb59a', textAlign: 'center', color: '#d4eaa8' }}>
            Compute T0
          </div>
          <div className="mono" style={{ padding: '6px 5px', borderRadius: 7, background: barrier2 ? 'rgba(118,185,0,0.2)' : 'rgba(242,92,84,0.25)', border: `1.5px solid ${barrier2 ? '#76b900' : '#f25c54'}`, color: barrier2 ? '#d4eaa8' : '#f7cfcc', fontWeight: 800 }}>
            {barrier2 ? 'B2 ON' : 'NO B2'}
          </div>
          <div className="mono" style={{ padding: '6px 4px', borderRadius: 7, background: '#1b1428', border: '1px solid #a77ee6', textAlign: 'center', color: '#e6dcf7' }}>
            Load T1
          </div>
        </div>

        {depth !== 'intuition' && (
          <div style={{ fontSize: 11.5, color: sim.corruptedCount > 0 ? '#f7cfcc' : 'var(--text-secondary)' }}>
            {sim.diagnosis}
          </div>
        )}
      </div>

      {/* Independent Barrier Switches + Warp Speed Skew */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${barrier1 ? 'ok' : 'err'}`}
            style={{ flex: 1, justifyContent: 'center', minHeight: 46 }}
            onClick={() => { setBarrier1((b) => !b); onHighlightToken('b1'); }}
          >
            {barrier1 ? <Shield size={15} /> : <ShieldAlert size={15} />}
            <span>Barrier 1 (Post-Load): {barrier1 ? 'ON' : 'OFF'}</span>
          </button>
          <button
            type="button"
            className={`chip-btn ${barrier2 ? 'ok' : 'err'}`}
            style={{ flex: 1, justifyContent: 'center', minHeight: 46 }}
            onClick={() => { setBarrier2((b) => !b); onHighlightToken('b2'); }}
          >
            {barrier2 ? <Shield size={15} /> : <ShieldAlert size={15} />}
            <span>Barrier 2 (Post-Compute): {barrier2 ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="slider-field">
            <div className="slider-header">
              <span>Warp 0 Speed</span>
              <span className="mono" style={{ color: 'var(--c-reg)' }}>
                {warp0Speed === 3 ? 'Fast' : warp0Speed === 2 ? 'Med' : 'Slow'}
              </span>
            </div>
            <input type="range" min={1} max={3} value={warp0Speed} onChange={(e) => setWarp0Speed(Number(e.target.value))} />
          </div>
          <div className="slider-field">
            <div className="slider-header">
              <span>Warp 1 Speed</span>
              <span className="mono" style={{ color: 'var(--c-shared)' }}>
                {warp1Speed === 3 ? 'Fast' : warp1Speed === 2 ? 'Med' : 'Slow'}
              </span>
            </div>
            <input type="range" min={1} max={3} value={warp1Speed} onChange={(e) => setWarp1Speed(Number(e.target.value))} />
          </div>
        </div>
      </div>
    </div>
  );
}
