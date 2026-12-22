import { useEffect, useState } from 'react';
import { simulateTensorCoreVsScalar, type TensorMode } from '../../sim/tensorCores';
import { evaluateRoofline } from '../../sim/roofline';
import type { LabRuntimeProps } from '../../curriculum/types';

const MODES: { id: TensorMode; label: string; tag: string }[] = [
  { id: 'scalar-fp32', label: 'Scalar FP32', tag: '64 FLOP/cyc' },
  { id: 'tensor-fp16-acc16', label: 'Tensor FP16 → FP16', tag: '512 FLOP/cyc' },
  { id: 'tensor-fp16-acc32', label: 'Tensor FP16 → FP32', tag: 'Mixed Acc' },
  { id: 'tensor-bf16-acc32', label: 'Tensor BF16 → FP32', tag: 'Wide Range' },
];

export function Lab30TensorCores({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [mode, setMode] = useState<TensorMode>('scalar-fp32');
  const [termMagnitude, setTermMagnitude] = useState(24);
  const kDepth = 4096;

  useEffect(() => {
    if (stageIndex === 0) {
      setMode('scalar-fp32');
      setTermMagnitude(24);
    } else if (stageIndex === 1) {
      setMode('tensor-fp16-acc32');
      setTermMagnitude(24);
    } else {
      setMode('tensor-fp16-acc16');
      setTermMagnitude(40);
    }
  }, [stageIndex]);

  const sim = simulateTensorCoreVsScalar(mode, kDepth, termMagnitude);
  const isTensor = mode !== 'scalar-fp32';

  useEffect(() => {
    onUpdateRoofline?.(
      evaluateRoofline(
        mode,
        isTensor ? 512 : 64,
        2,
        isTensor,
        sim.overflowed ? 0.1 : 0.9
      )
    );
  }, [mode, isTensor, sim.overflowed]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (mode === 'tensor-fp16-acc32') {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (mode === 'tensor-fp16-acc16' && sim.overflowed) {
        onTriggerMisconception('fp16-acc-overflow', sim.diagnosis, 'ramp-floats');
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (
        termMagnitude >= 40 &&
        (mode === 'tensor-fp16-acc32' || mode === 'tensor-bf16-acc32') &&
        !sim.overflowed
      ) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (sim.overflowed) {
        onTriggerMisconception('fix-tc-overflow', sim.diagnosis, 'ramp-floats');
      }
    }
  }, [mode, termMagnitude, sim.overflowed, sim.diagnosis, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Dual Silicon Visual: Scalar ALUs vs. Tensor Core Matrix Engine */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            WARP COMPUTE ENGINE (1 WARP-CYCLE THROUGHPUT)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.overflowed ? 'var(--c-err)' : isTensor ? 'var(--c-tensor)' : 'var(--c-reg)' }}>
            {sim.flopsPerWarpCycle} FLOPs / cycle ({sim.speedupVsScalar}x)
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: 8 }}>
          {/* Scalar CUDA Core Strip */}
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              background: !isTensor ? 'rgba(78,168,222,0.12)' : '#121212',
              border: `1.5px solid ${!isTensor ? '#4ea8de' : '#333333'}`,
              opacity: !isTensor ? 1 : 0.45,
            }}
          >
            <div className="mono" style={{ fontSize: 10, fontWeight: 800, color: '#4ea8de', marginBottom: 6 }}>
              SCALAR CORES (32 FMAs)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 2.5 }}>
              {Array.from({ length: 32 }, (_, i) => (
                <div
                  key={i}
                  style={{
                    height: 12,
                    borderRadius: 2,
                    background: !isTensor ? '#4ea8de' : '#262626',
                  }}
                />
              ))}
            </div>
            <div className="mono" style={{ fontSize: 9.5, color: 'var(--text-muted)', marginTop: 6 }}>
              1 multiply-add / lane
            </div>
          </div>

          {/* Tensor Core Matrix Engine */}
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              background: sim.overflowed
                ? 'rgba(242,92,84,0.18)'
                : isTensor
                  ? 'rgba(242,177,52,0.14)'
                  : '#121212',
              border: `1.5px solid ${sim.overflowed ? '#f25c54' : isTensor ? '#f2b134' : '#333333'}`,
              opacity: isTensor ? 1 : 0.45,
            }}
          >
            <div className="mono" style={{ fontSize: 10, fontWeight: 800, color: sim.overflowed ? '#f25c54' : '#f2b134', marginBottom: 6 }}>
              TENSOR CORE MMA (256 FMAs)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 2 }}>
              {Array.from({ length: 64 }, (_, i) => (
                <div
                  key={i}
                  style={{
                    height: 7,
                    borderRadius: 2,
                    background: sim.overflowed ? '#f25c54' : isTensor ? '#f2b134' : '#262626',
                  }}
                />
              ))}
            </div>
            <div className="mono" style={{ fontSize: 9.5, color: sim.overflowed ? '#f7cfcc' : '#f6e0a8', marginTop: 6 }}>
              {sim.overflowed ? 'OVERFLOW -> INF' : '16x16x16 Warp Matrix Unit'}
            </div>
          </div>
        </div>

        {/* Deep Dot-Product Numerical Stability Monitor */}
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 6,
            background: '#101010',
            border: `1px solid ${sim.overflowed ? '#f25c54' : 'var(--border-trace)'}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
            Exact Sum ({kDepth} × {termMagnitude}): <strong style={{ color: '#f2f2f2' }}>{sim.exactSum.toLocaleString()}</strong>
          </span>
          <span className="mono" style={{ fontSize: 11.5, fontWeight: 800, color: sim.overflowed ? 'var(--c-err)' : 'var(--c-ok)' }}>
            Result: {sim.overflowed ? 'Infinity (OVERFLOW)' : sim.accumulatedSum.toLocaleString()}
          </span>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Throughput</span>
          <span className={`metric-value ${sim.overflowed ? 'err' : isTensor ? 'warn' : 'reg'}`}>
            {sim.achievedTflops} TF/s
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">vs. Scalar</span>
          <span className="metric-value ok">{sim.speedupVsScalar}x</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Numeric Status</span>
          <span className={`metric-value ${sim.overflowed ? 'err' : 'ok'}`}>
            {sim.overflowed ? 'OVERFLOW' : 'SAFE'}
          </span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">FP16 Ceiling</span>
            <span className="metric-value warn">65,504</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chip-row">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`chip-btn ${mode === m.id ? (m.id === 'tensor-fp16-acc16' ? 'err' : 'ok') : ''}`}
              style={{ flex: '1 1 135px', justifyContent: 'space-between' }}
              onClick={() => {
                setMode(m.id);
                onHighlightToken(m.id.includes('acc32') ? 'acc32' : 'mma');
              }}
            >
              <span>{m.label}</span>
              <span className="mono" style={{ fontSize: 10, opacity: 0.8 }}>{m.tag}</span>
            </button>
          ))}
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Dot-Product Term Magnitude (K = 4096)</span>
            <span className="mono" style={{ color: sim.exactSum > 65504 ? 'var(--c-warn)' : 'var(--c-reg)' }}>
              {termMagnitude} (sum = {sim.exactSum.toLocaleString()})
            </span>
          </div>
          <input
            type="range"
            min={8}
            max={48}
            step={8}
            value={termMagnitude}
            onChange={(e) => setTermMagnitude(Number(e.target.value))}
          />
        </div>
      </div>
    </div>
  );
}
