import { useEffect, useState } from 'react';
import { simulateAosVsSoa, type StructLayout } from '../../sim/memoryCoalescing';
import { evaluateRoofline } from '../../sim/roofline';
import type { LabRuntimeProps } from '../../curriculum/types';

const FIELD_NAMES = ['x', 'y', 'z', 'w', 'vx', 'vy', 'vz', 'm'];
const FIELD_COLORS = ['#4ea8de', '#2fb59a', '#a77ee6', '#f2b134', '#4ea8de', '#d670a8', '#e8833a', '#a3a3a3'];

export function Lab15AosVsSoa({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [layout, setLayout] = useState<StructLayout>('aos');
  const [fieldsPerStruct, setFieldsPerStruct] = useState(4);
  const [fieldIdx, setFieldIdx] = useState(0);

  useEffect(() => {
    if (stageIndex === 0) {
      setLayout('aos');
      setFieldsPerStruct(4);
      setFieldIdx(0);
    } else if (stageIndex === 1) {
      setLayout('aos');
      setFieldsPerStruct(4);
      setFieldIdx(0);
    } else {
      setLayout('aos');
      setFieldsPerStruct(8);
      setFieldIdx(0);
    }
  }, [stageIndex]);

  const sim = simulateAosVsSoa(layout, fieldsPerStruct, fieldIdx);

  useEffect(() => {
    if (onUpdateRoofline) {
      onUpdateRoofline(
        evaluateRoofline(
          `${layout.toUpperCase()} (${fieldsPerStruct}f)`,
          32,
          sim.coalescing.transferredSectorBytes,
          false,
          sim.effectiveBandwidthPct / 100
        )
      );
    }
  }, [layout, fieldsPerStruct, sim.coalescing.transferredSectorBytes, sim.effectiveBandwidthPct, onUpdateRoofline]);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (layout === 'soa' && sim.effectiveBandwidthPct === 100) {
        onClearDiagnostic();
        onStageComplete(0);
      } else if (layout === 'aos') {
        onTriggerMisconception(
          'aos-stride-waste',
          `AoS interleaves all ${fieldsPerStruct} fields, so Warp 0 pulls ${sim.coalescing.uniqueSectors32B} sectors (${sim.effectiveBandwidthPct}% useful) just to read .${FIELD_NAMES[fieldIdx]}!`,
          'ramp-bytes'
        );
      }
    } else if (stageIndex === 1) {
      if (layout === 'aos' && fieldsPerStruct === 8) {
        onTriggerMisconception(
          'aos-8-field-crash',
          `With 8-field AoS structs (stride = 32B), efficiency collapses to ${sim.effectiveBandwidthPct}% (32 wasted sectors)!`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (layout === 'soa' && fieldsPerStruct === 8 && fieldIdx >= 1) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [layout, fieldsPerStruct, fieldIdx, sim.effectiveBandwidthPct, sim.coalescing.uniqueSectors32B, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  // Render first 32 contiguous memory slots so learner sees dense packing vs strided gaps
  const stripSlots = Array.from({ length: 32 }, (_, slot) => {
    if (layout === 'aos') {
      const particleId = Math.floor(slot / fieldsPerStruct);
      const f = slot % fieldsPerStruct;
      const isWanted = f === fieldIdx;
      return {
        label: `P${particleId}.${FIELD_NAMES[f]}`,
        wanted: isWanted,
        color: FIELD_COLORS[f],
      };
    }
    return {
      label: `P${slot}.${FIELD_NAMES[fieldIdx]}`,
      wanted: true,
      color: FIELD_COLORS[fieldIdx],
    };
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Live Interleaved vs Planar Memory Strip */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            PHYSICAL MEMORY STRIP — READING FIELD <strong style={{ color: FIELD_COLORS[fieldIdx] }}>.{FIELD_NAMES[fieldIdx]}</strong>
          </span>
          <span className="mono" style={{ color: layout === 'soa' ? 'var(--c-ok)' : 'var(--c-err)', fontWeight: 700 }}>
            {layout === 'soa' ? 'STRIDE 1 (100%)' : `STRIDE ${fieldsPerStruct} (${sim.effectiveBandwidthPct}%)`}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 3 }}>
          {stripSlots.map((item, idx) => (
            <div
              key={idx}
              className="mono"
              style={{
                height: 34,
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 9.5,
                fontWeight: 700,
                background: item.wanted ? `${item.color}30` : '#181818',
                border: `1px solid ${item.wanted ? item.color : '#262626'}`,
                color: item.wanted ? '#f2f2f2' : '#3d3d3d',
              }}
            >
              {item.label}
            </div>
          ))}
        </div>

        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
          {layout === 'aos'
            ? `Dark slots are unused sibling fields dragged across HBM on every cache line fetch.`
            : `Every single slot fetched in this 128-byte cache line is a useful .${FIELD_NAMES[fieldIdx]} float`}
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">32B Sectors</span>
          <span className={`metric-value ${sim.coalescing.uniqueSectors32B === 4 ? 'ok' : 'err'}`}>
            {sim.coalescing.uniqueSectors32B}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Useful Bytes</span>
          <span className={`metric-value ${sim.effectiveBandwidthPct === 100 ? 'ok' : 'err'}`}>
            {sim.effectiveBandwidthPct}%
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Bandwidth Gain</span>
          <span className="metric-value reg">{sim.speedupVsAos}x</span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Struct Stride</span>
            <span className="metric-value global">
              {layout === 'aos' ? `${fieldsPerStruct * 4}B` : '4B'}
            </span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${layout === 'aos' ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setLayout('aos'); onHighlightToken('aos'); }}
          >
            Array-of-Structs (AoS)
          </button>
          <button
            type="button"
            className={`chip-btn ${layout === 'soa' ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setLayout('soa'); onHighlightToken('soa'); }}
          >
            Struct-of-Arrays (SoA)
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Fields per Particle:</span>
          <div className="seg-group">
            {[2, 4, 8].map((f) => (
              <button
                key={f}
                type="button"
                className={`seg-btn ${fieldsPerStruct === f ? 'active' : ''}`}
                onClick={() => {
                  setFieldsPerStruct(f);
                  if (fieldIdx >= f) setFieldIdx(0);
                }}
              >
                {f} floats
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Target Field:</span>
          <div className="seg-group">
            {[0, 1, 2].map((idx) => (
              <button
                key={idx}
                type="button"
                className={`seg-btn ${fieldIdx === idx ? 'active' : ''}`}
                onClick={() => setFieldIdx(idx)}
              >
                .{FIELD_NAMES[idx]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
