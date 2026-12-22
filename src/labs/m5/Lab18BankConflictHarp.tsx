import { useEffect, useState } from 'react';
import {
  simulateSharedTileColumnRead,
  simulateStridedSharedAccess,
} from '../../sim/sharedBanks';
import type { LabRuntimeProps } from '../../curriculum/types';

type HarpMode = 'stride' | 'broadcast' | 'tile-col';

export function Lab18BankConflictHarp({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [harpMode, setHarpMode] = useState<HarpMode>('stride');
  const [stride, setStride] = useState(1);
  const [padding, setPadding] = useState(0);

  useEffect(() => {
    if (stageIndex === 0) {
      setHarpMode('stride');
      setStride(1);
      setPadding(0);
    } else if (stageIndex === 1) {
      setHarpMode('stride');
      setStride(32);
    } else {
      setHarpMode('tile-col');
      setPadding(0);
    }
  }, [stageIndex]);

  const sim =
    harpMode === 'broadcast'
      ? simulateStridedSharedAccess(0, true)
      : harpMode === 'tile-col'
        ? simulateSharedTileColumnRead(padding, 0)
        : simulateStridedSharedAccess(stride, false);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (harpMode === 'stride' && stride === 32 && sim.maxConflictWay === 32) {
        onTriggerMisconception(
          'bank-32-way',
          '32-Way Bank Conflict. Every lane landed on Bank 0 with a DIFFERENT address -> serialized into 32 slow cycles.'
        );
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (harpMode === 'broadcast' && sim.isConflictFree) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (harpMode === 'tile-col' && padding === 1 && sim.isConflictFree) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (harpMode === 'tile-col' && padding === 0) {
        onTriggerMisconception(
          'unpadded-col-read',
          'Reading column 0 of tile[32][32] hits Bank 0 thirty-two times (32 cycles). Add +1 column padding (tile[32][33]) to fan out across all 32 banks.'
        );
      }
    }
  }, [harpMode, stride, padding, sim.maxConflictWay, sim.isConflictFree, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Physical 32-Bank SRAM Queue Harp */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            32 PHYSICAL SHARED-MEMORY BANKS (B0..B31)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.isConflictFree ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.isConflictFree
              ? harpMode === 'broadcast'
                ? '1 CYC (BROADCAST)'
                : '1 CYC (CONFLICT-FREE)'
              : `${sim.maxConflictWay}-WAY CONFLICT (${sim.totalCycles} CYC)`}
          </span>
        </div>

        {/* 32 Bank Vertical Bar Columns — height scales directly with serialized conflict queue! */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(16, 1fr)',
            gap: 3,
          }}
        >
          {sim.banks.map((b) => {
            const isHot = b.conflictDepth > 1;
            const isBcast = b.isBroadcast;
            const barH = Math.min(48, b.conflictDepth * (sim.maxConflictWay > 8 ? 1.5 : 10));
            return (
              <div
                key={b.bankId}
                style={{
                  height: 62,
                  borderRadius: 5,
                  background: '#121212',
                  border: `1px solid ${isHot ? '#f25c54' : isBcast ? '#f2b134' : b.lanes.length > 0 ? '#2fb59a' : '#2c2c2c'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  padding: '2px 1px',
                  overflow: 'hidden',
                }}
              >
                {b.lanes.length > 0 && (
                  <div
                    style={{
                      width: '82%',
                      height: Math.max(8, barH),
                      borderRadius: 3,
                      background: isHot ? '#f25c54' : isBcast ? '#f2b134' : '#76b900',
                    }}
                  />
                )}
                <span className="mono" style={{ fontSize: 7.5, color: isHot ? '#f7cfcc' : '#7a7a7a', marginTop: 2 }}>
                  {b.bankId}
                </span>
              </div>
            );
          })}
        </div>

        {depth !== 'intuition' && (
          <div className="mono" style={{ fontSize: 11, color: 'var(--c-reg)', background: '#101010', padding: '6px 9px', borderRadius: 5, border: '1px solid var(--border-trace)' }}>
            {harpMode === 'broadcast'
              ? 'All 32 lanes read word 0 -> Bank 0 broadcasts the SAME value to all 32 lanes in 1 cycle.'
              : harpMode === 'tile-col'
                ? `tile[row][0] in tile[32][${32 + padding}]: bank = (row * ${32 + padding}) % 32 -> ${padding === 1 ? '32 distinct banks' : 'ALL hit Bank 0'}`
                : `bank(lane) = (lane * ${stride}) % 32 | gcd(${stride}, 32) = ${sim.maxConflictWay}-way`}
          </div>
        )}
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Conflict Way</span>
          <span className={`metric-value ${sim.isConflictFree ? 'ok' : 'err'}`}>
            {sim.maxConflictWay}-way
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">SRAM Cycles</span>
          <span className={`metric-value ${sim.totalCycles === 1 ? 'ok' : 'err'}`}>
            {sim.totalCycles} cyc
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Broadcasts</span>
          <span className="metric-value warn">{sim.broadcastBankCount}</span>
        </div>
      </div>

      {/* Mode & Stride/Padding Controls */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="seg-group" style={{ width: '100%' }}>
          <button
            type="button"
            style={{ flex: 1 }}
            className={`seg-btn ${harpMode === 'stride' ? 'active' : ''}`}
            onClick={() => setHarpMode('stride')}
          >
            1D Stride
          </button>
          <button
            type="button"
            style={{ flex: 1 }}
            className={`seg-btn ${harpMode === 'broadcast' ? 'active' : ''}`}
            onClick={() => setHarpMode('broadcast')}
          >
            Broadcast (Same Addr)
          </button>
          <button
            type="button"
            style={{ flex: 1 }}
            className={`seg-btn ${harpMode === 'tile-col' ? 'active' : ''}`}
            onClick={() => setHarpMode('tile-col')}
          >
            2D Tile Column
          </button>
        </div>

        {harpMode === 'stride' && (
          <div className="chip-row">
            {[1, 2, 3, 4, 8, 16, 32].map((s) => (
              <button
                key={s}
                type="button"
                className={`chip-btn ${stride === s ? 'active' : ''}`}
                onClick={() => setStride(s)}
              >
                Stride {s}
              </button>
            ))}
          </div>
        )}

        {harpMode === 'tile-col' && (
          <div className="chip-row">
            <button
              type="button"
              className={`chip-btn ${padding === 0 ? 'err' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => { setPadding(0); onHighlightToken('unpadded'); }}
            >
              <span className="mono">tile[32][32] (+0 pad)</span>
            </button>
            <button
              type="button"
              className={`chip-btn ${padding === 1 ? 'ok' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => { setPadding(1); onHighlightToken('padded'); }}
            >
              <span className="mono">tile[32][33] (+1 pad)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
