import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

/**
 * Ramp E: Interactive 8-bit Thread ID Bit-Flipper!
 * Shows visually why powers of 2 (32 threads/warp, 32 SRAM banks) allow instant hardware
 * bit-slicing: Upper 3 bits = Warp ID (tid >> 5), Lower 5 bits = Lane / Bank ID (tid & 31)!
 */
export function RampBinaryBitmasks({ onComplete }: { onComplete: () => void }) {
  const [tid, setTid] = useState<number>(69); // Warp 2, Lane 5
  const [flips, setFlips] = useState<number>(0);

  const toggleBit = (bitPos: number) => {
    setTid((prev) => prev ^ (1 << bitPos));
    const next = flips + 1;
    setFlips(next);
    if (next >= 2) onComplete();
  };

  const warpId = tid >> 5; // tid / 32
  const laneId = tid & 31; // tid % 32
  const bitIndices = [7, 6, 5, 4, 3, 2, 1, 0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="diag-banner info">
        <span>
          Select any bit below. Because <strong>32 = 2<sup>5</sup></strong>, GPU silicon never divides by 32 — it simply splits the binary wires into <strong>Upper Bits (Warp ID)</strong> and <strong>Lower 5 Bits (Lane / Bank)</strong>.
        </span>
      </div>

      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 12px', fontSize: 11 }}>
          <span style={{ color: '#f2b134', fontWeight: 600 }}>UPPER 3 BITS · WARP (tid &gt;&gt; 5)</span>
          <span style={{ color: '#4ea8de', fontWeight: 600 }}>LOWER 5 BITS · LANE &amp; BANK (tid &amp; 31)</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0, 1fr))', gap: 3 }}>
          {bitIndices.map((b) => {
            const bitVal = (tid >> b) & 1;
            const isUpper = b >= 5;
            const accent = isUpper ? '#f2b134' : '#4ea8de';
            return (
              <button
                key={b}
                type="button"
                onClick={() => toggleBit(b)}
                style={{
                  minWidth: 0,
                  minHeight: 54,
                  padding: '4px 1px',
                  borderRadius: 5,
                  background: bitVal ? `${accent}2b` : '#161616',
                  border: `1.5px solid ${bitVal ? accent : '#2e2e2e'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                }}
              >
                <span className="mono" style={{ fontSize: 14, fontWeight: 800, color: bitVal ? '#fff' : '#7a7a7a' }}>
                  {bitVal}
                </span>
                <span className="mono" style={{ fontSize: 8.5, color: accent }}>
                  +{1 << b}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[0, 31, 32, 64, 99, 128].map((preset) => (
            <button
              key={preset}
              type="button"
              className={`chip-btn ${tid === preset ? 'active' : ''}`}
              style={{ minHeight: 34, fontSize: 11.5 }}
              onClick={() => { setTid(preset); onComplete(); }}
            >
              tid = {preset}
            </button>
          ))}
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Thread ID</span>
          <span className="metric-value">{tid}</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Warp (tid / 32)</span>
          <span className="metric-value warn">Warp #{warpId}</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Lane &amp; Bank (% 32)</span>
          <span className="metric-value reg">#{laneId}</span>
        </div>
      </div>

      <div className="diag-banner ok">
        <CheckCircle2 size={18} />
        <span className="mono" style={{ fontSize: 12 }}>
          {tid} = ({warpId} × 32) + {laneId} → Warp {warpId}, Lane {laneId}, SRAM Bank {laneId}
        </span>
      </div>
    </div>
  );
}
