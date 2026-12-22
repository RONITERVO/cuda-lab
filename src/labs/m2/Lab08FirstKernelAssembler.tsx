import { useEffect, useState } from 'react';
import { CheckCircle2, Play, RotateCcw, XCircle } from 'lucide-react';
import type { LabRuntimeProps } from '../../curriculum/types';

interface PipelineToken {
  id: string;
  label: string;
  code: string;
  side: 'host' | 'pcie' | 'gpu';
  tokenKey: string;
}

const ALL_TOKENS: PipelineToken[] = [
  { id: 'qual', label: '1. Kernel Qualifier', code: '__global__ void vecAdd(...)', side: 'gpu', tokenKey: 'global' },
  { id: 'alloc', label: '2. Allocate VRAM', code: 'cudaMalloc(&d_A, bytes)', side: 'host', tokenKey: 'h2d' },
  { id: 'h2d', label: '3. Copy Host -> GPU', code: 'cudaMemcpy(d_A, h_A, H2D)', side: 'pcie', tokenKey: 'h2d' },
  { id: 'launch', label: '4. Launch Grid', code: 'vecAdd<<<grid, 256>>>(...)', side: 'gpu', tokenKey: 'launch' },
  { id: 'guard', label: '5. Bounds-Safe Add', code: 'if (i < N) C[i] = A[i]+B[i]', side: 'gpu', tokenKey: 'guard' },
  { id: 'd2h', label: '6. Copy GPU -> Host', code: 'cudaMemcpy(h_C, d_C, D2H)', side: 'pcie', tokenKey: 'd2h' },
];

const EXPECTED_ORDER = ['qual', 'alloc', 'h2d', 'launch', 'guard', 'd2h'];

export function Lab08FirstKernelAssembler({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [slots, setSlots] = useState<(string | null)[]>([
    'qual',
    null,
    null,
    null,
    'guard',
    null,
  ]);
  const [selectedSlot, setSelectedSlot] = useState<number>(1);
  const [runStatus, setRunStatus] = useState<'idle' | 'ok' | 'fault'>('idle');
  const [runMessage, setRunMessage] = useState<string>('Tap a pipeline slot, then tap a CUDA token below to wire it in.');

  useEffect(() => {
    setRunStatus('idle');
    if (stageIndex === 0) {
      setSlots(['qual', null, null, null, 'guard', null]);
      setSelectedSlot(1);
    } else if (stageIndex === 1) {
      // Pre-wired correctly so learner breaks the order to see hardware fault!
      setSlots([...EXPECTED_ORDER]);
      setSelectedSlot(2);
    } else {
      setSlots([null, null, null, null, null, null]);
      setSelectedSlot(0);
    }
  }, [stageIndex]);

  const placeToken = (tokenId: string) => {
    const next = slots.map((s) => (s === tokenId ? null : s));
    next[selectedSlot] = tokenId;
    setSlots(next);
    setRunStatus('idle');
    const tok = ALL_TOKENS.find((t) => t.id === tokenId);
    if (tok) onHighlightToken(tok.tokenKey);

    // Auto-advance cursor to next empty slot for super smooth mobile tapping
    const nextEmpty = next.findIndex((s) => s === null);
    if (nextEmpty >= 0) setSelectedSlot(nextEmpty);
  };

  const executePipeline = () => {
    const hasMissing = slots.some((s) => s === null);
    const allocIdx = slots.indexOf('alloc');
    const h2dIdx = slots.indexOf('h2d');
    const launchIdx = slots.indexOf('launch');
    const d2hIdx = slots.indexOf('d2h');
    const qualIdx = slots.indexOf('qual');
    const guardIdx = slots.indexOf('guard');

    if (allocIdx === -1 || (h2dIdx >= 0 && allocIdx > h2dIdx)) {
      setRunStatus('fault');
      const msg = 'SEGFAULT on GPU. You must call cudaMalloc() BEFORE copying or launching on device pointers.';
      setRunMessage(msg);
      onTriggerMisconception('missing-malloc', msg, 'ramp-pointers');
      if (stageIndex === 1) onStageComplete(1);
      return;
    }

    if (h2dIdx === -1 || (launchIdx >= 0 && h2dIdx > launchIdx)) {
      setRunStatus('fault');
      const msg = 'Garbage Output. Kernel launched BEFORE cudaMemcpy(H2D) arrived in VRAM — threads added uninitialized zeros.';
      setRunMessage(msg);
      onTriggerMisconception('h2d-after-launch', msg);
      if (stageIndex === 1) onStageComplete(1);
      return;
    }

    if (d2hIdx >= 0 && launchIdx >= 0 && d2hIdx < launchIdx) {
      setRunStatus('fault');
      const msg = 'Empty Host Buffer. You copied D2H before the kernel even ran.';
      setRunMessage(msg);
      onTriggerMisconception('d2h-before-launch', msg);
      if (stageIndex === 1) onStageComplete(1);
      return;
    }

    if (hasMissing || qualIdx !== 0 || guardIdx === -1) {
      setRunStatus('fault');
      const msg = 'Pipeline incomplete — wire all 6 slots (start with __global__, end with D2H copy).';
      setRunMessage(msg);
      onTriggerMisconception('incomplete-pipeline', msg);
      return;
    }

    // Valid working execution order!
    setRunStatus('ok');
    setRunMessage('Pipeline executed. Host allocated VRAM -> H2D -> GPU Vector Add -> D2H verified 100% match.');
    onClearDiagnostic();
    if (!sandboxMode) {
      if (stageIndex === 0) onStageComplete(0);
      if (stageIndex === 2) onStageComplete(2);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Interactive 6-Stage Host -> PCIe -> GPU Pipeline */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            ZERO-TYPING CUDA EXECUTION PIPELINE
          </span>
          <span className="mono" style={{ color: runStatus === 'ok' ? 'var(--c-ok)' : runStatus === 'fault' ? 'var(--c-err)' : 'var(--c-reg)' }}>
            {runStatus === 'ok' ? 'PASS' : runStatus === 'fault' ? 'FAULT' : 'READY'}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {slots.map((tokId, idx) => {
            const tok = ALL_TOKENS.find((t) => t.id === tokId);
            const active = selectedSlot === idx;
            const sideColor =
              tok?.side === 'gpu' ? '#2fb59a' : tok?.side === 'pcie' ? '#a77ee6' : '#4ea8de';

            return (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedSlot(idx)}
                style={{
                  minHeight: 46,
                  padding: '8px 10px',
                  borderRadius: 6,
                  background: active
                    ? 'rgba(78,168,222,0.14)'
                    : tok
                      ? '#212121'
                      : '#121212',
                  border: `1.5px ${tok ? 'solid' : 'dashed'} ${
                    active ? 'var(--c-reg)' : tok ? sideColor : '#3d3d3d'
                  }`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span
                    className="mono"
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      background: active ? 'var(--c-reg)' : '#262626',
                      color: active ? '#0a0a0a' : '#a3a3a3',
                      fontSize: 11,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: tok ? '#f2f2f2' : '#7a7a7a',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {tok ? tok.code : `Tap token below for Step ${idx + 1}...`}
                  </span>
                </div>
                {tok && (
                  <span className="mono" style={{ fontSize: 9.5, fontWeight: 700, color: sideColor, textTransform: 'uppercase', flexShrink: 0 }}>
                    {tok.side}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Live Result Strip */}
        <div
          className={`diag-banner ${runStatus === 'ok' ? 'ok' : runStatus === 'fault' ? 'err' : 'info'}`}
          style={{ padding: '8px 10px', fontSize: 12 }}
        >
          {runStatus === 'ok' && <CheckCircle2 size={16} style={{ flexShrink: 0 }} />}
          {runStatus === 'fault' && <XCircle size={16} style={{ flexShrink: 0 }} />}
          <span>{runMessage}</span>
        </div>
      </div>

      {/* Structural Token Tray (No Typing!) */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
            Tap a CUDA token to snap into Step {selectedSlot + 1}:
          </span>
          {depth === 'silicon' && (
            <span className="mono" style={{ fontSize: 10.5, color: '#f6e0a8' }}>
              nvcc splits host/device
            </span>
          )}
        </div>

        <div className="chip-row">
          {ALL_TOKENS.map((tok) => {
            const placed = slots.includes(tok.id);
            return (
              <button
                key={tok.id}
                type="button"
                className={`chip-btn ${placed ? 'ok' : ''}`}
                onClick={() => placeToken(tok.id)}
              >
                <span className="mono" style={{ fontSize: 11.5 }}>{tok.code}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button
            type="button"
            className="btn-primary"
            style={{ flex: 1 }}
            onClick={executePipeline}
          >
            <Play size={16} />
            Execute Pipeline on Virtual GPU
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setSlots([null, null, null, null, null, null]);
              setSelectedSlot(0);
              setRunStatus('idle');
            }}
            aria-label="Clear pipeline"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
