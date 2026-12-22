import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

const A = [
  [1, 2, 3],
  [4, 0, 2],
  [2, 1, 5],
];

const B = [
  [2, 1, 0],
  [3, 4, 2],
  [1, 2, 1],
];

export function RampMatmulGeometry({ onComplete }: { onComplete: () => void }) {
  const [targetRow, setTargetRow] = useState(0);
  const [targetCol, setTargetCol] = useState(1);
  const [kStep, setKStep] = useState(2);

  const products = [0, 1, 2].map((k) => ({
    k,
    a: A[targetRow][k],
    b: B[k][targetCol],
    p: A[targetRow][k] * B[k][targetCol],
  }));

  const runningSum = products
    .slice(0, kStep + 1)
    .reduce((acc, item) => acc + item.p, 0);

  const pickCell = (r: number, c: number) => {
    setTargetRow(r);
    setTargetCol(c);
    onComplete();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="diag-banner info">
        <span>
          Tap any output cell in <strong>Matrix C</strong>. Each cell is the dot product of its <strong>Row in A</strong> and <strong>Column in B</strong>.
        </span>
      </div>

      <div className="hw-canvas-box">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto 1fr', alignItems: 'center', gap: 6 }}>
          {/* Matrix A */}
          <div>
            <div className="mono" style={{ fontSize: 10, textAlign: 'center', color: 'var(--c-reg)', marginBottom: 4 }}>A (Row {targetRow})</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 3 }}>
              {A.flatMap((row, r) =>
                row.map((val, c) => {
                  const inRow = r === targetRow;
                  const isK = inRow && c === kStep;
                  return (
                    <div
                      key={`a-${r}-${c}`}
                      className="mono"
                      style={{
                        height: 30,
                        borderRadius: 6,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        background: isK ? 'var(--c-reg)' : inRow ? 'rgba(78,168,222,0.2)' : '#1f1f1f',
                        color: isK ? '#0a0a0a' : inRow ? '#e3f0fa' : '#7a7a7a',
                      }}
                    >
                      {val}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <span className="mono" style={{ color: 'var(--text-muted)', fontWeight: 700 }}>x</span>

          {/* Matrix B */}
          <div>
            <div className="mono" style={{ fontSize: 10, textAlign: 'center', color: 'var(--c-shared)', marginBottom: 4 }}>B (Col {targetCol})</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 3 }}>
              {B.flatMap((row, r) =>
                row.map((val, c) => {
                  const inCol = c === targetCol;
                  const isK = inCol && r === kStep;
                  return (
                    <div
                      key={`b-${r}-${c}`}
                      className="mono"
                      style={{
                        height: 30,
                        borderRadius: 6,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        background: isK ? 'var(--c-shared)' : inCol ? 'rgba(118,185,0,0.22)' : '#1f1f1f',
                        color: isK ? '#0a0a0a' : inCol ? '#e6f3cc' : '#7a7a7a',
                      }}
                    >
                      {val}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <span className="mono" style={{ color: 'var(--text-muted)', fontWeight: 700 }}>=</span>

          {/* Matrix C (Tappable) */}
          <div>
            <div className="mono" style={{ fontSize: 10, textAlign: 'center', color: 'var(--c-warn)', marginBottom: 4 }}>C (Tap Cell)</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 3 }}>
              {[0, 1, 2].flatMap((r) =>
                [0, 1, 2].map((c) => {
                  const active = r === targetRow && c === targetCol;
                  const fullVal = [0, 1, 2].reduce((s, k) => s + A[r][k] * B[k][c], 0);
                  return (
                    <button
                      key={`c-${r}-${c}`}
                      type="button"
                      onClick={() => pickCell(r, c)}
                      className="mono"
                      style={{
                        height: 30,
                        borderRadius: 6,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        background: active ? 'var(--c-warn)' : '#262626',
                        color: active ? '#1c1202' : 'var(--text-primary)',
                        border: `1px solid ${active ? '#f6e0a8' : '#3e3e3e'}`,
                      }}
                    >
                      {active ? runningSum : fullVal}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Step through k */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="slider-header">
          <span>Step Dot-Product Loop (k = 0..2)</span>
          <span className="mono" style={{ color: 'var(--c-warn)' }}>
            C[{targetRow}][{targetCol}] = {runningSum}
          </span>
        </div>
        <div className="seg-group" style={{ width: '100%' }}>
          {[0, 1, 2].map((k) => (
            <button
              key={k}
              type="button"
              style={{ flex: 1 }}
              className={`seg-btn ${kStep === k ? 'active' : ''}`}
              onClick={() => { setKStep(k); onComplete(); }}
            >
              k={k}: {products[k].a}×{products[k].b}={products[k].p}
            </button>
          ))}
        </div>
      </div>

      <div className="diag-banner ok">
        <CheckCircle2 size={18} />
        <span className="mono" style={{ fontSize: 12 }}>
          C[{targetRow},{targetCol}] = {products.map((p) => `(${p.a}*${p.b})`).join(' + ')} = {products.reduce((s, p) => s + p.p, 0)}
        </span>
      </div>
    </div>
  );
}
