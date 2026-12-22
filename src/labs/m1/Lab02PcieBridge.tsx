import { useEffect, useState } from 'react';
import { simulatePcieBridge } from '../../sim/execution';
import type { LabRuntimeProps } from '../../curriculum/types';

const ELEM_STEPS = [1024, 16384, 262144, 1048576, 2097152, 4194304];
const FLOP_STEPS = [1, 4, 16, 64, 256, 1024, 4096, 8192];

export function Lab02PcieBridge({
  stageIndex,
  depth,
  sandboxMode,
  highlightedToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [elemIdx, setElemIdx] = useState(1);
  const [flopIdx, setFlopIdx] = useState(0);
  const [copyBack, setCopyBack] = useState(true);
  const [packetPos, setPacketPos] = useState(0);

  useEffect(() => {
    if (stageIndex === 0) {
      setElemIdx(1);
      setFlopIdx(0);
      setCopyBack(true);
    } else if (stageIndex === 1) {
      setElemIdx(3);
      setFlopIdx(3);
      setCopyBack(true);
    } else {
      setElemIdx(4);
      setFlopIdx(2);
      setCopyBack(true);
    }
  }, [stageIndex]);

  useEffect(() => {
    const id = window.setInterval(() => setPacketPos((p) => (p + 1) % 100), 50);
    return () => window.clearInterval(id);
  }, []);

  const N = ELEM_STEPS[elemIdx];
  const flops = FLOP_STEPS[flopIdx];
  const sim = simulatePcieBridge(N, flops, 4, copyBack);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (sim.computeSharePct >= 50) {
        onClearDiagnostic();
        onStageComplete(0);
      } else {
        onTriggerMisconception(
          'pcie-bound',
          `PCIe transfer takes ${sim.pcieTaxPct.toFixed(0)}% of wall time. Raise FLOPs/element so GPU compute amortizes the bridge crossing.`,
          'ramp-bytes'
        );
      }
    } else if (stageIndex === 1) {
      if (N >= 2000000 && flops <= 4 && sim.pcieTaxPct > 85) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (!copyBack && sim.computeSharePct >= 70) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (copyBack && sim.computeSharePct >= 50) {
        onTriggerMisconception(
          'avoid-d2h',
          'Tip: Keep intermediate results resident on GPU VRAM (toggle Return Copy OFF) instead of shipping back over PCIe every step.'
        );
      }
    }
  }, [N, flops, copyBack, sim.computeSharePct, sim.pcieTaxPct, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const h2dPct = (sim.h2dUs / sim.totalGpuUs) * 100;
  const kPct = (sim.kernelUs / sim.totalGpuUs) * 100;
  const d2hPct = (sim.d2hUs / sim.totalGpuUs) * 100;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Interactive Host <-> PCIe <-> GPU Conveyor SVG */}
      <div className="hw-canvas-box">
        <svg viewBox="0 0 360 132" style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="PCIe bridge packet conveyor">
          {/* Host RAM */}
          <rect x="8" y="18" width="84" height="92" rx="5" fill="#1c1c1c" stroke={highlightedToken === 'h2d' ? '#4ea8de' : '#7a7a7a'} strokeWidth="2" />
          <text x="50" y="48" textAnchor="middle" fill="#cfcfcf" fontSize="11" fontWeight="700">HOST RAM</text>
          <text x="50" y="65" textAnchor="middle" fill="#7a7a7a" fontSize="9" fontFamily="monospace">{((N * 4) / (1024 * 1024)).toFixed(2)} MB</text>
          <text x="50" y="88" textAnchor="middle" fill="#a3a3a3" fontSize="9">CPU Side</text>

          {/* Narrow PCIe Bridge */}
          <rect x="98" y="34" width="144" height="24" rx="6" fill="#201e24" stroke="#f25c54" strokeWidth="1.5" />
          <text x="170" y="27" textAnchor="middle" fill="#f25c54" fontSize="9" fontWeight="700" fontFamily="monospace">PCIe H2D: 32 GB/s (Narrow)</text>
          <circle cx={104 + (packetPos / 100) * 130} cy="46" r="5" fill="#a77ee6" />

          {/* Return D2H Lane */}
          <rect
            x="98"
            y="72"
            width="144"
            height="24"
            rx="6"
            fill={copyBack ? '#201e24' : '#161616'}
            stroke={copyBack ? '#e0a43a' : '#2e2e2e'}
            strokeDasharray={copyBack ? 'none' : '4 3'}
            strokeWidth="1.5"
          />
          <text x="170" y="110" textAnchor="middle" fill={copyBack ? '#e0a43a' : '#76b900'} fontSize="9" fontWeight="700" fontFamily="monospace">
            {copyBack ? 'PCIe D2H Return Copy' : 'Result Stays on GPU (0 us D2H)'}
          </text>
          {copyBack && (
            <circle cx={236 - (packetPos / 100) * 130} cy="84" r="5" fill="#e0a43a" />
          )}

          {/* GPU HBM + Compute */}
          <rect x="248" y="18" width="104" height="92" rx="5" fill="#212121" stroke={highlightedToken === 'kernel' ? '#76b900' : '#2fb59a'} strokeWidth="2" />
          <text x="300" y="44" textAnchor="middle" fill="#76b900" fontSize="11" fontWeight="700">GPU VRAM</text>
          <text x="300" y="61" textAnchor="middle" fill="#4ea8de" fontSize="9" fontFamily="monospace">1,000 GB/s HBM</text>
          <text x="300" y="78" textAnchor="middle" fill="#f2b134" fontSize="9" fontFamily="monospace">20 TFLOP/s ALU</text>
          <text x="300" y="96" textAnchor="middle" fill="#d4eaa8" fontSize="9">{flops} FLOP/elem</text>
        </svg>

        {/* Proportional Wall-Time Breakdown Bar */}
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>
            <span>Wall-Clock Time Split</span>
            <span className="mono">{sim.totalGpuUs.toFixed(0)} us total</span>
          </div>
          <div style={{ display: 'flex', height: 22, borderRadius: 5, overflow: 'hidden', border: '1px solid var(--border-trace)' }}>
            <div style={{ width: `${h2dPct}%`, background: '#a77ee6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#fff' }}>
              {h2dPct > 14 ? 'H2D' : ''}
            </div>
            <div style={{ width: `${kPct}%`, background: '#2fb59a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#0a0a0a' }}>
              {kPct > 14 ? 'GPU' : ''}
            </div>
            {copyBack && (
              <div style={{ width: `${d2hPct}%`, background: '#e0a43a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: '#1c1202' }}>
                {d2hPct > 14 ? 'D2H' : ''}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">PCIe Tax</span>
          <span className={`metric-value ${sim.pcieTaxPct > 50 ? 'err' : 'ok'}`}>
            {sim.pcieTaxPct.toFixed(0)}%
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Compute Share</span>
          <span className={`metric-value ${sim.computeSharePct >= 50 ? 'ok' : 'warn'}`}>
            {sim.computeSharePct.toFixed(0)}%
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">H2D / Kernel</span>
            <span className="metric-value reg">
              {sim.h2dUs.toFixed(0)} / {sim.kernelUs.toFixed(0)} us
            </span>
          </div>
        )}
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Break-even</span>
            <span className="metric-value warn">{sim.breakEvenFlopsPerElem} FLOP/el</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Dataset Size (N floats)</span>
            <span className="mono" style={{ color: 'var(--c-global)' }}>
              {N.toLocaleString()} ({((N * 4) / 1024).toFixed(0)} KB)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={ELEM_STEPS.length - 1}
            value={elemIdx}
            onChange={(e) => setElemIdx(Number(e.target.value))}
          />
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Compute Work (FLOPs per Element)</span>
            <span className="mono" style={{ color: 'var(--c-shared)' }}>{flops} FLOPs</span>
          </div>
          <input
            type="range"
            min={0}
            max={FLOP_STEPS.length - 1}
            value={flopIdx}
            onChange={(e) => setFlopIdx(Number(e.target.value))}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Copy Output Back to Host (D2H)?</span>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${copyBack ? 'active' : ''}`}
              onClick={() => setCopyBack(true)}
            >
              Yes (D2H)
            </button>
            <button
              type="button"
              className={`seg-btn ${!copyBack ? 'active' : ''}`}
              onClick={() => setCopyBack(false)}
            >
              Keep on GPU
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
