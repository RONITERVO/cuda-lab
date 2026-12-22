import { useEffect, useState } from 'react';
import { rowMajorAddress } from '../../sim/indexing';
import type { LabRuntimeProps } from '../../curriculum/types';

const ROWS = 4;
const COLS = 8;
const ROW_COLORS = ['#4ea8de', '#2fb59a', '#a77ee6', '#f2b134'];

export function Lab12RowMajorAccordion({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [foldPct, setFoldPct] = useState(0); // 0 = 2D Matrix, 100 = 1D Flat Strip
  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 0, c: 1 });
  const [checkedVertical, setCheckedVertical] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setFoldPct(0);
      setSelected({ r: 1, c: 2 });
    } else if (stageIndex === 1) {
      setFoldPct(100);
      setSelected({ r: 0, c: 1 });
      setCheckedVertical(false);
    } else {
      setFoldPct(0);
      setSelected({ r: 0, c: 0 });
    }
  }, [stageIndex]);

  const info = rowMajorAddress(selected.r, selected.c, COLS, 4);
  const rightNeighbor = selected.c + 1 < COLS ? rowMajorAddress(selected.r, selected.c + 1, COLS, 4) : null;
  const downNeighbor = selected.r + 1 < ROWS ? rowMajorAddress(selected.r + 1, selected.c, COLS, 4) : null;

  const selectCell = (r: number, c: number) => {
    if (stageIndex === 1 && c === selected.c && Math.abs(r - selected.r) === 1) {
      setCheckedVertical(true);
    }
    setSelected({ r, c });
    onHighlightToken('formula');
  };

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (foldPct >= 90) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (checkedVertical) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (selected.r === 2 && selected.c === 3) {
        onClearDiagnostic();
        onStageComplete(2);
      } else {
        onTriggerMisconception(
          'find-cell-2-3',
          `You tapped (${selected.r}, ${selected.c}) -> linear index ${info.linearIndex} (${info.byteOffset}B). Find cell (row=2, col=3)!`,
          'ramp-bytes'
        );
      }
    }
  }, [foldPct, checkedVertical, selected.r, selected.c, info.linearIndex, info.byteOffset, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const isFlat = foldPct >= 50;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Foldable 2D Matrix <-> 1D Memory Strip */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            {isFlat ? '1D PHYSICAL MEMORY STRIP (32 FLOATS)' : '2D MATRIX VIEW (4 ROWS x 8 COLS)'}
          </span>
          <span className="mono" style={{ color: 'var(--c-reg)' }}>
            ({selected.r}, {selected.c}) → [{info.linearIndex}]
          </span>
        </div>

        {/* Dynamic Grid Layout transitioning smoothly between 2D (8 cols) and 1D ribbon */}
        {!isFlat ? (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${COLS}, 1fr)`, gap: 4 }}>
            {Array.from({ length: ROWS }, (_, r) =>
              Array.from({ length: COLS }, (_, c) => {
                const idx = r * COLS + c;
                const isSel = r === selected.r && c === selected.c;
                const isRight = r === selected.r && c === selected.c + 1;
                const isDown = r === selected.r + 1 && c === selected.c;
                const rowCol = ROW_COLORS[r];
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => selectCell(r, c)}
                    className="mono"
                    style={{
                      minHeight: 38,
                      borderRadius: 6,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isSel
                        ? rowCol
                        : isRight
                          ? 'rgba(118,185,0,0.22)'
                          : isDown
                            ? 'rgba(167,126,230,0.25)'
                            : `${rowCol}18`,
                      border: `1.5px solid ${isSel ? '#ffffff' : isRight ? '#76b900' : isDown ? '#a77ee6' : `${rowCol}66`}`,
                      color: isSel ? '#0a0a0a' : '#f2f2f2',
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    <span>{r},{c}</span>
                    <span style={{ fontSize: 8.5, opacity: 0.85 }}>[{idx}]</span>
                  </button>
                );
              })
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 3 }}>
              {Array.from({ length: ROWS * COLS }, (_, idx) => {
                const r = Math.floor(idx / COLS);
                const c = idx % COLS;
                const isSel = r === selected.r && c === selected.c;
                const isRight = r === selected.r && c === selected.c + 1;
                const isDown = r === selected.r + 1 && c === selected.c;
                const rowCol = ROW_COLORS[r];
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => selectCell(r, c)}
                    className="mono"
                    style={{
                      minHeight: 36,
                      borderRadius: 5,
                      background: isSel
                        ? rowCol
                        : isRight
                          ? 'rgba(118,185,0,0.25)'
                          : isDown
                            ? 'rgba(167,126,230,0.3)'
                            : '#181818',
                      border: `1.5px solid ${isSel ? '#fff' : isRight ? '#76b900' : isDown ? '#a77ee6' : rowCol}`,
                      color: isSel ? '#0a0a0a' : '#f2f2f2',
                      fontSize: 9.5,
                      fontWeight: 700,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span>[{idx}]</span>
                    <span style={{ fontSize: 8, opacity: 0.8 }}>{idx * 4}B</span>
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 10, fontSize: 11, flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--c-ok)' }}>■ Right neighbor: +1 slot (+4B — right next door)</span>
              <span style={{ color: 'var(--c-global)' }}>■ Down neighbor: +{COLS} slots (+{COLS * 4}B jump)</span>
            </div>
          </div>
        )}
      </div>

      {/* Neighbor Distance Telemetry */}
      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Linear Index</span>
          <span className="metric-value reg">
            {selected.r}×{COLS}+{selected.c} = {info.linearIndex}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Byte Offset</span>
          <span className="metric-value ok">{info.byteOffset} B</span>
        </div>
        {rightNeighbor && (
          <div className="metric-tile">
            <span className="metric-label">Col +1 Jump</span>
            <span className="metric-value shared">+4 Bytes</span>
          </div>
        )}
        {downNeighbor && (
          <div className="metric-tile">
            <span className="metric-label">Row +1 Jump</span>
            <span className="metric-value global">+{COLS * 4} Bytes</span>
          </div>
        )}
      </div>

      {/* Accordion Fold Slider */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Accordion Fold (2D Logical ↔ 1D Physical RAM)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>
              {isFlat ? '1D Physical Strip' : '2D Matrix'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={10}
            value={foldPct}
            onChange={(e) => setFoldPct(Number(e.target.value))}
          />
        </div>
        {depth === 'silicon' && (
          <div className="mono" style={{ fontSize: 11, color: '#f6e0a8' }}>
            addr({selected.r},{selected.c}) = {info.hexAddress} | 32B Sector #{info.sectorIndex} | 128B Line #{info.cacheLineIndex}
          </div>
        )}
      </div>
    </div>
  );
}
