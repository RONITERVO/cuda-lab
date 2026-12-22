import { useEffect, useState } from 'react';
import { simulateInt4WeightDequant, type WeightQuantFormat } from '../../sim/virtualSimtExecutor';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab34Int4Quantizer({
  stageIndex,
  depth,
  sandboxMode,
  gpu,
  gpuId,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [format, setFormat] = useState<WeightQuantFormat>('FP16');
  const [fusedRegDequant, setFusedRegDequant] = useState(true);
  const [selectedNibble, setSelectedNibble] = useState(0);

  useEffect(() => {
    if (stageIndex === 0) {
      setFormat('FP16');
      setFusedRegDequant(true);
    } else if (stageIndex === 1) {
      setFormat('INT4');
      setFusedRegDequant(true);
    } else {
      setFormat('FP16');
      setFusedRegDequant(true);
    }
  }, [stageIndex]);

  const sim = simulateInt4WeightDequant(format, fusedRegDequant, gpuId);
  const fitsInGpuVram = sim.modelBytesGB <= gpu.vramGB * 0.92;

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (format === 'INT4' && fusedRegDequant && sim.speedupVsFp16 >= 3.0) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (format === 'INT4' && !fusedRegDequant && sim.speedupVsFp16 < 1.0) {
        onTriggerMisconception(
          'unfused-dequant-trap',
          `Unfused penalty: Unfused INT4 wrote 14 GB of unpacked FP16 weights out to HBM and read them back (${sim.speedupVsFp16}x — SLOWER than native FP16). Always fuse dequant inside registers.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (gpuId === 'rtx4060m' && format === 'INT4' && fusedRegDequant && fitsInGpuVram) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (gpuId === 'rtx4060m' && !fitsInGpuVram) {
        onTriggerMisconception(
          'laptop-7b-oom',
          `A 7B model in ${format} needs ${sim.modelBytesGB} GB, which overflows the Laptop RTX 4060M's 8 GB VRAM. Pack into INT4 (3.94 GB)!`
        );
      }
    }
  }, [format, fusedRegDequant, gpuId, fitsInGpuVram, sim.speedupVsFp16, sim.modelBytesGB, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const activeWeight = sim.unpackedPreview[selectedNibble];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 32-Bit Register Packing Inspector */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            ONE 32-BIT REGISTER (<span className="mono" style={{ color: 'var(--c-reg)' }}>{sim.packedHex32}</span>) = {sim.weightsPer32BitReg} WEIGHTS
          </span>
          <span className="mono" style={{ fontWeight: 800, color: !fitsInGpuVram ? 'var(--c-err)' : 'var(--c-ok)' }}>
            {fitsInGpuVram ? `${sim.tokensPerSec} tok/s` : `OOM (${sim.modelBytesGB}G > ${gpu.vramGB}G)`}
          </span>
        </div>

        {/* Visual Packed Register Slots */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${sim.weightsPer32BitReg}, 1fr)`,
            gap: 4,
          }}
        >
          {Array.from({ length: sim.weightsPer32BitReg }, (_, i) => {
            const w = sim.unpackedPreview[i];
            const active = i === selectedNibble;
            return (
              <button
                key={i}
                type="button"
                onClick={() => { setSelectedNibble(i); onHighlightToken('dequant'); }}
                className="mono"
                style={{
                  minHeight: 48,
                  borderRadius: 5,
                  background: active ? 'rgba(78,168,222,0.25)' : '#1f1f1f',
                  border: `1.5px solid ${active ? '#4ea8de' : '#3e3e3e'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, color: '#f2b134' }}>
                  {format === 'INT4' ? `0x${w.nibbleInt.toString(16).toUpperCase()}` : `W${i}`}
                </span>
                <span style={{ fontSize: 9, color: '#e3f0fa' }}>
                  {w.dequantFp16}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Bitwise Unpack Pipeline */}
        <div
          className="mono"
          style={{
            fontSize: 11,
            background: '#101010',
            border: '1px solid var(--border-trace)',
            borderRadius: 6,
            padding: '7px 10px',
            color: '#cde4f5',
          }}
        >
          Nibble #{selectedNibble}: ({sim.packedHex32} &gt;&gt; {selectedNibble * 4}) &amp; 0xF = {activeWeight.nibbleInt} → ({activeWeight.nibbleInt} - 8) × 0.125 = <strong style={{ color: '#76b900' }}>{activeWeight.dequantFp16}</strong> (orig {activeWeight.exactWeight})
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">7B Model Size</span>
          <span className={`metric-value ${fitsInGpuVram ? 'ok' : 'err'}`}>
            {sim.modelBytesGB} GB
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Decode Speed</span>
          <span className={`metric-value ${sim.speedupVsFp16 >= 1 ? 'reg' : 'err'}`}>
            {fitsInGpuVram ? `${sim.tokensPerSec} tok/s` : 'OOM'}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">vs. FP16</span>
          <span className={`metric-value ${sim.speedupVsFp16 >= 3 ? 'ok' : sim.speedupVsFp16 < 1 ? 'err' : 'warn'}`}>
            {sim.speedupVsFp16}x
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">GPU VRAM</span>
            <span className="metric-value warn">{gpu.shortName} ({gpu.vramGB}G)</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="seg-group" style={{ width: '100%' }}>
          {(['FP16', 'INT8', 'INT4'] as WeightQuantFormat[]).map((f) => (
            <button
              key={f}
              type="button"
              style={{ flex: 1 }}
              className={`seg-btn ${format === f ? 'active' : ''}`}
              onClick={() => { setFormat(f); setSelectedNibble(0); onHighlightToken('pack'); }}
            >
              {f} ({f === 'FP16' ? '16-bit' : f === 'INT8' ? '8-bit' : '4-bit'})
            </button>
          ))}
        </div>

        {format !== 'FP16' && (
          <button
            type="button"
            className={`chip-btn ${fusedRegDequant ? 'ok' : 'err'}`}
            style={{ width: '100%', justifyContent: 'center', minHeight: 45 }}
            onClick={() => { setFusedRegDequant((v) => !v); onHighlightToken('mma'); }}
          >
            Fused In-Register Dequant: {fusedRegDequant ? 'ON (Unpack Straight to ALU)' : 'OFF (Separate HBM Dequant Kernel)'}
          </button>
        )}
      </div>
    </div>
  );
}
