import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Download, RotateCcw, Sparkles } from 'lucide-react';
import {
  INITIAL_CAPSTONE_OPTS,
  profileCapstoneKernel,
  type CapstoneKernelId,
  type CapstoneOptimizations,
} from '../../sim/capstoneProfiler';
import type { LabRuntimeProps } from '../../curriculum/types';

const KERNELS: { id: CapstoneKernelId; label: string; badge: string }[] = [
  { id: 'matmul', label: 'Matmul', badge: '≥150x' },
  { id: 'conv2d', label: 'Conv 5×5', badge: '≥18x' },
  { id: 'softmax', label: 'Softmax', badge: '≥20x' },
  { id: 'flash_attn', label: 'FlashAttn', badge: '≥35x' },
];

export function Lab32CapstoneProfiler({
  stageIndex,
  depth,
  sandboxMode,
  gpuId,
  onStageComplete,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [kernelId, setKernelId] = useState<CapstoneKernelId>('matmul');
  const [optsByKernel, setOptsByKernel] = useState<
    Record<CapstoneKernelId, CapstoneOptimizations>
  >({
    matmul: { ...INITIAL_CAPSTONE_OPTS },
    conv2d: { ...INITIAL_CAPSTONE_OPTS },
    softmax: { ...INITIAL_CAPSTONE_OPTS },
    flash_attn: { ...INITIAL_CAPSTONE_OPTS },
  });
  const [copied, setCopied] = useState(false);
  const [showCode, setShowCode] = useState(false);

  // Align active kernel cleanly with current Capstone stage
  useEffect(() => {
    if (stageIndex === 0) setKernelId('matmul');
    else if (stageIndex === 1) setKernelId('conv2d');
    else setKernelId('softmax');
  }, [stageIndex]);

  const opts = optsByKernel[kernelId];
  const prof = profileCapstoneKernel(kernelId, opts, gpuId);

  useEffect(() => {
    onUpdateRoofline?.(prof.roofline);
  }, [kernelId, opts, gpuId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (prof.targetReached) {
      onClearDiagnostic();
      if (kernelId === 'matmul') onStageComplete(0);
      if (kernelId === 'conv2d') onStageComplete(1);
      if (kernelId === 'softmax' || kernelId === 'flash_attn') onStageComplete(2);
    }
  }, [kernelId, prof.targetReached, sandboxMode, onStageComplete, onClearDiagnostic]);

  const toggleOpt = (key: keyof CapstoneOptimizations) => {
    setOptsByKernel((prev) => ({
      ...prev,
      [kernelId]: {
        ...prev[kernelId],
        [key]: !prev[kernelId][key],
      },
    }));
  };

  const resetCurrent = () => {
    setOptsByKernel((prev) => ({
      ...prev,
      [kernelId]: { ...INITIAL_CAPSTONE_OPTS },
    }));
  };

  const downloadCu = () => {
    const blob = new Blob([prof.generatedCudaCode], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cuda_lab_${kernelId}_optimized.cu`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyCu = async () => {
    try {
      await navigator.clipboard.writeText(prof.generatedCudaCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      downloadCu();
    }
  };

  const optLabels: Record<keyof CapstoneOptimizations, string> = {
    coalescedIndexing: '1. Coalesced Indexing',
    sharedCaching:
      kernelId === 'conv2d'
        ? '2. Shared Halo Tile'
        : kernelId === 'softmax'
          ? '2. On-Chip Row Cache'
          : kernelId === 'flash_attn'
            ? '2. SRAM Q/K/V Tiling'
            : '2. Shared Tiling (32×32)',
    bankPadding: '3. +1 Bank Padding',
    registerOrWarpOpt:
      kernelId === 'softmax' || kernelId === 'flash_attn'
        ? '4. Warp Shuffle Online Max'
        : kernelId === 'conv2d'
          ? '4. 2×2 Register Coarsening'
          : '4. 4×4 Register Blocking',
    vectorizedFloat4: '5. Vectorized float4 (LDG.128)',
    asyncOrTensorBoost:
      kernelId === 'matmul'
        ? '6. Double-Buf Tensor Cores'
        : kernelId === 'flash_attn'
          ? '6. Fused Online MMA'
          : kernelId === 'conv2d'
            ? '6. Async Halo Prefetch'
            : '6. Online Single-Pass Softmax',
  };

  const stallEntries = [
    { label: 'HBM', pct: prof.stalls.longScoreboardHbm, color: '#a77ee6' },
    { label: 'SRAM', pct: prof.stalls.shortScoreboardShared, color: '#2fb59a' },
    { label: 'Sync', pct: prof.stalls.barrierWait, color: '#f25c54' },
    { label: 'Math', pct: prof.stalls.mathPipe, color: '#f2b134' },
    { label: 'Other', pct: prof.stalls.divergenceOrAtomic, color: '#7a7a7a' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Kernel Switcher */}
      <div className="seg-group" style={{ width: '100%' }}>
        {KERNELS.map((k) => {
          const solved = profileCapstoneKernel(k.id, optsByKernel[k.id], gpuId).targetReached;
          return (
            <button
              key={k.id}
              type="button"
              style={{ flex: 1 }}
              className={`seg-btn ${kernelId === k.id ? 'active' : ''}`}
              onClick={() => setKernelId(k.id)}
            >
              {solved && <CheckCircle2 size={12} color="#76b900" />}
              <span>{k.label}</span>
            </button>
          );
        })}
      </div>

      {/* Nsight-Compute Style Live Hardware Profiler Dashboard */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <div>
            <div className="mono" style={{ fontSize: 10, color: 'var(--c-warn)', fontWeight: 800 }}>
              LIVE GPU PROFILER • {prof.kernelTitle.toUpperCase()}
            </div>
          </div>
          <span
            className="mono"
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: prof.targetReached ? 'var(--c-ok)' : 'var(--c-reg)',
            }}
          >
            {prof.speedupVsNaive}x / {prof.targetSpeedup}x
          </span>
        </div>

        {/* Speed-of-Light (SOL) Dual Gauges */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div style={{ background: '#121212', border: '1px solid var(--border-trace)', borderRadius: 6, padding: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, marginBottom: 4 }}>
              <span style={{ color: 'var(--c-global)', fontWeight: 700 }}>Memory SOL</span>
              <span className="mono">{prof.solMemoryPct}%</span>
            </div>
            <div style={{ height: 8, background: '#232323', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${prof.solMemoryPct}%`, background: '#a77ee6', transition: 'width 0.2s' }} />
            </div>
          </div>
          <div style={{ background: '#121212', border: '1px solid var(--border-trace)', borderRadius: 6, padding: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, marginBottom: 4 }}>
              <span style={{ color: 'var(--c-tensor)', fontWeight: 700 }}>Compute SOL</span>
              <span className="mono">{prof.solComputePct}%</span>
            </div>
            <div style={{ height: 8, background: '#232323', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${prof.solComputePct}%`, background: '#f2b134', transition: 'width 0.2s' }} />
            </div>
          </div>
        </div>

        {/* Warp Stall Breakdown Stacked Bar */}
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', fontWeight: 600, letterSpacing: '0.04em', marginBottom: 5 }}>
            WARP STALL BREAKDOWN
          </div>
          <div style={{ display: 'flex', height: 22, borderRadius: 4, overflow: 'hidden', border: '1px solid var(--border-trace)' }}>
            {stallEntries.map((st) => (
              <div
                key={st.label}
                style={{
                  width: `${st.pct}%`,
                  background: st.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 9.5,
                  fontWeight: 800,
                  color: '#0a0a0a',
                  transition: 'width 0.2s',
                }}
              >
                {st.pct >= 14 ? `${st.label} ${st.pct}%` : ''}
              </div>
            ))}
          </div>
        </div>

        {/* Active Bottleneck Diagnostic */}
        <div
          className={`diag-banner ${prof.targetReached ? 'ok' : 'warn'}`}
          style={{ padding: '7px 10px', fontSize: 12 }}
        >
          <Sparkles size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong>{prof.targetReached ? 'Target reached: ' : 'Primary bottleneck: '}</strong>
            {prof.recommendedNextHint}
          </span>
        </div>
      </div>

      {/* Hardware Counters */}
      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Throughput</span>
          <span className="metric-value ok">
            {prof.achievedGflops >= 1000
              ? `${(prof.achievedGflops / 1000).toFixed(1)} TF/s`
              : `${prof.achievedGflops} GF/s`}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Coalescing</span>
          <span className={`metric-value ${prof.coalescingPct === 100 ? 'ok' : 'err'}`}>
            {prof.coalescingPct}%
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Bank Conflicts</span>
          <span className={`metric-value ${prof.bankConflictWay === 1 ? 'ok' : 'err'}`}>
            {prof.bankConflictWay}-way
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Occupancy</span>
            <span className="metric-value reg">{prof.occupancyPct}%</span>
          </div>
        )}
      </div>

      {/* Zero-Typing Structural Optimization Control Deck */}
      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
            Apply Kernel Optimizations:
          </span>
          <button
            type="button"
            className="chip-btn"
            style={{ minHeight: 32, padding: '4px 9px', fontSize: 11 }}
            onClick={resetCurrent}
          >
            <RotateCcw size={12} /> Reset Naive
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 6 }}>
          {(Object.keys(optLabels) as (keyof CapstoneOptimizations)[]).map((key) => {
            const on = opts[key];
            return (
              <button
                key={key}
                type="button"
                className={`chip-btn ${on ? 'ok' : ''}`}
                style={{ justifyContent: 'space-between', minHeight: 44 }}
                onClick={() => toggleOpt(key)}
              >
                <span style={{ textAlign: 'left', fontSize: 12 }}>{optLabels[key]}</span>
                <span className="mono" style={{ fontSize: 10 }}>{on ? 'ON' : 'OFF'}</span>
              </button>
            );
          })}
        </div>

        {/* Real .cu Source Inspection & Export */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 4 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ flex: 1 }}
            onClick={() => setShowCode((v) => !v)}
          >
            {showCode ? 'Hide Generated .cu' : 'Inspect Generated .cu'}
          </button>
          <button type="button" className="btn-primary" onClick={downloadCu}>
            <Download size={15} />
            Export .cu
          </button>
          <button type="button" className="icon-btn" onClick={copyCu} aria-label="Copy CUDA source">
            {copied ? <CheckCircle2 size={15} color="#76b900" /> : <Copy size={15} />}
          </button>
        </div>

        {showCode && (
          <pre className="code-block" style={{ margin: 0, maxHeight: 280, overflowY: 'auto', color: '#e4e4e4' }}>
            {prof.generatedCudaCode}
          </pre>
        )}
      </div>
    </div>
  );
}
