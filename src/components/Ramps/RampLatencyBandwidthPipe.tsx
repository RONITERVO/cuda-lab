import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

/**
 * Ramp F: Interactive Water / Packet Pipe Simulator!
 * Separates the #1 confused systems duo:
 * - Pipe Length = LATENCY (cycles until the FIRST drop arrives)
 * - Pipe Width = BANDWIDTH (how many drops pour out per cycle once full!)
 */
export function RampLatencyBandwidthPipe({ onComplete }: { onComplete: () => void }) {
  const [pipeLength, setPipeLength] = useState<number>(400); // Latency in cycles (20..600)
  const [pipeWidth, setPipeWidth] = useState<number>(32); // Bandwidth in floats/cycle (1..32)
  const [packets, setPackets] = useState<number>(1); // 1 lone packet vs 1,024 continuous stream

  const firstByteCycles = pipeLength + 1;
  const streamCycles = Math.ceil(packets / pipeWidth);
  const totalCycles = pipeLength + streamCycles;
  const effectiveThroughput = Number((packets / totalCycles).toFixed(2));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="diag-banner info">
        <span>
          <strong>Latency</strong> is how <em>long</em> the pipe is (wait for drop #1). <strong>Bandwidth</strong> is how <em>wide</em> the pipe is (flow rate once full). Send 1,024 packets to feel the difference!
        </span>
      </div>

      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <svg viewBox="0 0 340 112" style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Latency versus bandwidth pipe diagram">
          {/* Memory Source */}
          <rect x="6" y="20" width="54" height="72" rx="4" fill="#1b1228" stroke="#a77ee6" strokeWidth="1.8" />
          <text x="33" y="54" textAnchor="middle" fill="#e6dcf7" fontSize="10" fontWeight="800">HBM</text>
          <text x="33" y="68" textAnchor="middle" fill="#a3a3a3" fontSize="8" fontFamily="monospace">{packets} flt</text>

          {/* Dynamic Pipe: length scales with latency, height scales with bandwidth! */}
          {(() => {
            const pLen = 50 + (pipeLength / 600) * 165;
            const pHeight = 12 + (pipeWidth / 32) * 52;
            const pY = 56 - pHeight / 2;
            return (
              <g>
                <rect
                  x="64"
                  y={pY}
                  width={pLen}
                  height={pHeight}
                  rx="6"
                  fill="rgba(78,168,222,0.14)"
                  stroke="#4ea8de"
                  strokeWidth="2"
                />
                {/* Packet droplets inside pipe */}
                {Array.from({ length: Math.min(12, Math.max(1, Math.round(packets / 64))) }, (_, i) => (
                  <circle
                    key={i}
                    cx={76 + ((i * 19) % Math.max(20, pLen - 20))}
                    cy={56}
                    r={Math.min(12, Math.max(3.5, pHeight * 0.28))}
                    fill="#76b900"
                    opacity={0.85}
                  />
                ))}
                <text x={64 + pLen / 2} y="14" textAnchor="middle" fill="#f2b134" fontSize="9" fontWeight="700" fontFamily="monospace">
                  Length = {pipeLength} cyc Latency
                </text>
                <text x={64 + pLen / 2} y="106" textAnchor="middle" fill="#4ea8de" fontSize="9" fontWeight="700" fontFamily="monospace">
                  Width = {pipeWidth} floats/cyc Bandwidth
                </text>

                {/* Destination SM */}
                <rect x={68 + pLen} y="20" width="60" height="72" rx="4" fill="#10221e" stroke="#76b900" strokeWidth="1.8" />
                <text x={98 + pLen} y="54" textAnchor="middle" fill="#d4eaa8" fontSize="10" fontWeight="800">SM ALU</text>
                <text x={98 + pLen} y="68" textAnchor="middle" fill="#76b900" fontSize="8.5" fontFamily="monospace">{totalCycles}c</text>
              </g>
            );
          })()}
        </svg>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">1st Float Wait</span>
          <span className="metric-value warn">{firstByteCycles} cyc</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Total Time</span>
          <span className="metric-value reg">{totalCycles} cyc</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Effective Rate</span>
          <span className={`metric-value ${effectiveThroughput > 1 ? 'ok' : 'err'}`}>
            {effectiveThroughput} flt/cyc
          </span>
        </div>
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Packets in Flight (Parallel Warps):</span>
          <div className="seg-group">
            {[1, 64, 1024, 8192].map((p) => (
              <button
                key={p}
                type="button"
                className={`seg-btn ${packets === p ? 'active' : ''}`}
                onClick={() => { setPackets(p); if (p >= 1024) onComplete(); }}
              >
                {p === 1 ? '1 (Lone)' : p.toLocaleString()}
              </button>
            ))}
          </div>
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Pipe Length (Memory Latency)</span>
            <span className="mono" style={{ color: 'var(--c-warn)' }}>{pipeLength} cycles</span>
          </div>
          <input type="range" min={20} max={600} step={20} value={pipeLength} onChange={(e) => setPipeLength(Number(e.target.value))} />
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Pipe Width (Coalesced Bandwidth)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{pipeWidth} floats/cyc</span>
          </div>
          <input type="range" min={1} max={32} value={pipeWidth} onChange={(e) => { setPipeWidth(Number(e.target.value)); onComplete(); }} />
        </div>
      </div>

      <div className="diag-banner ok">
        <CheckCircle2 size={18} />
        <span>
          GPUs have LONG pipes (~520 cyc latency) that are SUPER WIDE (1 TB/s). Warp switching hides the length; coalescing fills the width!
        </span>
      </div>
    </div>
  );
}
