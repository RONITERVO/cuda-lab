import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

export function RampPointersOffsets({ onComplete }: { onComplete: () => void }) {
  const [baseAddr, setBaseAddr] = useState<number>(0x1000);
  const [index, setIndex] = useState<number>(4);
  const [moves, setMoves] = useState<number>(0);

  const values = [1.5, 3.0, 2.5, 8.0, 4.2, 9.1, 0.5, 6.7, 7.3, 1.1, 5.5, 2.0];
  const targetAddr = baseAddr + index * 4;

  const updateIndex = (next: number) => {
    setIndex(next);
    const m = moves + 1;
    setMoves(m);
    if (m >= 2) onComplete();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="diag-banner info">
        <span>
          A pointer is just a <strong>starting address</strong>. Slide the index caliper (or tap any slot) to watch <span className="mono">ptr[i]</span> jump by <span className="mono">i * 4 bytes</span>.
        </span>
      </div>

      <div className="hw-canvas-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 11 }}>
          <span className="mono" style={{ color: 'var(--c-global)' }}>
            float* ptr = 0x{baseAddr.toString(16).toUpperCase()}
          </span>
          <span className="mono" style={{ color: 'var(--c-reg)' }}>
            &amp;ptr[{index}] = 0x{targetAddr.toString(16).toUpperCase()}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {values.map((v, i) => {
            const isBase = i === 0;
            const isTarget = i === index;
            const addr = baseAddr + i * 4;
            return (
              <button
                key={i}
                type="button"
                onClick={() => updateIndex(i)}
                style={{
                  minHeight: 54,
                  borderRadius: 6,
                  padding: '6px 4px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                  background: isTarget
                    ? 'rgba(78,168,222,0.22)'
                    : isBase
                      ? 'rgba(167,126,230,0.16)'
                      : '#181818',
                  border: `1.5px solid ${
                    isTarget
                      ? 'var(--c-reg)'
                      : isBase
                        ? 'var(--c-global)'
                        : 'var(--border-trace)'
                  }`,
                }}
              >
                <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  0x{addr.toString(16).toUpperCase()}
                </span>
                <span className="mono" style={{ fontSize: 13, fontWeight: 700, color: isTarget ? 'var(--c-reg)' : 'var(--text-primary)' }}>
                  {v.toFixed(1)}
                </span>
                <span className="mono" style={{ fontSize: 10, color: isTarget ? 'var(--c-ok)' : 'var(--text-muted)' }}>
                  ptr[{i}]
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Index Offset (i)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>
              +{index} floats (+{index * 4} bytes)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={values.length - 1}
            value={index}
            onChange={(e) => updateIndex(Number(e.target.value))}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[0x1000, 0x2000, 0x4000].map((b) => (
            <button
              key={b}
              type="button"
              className={`chip-btn ${baseAddr === b ? 'active' : ''}`}
              onClick={() => { setBaseAddr(b); onComplete(); }}
            >
              Base 0x{b.toString(16).toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="code-block" style={{ fontSize: 12 }}>
        <span style={{ color: '#a3a3a3' }}>// Address formula:</span>
        {'\n'}
        <span style={{ color: '#4ea8de' }}>
          *(ptr + {index}) == ptr[{index}] == *(0x{baseAddr.toString(16).toUpperCase()} + {index} * 4) = {values[index].toFixed(1)}
        </span>
      </div>

      {moves >= 2 && (
        <div className="diag-banner ok">
          <CheckCircle2 size={18} />
          <span>
            Every CUDA array lookup <code className="inline-code">A[idx]</code> is just{' '}
            <code className="inline-code">baseAddress + idx * sizeof(float)</code>.
          </span>
        </div>
      )}
    </div>
  );
}
