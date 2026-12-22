import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';

interface CycleScrubberProps {
  cycle: number;
  maxCycle: number;
  playing: boolean;
  label?: string;
  onTogglePlay: () => void;
  onChangeCycle: (next: number) => void;
  onReset: () => void;
}

export function CycleScrubber({
  cycle,
  maxCycle,
  playing,
  label = 'Cycle',
  onTogglePlay,
  onChangeCycle,
  onReset,
}: CycleScrubberProps) {
  return (
    <div
      className="hw-card"
      style={{
        padding: '10px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className={`icon-btn ${playing ? 'active' : ''}`}
          style={{ minWidth: 34, minHeight: 34, padding: 0 }}
          onClick={onTogglePlay}
          aria-label={playing ? 'Pause simulation' : 'Play simulation'}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <button
          type="button"
          className="icon-btn"
          style={{ minWidth: 34, minHeight: 34, padding: 0 }}
          onClick={() => onChangeCycle(Math.max(0, cycle - 1))}
          aria-label="Step back"
        >
          <SkipBack size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          style={{ minWidth: 34, minHeight: 34, padding: 0 }}
          onClick={() => onChangeCycle(Math.min(maxCycle, cycle + 1))}
          aria-label="Step forward"
        >
          <SkipForward size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          style={{ minWidth: 34, minHeight: 34, padding: 0 }}
          onClick={onReset}
          aria-label="Reset simulation"
        >
          <RotateCcw size={14} />
        </button>
        <div
          className="mono"
          style={{
            marginLeft: 'auto',
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--text-primary)',
          }}
        >
          <span className="text-muted" style={{ fontWeight: 500, marginRight: 6 }}>{label}</span>
          {cycle} <span className="text-muted">/ {maxCycle}</span>
        </div>
      </div>

      <input
        type="range"
        min={0}
        max={maxCycle}
        value={cycle}
        onChange={(e) => onChangeCycle(Number(e.target.value))}
        aria-label={`${label} scrubber`}
      />
    </div>
  );
}
