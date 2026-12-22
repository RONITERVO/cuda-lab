import { useEffect, useState } from 'react';
import { simulateCpuVsGpu } from '../../sim/execution';
import type { LabRuntimeProps } from '../../curriculum/types';

// Log-spaced workload presets for smooth mobile scrubbing
const N_STEPS = [64, 256, 1024, 4096, 16384, 65536, 262144, 524288, 1048576, 2097152];

export function Lab01SiliconFloor({
  stageIndex,
  depth,
  sandboxMode,
  highlightedToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [nIdx, setNIdx] = useState(2); // 1,024 initially (CPU wins!)
  const [serialPct, setSerialPct] = useState(0);
  const [pulseTick, setPulseTick] = useState(0);

  // Reset stage-tailored starting configuration when stage changes
  useEffect(() => {
    if (stageIndex === 0) {
      setNIdx(1); // 256 -> CPU wins initially
      setSerialPct(0);
    } else if (stageIndex === 1) {
      setNIdx(7); // 524,288 -> GPU winning massively
      setSerialPct(0);
    } else {
      setNIdx(4); // 16,384
      setSerialPct(25);
    }
  }, [stageIndex]);

  useEffect(() => {
    const id = window.setInterval(() => setPulseTick((t) => (t + 1) % 16), 220);
    return () => window.clearInterval(id);
  }, []);

  const N = N_STEPS[nIdx];
  const sim = simulateCpuVsGpu(N, serialPct / 100, 16);

  // Evaluate stage goals & misconceptions
  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (sim.winner === 'gpu' && sim.speedup >= 2) {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (N < 16384) {
        onTriggerMisconception(
          'launch-overhead',
          `At N = ${N.toLocaleString()}, the GPU's ~18 us launch tax takes ${sim.launchOverheadPct.toFixed(0)}% of runtime — CPU finishes first.`
        );
      }
    } else if (stageIndex === 1) {
      if (N >= 500000 && sim.winner === 'cpu') {
        onClearDiagnostic();
        onStageComplete(1);
      } else if (N < 500000) {
        onTriggerMisconception(
          'keep-n-large',
          'Keep N >= 524K while testing the serial dependency chain so launch overhead isn\'t the reason'
        );
      }
    } else if (stageIndex === 2) {
      if (sim.speedup >= 25) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (serialPct >= 10) {
        onTriggerMisconception(
          'amdahl-serial',
          `Amdahl's Law: even ${serialPct}% serial work pins ${sim.serialBottleneckPct.toFixed(0)}% of GPU time onto a single slow lane.`
        );
      }
    }
  }, [N, serialPct, sim.winner, sim.speedup, sim.launchOverheadPct, sim.serialBottleneckPct, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const activeGpuLanes = serialPct > 35 ? 1 : Math.min(64, Math.max(4, Math.round(N / 4096)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Bespoke Dual Silicon Floor Visual */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* CPU 4-Core Row */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: highlightedToken === 'cpu' ? 'rgba(78,168,222,0.08)' : '#141414',
            border: '1px solid var(--border-trace)',
            borderLeft: `3px solid ${sim.winner === 'cpu' ? 'var(--c-ok)' : '#4ea8de'}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#4ea8de' }}>
              CPU — 4 Giant Low-Latency Cores
            </span>
            <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: sim.winner === 'cpu' ? 'var(--c-ok)' : 'var(--text-secondary)' }}>
              {sim.cpuTimeUs < 1000 ? `${sim.cpuTimeUs.toFixed(1)} us` : `${(sim.cpuTimeUs / 1000).toFixed(2)} ms`}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 8 }}>
            {[0, 1, 2, 3].map((core) => {
              const active = serialPct > 70 ? core === 0 : true;
              const pulsing = active && pulseTick % 4 === core;
              return (
                <div
                  key={core}
                  style={{
                    height: 32,
                    borderRadius: 4,
                    background: !active
                      ? '#202020'
                      : pulsing
                        ? 'rgba(78,168,222,0.42)'
                        : 'rgba(78,168,222,0.18)',
                    border: `1px solid ${active ? '#4ea8de' : '#262626'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    color: active ? '#e3f0fa' : '#575757',
                  }}
                >
                  C{core}
                </div>
              );
            })}
          </div>

          {/* Relative Time Race Bar */}
          <div style={{ height: 8, background: '#232323', borderRadius: 2, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.max(4, sim.cpuCyclesNormalized)}%`,
                background: sim.winner === 'cpu' ? 'var(--c-ok)' : '#4ea8de',
                transition: 'width 0.2s',
              }}
            />
          </div>
        </div>

        {/* GPU 64-Lane Massive Parallel Floor */}
        <div
          style={{
            padding: 12,
            borderRadius: 6,
            background: highlightedToken === 'gpu' || highlightedToken === 'launch' ? 'rgba(118,185,0,0.08)' : '#141414',
            border: '1px solid var(--border-trace)',
            borderLeft: `3px solid ${sim.winner === 'gpu' ? 'var(--c-ok)' : serialPct > 35 ? 'var(--c-err)' : 'var(--c-shared)'}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--c-shared)' }}>
              GPU — 64 SMs (Thousands of Parallel Lanes)
            </span>
            <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: sim.winner === 'gpu' ? 'var(--c-ok)' : 'var(--c-err)' }}>
              {sim.gpuTimeUs < 1000 ? `${sim.gpuTimeUs.toFixed(1)} us` : `${(sim.gpuTimeUs / 1000).toFixed(2)} ms`}
            </span>
          </div>

          {/* 64 SM Mini-Lanes */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(16, 1fr)', gap: 3, marginBottom: 8 }}>
            {Array.from({ length: 64 }, (_, i) => {
              const isBusy = i < activeGpuLanes;
              const isSerialStarved = serialPct > 35 && i > 0;
              const lit = isBusy && (i + pulseTick) % 3 !== 0;
              return (
                <div
                  key={i}
                  style={{
                    height: 11,
                    borderRadius: 2,
                    background: isSerialStarved
                      ? 'rgba(242,92,84,0.18)'
                      : !isBusy
                        ? '#232323'
                        : lit
                          ? '#76b900'
                          : '#2fb59a',
                    border: isSerialStarved ? '1px solid rgba(242,92,84,0.35)' : 'none',
                    transition: 'background 0.15s',
                  }}
                />
              );
            })}
          </div>

          <div style={{ height: 8, background: '#232323', borderRadius: 2, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.max(4, sim.gpuCyclesNormalized)}%`,
                background: sim.winner === 'gpu' ? 'var(--c-ok)' : 'var(--c-err)',
                transition: 'width 0.2s',
              }}
            />
          </div>
        </div>
      </div>

      {/* Live Telemetry */}
      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Winner</span>
          <span className={`metric-value ${sim.winner === 'gpu' ? 'ok' : 'warn'}`}>
            {sim.winner.toUpperCase()}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">GPU Speedup</span>
          <span className={`metric-value ${sim.speedup >= 1 ? 'ok' : 'err'}`}>
            {sim.speedup >= 1 ? `${sim.speedup.toFixed(1)}x` : `${sim.speedup.toFixed(2)}x`}
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Launch Tax</span>
            <span className="metric-value reg">{sim.launchOverheadPct.toFixed(0)}%</span>
          </div>
        )}
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Serial Bottleneck</span>
            <span className={`metric-value ${sim.serialBottleneckPct > 30 ? 'err' : 'ok'}`}>
              {sim.serialBottleneckPct.toFixed(0)}%
            </span>
          </div>
        )}
      </div>

      {/* Thumb-Zone Controls */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Workload Elements (N)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{N.toLocaleString()} items</span>
          </div>
          <input
            type="range"
            min={0}
            max={N_STEPS.length - 1}
            value={nIdx}
            onChange={(e) => setNIdx(Number(e.target.value))}
            aria-label="Workload elements N"
          />
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Serial Dependency Chain</span>
            <span className="mono" style={{ color: serialPct > 20 ? 'var(--c-err)' : 'var(--c-ok)' }}>
              {serialPct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={serialPct}
            onChange={(e) => setSerialPct(Number(e.target.value))}
            aria-label="Serial dependency percent"
          />
        </div>

        <div className="chip-row">
          <button type="button" className="chip-btn" onClick={() => { setNIdx(1); setSerialPct(0); }}>
            Tiny Job (256)
          </button>
          <button type="button" className="chip-btn" onClick={() => { setNIdx(7); setSerialPct(50); }}>
            Serial Chain (50%)
          </button>
          <button type="button" className="chip-btn" onClick={() => { setNIdx(9); setSerialPct(0); }}>
            2M Pixels (Parallel)
          </button>
        </div>
      </div>
    </div>
  );
}
