import { useEffect, useState } from 'react';
import { Shield, ShieldAlert } from 'lucide-react';
import { simulate1DVectorGrid } from '../../sim/indexing';
import type { LabRuntimeProps } from '../../curriculum/types';

const BLOCK_COLORS = ['#4ea8de', '#2fb59a', '#a77ee6', '#f2b134', '#4ea8de'];

export function Lab05VectorSnapper({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [arrayLen, setArrayLen] = useState(29);
  const [blockDim, setBlockDim] = useState(8);
  const [gridDim, setGridDim] = useState(3);
  const [hasGuard, setHasGuard] = useState(false);
  const [inspectedIdx, setInspectedIdx] = useState<number>(11);
  const [hasInspected, setHasInspected] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setArrayLen(29);
      setBlockDim(8);
      setGridDim(3); // 24 threads -> 5 uncovered!
      setHasGuard(false);
      setHasInspected(false);
    } else if (stageIndex === 1) {
      setArrayLen(29);
      setBlockDim(8);
      setGridDim(4); // 32 threads -> 3 OOB sparks!
      setHasGuard(false);
    } else {
      setArrayLen(37);
      setBlockDim(16);
      setGridDim(2); // 32 threads -> short!
      setHasGuard(false);
    }
  }, [stageIndex]);

  const sim = simulate1DVectorGrid(arrayLen, blockDim, gridDim, hasGuard);
  const maxSlots = Math.max(arrayLen, sim.totalThreads);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (sim.uncoveredElements === 0 && hasInspected) {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (sim.uncoveredElements > 0) {
        onTriggerMisconception(
          'short-grid',
          `Only ${sim.totalThreads} threads launched for N = ${arrayLen} — ${sim.uncoveredElements} elements at the end are NEVER computed.`,
          'ramp-pointers'
        );
      }
    } else if (stageIndex === 1) {
      if (sim.isSafeAndComplete) {
        onClearDiagnostic();
        onStageComplete(1);
      } else if (sim.oobCrashCount > 0) {
        onTriggerMisconception(
          'oob-crash',
          `Illegal memory access: ${sim.oobCrashCount} stray threads wrote past index ${arrayLen - 1}. Snap the if (idx < N) guard ON.`,
          'ramp-pointers'
        );
      }
    } else if (stageIndex === 2) {
      if (arrayLen === 37 && blockDim === 16 && gridDim === 3 && hasGuard && sim.isSafeAndComplete) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (sim.oobCrashCount > 0) {
        onTriggerMisconception(
          'master-oob',
          `Launching ${gridDim}x${blockDim}=${sim.totalThreads} threads on N=${arrayLen} crashes ${sim.oobCrashCount} threads without the bounds guard.`
        );
      } else if (sim.uncoveredElements > 0) {
        onTriggerMisconception(
          'master-short',
          `Still missing ${sim.uncoveredElements} tail elements — remember ceil(37 / 16) = 3 blocks.`
        );
      }
    }
  }, [arrayLen, blockDim, gridDim, hasGuard, hasInspected, sim.uncoveredElements, sim.oobCrashCount, sim.totalThreads, sim.isSafeAndComplete, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const inspectedCell = sim.cells[inspectedIdx] ?? sim.cells[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Visual 1D Array + Overlaid Block Containers */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>
            TAP ANY THREAD CELL TO INSPECT ITS GLOBAL INDEX
          </span>
          <span className="mono" style={{ color: sim.isSafeAndComplete ? 'var(--c-ok)' : 'var(--c-err)' }}>
            N = {arrayLen} | Threads = {sim.totalThreads}
          </span>
        </div>

        {/* Array Elements + Overhang Slots */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 4 }}>
          {Array.from({ length: maxSlots }, (_, i) => {
            const cell = sim.cells[i];
            const inArray = i < arrayLen;
            const isSelected = i === inspectedIdx;
            const bColor = cell ? BLOCK_COLORS[cell.blockIdx % BLOCK_COLORS.length] : '#575757';

            let bg = '#181818';
            let border = '#2e2e2e';
            let label = `${i}`;

            if (cell && inArray) {
              bg = `${bColor}25`;
              border = bColor;
            } else if (!cell && inArray) {
              // Uncovered element!
              bg = 'rgba(242,177,52,0.16)';
              border = '#f2b134';
              label = `${i}!`;
            } else if (cell && !inArray) {
              if (cell.status === 'oob-crash') {
                bg = 'rgba(242,92,84,0.3)';
                border = '#f25c54';
                label = 'OOB';
              } else {
                bg = 'rgba(100,116,139,0.18)';
                border = '#575757';
                label = 'OFF';
              }
            }

            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  if (cell) {
                    setInspectedIdx(i);
                    setHasInspected(true);
                    onHighlightToken('idx');
                  }
                }}
                style={{
                  minHeight: 38,
                  borderRadius: 7,
                  background: bg,
                  border: `${isSelected ? '2px' : '1px'} solid ${isSelected ? '#ffffff' : border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 2,
                }}
              >
                <span className="mono" style={{ fontSize: 10.5, fontWeight: 800, color: cell?.status === 'oob-crash' ? '#f7cfcc' : inArray ? '#f2f2f2' : '#a3a3a3' }}>
                  {label}
                </span>
                <span className="mono" style={{ fontSize: 8.5, color: cell ? bColor : '#f2b134' }}>
                  {cell ? `B${cell.blockIdx}:T${cell.threadIdx}` : 'MISS'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Thread Coordinate Formula Strip */}
        {inspectedCell && (
          <div
            style={{
              background: '#101010',
              border: '1px solid var(--border-bright)',
              borderRadius: 6,
              padding: '8px 10px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 6,
            }}
          >
            <span className="mono" style={{ fontSize: 12, color: 'var(--c-reg)' }}>
              idx = blockIdx({inspectedCell.blockIdx}) × blockDim({blockDim}) + threadIdx({inspectedCell.threadIdx}) = <strong>{inspectedCell.globalIdx}</strong>
            </span>
            <span className="mono" style={{ fontSize: 11, fontWeight: 700, color: inspectedCell.status === 'valid' ? 'var(--c-ok)' : inspectedCell.status === 'oob-guarded' ? 'var(--text-secondary)' : 'var(--c-err)' }}>
              {inspectedCell.status === 'valid'
                ? 'VALID (< N)'
                : inspectedCell.status === 'oob-guarded'
                  ? 'GUARDED EXIT'
                  : 'OOB CRASH'}
            </span>
          </div>
        )}
      </div>

      {/* Live Counters */}
      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Covered</span>
          <span className={`metric-value ${sim.uncoveredElements === 0 ? 'ok' : 'warn'}`}>
            {sim.coveredElements}/{arrayLen}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">OOB Crashes</span>
          <span className={`metric-value ${sim.oobCrashCount === 0 ? 'ok' : 'err'}`}>
            {sim.oobCrashCount}
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Launch Config</span>
            <span className="metric-value reg">&lt;&lt;&lt;{gridDim}, {blockDim}&gt;&gt;&gt;</span>
          </div>
        )}
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Ceil Formula</span>
            <span className="mono" style={{ fontSize: 11, color: '#f6e0a8' }}>
              ({arrayLen}+{blockDim}-1)/{blockDim}={sim.recommendedGridDim}
            </span>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Grid Size (gridDim.x = blocks)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{gridDim} blocks</span>
          </div>
          <input
            type="range"
            min={1}
            max={6}
            value={gridDim}
            onChange={(e) => setGridDim(Number(e.target.value))}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Block Size (blockDim.x):</span>
          <div className="seg-group">
            {[4, 8, 16].map((b) => (
              <button
                key={b}
                type="button"
                className={`seg-btn ${blockDim === b ? 'active' : ''}`}
                onClick={() => setBlockDim(b)}
              >
                {b}
              </button>
            ))}
          </div>
        </div>

        {/* Tactile Bounds Guard Snap Switch */}
        <button
          type="button"
          className={hasGuard ? 'chip-btn ok' : 'chip-btn err'}
          style={{ width: '100%', justifyContent: 'center', minHeight: 46, fontSize: 13 }}
          onClick={() => {
            setHasGuard((g) => !g);
            onHighlightToken('guard');
          }}
        >
          {hasGuard ? <Shield size={17} /> : <ShieldAlert size={17} />}
          <span>
            Bounds Guard <span className="mono">if (idx &lt; N)</span>: {hasGuard ? 'SNAPPED ON (SAFE)' : 'OFF (DANGER)'}
          </span>
        </button>

        {sandboxMode && (
          <div className="slider-field">
            <div className="slider-header">
              <span>Array Length N</span>
              <span className="mono">{arrayLen}</span>
            </div>
            <input
              type="range"
              min={10}
              max={45}
              value={arrayLen}
              onChange={(e) => setArrayLen(Number(e.target.value))}
            />
          </div>
        )}
      </div>
    </div>
  );
}
