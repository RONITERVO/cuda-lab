import { useEffect, useState } from 'react';
import { simulateMatmul, NAIVE_MATMUL_CONFIG } from '../../sim/matmulClimb';
import type { LabRuntimeProps } from '../../curriculum/types';

interface MicroTilePreset {
  label: string;
  tm: number;
  tn: number;
}

const PRESETS: MicroTilePreset[] = [
  { label: '1x1 (Scalar)', tm: 1, tn: 1 },
  { label: '4x1 (1D Reg)', tm: 4, tn: 1 },
  { label: '4x4 (2D Outer)', tm: 4, tn: 4 },
  { label: '8x8 (Sweet Spot)', tm: 8, tn: 8 },
  { label: '16x16 (SPILL)', tm: 16, tn: 16 },
];

export function Lab24ClimbRegBlock({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [tm, setTm] = useState(1);
  const [tn, setTn] = useState(1);

  useEffect(() => {
    if (stageIndex === 0) { setTm(1); setTn(1); }
    else if (stageIndex === 1) { setTm(4); setTn(4); }
    else { setTm(16); setTn(16); }
  }, [stageIndex]);

  const sim = simulateMatmul({
    ...NAIVE_MATMUL_CONFIG,
    coalesced: true,
    useSharedTiling: true,
    tileSize: 16,
    sharedPadding: true,
    regTileM: tm,
    regTileN: tn,
  });

  useEffect(() => {
    onUpdateRoofline?.(sim.roofline);
  }, [tm, tn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (tm === 4 && tn === 4) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (sim.isRegisterSpilling) {
        onTriggerMisconception(
          'register-spill-alarm',
          `Register spill: ${tm}x${tn} requires ${sim.regsPerThread} registers/thread (> 255 cap). ${sim.spilledRegs} registers spill straight out to slow Local/Global DRAM.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (tm === 8 && tn === 8 && !sim.isRegisterSpilling) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (sim.isRegisterSpilling) {
        onTriggerMisconception(
          'fix-spill',
          `16x16 spilled ${sim.spilledRegs} registers into DRAM. Dial back to 8x8 to stay under 255 regs/thread with 0.25 shared reads/FMA.`
        );
      }
    }
  }, [tm, tn, sim.isRegisterSpilling, sim.regsPerThread, sim.spilledRegs, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const visM = Math.min(8, tm);
  const visN = Math.min(8, tn);
  const regFillPct = Math.min(100, (sim.regsPerThread / 255) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Outer-Product Per-Thread Register Micro-Tile Visualizer */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            ONE THREAD&apos;S REGISTER OUTER PRODUCT ({tm}×{tn} = {tm * tn} FMAs)
          </span>
          <span className="mono" style={{ fontWeight: 800, color: sim.isRegisterSpilling ? 'var(--c-err)' : 'var(--c-reg)' }}>
            {tm + tn} SRAM loads → {tm * tn} FMAs
          </span>
        </div>

        {/* Outer Product Grid Visual: Top B-Row (TN) + Left A-Col (TM) -> Center TM x TN Register Accumulators */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <div style={{ display: 'inline-grid', gridTemplateColumns: `28px repeat(${visN}, 22px)`, gap: 3, alignItems: 'center' }}>
            <div className="mono" style={{ fontSize: 9, color: 'var(--text-muted)', textAlign: 'center' }}>×</div>
            {Array.from({ length: visN }, (_, n) => (
              <div
                key={`b-${n}`}
                className="mono"
                style={{
                  height: 20,
                  borderRadius: 4,
                  background: 'rgba(118,185,0,0.28)',
                  border: '1px solid #2fb59a',
                  fontSize: 8.5,
                  color: '#e6f3cc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                b{n}
              </div>
            ))}
            {Array.from({ length: visM }, (_, m) => (
              <div key={`row-${m}`} style={{ display: 'contents' }}>
                <div
                  className="mono"
                  style={{
                    height: 20,
                    borderRadius: 4,
                    background: 'rgba(78,168,222,0.28)',
                    border: '1px solid #4ea8de',
                    fontSize: 8.5,
                    color: '#e3f0fa',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  a{m}
                </div>
                {Array.from({ length: visN }, (_, n) => (
                  <div
                    key={`acc-${m}-${n}`}
                    style={{
                      height: 20,
                      borderRadius: 4,
                      background: sim.isRegisterSpilling
                        ? 'rgba(242,92,84,0.3)'
                        : 'rgba(242,177,52,0.26)',
                      border: `1px solid ${sim.isRegisterSpilling ? '#f25c54' : '#f2b134'}`,
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        {tm > 8 && (
          <div className="mono" style={{ textAlign: 'center', fontSize: 10.5, color: 'var(--c-err)', fontWeight: 700 }}>
            (16×16 = 256 accumulators overflows hardware 255-register limit → spilling to local DRAM)
          </div>
        )}

        {/* Register Budget Tank */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
            <span style={{ color: 'var(--text-secondary)' }}>Per-Thread Register Budget (Max 255)</span>
            <span className="mono" style={{ fontWeight: 700, color: sim.isRegisterSpilling ? 'var(--c-err)' : 'var(--c-reg)' }}>
              {sim.regsPerThread} / 255 regs {sim.isRegisterSpilling ? `(SPILL +${sim.spilledRegs}!)` : ''}
            </span>
          </div>
          <div style={{ height: 10, background: '#232323', borderRadius: 2, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${regFillPct}%`,
                background: sim.isRegisterSpilling ? '#f25c54' : '#4ea8de',
                transition: 'width 0.2s',
              }}
            />
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">SRAM / FMA</span>
          <span className="metric-value shared">{sim.sharedReadsPerFma}</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Throughput</span>
          <span className={`metric-value ${sim.isRegisterSpilling ? 'err' : 'ok'}`}>
            {sim.achievedGflops.toLocaleString()} GF/s
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">vs. Naive</span>
          <span className={`metric-value ${sim.isRegisterSpilling ? 'err' : 'reg'}`}>
            {sim.speedupVsNaive}x
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">SM Occupancy</span>
            <span className="metric-value warn">{sim.occupancyPct}%</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Select Thread Micro-Tile (TM × TN):
        </div>
        <div className="chip-row">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className={`chip-btn ${tm === p.tm && tn === p.tn ? (p.tm === 16 ? 'err' : 'active') : ''}`}
              onClick={() => {
                setTm(p.tm);
                setTn(p.tn);
                onHighlightToken(p.tm === 16 ? 'regs' : 'outer');
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
