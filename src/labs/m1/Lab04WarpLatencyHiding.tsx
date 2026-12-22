import { useEffect, useState } from 'react';
import { simulateWarpLatencyHiding } from '../../sim/execution';
import { CycleScrubber } from '../../components/CycleScrubber';
import type { LabRuntimeProps } from '../../curriculum/types';

const WARP_COLORS = ['#4ea8de', '#76b900', '#f2b134', '#4ea8de', '#b99aec', '#d670a8', '#e8833a', '#a9d65a'];

export function Lab04WarpLatencyHiding({
  stageIndex,
  depth,
  sandboxMode,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [activeWarps, setActiveWarps] = useState(1);
  const [memLatency, setMemLatency] = useState(12);
  const [cycle, setCycle] = useState(35);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setActiveWarps(1);
      setMemLatency(12);
    } else if (stageIndex === 1) {
      setActiveWarps(4);
      setMemLatency(12);
    } else {
      setActiveWarps(3);
      setMemLatency(20);
    }
    setCycle(35);
    setPlaying(false);
  }, [stageIndex]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setCycle((c) => (c >= 35 ? 0 : c + 1));
    }, 180);
    return () => window.clearInterval(id);
  }, [playing]);

  const sim = simulateWarpLatencyHiding(activeWarps, memLatency, 3, 36);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (sim.aluUtilizationPct >= 90) {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (activeWarps === 1) {
        onTriggerMisconception(
          'single-warp-stall',
          `With only 1 warp, the SM stalls ${sim.stallCycles}/36 cycles waiting on HBM. Add resident warps to hide latency.`
        );
      }
    } else if (stageIndex === 1) {
      if (memLatency >= 20 && activeWarps <= 4 && sim.stallCycles > 0) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (memLatency === 20 && activeWarps === sim.warpsNeededToHideLatency) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (memLatency === 20 && activeWarps < sim.warpsNeededToHideLatency) {
        onTriggerMisconception(
          'not-enough-warps',
          `${activeWarps} warps leave ${sim.stallCycles} red stall bubbles at 20-cycle latency — add more warps.`
        );
      } else if (memLatency === 20 && activeWarps > sim.warpsNeededToHideLatency) {
        onTriggerMisconception(
          'too-many-warps',
          `Zero stalls achieved. Now dial back to the EXACT minimum (${sim.warpsNeededToHideLatency} warps) needed for 20-cycle latency.`
        );
      }
    }
  }, [activeWarps, memLatency, sim.aluUtilizationPct, sim.stallCycles, sim.warpsNeededToHideLatency, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const currentSlot = sim.slots[cycle];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Live 36-Cycle SM Scheduler Ribbon */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>SM ISSUE TIMELINE (36 CYCLES)</span>
          <span className="mono" style={{ color: currentSlot?.action === 'stall' ? 'var(--c-err)' : 'var(--c-ok)' }}>
            C{cycle}: {currentSlot?.action === 'stall' ? 'STALL BUBBLE' : `W${currentSlot?.ownerWarp} ${currentSlot?.action.toUpperCase()}`}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 4 }}>
          {sim.slots.map((slot) => {
            const visible = slot.cycle <= cycle;
            const isCurrent = slot.cycle === cycle;
            const color =
              slot.ownerWarp === null
                ? '#f25c54'
                : WARP_COLORS[slot.ownerWarp % WARP_COLORS.length];
            return (
              <button
                key={slot.cycle}
                type="button"
                onClick={() => { setPlaying(false); setCycle(slot.cycle); }}
                style={{
                  height: 36,
                  borderRadius: 6,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: visible ? 1 : 0.25,
                  background:
                    slot.action === 'stall'
                      ? 'rgba(242,92,84,0.2)'
                      : slot.action === 'issue-load'
                        ? 'rgba(167,126,230,0.22)'
                        : `${color}28`,
                  border: `${isCurrent ? '2px' : '1px'} solid ${
                    isCurrent ? '#ffffff' : slot.action === 'stall' ? '#f25c54' : color
                  }`,
                }}
              >
                <span className="mono" style={{ fontSize: 10, fontWeight: 800, color: slot.action === 'stall' ? '#f7cfcc' : color }}>
                  {slot.action === 'stall' ? 'WAIT' : `W${slot.ownerWarp}`}
                </span>
                <span className="mono" style={{ fontSize: 8.5, color: 'var(--text-muted)' }}>
                  {slot.action === 'issue-load' ? 'LD' : slot.action === 'compute' ? 'ALU' : '—'}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 12, fontSize: 11, flexWrap: 'wrap', color: 'var(--text-secondary)' }}>
          <span><strong style={{ color: '#76b900' }}>ALU</strong> = Compute</span>
          <span><strong style={{ color: '#b99aec' }}>LD</strong> = Issue HBM Load</span>
          <span><strong style={{ color: '#f25c54' }}>WAIT</strong> = Red Stall Bubble</span>
        </div>
      </div>

      <CycleScrubber
        cycle={cycle}
        maxCycle={35}
        playing={playing}
        onTogglePlay={() => setPlaying((p) => !p)}
        onChangeCycle={(c) => { setPlaying(false); setCycle(c); }}
        onReset={() => { setPlaying(false); setCycle(0); }}
      />

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">SM Utilization</span>
          <span className={`metric-value ${sim.aluUtilizationPct >= 88 ? 'ok' : 'err'}`}>
            {sim.aluUtilizationPct}%
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Stall Cycles</span>
          <span className={`metric-value ${sim.stallCycles === 0 ? 'ok' : 'err'}`}>
            {sim.stallCycles}
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Min Warps Needed</span>
            <span className="metric-value reg">{sim.warpsNeededToHideLatency}</span>
          </div>
        )}
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Formula</span>
            <span className="mono" style={{ fontSize: 11, color: '#f6e0a8' }}>
              ceil({memLatency}/4)+1={sim.warpsNeededToHideLatency}
            </span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Resident Warps on SM</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{activeWarps} warps ({activeWarps * 32} threads)</span>
          </div>
          <input
            type="range"
            min={1}
            max={8}
            value={activeWarps}
            onChange={(e) => setActiveWarps(Number(e.target.value))}
          />
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Memory Wait Latency</span>
            <span className="mono" style={{ color: 'var(--c-global)' }}>{memLatency} cycles</span>
          </div>
          <input
            type="range"
            min={8}
            max={24}
            step={4}
            value={memLatency}
            onChange={(e) => setMemLatency(Number(e.target.value))}
          />
        </div>
      </div>
    </div>
  );
}
