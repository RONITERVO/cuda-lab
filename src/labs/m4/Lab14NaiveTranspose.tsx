import { useEffect, useState } from 'react';
import { simulateTranspose, type TransposeMode } from '../../sim/memoryCoalescing';
import { evaluateRoofline } from '../../sim/roofline';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab14NaiveTranspose({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
  onUpdateRoofline,
}: LabRuntimeProps) {
  const [mode, setMode] = useState<TransposeMode>('naive-read-coalesced');
  const [testedModes, setTestedModes] = useState<Set<TransposeMode>>(
    new Set(['naive-read-coalesced'])
  );

  useEffect(() => {
    setMode('naive-read-coalesced');
    setTestedModes(new Set(['naive-read-coalesced']));
  }, [stageIndex]);

  const sim = simulateTranspose(64, mode);

  useEffect(() => {
    if (onUpdateRoofline) {
      const sectors = sim.readCoalescing.uniqueSectors32B + sim.writeCoalescing.uniqueSectors32B;
      onUpdateRoofline(
        evaluateRoofline(
          `Transpose (${mode})`,
          32,
          sectors * 32,
          false,
          sim.effectiveBandwidthGBs / 1000
        )
      );
    }
  }, [mode, sim.readCoalescing.uniqueSectors32B, sim.writeCoalescing.uniqueSectors32B, sim.effectiveBandwidthGBs, onUpdateRoofline]);

  const selectMode = (next: TransposeMode) => {
    setMode(next);
    setTestedModes((prev) => new Set(prev).add(next));
    onHighlightToken(next === 'shared-padded' ? 'shared' : 'swap');
  };

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (testedModes.has('naive-read-coalesced') && testedModes.has('naive-write-coalesced')) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (mode === 'naive-read-coalesced' || mode === 'naive-write-coalesced') {
        if (testedModes.size >= 2) {
          onTriggerMisconception(
            'transpose-tie',
            `Both naive global transposes burn 36 sectors (4 + 32) and cap out near ${sim.effectiveBandwidthGBs} GB/s (~20% of HBM peak)!`
          );
          onStageComplete(1);
        }
      }
    } else if (stageIndex === 2) {
      if (mode === 'shared-padded') {
        onClearDiagnostic();
        onStageComplete(2);
      } else {
        onTriggerMisconception(
          'enable-shared-preview',
          'Global-only transpose always leaves one side strided. Activate the Shared SRAM Staging Bridge.'
        );
      }
    }
  }, [mode, testedModes, sim.effectiveBandwidthGBs, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const readOk = sim.readCoalescing.isFullyCoalesced;
  const writeOk = sim.writeCoalescing.isFullyCoalesced;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Dual Input -> Output Transpose Matrix & Twin Bus Balance Visual */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 8 }}>
          {/* Input Matrix Read Pattern */}
          <div style={{ padding: 8, borderRadius: 6, background: '#141414', border: `1.5px solid ${readOk ? 'var(--c-ok)' : 'var(--c-err)'}` }}>
            <div className="mono" style={{ fontSize: 10, fontWeight: 800, color: readOk ? 'var(--c-ok)' : 'var(--c-err)', marginBottom: 6 }}>
              READ IN[r][c] • {readOk ? 'COALESCED' : 'STRIDED'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2.5 }}>
              {Array.from({ length: 36 }, (_, idx) => {
                const r = Math.floor(idx / 6);
                const c = idx % 6;
                const lit = readOk ? r === 1 : c === 1;
                return (
                  <div
                    key={idx}
                    style={{
                      height: 15,
                      borderRadius: 3,
                      background: lit ? (readOk ? '#76b900' : '#f25c54') : '#232323',
                    }}
                  />
                );
              })}
            </div>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 6 }}>
              {sim.readCoalescing.uniqueSectors32B} sectors ({sim.readCoalescing.sectorEfficiencyPct}%)
            </div>
          </div>

          {/* Center Staging Node */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div
              className="mono"
              style={{
                padding: '6px 8px',
                borderRadius: 5,
                fontSize: 9.5,
                fontWeight: 800,
                textAlign: 'center',
                background: mode === 'shared-padded' ? 'rgba(118,185,0,0.22)' : '#1c1c1c',
                border: `1.5px solid ${mode === 'shared-padded' ? '#2fb59a' : '#3d3d3d'}`,
                color: mode === 'shared-padded' ? '#d4eaa8' : '#a3a3a3',
              }}
            >
              {mode === 'shared-padded' ? 'SRAM\nTILE' : 'DIRECT\nGLOBAL'}
            </div>
          </div>

          {/* Output Matrix Write Pattern */}
          <div style={{ padding: 8, borderRadius: 6, background: '#141414', border: `1.5px solid ${writeOk ? 'var(--c-ok)' : 'var(--c-err)'}` }}>
            <div className="mono" style={{ fontSize: 10, fontWeight: 800, color: writeOk ? 'var(--c-ok)' : 'var(--c-err)', marginBottom: 6 }}>
              WRITE OUT[c][r] • {writeOk ? 'COALESCED' : 'STRIDED'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 2.5 }}>
              {Array.from({ length: 36 }, (_, idx) => {
                const r = Math.floor(idx / 6);
                const c = idx % 6;
                const lit = writeOk ? r === 1 : c === 1;
                return (
                  <div
                    key={idx}
                    style={{
                      height: 15,
                      borderRadius: 3,
                      background: lit ? (writeOk ? '#76b900' : '#f25c54') : '#232323',
                    }}
                  />
                );
              })}
            </div>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 6 }}>
              {sim.writeCoalescing.uniqueSectors32B} sectors ({sim.writeCoalescing.sectorEfficiencyPct}%)
            </div>
          </div>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Total Sectors</span>
          <span className={`metric-value ${readOk && writeOk ? 'ok' : 'err'}`}>
            {sim.readCoalescing.uniqueSectors32B + sim.writeCoalescing.uniqueSectors32B}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Effective HBM</span>
          <span className={`metric-value ${sim.effectiveBandwidthGBs > 600 ? 'ok' : 'warn'}`}>
            {sim.effectiveBandwidthGBs} GB/s
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Speedup</span>
          <span className="metric-value reg">{sim.speedupVsNaive}x</span>
        </div>
        {depth === 'silicon' && (
          <div className="metric-tile">
            <span className="metric-label">Ideal Minimum</span>
            <span className="metric-value shared">4R + 4W = 8</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Select Transpose Memory Direction:
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${mode === 'naive-read-coalesced' ? 'active' : ''}`}
            style={{ flex: '1 1 130px', justifyContent: 'center' }}
            onClick={() => selectMode('naive-read-coalesced')}
          >
            Read Coalesced (Write Strided)
          </button>
          <button
            type="button"
            className={`chip-btn ${mode === 'naive-write-coalesced' ? 'active' : ''}`}
            style={{ flex: '1 1 130px', justifyContent: 'center' }}
            onClick={() => selectMode('naive-write-coalesced')}
          >
            Write Coalesced (Read Strided)
          </button>
          {(stageIndex === 2 || sandboxMode) && (
            <button
              type="button"
              className={`chip-btn ${mode === 'shared-padded' ? 'ok' : ''}`}
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => selectMode('shared-padded')}
            >
              Shared SRAM Staging Bridge (Both Coalesced)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
