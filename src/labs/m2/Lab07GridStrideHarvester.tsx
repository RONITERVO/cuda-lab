import { useEffect, useState } from 'react';
import { simulateGridStride } from '../../sim/indexing';
import { CycleScrubber } from '../../components/CycleScrubber';
import type { LabRuntimeProps } from '../../curriculum/types';

const THREAD_COLORS = ['#4ea8de', '#2fb59a', '#a77ee6', '#f2b134', '#4ea8de', '#d670a8', '#e8833a', '#76b900', '#8c95e8', '#f2b134', '#2fb59a', '#d670a8'];

export function Lab07GridStrideHarvester({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [arrayLen, setArrayLen] = useState(28);
  const [gridThreads, setGridThreads] = useState(8);
  const [strideMode, setStrideMode] = useState<'grid-stride' | 'single-shot'>('grid-stride');
  const [wave, setWave] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (stageIndex === 0) {
      setArrayLen(28);
      setGridThreads(8);
      setStrideMode('grid-stride');
      setWave(0);
    } else if (stageIndex === 1) {
      setArrayLen(28);
      setGridThreads(8);
      setStrideMode('grid-stride');
      setWave(0);
    } else {
      setArrayLen(36);
      setGridThreads(8);
      setStrideMode('grid-stride');
      setWave(0);
    }
    setPlaying(false);
  }, [stageIndex]);

  const sim = simulateGridStride(arrayLen, gridThreads);
  const maxWave = strideMode === 'single-shot' ? 0 : sim.waveCount - 1;
  const clampedWave = Math.min(wave, maxWave);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setWave((w) => (w >= maxWave ? 0 : w + 1));
    }, 650);
    return () => window.clearInterval(id);
  }, [playing, maxWave]);

  // Elements processed up through clampedWave
  const processedCount =
    strideMode === 'single-shot'
      ? Math.min(arrayLen, gridThreads)
      : Math.min(arrayLen, (clampedWave + 1) * gridThreads);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (strideMode === 'grid-stride' && clampedWave >= sim.waveCount - 1) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (strideMode === 'single-shot') {
        onTriggerMisconception(
          'single-shot-missed',
          `Single-shot launch left ${arrayLen - Math.min(arrayLen, gridThreads)} elements completely untouched. A grid-stride loop handles ANY array length N.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (arrayLen === 36 && gridThreads === 12 && strideMode === 'grid-stride' && clampedWave === 2) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [arrayLen, gridThreads, strideMode, clampedWave, sim.waveCount, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>
            DATA RIBBON (N = {arrayLen}) • STRIDE = {gridThreads}
          </span>
          <span className="mono" style={{ color: processedCount === arrayLen ? 'var(--c-ok)' : 'var(--c-warn)' }}>
            Covered: {processedCount}/{arrayLen}
          </span>
        </div>

        {/* Visual Data Ribbon */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 4 }}>
          {Array.from({ length: arrayLen }, (_, i) => {
            const elemWave = Math.floor(i / gridThreads);
            const tid = i % gridThreads;
            const activeNow = elemWave === clampedWave && (strideMode === 'grid-stride' || elemWave === 0);
            const donePrev = elemWave < clampedWave && strideMode === 'grid-stride';
            const abandoned = strideMode === 'single-shot' && i >= gridThreads;
            const tColor = THREAD_COLORS[tid % THREAD_COLORS.length];

            return (
              <div
                key={i}
                style={{
                  minHeight: 38,
                  borderRadius: 7,
                  background: activeNow
                    ? `${tColor}38`
                    : donePrev
                      ? 'rgba(118,185,0,0.14)'
                      : abandoned
                        ? 'rgba(242,92,84,0.16)'
                        : '#181818',
                  border: `${activeNow ? '2px' : '1px'} solid ${
                    activeNow ? tColor : donePrev ? 'rgba(118,185,0,0.45)' : abandoned ? '#f25c54' : '#2e2e2e'
                  }`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span className="mono" style={{ fontSize: 10.5, fontWeight: 700, color: abandoned ? '#f7cfcc' : '#f2f2f2' }}>
                  {i}
                </span>
                <span className="mono" style={{ fontSize: 8.5, color: activeNow ? tColor : donePrev ? 'var(--c-ok)' : abandoned ? '#f25c54' : '#7a7a7a' }}>
                  {activeNow ? `T${tid}` : donePrev ? `W${elemWave}` : abandoned ? 'MISS' : `W${elemWave}`}
                </span>
              </div>
            );
          })}
        </div>

        {depth !== 'intuition' && (
          <div className="mono" style={{ fontSize: 11.5, color: 'var(--c-reg)', background: '#101010', padding: '7px 10px', borderRadius: 5, border: '1px solid var(--border-trace)' }}>
            Wave {clampedWave}: Thread 0 visits index {clampedWave * gridThreads} → Thread {gridThreads - 1} visits index {Math.min(arrayLen - 1, (clampedWave + 1) * gridThreads - 1)} (contiguous coalesced load)
          </div>
        )}
      </div>

      <CycleScrubber
        cycle={clampedWave}
        maxCycle={maxWave}
        playing={playing}
        label="Wave"
        onTogglePlay={() => setPlaying((p) => !p)}
        onChangeCycle={(w) => { setPlaying(false); setWave(w); onHighlightToken('loop'); }}
        onReset={() => { setPlaying(false); setWave(0); }}
      />

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Kernel Pattern:</span>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${strideMode === 'grid-stride' ? 'active' : ''}`}
              onClick={() => { setStrideMode('grid-stride'); onHighlightToken('loop'); }}
            >
              Grid-Stride Loop
            </button>
            <button
              type="button"
              className={`seg-btn ${strideMode === 'single-shot' ? 'active' : ''}`}
              onClick={() => { setStrideMode('single-shot'); setWave(0); }}
            >
              1-to-1 Fixed Launch
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Fixed Crew Size (stride):</span>
          <div className="seg-group">
            {[6, 8, 12].map((t) => (
              <button
                key={t}
                type="button"
                className={`seg-btn ${gridThreads === t ? 'active' : ''}`}
                onClick={() => { setGridThreads(t); setWave(0); onHighlightToken('stride'); }}
              >
                {t} threads
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
