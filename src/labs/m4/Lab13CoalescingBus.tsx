import { useEffect, useState } from 'react';
import { simulate2DMatrixWarpLoad, type AxisMapping } from '../../sim/memoryCoalescing';
import { evaluateRoofline } from '../../sim/roofline';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab13CoalescingBus({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [axisMapping, setAxisMapping] = useState<AxisMapping>('tx-row'); // Start BAD (strided!)
  const [baseOffsetBytes, setBaseOffsetBytes] = useState(0);
  const W = 64;

  useEffect(() => {
    if (stageIndex === 0) {
      setAxisMapping('tx-row');
      setBaseOffsetBytes(0);
    } else if (stageIndex === 1) {
      setAxisMapping('tx-col');
      setBaseOffsetBytes(0);
    } else {
      setAxisMapping('tx-row');
      setBaseOffsetBytes(4);
    }
  }, [stageIndex]);

  const sim = simulate2DMatrixWarpLoad(W, axisMapping, 0, baseOffsetBytes);

  useEffect(() => {
    if (onUpdateRoofline) {
      const pt = evaluateRoofline(
        axisMapping === 'tx-col' ? 'Coalesced Warp Load' : 'Strided Warp Load',
        64,
        sim.transferredSectorBytes,
        false,
        sim.sectorEfficiencyPct / 100
      );
      onUpdateRoofline(pt);
    }
  }, [axisMapping, sim.transferredSectorBytes, sim.sectorEfficiencyPct, onUpdateRoofline]);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (axisMapping === 'tx-col' && sim.isFullyCoalesced) {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (axisMapping === 'tx-row') {
        onTriggerMisconception(
          'strided-bus',
          `32 threads touched ${sim.uniqueCacheLines128B} separate 128B cache lines (${sim.sectorEfficiencyPct}% efficiency). Swap \`threadIdx.x\` to walk Columns.`,
          'ramp-bytes'
        );
      }
    } else if (stageIndex === 1) {
      if (axisMapping === 'tx-col' && baseOffsetBytes > 0 && sim.uniqueCacheLines128B === 2) {
        onTriggerMisconception(
          'unaligned-split',
          `Shifting base by +${baseOffsetBytes}B crossed a 128-byte boundary — 1 clean truck split into 2 cache lines (${sim.uniqueSectors32B} sectors)!`,
          'ramp-bytes'
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (axisMapping === 'tx-col' && baseOffsetBytes === 0 && sim.sectorEfficiencyPct === 100) {
        onClearDiagnostic();
        onStageComplete(2);
      } else {
        onTriggerMisconception(
          'perfect-coalesce',
          `Currently ${sim.uniqueCacheLines128B} cache line(s), ${sim.uniqueSectors32B} sectors (${sim.sectorEfficiencyPct}%). Combine col = threadIdx.x AND +0B alignment.`
        );
      }
    }
  }, [axisMapping, baseOffsetBytes, sim.isFullyCoalesced, sim.uniqueCacheLines128B, sim.uniqueSectors32B, sim.sectorEfficiencyPct, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const shownTrucks = sim.transactions.slice(0, 8);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 128B DRAM Cache-Line Trucks Visual */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            128-BYTE DRAM BUS TRUCKS (WARP 0 = 32 FLOATS)
          </span>
          <span className="mono" style={{ color: sim.isFullyCoalesced ? 'var(--c-ok)' : 'var(--c-err)', fontWeight: 700 }}>
            {sim.uniqueCacheLines128B} Truck{sim.uniqueCacheLines128B > 1 ? 's' : ''} ({sim.uniqueSectors32B} Sectors)
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {shownTrucks.map((tx) => {
            const fillPct = Math.round((tx.usefulBytes / 128) * 100);
            const isFull = fillPct === 100;
            return (
              <div
                key={tx.cacheLineId}
                style={{
                  padding: '7px 10px',
                  borderRadius: 5,
                  background: '#131313',
                  border: '1px solid var(--border-trace)',
                  borderLeft: `3px solid ${isFull ? 'var(--c-ok)' : 'var(--c-err)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }} className="mono">
                  <span style={{ color: isFull ? 'var(--c-ok)' : 'var(--text-primary)', fontWeight: 600 }}>
                    Line #{tx.cacheLineId} ({tx.baseByte}B–{tx.endByte}B)
                  </span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {tx.usefulBytes}B used / {tx.wastedBytes}B wasted ({fillPct}%)
                  </span>
                </div>
                {/* 32 float slots inside this 128B truck */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(32, 1fr)', gap: 1.5, height: 14 }}>
                  {Array.from({ length: 32 }, (_, slot) => {
                    const byteAddr = tx.baseByte + slot * 4;
                    const used = sim.addressesBytes.includes(byteAddr);
                    return (
                      <div
                        key={slot}
                        style={{
                          borderRadius: 2,
                          background: used ? (isFull ? '#76b900' : '#f25c54') : '#232323',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
          {sim.transactions.length > 8 && (
            <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)', textAlign: 'center', padding: '6px 4px 2px' }}>
              + {sim.transactions.length - 8} additional 128B cache lines ({sim.transferredCacheLineBytes.toLocaleString()} B transferred for 128 B requested)
            </div>
          )}
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">128B Lines</span>
          <span className={`metric-value ${sim.uniqueCacheLines128B === 1 ? 'ok' : 'err'}`}>
            {sim.uniqueCacheLines128B}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">32B Sectors</span>
          <span className={`metric-value ${sim.uniqueSectors32B === 4 ? 'ok' : 'err'}`}>
            {sim.uniqueSectors32B} / 4
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Bus Efficiency</span>
          <span className={`metric-value ${sim.sectorEfficiencyPct === 100 ? 'ok' : 'err'}`}>
            {sim.sectorEfficiencyPct}%
          </span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Bytes Transferred</span>
            <span className="metric-value global">{sim.transferredSectorBytes}B</span>
          </div>
        )}
      </div>

      {/* Zero-Typing Token Swapper & Alignment Shifter */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Bind Warp Lane Axis (<span className="mono">threadIdx.x</span>):
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${axisMapping === 'tx-row' ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setAxisMapping('tx-row'); onHighlightToken('bad'); }}
          >
            <span className="mono">row = tx (Stride {W})</span>
          </button>
          <button
            type="button"
            className={`chip-btn ${axisMapping === 'tx-col' ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setAxisMapping('tx-col'); onHighlightToken('good'); }}
          >
            <span className="mono">col = tx (Stride 1)</span>
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Base Pointer Offset:</span>
          <div className="seg-group">
            {[0, 4, 16, 32].map((off) => (
              <button
                key={off}
                type="button"
                className={`seg-btn ${baseOffsetBytes === off ? 'active' : ''}`}
                onClick={() => setBaseOffsetBytes(off)}
              >
                +{off}B
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
