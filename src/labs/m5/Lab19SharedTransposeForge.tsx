import { useEffect, useState } from 'react';
import { simulateTranspose } from '../../sim/memoryCoalescing';
import { evaluateRoofline } from '../../sim/roofline';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab19SharedTransposeForge({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [useShared, setUseShared] = useState(false);
  const [useBarrier, setUseBarrier] = useState(true);
  const [usePadding, setUsePadding] = useState(false);
  const [coalescedWrite, setCoalescedWrite] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setUseShared(false);
      setUseBarrier(true);
      setUsePadding(false);
      setCoalescedWrite(false);
    } else if (stageIndex === 1) {
      setUseShared(true);
      setUseBarrier(true);
      setUsePadding(false);
      setCoalescedWrite(true);
    } else {
      setUseShared(true);
      setUseBarrier(false);
      setUsePadding(false);
      setCoalescedWrite(true);
    }
  }, [stageIndex]);

  const effectiveMode =
    !useShared || !coalescedWrite
      ? 'naive-read-coalesced'
      : usePadding
        ? 'shared-padded'
        : 'shared-unpadded';

  const sim = simulateTranspose(64, effectiveMode);
  const raceBug = useShared && !useBarrier;

  useEffect(() => {
    if (onUpdateRoofline) {
      const sectors = sim.readCoalescing.uniqueSectors32B + sim.writeCoalescing.uniqueSectors32B;
      onUpdateRoofline(
        evaluateRoofline(
          usePadding && useShared ? 'Padded SRAM Transpose' : 'Unpadded Transpose',
          32,
          sectors * 32,
          false,
          sim.effectiveBandwidthGBs / 1000
        )
      );
    }
  }, [usePadding, useShared, sim.readCoalescing.uniqueSectors32B, sim.writeCoalescing.uniqueSectors32B, sim.effectiveBandwidthGBs, onUpdateRoofline]);

  useEffect(() => {
    if (sandboxMode) return;
    if (raceBug) {
      onTriggerMisconception(
        'transpose-missing-sync',
        'Data race: Without __syncthreads() between tile[ty][tx] write and tile[tx][ty] read, warps read uninitialized shared garbage.'
      );
      return;
    }

    if (stageIndex === 0) {
      if (useShared && useBarrier && coalescedWrite) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (useShared && coalescedWrite && !usePadding && sim.sharedBankConflictWay === 32) {
        onTriggerMisconception(
          'transpose-32-bank-conflict',
          'Both Global HBM buses are 100% green, yet tile[tx][ty] triggers a 32-way Shared Bank Conflict. Stage 3 fixes this with +1 padding.'
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (useShared && useBarrier && usePadding && coalescedWrite && sim.sharedBankConflictWay === 1) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (useShared && !usePadding) {
        onTriggerMisconception(
          'add-pad-transpose',
          'Add +1 padding (tile[32][33]) AND enable __syncthreads() to achieve peak ~880 GB/s with zero bank conflicts.'
        );
      }
    }
  }, [useShared, useBarrier, usePadding, coalescedWrite, raceBug, sim.sharedBankConflictWay, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 3-Stage Visual Pipeline Forge */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr 1fr', gap: 6, alignItems: 'stretch' }}>
          {/* Stage 1: Global Read */}
          <div style={{ padding: 8, borderRadius: 6, background: '#141414', border: '1.5px solid #76b900', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
            <span className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: '#76b900' }}>1. GLOBAL READ</span>
            <span className="mono" style={{ fontSize: 11, color: '#f2f2f2' }}>in[r*W+c]</span>
            <span className="mono" style={{ fontSize: 10, color: '#76b900' }}>4 sectors (100%)</span>
          </div>

          {/* Stage 2: Shared SRAM Corner Turn */}
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              background: !useShared
                ? '#181818'
                : raceBug
                  ? 'rgba(242,92,84,0.2)'
                  : usePadding
                    ? 'rgba(118,185,0,0.2)'
                    : 'rgba(242,177,52,0.16)',
              border: `1.5px solid ${
                !useShared ? '#3d3d3d' : raceBug ? '#f25c54' : usePadding ? '#2fb59a' : '#f2b134'
              }`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 4,
            }}
          >
            <span className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: useShared ? '#2fb59a' : '#7a7a7a' }}>
              2. SRAM TILE
            </span>
            <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>
              {!useShared ? 'Bypassed' : usePadding ? 'tile[32][33]' : 'tile[32][32]'}
            </span>
            <span className="mono" style={{ fontSize: 10, color: raceBug ? '#f25c54' : sim.sharedBankConflictWay > 1 ? '#f2b134' : '#76b900' }}>
              {!useShared ? '—' : raceBug ? 'RAW RACE' : `${sim.sharedBankConflictWay}-way bank`}
            </span>
          </div>

          {/* Stage 3: Global Write */}
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              background: '#141414',
              border: `1.5px solid ${sim.writeCoalescing.isFullyCoalesced ? '#76b900' : '#f25c54'}`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 4,
            }}
          >
            <span className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: sim.writeCoalescing.isFullyCoalesced ? '#76b900' : '#f25c54' }}>
              3. GLOBAL WRITE
            </span>
            <span className="mono" style={{ fontSize: 11, color: '#f2f2f2' }}>
              {useShared && coalescedWrite ? 'out[r\'*H+c\']' : 'out[c*H+r]'}
            </span>
            <span className="mono" style={{ fontSize: 10, color: sim.writeCoalescing.isFullyCoalesced ? '#76b900' : '#f25c54' }}>
              {sim.writeCoalescing.uniqueSectors32B} sec ({sim.writeCoalescing.sectorEfficiencyPct}%)
            </span>
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Effective BW</span>
          <span className={`metric-value ${!raceBug && sim.effectiveBandwidthGBs > 800 ? 'ok' : 'warn'}`}>
            {raceBug ? 'CORRUPT' : `${sim.effectiveBandwidthGBs} GB/s`}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Bank Conflicts</span>
          <span className={`metric-value ${sim.sharedBankConflictWay === 1 ? 'ok' : 'err'}`}>
            {sim.sharedBankConflictWay}-way
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Speedup</span>
          <span className="metric-value reg">{raceBug ? '0x' : `${sim.speedupVsNaive}x`}</span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">SRAM Overhead</span>
            <span className="metric-value shared">
              {useShared ? (usePadding ? '4.2 KB (+3%)' : '4.1 KB') : '0 KB'}
            </span>
          </div>
        )}
      </div>

      {/* Pipeline Wiring Toggles */}
      <div className="hw-card" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button
          type="button"
          className={`chip-btn ${useShared ? 'ok' : ''}`}
          style={{ justifyContent: 'center' }}
          onClick={() => { setUseShared((v) => !v); onHighlightToken('read'); }}
        >
          Shared SRAM Tile: {useShared ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={`chip-btn ${useBarrier ? 'ok' : 'err'}`}
          style={{ justifyContent: 'center' }}
          onClick={() => { setUseBarrier((v) => !v); onHighlightToken('sync'); }}
        >
          __syncthreads(): {useBarrier ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={`chip-btn ${coalescedWrite ? 'ok' : ''}`}
          style={{ justifyContent: 'center' }}
          onClick={() => { setCoalescedWrite((v) => !v); onHighlightToken('write'); }}
        >
          Coalesced Write: {coalescedWrite ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={`chip-btn ${usePadding ? 'ok' : ''}`}
          style={{ justifyContent: 'center' }}
          onClick={() => { setUsePadding((v) => !v); onHighlightToken('pad'); }}
        >
          +1 Bank Pad ([32][33]): {usePadding ? 'ON' : 'OFF'}
        </button>
      </div>
    </div>
  );
}
