import { useEffect, useState } from 'react';
import { Shuffle, ShieldCheck, AlertOctagon } from 'lucide-react';
import { simulateBlockScheduling } from '../../sim/warps';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab11BlockOrderChaos({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [smCount, setSmCount] = useState(2);
  const [seed, setSeed] = useState(0);
  const [hasCrossDep, setHasCrossDep] = useState(true);
  const [safeShuffles, setSafeShuffles] = useState(0);

  useEffect(() => {
    setSafeShuffles(0);
    if (stageIndex === 0) {
      setSmCount(2);
      setSeed(0);
      setHasCrossDep(true);
    } else if (stageIndex === 1) {
      setSmCount(2);
      setSeed(7);
      setHasCrossDep(true);
    } else {
      setSmCount(4);
      setSeed(13);
      setHasCrossDep(true);
    }
  }, [stageIndex]);

  const sim = simulateBlockScheduling(8, smCount, seed, hasCrossDep);
  const maxEnd = Math.max(12, ...sim.events.map((e) => e.endTick));

  const shuffleOrder = () => {
    const nextSeed = seed + 17;
    setSeed(nextSeed);
    if (!hasCrossDep) {
      setSafeShuffles((s) => s + 1);
    }
  };

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (hasCrossDep && seed > 0 && !sim.allCorrect) {
        onTriggerMisconception(
          'cross-block-race',
          `Hardware reordered blocks: ${sim.corruptedBlocks.length} block(s) (${sim.corruptedBlocks.map((b) => `B${b}`).join(', ')}) read global data BEFORE their predecessor block finished.`
        );
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (hasCrossDep && smCount >= 4 && sim.corruptedBlocks.length >= 2) {
        onTriggerMisconception(
          'sm-scaling-bug',
          `Scaling to ${smCount} SMs ran blocks concurrently — ${sim.corruptedBlocks.length} blocks raced and corrupted output.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (!hasCrossDep && safeShuffles >= 3) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (hasCrossDep) {
        onTriggerMisconception(
          'remove-dep',
          'Switch to Independent Blocks (or Two-Kernel Split), then press Shuffle 3 times to prove order-independence.'
        );
      }
    }
  }, [hasCrossDep, seed, smCount, safeShuffles, sim.allCorrect, sim.corruptedBlocks, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Multi-SM Hardware Block Dispatch Gantt */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
            LIVE HARDWARE BLOCK DISPATCH ({smCount} SMs)
          </span>
          <span className="mono" style={{ color: sim.allCorrect ? 'var(--c-ok)' : 'var(--c-err)' }}>
            {sim.allCorrect ? '0 RACES' : `${sim.corruptedBlocks.length} CORRUPTED`}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {Array.from({ length: smCount }, (_, sm) => {
            const smEvents = sim.events.filter((e) => e.smId === sm);
            return (
              <div key={sm} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="mono" style={{ width: 34, fontSize: 11, fontWeight: 700, color: 'var(--c-reg)' }}>
                  SM {sm}
                </span>
                <div
                  style={{
                    flex: 1,
                    height: 36,
                    position: 'relative',
                    background: '#111111',
                    border: '1px solid var(--border-trace)',
                    borderRadius: 5,
                    overflow: 'hidden',
                  }}
                >
                  {smEvents.map((ev) => {
                    const leftPct = (ev.startTick / maxEnd) * 100;
                    const widthPct = ((ev.endTick - ev.startTick) / maxEnd) * 100;
                    return (
                      <div
                        key={ev.blockId}
                        className="mono"
                        style={{
                          position: 'absolute',
                          left: `${leftPct}%`,
                          width: `${Math.max(8, widthPct - 1)}%`,
                          top: 3,
                          bottom: 3,
                          borderRadius: 6,
                          background: ev.corrupted
                            ? 'rgba(242,92,84,0.3)'
                            : 'rgba(118,185,0,0.24)',
                          border: `1.5px solid ${ev.corrupted ? '#f25c54' : '#76b900'}`,
                          color: ev.corrupted ? '#f7cfcc' : '#e6f3cc',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontWeight: 800,
                        }}
                      >
                        B{ev.blockId}{ev.corrupted ? '!' : ''}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {depth !== 'intuition' && (
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Dispatch seed #{seed}: CUDA gives ZERO guarantee that Block {1} waits for Block {0} — SMs pull blocks dynamically!
          </div>
        )}
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Corrupted</span>
          <span className={`metric-value ${sim.corruptedBlocks.length === 0 ? 'ok' : 'err'}`}>
            {sim.corruptedBlocks.length} / 8
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">GPU SMs</span>
          <span className="metric-value reg">{smCount} SMs</span>
        </div>
        {stageIndex === 2 && !hasCrossDep && (
          <div className="metric-tile">
            <span className="metric-label">Verified Shuffles</span>
            <span className="metric-value ok">{safeShuffles} / 3</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          type="button"
          className="btn-primary"
          style={{ width: '100%' }}
          onClick={shuffleOrder}
        >
          <Shuffle size={16} />
          Shuffle Hardware Block Dispatch Order
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>GPU Size (SMs):</span>
          <div className="seg-group">
            {[2, 3, 4].map((c) => (
              <button
                key={c}
                type="button"
                className={`seg-btn ${smCount === c ? 'active' : ''}`}
                onClick={() => setSmCount(c)}
              >
                {c} SMs
              </button>
            ))}
          </div>
        </div>

        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${hasCrossDep ? 'err' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setHasCrossDep(true);
              setSafeShuffles(0);
              onHighlightToken('dep');
            }}
          >
            <AlertOctagon size={14} /> Cross-Block Dependency
          </button>
          <button
            type="button"
            className={`chip-btn ${!hasCrossDep ? 'ok' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setHasCrossDep(false);
              setSafeShuffles(0);
              onHighlightToken('indep');
            }}
          >
            <ShieldCheck size={14} /> Independent / 2-Kernel Split
          </button>
        </div>
      </div>
    </div>
  );
}
