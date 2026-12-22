import { useEffect, useState } from 'react';
import { simulateMatmul, NAIVE_MATMUL_CONFIG } from '../../sim/matmulClimb';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab25ClimbFloat4({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [useFloat4, setUseFloat4] = useState(false);
  const [baseByteOffset, setBaseByteOffset] = useState(0); // 0, 4, 8, 12, 16
  const [transposeAs, setTransposeAs] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setUseFloat4(false);
      setBaseByteOffset(0);
      setTransposeAs(false);
    } else if (stageIndex === 1) {
      setUseFloat4(true);
      setBaseByteOffset(0);
      setTransposeAs(false);
    } else {
      setUseFloat4(true);
      setBaseByteOffset(4);
      setTransposeAs(false);
    }
  }, [stageIndex]);

  const aligned16B = baseByteOffset % 16 === 0;
  const sim = simulateMatmul({
    ...NAIVE_MATMUL_CONFIG,
    coalesced: true,
    useSharedTiling: true,
    tileSize: 16,
    sharedPadding: true,
    regTileM: 8,
    regTileN: 8,
    useFloat4,
    aligned16B,
  });

  const finalGflops = Number(
    (sim.achievedGflops * (useFloat4 && aligned16B && transposeAs ? 1.08 : 1.0)).toFixed(1)
  );

  useEffect(() => {
    onUpdateRoofline?.({ ...sim.roofline, achievedGflops: finalGflops });
  }, [useFloat4, baseByteOffset, transposeAs]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (useFloat4 && aligned16B) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (useFloat4 && !aligned16B) {
        onTriggerMisconception(
          'float4-misaligned',
          `MISALIGNED ADDRESS (+${baseByteOffset}B % 16 != 0). Hardware 128-bit LDG.128 faults on unaligned addresses — base pointers must be 16-byte aligned.`,
          'ramp-bytes'
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (useFloat4 && aligned16B && transposeAs) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (!aligned16B) {
        onTriggerMisconception('fix-align-16', 'Snap base offset back to +0B or +16B (16-byte aligned) AND enable Transposed Shared-A Store.');
      }
    }
  }, [useFloat4, aligned16B, baseByteOffset, transposeAs, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 128-bit Instruction Issue Queue & 16-Byte Alignment Ruler */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            INSTRUCTION ISSUE QUEUE (LOADING 4 FLOATS = 16 BYTES)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.alignmentFault ? 'var(--c-err)' : useFloat4 ? 'var(--c-ok)' : 'var(--c-warn)' }}>
            {sim.alignmentFault ? 'ALIGNMENT FAULT' : useFloat4 ? '1× LDG.128 (4x fewer ops)' : '4× LDG.32 (Scalar)'}
          </span>
        </div>

        {/* Instruction Packets */}
        {!useFloat4 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="mono"
                style={{
                  padding: '10px 6px',
                  borderRadius: 6,
                  background: 'rgba(242,177,52,0.14)',
                  border: '1.5px solid #f2b134',
                  textAlign: 'center',
                  fontSize: 10.5,
                  color: '#faefd2',
                }}
              >
                <div style={{ fontWeight: 800 }}>LDG.32 #{i + 1}</div>
                <div style={{ fontSize: 9, color: '#a3a3a3' }}>f[{i}] (4B)</div>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="mono"
            style={{
              padding: '12px 10px',
              borderRadius: 6,
              background: aligned16B ? 'rgba(78,168,222,0.18)' : 'rgba(242,92,84,0.22)',
              border: `2px solid ${aligned16B ? '#4ea8de' : '#f25c54'}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 6,
            }}
          >
            <span style={{ fontSize: 12.5, fontWeight: 800, color: aligned16B ? '#e3f0fa' : '#f7cfcc' }}>
              {aligned16B ? '1× LDG.E.128 (float4: .x .y .z .w)' : 'FAULT: UNALIGNED LDG.128'}
            </span>
            <span style={{ fontSize: 11, color: aligned16B ? '#76b900' : '#f25c54' }}>
              {aligned16B ? '16 Bytes in 1 issue slot' : `0x${baseByteOffset.toString(16)} % 16 != 0`}
            </span>
          </div>
        )}

        {/* Physical 16-Byte Boundary Ruler */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 4 }}>
            <span>16-Byte Memory Alignment Ruler</span>
            <span className="mono" style={{ color: aligned16B ? 'var(--c-ok)' : 'var(--c-err)' }}>
              Start = +{baseByteOffset}B ({aligned16B ? 'ALIGNED' : 'CROSSES 16B BOUNDARY'})
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 2 }}>
            {Array.from({ length: 8 }, (_, slot) => {
              const byte = slot * 4;
              const startSlot = baseByteOffset / 4;
              const inLoad = slot >= startSlot && slot < startSlot + 4;
              const isBoundary = slot === 0 || slot === 4;
              return (
                <div
                  key={slot}
                  className="mono"
                  style={{
                    height: 30,
                    borderRadius: 4,
                    background: inLoad
                      ? aligned16B
                        ? 'rgba(78,168,222,0.32)'
                        : 'rgba(242,92,84,0.35)'
                      : '#181818',
                    borderLeft: isBoundary ? '2.5px solid #f2b134' : '1px solid #2e2e2e',
                    borderTop: '1px solid #2e2e2e',
                    borderRight: '1px solid #2e2e2e',
                    borderBottom: '1px solid #2e2e2e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 9.5,
                    color: inLoad ? '#fff' : '#7a7a7a',
                  }}
                >
                  +{byte}B
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Load Ops</span>
          <span className={`metric-value ${useFloat4 && aligned16B ? 'ok' : 'warn'}`}>
            {useFloat4 ? '0.25x' : '1.0x'}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Throughput</span>
          <span className={`metric-value ${sim.alignmentFault ? 'err' : 'ok'}`}>
            {finalGflops.toLocaleString()} GF/s
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">vs. Naive</span>
          <span className="metric-value reg">{(finalGflops / 35).toFixed(0)}x</span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Shared Read</span>
            <span className="metric-value shared">{transposeAs ? 'LDS.128' : 'LDS.32'}</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${useFloat4 ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setUseFloat4((v) => !v); onHighlightToken('float4'); }}
          >
            float4 (LDG.128): {useFloat4 ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`chip-btn ${transposeAs ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => { setTransposeAs((v) => !v); onHighlightToken('transpose'); }}
          >
            Transposed As Store: {transposeAs ? 'ON' : 'OFF'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Base Pointer Alignment:</span>
          <div className="seg-group">
            {[0, 4, 8, 12, 16].map((off) => (
              <button
                key={off}
                type="button"
                className={`seg-btn ${baseByteOffset === off ? 'active' : ''}`}
                onClick={() => setBaseByteOffset(off)}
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
