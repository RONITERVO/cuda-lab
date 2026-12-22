import { useEffect, useState } from 'react';
import { simulateWarpSpecialization, type HopperPipelineMode } from '../../sim/virtualSimtExecutor';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab35HopperTmaWarpSpec({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [mode, setMode] = useState<HopperPipelineMode>('symmetric-legacy');
  const [ringStages, setRingStages] = useState(2);
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    if (stageIndex === 0) {
      setMode('symmetric-legacy');
      setRingStages(2);
    } else if (stageIndex === 1) {
      setMode('tma-only');
      setRingStages(2);
    } else {
      setMode('warp-specialized-tma');
      setRingStages(1);
    }
  }, [stageIndex]);

  useEffect(() => {
    const id = window.setInterval(() => setPulse((p) => (p + 1) % 4), 450);
    return () => window.clearInterval(id);
  }, []);

  const sim = simulateWarpSpecialization(mode, ringStages, 'h100');

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (mode === 'tma-only' || mode === 'warp-specialized-tma') {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (mode === 'warp-specialized-tma' && ringStages === 1) {
        onTriggerMisconception(
          'single-stage-ring-starve',
          'With only 1 Ring Slot, Consumer Warps lock the slot while computing so TMA Producer Warps cannot prefetch the next tile.'
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (mode === 'warp-specialized-tma' && ringStages >= 3 && sim.mathPipeUtilizationPct >= 90) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [mode, ringStages, sim.mathPipeUtilizationPct, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Hopper Producer-Consumer Circular mbarrier Ring SVG */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            HOPPER SM PIPELINE (H100 SXM5 • 989 TF/s PEAK)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.mathPipeUtilizationPct >= 90 ? 'var(--c-ok)' : 'var(--c-warn)' }}>
            {sim.achievedTflops} TF/s ({sim.mathPipeUtilizationPct}% SOL)
          </span>
        </div>

        <svg viewBox="0 0 350 150" style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Hopper TMA and Warp Specialization Ring">
          {/* Producer Warps */}
          <rect x="8" y="22" width="96" height="106" rx="5" fill="#1f1f1f" stroke="#4ea8de" strokeWidth="1.8" />
          <text x="56" y="42" textAnchor="middle" fill="#4ea8de" fontSize="9.5" fontWeight="800">
            {mode === 'warp-specialized-tma' ? '2 PRODUCER WARPS' : 'ALL 8 WARPS'}
          </text>
          <text x="56" y="58" textAnchor="middle" fill="#a3a3a3" fontSize="8.5" fontFamily="monospace">
            {mode === 'symmetric-legacy' ? 'Manual Ptr Math' : 'TMA Bulk DMA'}
          </text>
          <text x="56" y="76" textAnchor="middle" fill={sim.addrRegsPerThread > 15 ? '#f25c54' : '#76b900'} fontSize="9.5" fontWeight="700" fontFamily="monospace">
            {sim.addrRegsPerThread} addr regs/t
          </text>
          <rect x="22" y="92" width="68" height="20" rx="5" fill="rgba(78,168,222,0.18)" stroke="#4ea8de" />
          <text x="56" y="105" textAnchor="middle" fill="#e3f0fa" fontSize="8.5" fontFamily="monospace">
            {mode === 'symmetric-legacy' ? 'LDGSTS' : 'UTMALSG'}
          </text>

          {/* Center Circular SRAM Ring Buffer */}
          <circle cx="175" cy="75" r="46" fill="#171717" stroke="#2fb59a" strokeWidth="1.5" strokeDasharray="4 3" />
          <text x="175" y="73" textAnchor="middle" fill="#2fb59a" fontSize="8.5" fontWeight="800">mbarrier</text>
          <text x="175" y="84" textAnchor="middle" fill="#a3a3a3" fontSize="8" fontFamily="monospace">{sim.ringStages}-Slot Ring</text>

          {Array.from({ length: sim.ringStages }, (_, s) => {
            const angle = (s / sim.ringStages) * Math.PI * 2 - Math.PI / 2;
            const cx = 175 + Math.cos(angle) * 34;
            const cy = 75 + Math.sin(angle) * 34;
            const activeSlot = pulse % sim.ringStages === s;
            return (
              <circle
                key={s}
                cx={cx}
                cy={cy}
                r="9"
                fill={activeSlot ? '#76b900' : '#2a2a2a'}
                stroke={activeSlot ? '#ffffff' : '#2fb59a'}
                strokeWidth="1.5"
              />
            );
          })}

          {/* Consumer Warps */}
          <rect x="246" y="22" width="96" height="106" rx="5" fill="#1d180c" stroke="#f2b134" strokeWidth="1.8" />
          <text x="294" y="42" textAnchor="middle" fill="#f2b134" fontSize="9.5" fontWeight="800">
            {mode === 'warp-specialized-tma' ? '6 CONSUMER WARPS' : 'SHARED WARPS'}
          </text>
          <text x="294" y="58" textAnchor="middle" fill="#f6e0a8" fontSize="8.5" fontFamily="monospace">
            WGMMA Tensor
          </text>
          <text x="294" y="76" textAnchor="middle" fill="#76b900" fontSize="10" fontWeight="800" fontFamily="monospace">
            {sim.mathPipeUtilizationPct}% Busy
          </text>
          <rect x="260" y="92" width="68" height="20" rx="5" fill="rgba(242,177,52,0.22)" stroke="#f2b134" />
          <text x="294" y="105" textAnchor="middle" fill="#faefd2" fontSize="8.5" fontFamily="monospace">
            WGMMA.ASYNC
          </text>
        </svg>

        {depth !== 'intuition' && (
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{sim.diagnosis}</div>
        )}
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Addr Regs/t</span>
          <span className={`metric-value ${sim.addrRegsPerThread <= 6 ? 'ok' : 'err'}`}>
            {sim.addrRegsPerThread}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Tensor SOL</span>
          <span className={`metric-value ${sim.mathPipeUtilizationPct >= 90 ? 'ok' : 'warn'}`}>
            {sim.mathPipeUtilizationPct}%
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Speedup</span>
          <span className="metric-value reg">{sim.speedupVsLegacy}x</span>
        </div>
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${mode === 'symmetric-legacy' ? 'err' : ''}`}
            style={{ flex: '1 1 130px', justifyContent: 'center' }}
            onClick={() => setMode('symmetric-legacy')}
          >
            Symmetric Legacy
          </button>
          <button
            type="button"
            className={`chip-btn ${mode === 'tma-only' ? 'active' : ''}`}
            style={{ flex: '1 1 130px', justifyContent: 'center' }}
            onClick={() => { setMode('tma-only'); onHighlightToken('tma'); }}
          >
            Hopper TMA Copy
          </button>
          <button
            type="button"
            className={`chip-btn ${mode === 'warp-specialized-tma' ? 'ok' : ''}`}
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => { setMode('warp-specialized-tma'); onHighlightToken('wgmma'); }}
          >
            Warp-Specialized (2 TMA Producers + 6 WGMMA Consumers)
          </button>
        </div>

        {mode === 'warp-specialized-tma' && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>Circular SRAM Ring Stages:</span>
            <div className="seg-group">
              {[1, 2, 3, 4].map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`seg-btn ${ringStages === s ? 'active' : ''}`}
                  onClick={() => { setRingStages(s); onHighlightToken('mbar'); }}
                >
                  {s} Stage{s > 1 ? 's' : ''}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
