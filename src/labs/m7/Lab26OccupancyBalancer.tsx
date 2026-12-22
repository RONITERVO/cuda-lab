import { useEffect, useState } from 'react';
import { computeSmOccupancy } from '../../sim/occupancy';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab26OccupancyBalancer({
  stageIndex,
  depth,
  sandboxMode,
  gpu,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [threadsPerBlock, setThreadsPerBlock] = useState(256);
  const [regsPerThread, setRegsPerThread] = useState(32);
  const [sharedKb, setSharedKb] = useState(0);
  const [highReuseMode, setHighReuseMode] = useState(false);

  useEffect(() => {
    setHighReuseMode(false);
    if (stageIndex === 0) {
      setThreadsPerBlock(256);
      setRegsPerThread(32);
      setSharedKb(0);
    } else if (stageIndex === 1) {
      setThreadsPerBlock(256);
      setRegsPerThread(32);
      setSharedKb(0);
    } else {
      setThreadsPerBlock(256);
      setRegsPerThread(32);
      setSharedKb(16);
      setHighReuseMode(false);
    }
  }, [stageIndex]);

  // High reuse (register blocking) uses >=64 regs/thread to boost ILP/data reuse ~1.5x
  const ilpFactor = highReuseMode && regsPerThread >= 64 ? 1.55 : 1.0;
  const sim = computeSmOccupancy(threadsPerBlock, regsPerThread, sharedKb * 1024, ilpFactor, gpu);
  const baseline100 = computeSmOccupancy(256, 32, 0, 1.0, gpu);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (sim.limiter === 'registers' && sim.occupancyPct <= 25) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (sim.limiter === 'shared-memory' && sharedKb >= 48) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (
        highReuseMode &&
        sim.occupancyPct <= 55 &&
        sim.estimatedThroughputScore > baseline100.estimatedThroughputScore
      ) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (sim.isRegisterSpilling) {
        onTriggerMisconception(
          'occ-spill',
          `Over 255 regs/thread spills ${sim.spilledRegsPerThread} regs into slow Local DRAM — dial back to 64–128 regs.`
        );
      }
    }
  }, [threadsPerBlock, regsPerThread, sharedKb, highReuseMode, sim.limiter, sim.occupancyPct, sim.estimatedThroughputScore, sim.isRegisterSpilling, sim.spilledRegsPerThread, baseline100.estimatedThroughputScore, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const tanks = [
    {
      id: 'warps',
      label: 'Warp Slots',
      maxBlocks: sim.blocksLimitedByWarps,
      detail: `${sim.activeWarpsPerSm}/64 warps`,
      color: '#4ea8de',
    },
    {
      id: 'blocks',
      label: 'SM Block Cap',
      maxBlocks: sim.blocksLimitedBySmMax,
      detail: `${sim.activeBlocksPerSm}/32 blks`,
      color: '#8c95e8',
    },
    {
      id: 'registers',
      label: 'Register File',
      maxBlocks: sim.blocksLimitedByRegs,
      detail: `${regsPerThread} regs/t`,
      color: '#4ea8de',
    },
    {
      id: 'shared-memory',
      label: 'Shared SRAM',
      maxBlocks: sim.blocksLimitedByShared,
      detail: `${sharedKb} KB/blk`,
      color: '#2fb59a',
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 4-Ceiling SM Resource Tank Visualizer */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            4 SM HARDWARE CEILINGS (LOWEST LIMIT GOVERNS)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: 'var(--c-warn)' }}>
            LIMITER: {sim.limiter.toUpperCase()}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {tanks.map((t) => {
            const isLimiter = sim.limiter === t.id;
            const pct = Math.min(100, ((t.maxBlocks * sim.warpsPerBlock) / 64) * 100);
            return (
              <div
                key={t.id}
                style={{
                  padding: 8,
                  borderRadius: 6,
                  background: isLimiter ? 'rgba(242,92,84,0.12)' : '#141414',
                  border: `1.5px solid ${isLimiter ? '#f25c54' : t.color}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, textAlign: 'center', color: isLimiter ? '#f7cfcc' : 'var(--text-secondary)' }}>
                  {t.label}
                </span>
                {/* Vertical fill bar */}
                <div
                  style={{
                    width: '100%',
                    height: 68,
                    borderRadius: 6,
                    background: '#1c1c1c',
                    display: 'flex',
                    alignItems: 'flex-end',
                    overflow: 'hidden',
                    padding: 2,
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: `${Math.max(8, pct)}%`,
                      borderRadius: 4,
                      background: isLimiter ? '#f25c54' : t.color,
                      transition: 'height 0.2s',
                    }}
                  />
                </div>
                <span className="mono" style={{ fontSize: 11, fontWeight: 800, color: isLimiter ? '#f25c54' : t.color }}>
                  {t.maxBlocks} blks
                </span>
                <span className="mono" style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                  {t.detail}
                </span>
              </div>
            );
          })}
        </div>

        {/* Occupancy vs. Actual Throughput Nuance Bar */}
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 6,
            background: '#101010',
            border: '1px solid var(--border-trace)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          <span style={{ fontSize: 12 }}>
            SM Occupancy: <strong className="mono" style={{ color: 'var(--c-reg)' }}>{sim.occupancyPct}%</strong> ({sim.activeWarpsPerSm}/64 warps)
          </span>
          <span style={{ fontSize: 12 }}>
            Est. Throughput Score:{' '}
            <strong className="mono" style={{ color: sim.estimatedThroughputScore > 100 ? 'var(--c-ok)' : 'var(--c-warn)' }}>
              {sim.estimatedThroughputScore}
            </strong>{' '}
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>(100%-occ baseline = {baseline100.estimatedThroughputScore})</span>
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Registers / Thread</span>
            <span className="mono" style={{ color: sim.isRegisterSpilling ? 'var(--c-err)' : 'var(--c-reg)' }}>
              {regsPerThread} regs
            </span>
          </div>
          <input
            type="range"
            min={16}
            max={272}
            step={16}
            value={regsPerThread}
            onChange={(e) => { setRegsPerThread(Number(e.target.value)); onHighlightToken('caps'); }}
          />
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Shared Memory / Block</span>
            <span className="mono" style={{ color: 'var(--c-shared)' }}>{sharedKb} KB</span>
          </div>
          <input
            type="range"
            min={0}
            max={48}
            step={8}
            value={sharedKb}
            onChange={(e) => { setSharedKb(Number(e.target.value)); onHighlightToken('caps'); }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Threads / Block:</span>
          <div className="seg-group">
            {[64, 128, 256, 512].map((t) => (
              <button
                key={t}
                type="button"
                className={`seg-btn ${threadsPerBlock === t ? 'active' : ''}`}
                onClick={() => setThreadsPerBlock(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className={`chip-btn ${highReuseMode ? 'ok' : ''}`}
          style={{ width: '100%', justifyContent: 'center' }}
          onClick={() => {
            const next = !highReuseMode;
            setHighReuseMode(next);
            if (next && regsPerThread < 64) setRegsPerThread(64);
            onHighlightToken('tradeoff');
          }}
        >
          Register-Blocked Reuse (Needs &ge;64 regs/t): {highReuseMode ? 'ENABLED (+55% ILP)' : 'OFF'}
        </button>

        {depth === 'silicon' && (
          <div className="mono" style={{ fontSize: 10.5, color: '#f6e0a8' }}>
            ActiveBlocks = min({sim.blocksLimitedByWarps}, {sim.blocksLimitedBySmMax}, {sim.blocksLimitedByRegs}, {sim.blocksLimitedByShared}) = {sim.activeBlocksPerSm} blocks/SM
          </div>
        )}
      </div>
    </div>
  );
}
