import { useEffect, useState } from 'react';
import { simulateFlashAttention } from '../../sim/virtualSimtExecutor';
import type { LabRuntimeProps } from '../../curriculum/types';

const SEQ_STEPS = [512, 1024, 2048, 4096, 8192, 16384];

export function Lab33FlashAttention({
  stageIndex,
  depth,
  sandboxMode,
  gpu,
  gpuId,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [seqIdx, setSeqIdx] = useState(2); // 2048
  const [fusedOnline, setFusedOnline] = useState(false);
  const [tileSize, setTileSize] = useState(64);
  const [selectedStep, setSelectedStep] = useState(0);

  useEffect(() => {
    setSelectedStep(0);
    if (stageIndex === 0) {
      setSeqIdx(2);
      setFusedOnline(false);
      setTileSize(64);
    } else if (stageIndex === 1) {
      setSeqIdx(4);
      setFusedOnline(false);
      setTileSize(64);
    } else {
      setSeqIdx(5);
      setFusedOnline(false);
      setTileSize(64);
    }
  }, [stageIndex]);

  const seqLen = SEQ_STEPS[seqIdx];
  const sim = simulateFlashAttention(seqLen, 64, tileSize, fusedOnline, gpuId);

  useEffect(() => {
    onUpdateRoofline?.(sim.roofline);
  }, [seqLen, tileSize, fusedOnline, gpuId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (!fusedOnline && seqLen >= 16384) {
        onTriggerMisconception(
          'attn-n2-explosion',
          `O(N^2) HBM footprint: At N = 16,384, just ONE head's S & P matrices take ${sim.attentionMatrixHbmMB} MB (32 heads = ${(sim.attentionMatrixHbmMB * 32 / 1024).toFixed(0)} GB) -> exceeds ${gpu.shortName} VRAM`
        );
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (fusedOnline && selectedStep >= 3) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (fusedOnline && seqLen >= 16384 && tileSize === 64 && sim.fitsInVram) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (!fusedOnline && !sim.fitsInVram) {
        onTriggerMisconception(
          'oom-on-standard-attn',
          `Standard 3-Pass Attention crashed with Out-Of-Memory on ${gpu.shortName}! Enable FlashAttention Online SRAM Fusion.`
        );
      }
    }
  }, [seqLen, fusedOnline, tileSize, selectedStep, sim.attentionMatrixHbmMB, sim.fitsInVram, gpu.shortName, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const curStep = sim.onlineSteps[selectedStep];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* N x N HBM Matrix Explosion vs. On-Chip SRAM Tile Fuser */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            {fusedOnline ? 'FLASHATTENTION: FUSED IN ON-CHIP SRAM' : 'STANDARD ATTENTION: MATERIALIZING N×N IN HBM'}
          </span>
          <span className="mono" style={{ fontWeight: 800, color: !sim.fitsInVram ? 'var(--c-err)' : fusedOnline ? 'var(--c-ok)' : 'var(--c-warn)' }}>
            {!sim.fitsInVram ? 'VRAM OOM' : `${sim.achievedTflops} TF/s`}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 8 }}>
          {/* Left: Attention N x N HBM Footprint */}
          <div
            style={{
              padding: 10,
              borderRadius: 6,
              background: fusedOnline ? 'rgba(118,185,0,0.08)' : 'rgba(242,92,84,0.16)',
              border: `1.5px solid ${fusedOnline ? '#2fb59a' : '#f25c54'}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <span className="mono" style={{ fontSize: 10, fontWeight: 800, color: fusedOnline ? '#76b900' : '#f25c54' }}>
              N×N SCORE MATRIX IN HBM
            </span>
            <div
              style={{
                width: fusedOnline ? 22 : Math.min(84, 24 + seqIdx * 12),
                height: fusedOnline ? 22 : Math.min(84, 24 + seqIdx * 12),
                borderRadius: 6,
                background: fusedOnline ? 'transparent' : 'rgba(242,92,84,0.42)',
                border: `2px ${fusedOnline ? 'dashed #76b900' : 'solid #f25c54'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.22s',
              }}
            >
              <span className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: '#fff' }}>
                {fusedOnline ? '0 MB' : `${sim.attentionMatrixHbmMB}M`}
              </span>
            </div>
            <span className="mono" style={{ fontSize: 9.5, color: 'var(--text-secondary)', textAlign: 'center' }}>
              {fusedOnline
                ? 'Never written to HBM'
                : `32 heads = ${((sim.attentionMatrixHbmMB * 32) / 1024).toFixed(1)} GB`}
            </span>
          </div>

          {/* Right: Online Softmax 4-Tile Rescaling Proof */}
          <div style={{ padding: 9, borderRadius: 6, background: '#141414', border: '1px solid var(--border-bright)', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="mono" style={{ fontSize: 9.5, fontWeight: 800, color: 'var(--c-reg)' }}>
              ONLINE SOFTMAX RESCALING (TAP TILE)
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {sim.onlineSteps.map((st) => (
                <button
                  key={st.tileIdx}
                  type="button"
                  onClick={() => { setSelectedStep(st.tileIdx); onHighlightToken('online'); }}
                  className="mono"
                  style={{
                    minHeight: 34,
                    borderRadius: 6,
                    fontSize: 10,
                    fontWeight: 800,
                    background: selectedStep === st.tileIdx ? 'rgba(78,168,222,0.25)' : '#1c1c1c',
                    border: `1.5px solid ${selectedStep === st.tileIdx ? '#4ea8de' : '#3b3b3b'}`,
                    color: '#e4e4e4',
                  }}
                >
                  T{st.tileIdx}
                </button>
              ))}
            </div>
            <div className="mono" style={{ fontSize: 10.5, color: '#cfcfcf', lineHeight: 1.45 }}>
              <div>tile_max = <strong style={{ color: '#f2b134' }}>{curStep.tileMax}</strong> → m_new = <strong style={{ color: '#4ea8de' }}>{curStep.runningMax}</strong></div>
              <div>rescale = exp(m_old-m_new) = <strong style={{ color: '#76b900' }}>{curStep.rescaleFactor}</strong></div>
              <div style={{ color: '#d4eaa8', fontSize: 9.5 }}>Diff vs 3-Pass Exact: {sim.maxNumericalDiff}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">HBM Traffic</span>
          <span className={`metric-value ${fusedOnline ? 'ok' : 'err'}`}>
            {sim.totalHbmTrafficMB} MB
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">SRAM Tile</span>
          <span className="metric-value shared">{sim.sramTileKB} KB</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Speedup</span>
          <span className={`metric-value ${fusedOnline ? 'ok' : 'warn'}`}>
            {!sim.fitsInVram ? 'OOM' : `${sim.speedupVsStandard}x`}
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Target GPU</span>
            <span className="metric-value reg">{gpu.shortName} ({gpu.vramGB}G)</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          type="button"
          className={`chip-btn ${fusedOnline ? 'ok' : 'err'}`}
          style={{ width: '100%', justifyContent: 'center', minHeight: 46 }}
          onClick={() => { setFusedOnline((v) => !v); onHighlightToken(fusedOnline ? 'qk' : 'pv'); }}
        >
          FlashAttention Online SRAM Fusion: {fusedOnline ? 'ON (O(N) HBM, 0 Score Matrix)' : 'OFF (Standard O(N^2) HBM)'}
        </button>

        <div className="slider-field">
          <div className="slider-header">
            <span>Context Sequence Length (N tokens)</span>
            <span className="mono" style={{ color: 'var(--c-reg)' }}>{seqLen.toLocaleString()} tokens</span>
          </div>
          <input
            type="range"
            min={0}
            max={SEQ_STEPS.length - 1}
            value={seqIdx}
            onChange={(e) => setSeqIdx(Number(e.target.value))}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>SRAM Block Tile B:</span>
          <div className="seg-group">
            {[32, 64, 128].map((b) => (
              <button
                key={b}
                type="button"
                className={`seg-btn ${tileSize === b ? 'active' : ''}`}
                onClick={() => setTileSize(b)}
              >
                {b}×64
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
