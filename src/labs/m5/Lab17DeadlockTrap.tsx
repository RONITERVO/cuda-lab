import { useEffect, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { simulateBranchDeadlock, type BarrierPlacement } from '../../sim/barriersAndRaces';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab17DeadlockTrap({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [placement, setPlacement] = useState<BarrierPlacement>('outside-after');
  const [threshold, setThreshold] = useState(16);

  useEffect(() => {
    if (stageIndex === 0) {
      setPlacement('outside-after');
      setThreshold(16);
    } else if (stageIndex === 1) {
      setPlacement('inside-if');
      setThreshold(16);
    } else {
      setPlacement('inside-if');
      setThreshold(16);
    }
  }, [stageIndex]);

  const sim = simulateBranchDeadlock(placement, threshold, 32);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (sim.deadlocked) {
        onTriggerMisconception('deadlock-triggered', sim.diagnosis);
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (placement === 'inside-if' && threshold === 32 && !sim.deadlocked) {
        onTriggerMisconception(
          'masked-deadlock',
          'Subtle hazard: at `tid < 32` all threads entered the branch so it DIDN\'T hang — yet on the final odd-sized block of a real array, it will deadlock the whole GPU.'
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (placement === 'outside-after' && threshold === 16 && !sim.deadlocked) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (sim.deadlocked) {
        onTriggerMisconception('still-deadlocked', sim.diagnosis);
      }
    }
  }, [placement, threshold, sim.deadlocked, sim.diagnosis, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Visual 32-Thread Block Barrier Gate Status */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            BLOCK BARRIER HARDWARE COUNTER (32 THREADS)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.deadlocked ? 'var(--c-err)' : 'var(--c-ok)' }}>
            {sim.deadlocked ? 'GPU FROZEN (DEADLOCK)' : 'RELEASED (32/32)'}
          </span>
        </div>

        {/* Visual Gate Counter */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 6,
            background: sim.deadlocked ? 'rgba(242,92,84,0.18)' : 'rgba(118,185,0,0.14)',
            border: `2px solid ${sim.deadlocked ? '#f25c54' : '#76b900'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {sim.deadlocked ? <Lock size={20} color="#f25c54" /> : <Unlock size={20} color="#76b900" />}
            <div>
              <div className="mono" style={{ fontSize: 12.5, fontWeight: 800 }}>
                __syncthreads() Arrival Counter: {sim.arrivedCount} / 32
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {sim.deadlocked
                  ? `Waiting forever for ${sim.skippedCount} threads that skipped the branch.`
                  : 'All 32 threads arrived — hardware counter resets and block continues.'}
              </div>
            </div>
          </div>
        </div>

        {/* 32-Thread Status Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 3 }}>
          {sim.laneStates.map((st, tid) => (
            <div
              key={tid}
              className="mono"
              style={{
                height: 30,
                borderRadius: 5,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 9,
                fontWeight: 700,
                background:
                  st === 'passed'
                    ? 'rgba(118,185,0,0.22)'
                    : st === 'waiting-forever'
                      ? 'rgba(242,92,84,0.28)'
                      : 'rgba(100,116,139,0.2)',
                border: `1px solid ${
                  st === 'passed' ? '#76b900' : st === 'waiting-forever' ? '#f25c54' : '#575757'
                }`,
                color: st === 'passed' ? '#e6f3cc' : st === 'waiting-forever' ? '#f7cfcc' : '#a3a3a3',
              }}
            >
              <span>T{tid}</span>
              <span style={{ fontSize: 7.5 }}>
                {st === 'passed' ? 'GO' : st === 'waiting-forever' ? 'WAIT' : 'EXIT'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Placement Controls */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Move <span className="mono">__syncthreads()</span> Location:
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${placement === 'inside-if' ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setPlacement('inside-if'); onHighlightToken('inside'); }}
          >
            Inside <span className="mono">if (tid &lt; {threshold})</span>
          </button>
          <button
            type="button"
            className={`chip-btn ${placement === 'inside-else' ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setPlacement('inside-else'); onHighlightToken('inside'); }}
          >
            Inside <span className="mono">else</span>
          </button>
          <button
            type="button"
            className={`chip-btn ${placement === 'outside-after' ? 'ok' : ''}`}
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => { setPlacement('outside-after'); onHighlightToken('outside'); }}
          >
            Outside After Branch (Uniform Convergence)
          </button>
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Branch Threshold (<span className="mono">tid &lt; {threshold}</span>)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{threshold} / 32 threads enter if</span>
          </div>
          <input
            type="range"
            min={8}
            max={32}
            step={8}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
          />
        </div>
        {depth === 'silicon' && (
          <div className="mono" style={{ fontSize: 11, color: '#f6e0a8' }}>
            Hardware BAR.SYNC waits for all active warps in the CTA (block); partial arrival hangs the SM until OS watchdog resets the GPU!
          </div>
        )}
      </div>
    </div>
  );
}
