import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

export function RampBytesAddresses({ onComplete }: { onComplete: () => void }) {
  const [elemBytes, setElemBytes] = useState<4 | 2>(4);
  const [selectedSlot, setSelectedSlot] = useState<number>(3);
  const [inspectedCount, setInspectedCount] = useState<number>(1);

  const floatsPerCacheLine = 128 / elemBytes; // 32 floats for FP32, 64 for FP16
  const byteStart = selectedSlot * elemBytes;
  const sectorIdx = Math.floor(byteStart / 32);

  const handleSelect = (idx: number) => {
    setSelectedSlot(idx);
    const next = inspectedCount + 1;
    setInspectedCount(next);
    if (next >= 3) onComplete();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="diag-banner info">
        <span>
          Tap any memory slot below to see how <strong>{elemBytes}-byte numbers</strong> pack into 32B sectors and one 128B cache line.
        </span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div className="seg-group">
          <button
            type="button"
            className={`seg-btn ${elemBytes === 4 ? 'active' : ''}`}
            onClick={() => { setElemBytes(4); setSelectedSlot(Math.min(selectedSlot, 31)); }}
          >
            float (FP32 = 4 Bytes)
          </button>
          <button
            type="button"
            className={`seg-btn ${elemBytes === 2 ? 'active' : ''}`}
            onClick={() => { setElemBytes(2); onComplete(); }}
          >
            half (FP16 = 2 Bytes)
          </button>
        </div>
        <span className="mono" style={{ fontSize: 12, color: 'var(--c-ok)' }}>
          128B Line = {floatsPerCacheLine} values
        </span>
      </div>

      {/* Interactive 128-Byte Cache Line divided into 4 x 32-Byte Sectors */}
      <div className="hw-canvas-box">
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 700 }}>
          ONE 128-BYTE CACHE LINE (4 SECTORS x 32 BYTES)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {[0, 1, 2, 3].map((sec) => {
            const slotsPerSector = 32 / elemBytes;
            const isSecActive = sec === sectorIdx;
            return (
              <div
                key={sec}
                style={{
                  border: `1px solid ${isSecActive ? 'var(--c-reg)' : 'var(--border-trace)'}`,
                  background: isSecActive ? 'rgba(78,168,222,0.08)' : '#111111',
                  borderRadius: 5,
                  padding: 6,
                }}
              >
                <div className="mono" style={{ fontSize: 10, color: isSecActive ? 'var(--c-reg)' : 'var(--text-muted)', marginBottom: 4 }}>
                  Sec {sec} ({sec * 32}–{sec * 32 + 31}B)
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: elemBytes === 4 ? 'repeat(4, 1fr)' : 'repeat(4, 1fr)',
                    gap: 3,
                  }}
                >
                  {Array.from({ length: Math.min(8, slotsPerSector) }, (_, k) => {
                    const idx = sec * slotsPerSector + k;
                    const active = idx === selectedSlot;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelect(idx)}
                        style={{
                          minHeight: 30,
                          borderRadius: 5,
                          fontSize: 10,
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          background: active ? 'var(--c-reg)' : '#232323',
                          color: active ? '#0a0a0a' : 'var(--text-secondary)',
                          border: `1px solid ${active ? '#cde4f5' : '#3b3b3b'}`,
                        }}
                      >
                        {idx}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Exploded Byte Inspector */}
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border-trace)' }}>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 6 }}>
            Slot [{selectedSlot}] occupies bytes <strong style={{ color: 'var(--c-reg)' }}>{byteStart}..{byteStart + elemBytes - 1}</strong> ({elemBytes * 8} bits):
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {Array.from({ length: elemBytes }, (_, b) => (
              <div
                key={b}
                style={{
                  flex: 1,
                  padding: '6px 8px',
                  borderRadius: 5,
                  background: 'rgba(78,168,222,0.12)',
                  border: '1px solid var(--c-reg)',
                  textAlign: 'center',
                }}
              >
                <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--c-reg)' }}>
                  Byte +{b}
                </div>
                <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  addr {byteStart + b} (8 bits)
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Slot Index</span>
          <span className="metric-value reg">[{selectedSlot}]</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Byte Offset</span>
          <span className="metric-value ok">{byteStart} B</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">32B Sector</span>
          <span className="metric-value warn">#{sectorIdx}</span>
        </div>
      </div>

      {inspectedCount >= 3 && (
        <div className="diag-banner ok">
          <CheckCircle2 size={18} />
          <span>Refresher complete. You now see why 32 consecutive FP32 floats fill exactly one 128-byte cache line (4 sectors).</span>
        </div>
      )}
    </div>
  );
}
