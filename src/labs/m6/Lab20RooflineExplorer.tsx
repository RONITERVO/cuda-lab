import { useEffect, useState } from 'react';
import { evaluateRooflineOnGpu } from '../../sim/roofline';
import { RooflineHud } from '../../components/RooflineHud';
import type { LabRuntimeProps } from '../../curriculum/types';

const FLOP_STEPS = [1, 4, 16, 64, 256, 1024, 4096];
const BYTE_STEPS = [4, 8, 12, 16, 32, 64];

export function Lab20RooflineExplorer({
  stageIndex,
  depth,
  sandboxMode,
  gpu,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [flopIdx, setFlopIdx] = useState(0); // 1 FLOP
  const [byteIdx, setByteIdx] = useState(2); // 12 Bytes -> Vector Add AI = 0.083
  const [useTensor, setUseTensor] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setFlopIdx(1); // 4 FLOPs
      setByteIdx(3); // 16B -> AI = 0.25
      setUseTensor(false);
    } else if (stageIndex === 1) {
      setFlopIdx(0); // 1 FLOP
      setByteIdx(2); // 12B -> Vector Add
      setUseTensor(false);
    } else {
      setFlopIdx(2);
      setByteIdx(3);
      setUseTensor(false);
    }
  }, [stageIndex]);

  const flops = FLOP_STEPS[flopIdx];
  const bytes = BYTE_STEPS[byteIdx];
  const pt = evaluateRooflineOnGpu('Custom Kernel', flops, bytes, useTensor, 1.0, gpu);

  useEffect(() => {
    onUpdateRoofline?.(pt);
  }, [flops, bytes, useTensor, gpu.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (pt.arithmeticIntensity >= 20) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (pt.arithmeticIntensity < 1 && useTensor) {
        onTriggerMisconception(
          'tensor-wasted-on-membound',
          `Enabling 8x faster Tensor Cores gave 0.0% extra speed (${pt.attainableGflops} GF/s) because at AI = ${pt.arithmeticIntensity}, you are chained to the 1 TB/s Memory Slope.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (useTensor && pt.arithmeticIntensity >= 160) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (pt.arithmeticIntensity < 160) {
        onTriggerMisconception(
          'below-tensor-ridge',
          `AI = ${pt.arithmeticIntensity} FLOP/B is still left of the 160 FLOP/B Tensor Core ridge point — push FLOPs up and Bytes down.`
        );
      }
    }
  }, [pt.arithmeticIntensity, pt.attainableGflops, useTensor, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Live Interactive Log-Log Roofline Canvas */}
      <RooflineHud current={pt} showTensorRoof={true} gpu={gpu} />

      {/* Direct Manipulation Controls */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="slider-field">
          <div className="slider-header">
            <span>Compute Work (FLOPs per chunk)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{flops} FLOPs</span>
          </div>
          <input
            type="range"
            min={0}
            max={FLOP_STEPS.length - 1}
            value={flopIdx}
            onChange={(e) => { setFlopIdx(Number(e.target.value)); onHighlightToken('comp'); }}
          />
        </div>

        <div className="slider-field">
          <div className="slider-header">
            <span>Global HBM Traffic (Bytes loaded/stored)</span>
            <span className="mono" style={{ color: 'var(--c-global)' }}>{bytes} Bytes</span>
          </div>
          <input
            type="range"
            min={0}
            max={BYTE_STEPS.length - 1}
            value={byteIdx}
            onChange={(e) => { setByteIdx(Number(e.target.value)); onHighlightToken('mem'); }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Math Pipe:</span>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${!useTensor ? 'active' : ''}`}
              onClick={() => setUseTensor(false)}
            >
              FP32 Scalar (20 TF/s)
            </button>
            <button
              type="button"
              className={`seg-btn ${useTensor ? 'active' : ''}`}
              onClick={() => setUseTensor(true)}
            >
              Tensor Cores (160 TF/s)
            </button>
          </div>
        </div>

        <div className="chip-row">
          <button
            type="button"
            className="chip-btn"
            onClick={() => { setFlopIdx(0); setByteIdx(2); onHighlightToken('mem'); }}
          >
            Vector Add (0.08)
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => { setFlopIdx(1); setByteIdx(3); }}
          >
            Naive Matmul (0.25)
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => { setFlopIdx(4); setByteIdx(1); onHighlightToken('comp'); }}
          >
            Tiled Matmul (32)
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => { setFlopIdx(6); setByteIdx(0); setUseTensor(true); }}
          >
            Tensor GEMM (1024)
          </button>
        </div>

        {depth === 'silicon' && (
          <div className="mono" style={{ fontSize: 11, color: '#f6e0a8' }}>
            min({pt.peakGflops.toLocaleString()} GF/s, 1000 GB/s × {pt.arithmeticIntensity} FLOP/B) = {pt.attainableGflops.toLocaleString()} GF/s
          </div>
        )}
      </div>
    </div>
  );
}
