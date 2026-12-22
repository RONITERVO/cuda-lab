import { useEffect, useState } from 'react';
import { MEMORY_TIERS, type MemoryTierId } from '../../sim/execution';
import type { LabRuntimeProps } from '../../curriculum/types';

const TIER_ORDER: MemoryTierId[] = ['register', 'shared', 'l2', 'global'];
const TIER_COLORS: Record<MemoryTierId, string> = {
  register: '#4ea8de',
  shared: '#2fb59a',
  l2: '#e0a43a',
  global: '#a77ee6',
};

export function Lab03SmCutaway({
  stageIndex,
  depth,
  sandboxMode,
  highlightedToken,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [selectedTier, setSelectedTier] = useState<MemoryTierId>('global');
  const [visited, setVisited] = useState<Set<MemoryTierId>>(new Set(['global']));
  const [accTier, setAccTier] = useState<MemoryTierId>('global');
  const [tileTier, setTileTier] = useState<MemoryTierId>('global');
  const [pulsePhase, setPulsePhase] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setPulsePhase((p) => (p + 1) % 60), 70);
    return () => window.clearInterval(id);
  }, []);

  const stats = MEMORY_TIERS[selectedTier];

  // Stage 2 combined ALU efficiency when routing accumulator + tile
  const combinedCycles =
    MEMORY_TIERS[accTier].latencyCycles * 0.8 + MEMORY_TIERS[tileTier].latencyCycles * 0.08;
  const combinedAluPct = Number(
    Math.min(100, (1 / Math.max(1, combinedCycles / 2.4)) * 100).toFixed(1)
  );

  const tapTier = (tier: MemoryTierId) => {
    setSelectedTier(tier);
    onHighlightToken(tier);
    setVisited((prev) => new Set(prev).add(tier));
  };

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (visited.size >= 4) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (selectedTier === 'global') {
        onTriggerMisconception(
          'hbm-starvation',
          'Single-warp ALU utilization is 0.19% when pulling every operand 520 cycles from off-chip Global HBM.'
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (accTier === 'register' && (tileTier === 'shared' || tileTier === 'register')) {
        onClearDiagnostic();
        onStageComplete(2);
      } else {
        onTriggerMisconception(
          'stage-to-sram',
          `Current ALU saturation is only ${combinedAluPct}%. Keep the hot accumulator in Registers (1 cyc) and block tile in Shared SRAM (24 cyc)!`
        );
      }
    }
  }, [visited.size, selectedTier, accTier, tileTier, combinedAluPct, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const activeTier = (highlightedToken as MemoryTierId) in MEMORY_TIERS
    ? (highlightedToken as MemoryTierId)
    : selectedTier;

  // Signal dot travel speed inversely proportional to cycle latency!
  const speedRatio = Math.max(0.08, 1 - Math.log10(stats.latencyCycles) / 3.2);
  const pulseX = (pulsePhase * speedRatio * 5) % 100;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Interactive Clickable SM Silicon Die Cutaway SVG */}
      <div className="hw-canvas-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 11, color: 'var(--text-muted)' }}>
          <span>TAP ANY SILICON TIER TO ROUTE OPERAND TO ALU</span>
          <span className="mono">{visited.size}/4 inspected</span>
        </div>

        <svg viewBox="0 0 360 206" style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Streaming Multiprocessor silicon cutaway">
          {/* SM Boundary */}
          <rect x="8" y="8" width="212" height="190" rx="5" fill="#1a1a1a" stroke="#434343" strokeWidth="1.5" strokeDasharray="4 3" />
          <text x="18" y="24" fill="#a3a3a3" fontSize="9.5" fontWeight="700" fontFamily="monospace">INSIDE ONE SM (ON-CHIP)</text>

          {/* ALU Core Block */}
          <rect x="20" y="34" width="188" height="36" rx="4" fill="#132a27" stroke="#76b900" strokeWidth="2" />
          <text x="114" y="51" textAnchor="middle" fill="#76b900" fontSize="11" fontWeight="800">ALU / CUDA CORES</text>
          <text x="114" y="63" textAnchor="middle" fill="#d4eaa8" fontSize="8.5" fontFamily="monospace">
            Active: {stageIndex === 2 ? combinedAluPct : stats.aluUtilizationSingleWarpPct}%
          </text>

          {/* Registers (Tier 1) */}
          <g onClick={() => tapTier('register')} style={{ cursor: 'pointer' }}>
            <rect
              x="20"
              y="82"
              width="188"
              height="44"
              rx="4"
              fill={activeTier === 'register' ? 'rgba(78,168,222,0.22)' : '#212121'}
              stroke="#4ea8de"
              strokeWidth={activeTier === 'register' ? 2.5 : 1.2}
            />
            <text x="32" y="102" fill="#4ea8de" fontSize="11" fontWeight="800">REGISTERS</text>
            <text x="32" y="116" fill="#a3a3a3" fontSize="8.5">Private per thread • 256 KB/SM</text>
            <text x="198" y="108" textAnchor="end" fill="#e3f0fa" fontSize="11" fontWeight="800" fontFamily="monospace">~1 cyc</text>
          </g>

          {/* Shared SRAM (Tier 2) */}
          <g onClick={() => tapTier('shared')} style={{ cursor: 'pointer' }}>
            <rect
              x="20"
              y="136"
              width="188"
              height="48"
              rx="4"
              fill={activeTier === 'shared' ? 'rgba(118,185,0,0.22)' : '#0f1f1c'}
              stroke="#2fb59a"
              strokeWidth={activeTier === 'shared' ? 2.5 : 1.2}
            />
            <text x="32" y="157" fill="#2fb59a" fontSize="11" fontWeight="800">SHARED SRAM / L1</text>
            <text x="32" y="172" fill="#a3a3a3" fontSize="8.5">Block-shared • up to 100 KB</text>
            <text x="198" y="163" textAnchor="end" fill="#e6f3cc" fontSize="11" fontWeight="800" fontFamily="monospace">~24 cyc</text>
          </g>

          {/* L2 Cache (Tier 3 - Chip-wide) */}
          <g onClick={() => tapTier('l2')} style={{ cursor: 'pointer' }}>
            <rect
              x="232"
              y="34"
              width="120"
              height="68"
              rx="5"
              fill={activeTier === 'l2' ? 'rgba(224,164,58,0.22)' : '#1c1810'}
              stroke="#e0a43a"
              strokeWidth={activeTier === 'l2' ? 2.5 : 1.2}
            />
            <text x="292" y="57" textAnchor="middle" fill="#e0a43a" fontSize="11" fontWeight="800">L2 CACHE</text>
            <text x="292" y="73" textAnchor="middle" fill="#f6e0a8" fontSize="11" fontWeight="800" fontFamily="monospace">~200 cyc</text>
            <text x="292" y="89" textAnchor="middle" fill="#a3a3a3" fontSize="8">All SMs • 40 MB</text>
          </g>

          {/* Global HBM (Tier 4 - Off-Chip) */}
          <g onClick={() => tapTier('global')} style={{ cursor: 'pointer' }}>
            <rect
              x="232"
              y="114"
              width="120"
              height="76"
              rx="5"
              fill={activeTier === 'global' ? 'rgba(167,126,230,0.24)' : '#1a1126'}
              stroke="#a77ee6"
              strokeWidth={activeTier === 'global' ? 2.5 : 1.2}
            />
            <text x="292" y="138" textAnchor="middle" fill="#b99aec" fontSize="11" fontWeight="800">GLOBAL HBM</text>
            <text x="292" y="154" textAnchor="middle" fill="#e6dcf7" fontSize="11" fontWeight="800" fontFamily="monospace">~520 cyc</text>
            <text x="292" y="170" textAnchor="middle" fill="#a3a3a3" fontSize="8">Off-chip • 24–80 GB</text>
          </g>

          {/* Animated Operand Signal Pulse */}
          <circle
            cx={
              activeTier === 'register'
                ? 114
                : activeTier === 'shared'
                  ? 114
                  : 232 - (pulseX / 100) * 118
            }
            cy={
              activeTier === 'register'
                ? 82 - (pulseX / 100) * 12
                : activeTier === 'shared'
                  ? 136 - (pulseX / 100) * 66
                  : activeTier === 'l2'
                    ? 54
                    : 145 - (pulseX / 100) * 90
            }
            r="5"
            fill={TIER_COLORS[activeTier]}
          />
        </svg>
      </div>

      {/* Tier Quick-Tap Chips (for crisp mobile accessibility alongside SVG taps) */}
      <div className="chip-row">
        {TIER_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            className={`chip-btn ${selectedTier === id ? 'active' : ''}`}
            style={{ flex: '1 1 70px', justifyContent: 'center' }}
            onClick={() => tapTier(id)}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: TIER_COLORS[id],
              }}
            />
            <span>{id === 'shared' ? 'Shared' : id === 'register' ? 'Regs' : id.toUpperCase()}</span>
          </button>
        ))}
      </div>

      {/* Live Metrics */}
      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Latency</span>
          <span className="metric-value" style={{ color: TIER_COLORS[selectedTier] }}>
            {stats.latencyCycles} cyc
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Bandwidth</span>
          <span className="metric-value reg">{stats.relativeBandwidth} TB/s</span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Scope</span>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              {stats.scope}
            </span>
          </div>
        )}
      </div>

      {/* Stage 2 (Master) / Sandbox Operand Routing Console */}
      {(stageIndex === 2 || sandboxMode) && (
        <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--c-reg)' }}>
            Operand Placement Router (Target: ALU Saturation &gt; 85%)
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: 12 }}>Hot Loop Accumulator:</span>
            <div className="seg-group">
              {(['register', 'shared', 'global'] as MemoryTierId[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`seg-btn ${accTier === t ? 'active' : ''}`}
                  onClick={() => setAccTier(t)}
                >
                  {t === 'register' ? 'Regs' : t === 'shared' ? 'SRAM' : 'HBM'}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span style={{ fontSize: 12 }}>Reused Block Tile:</span>
            <div className="seg-group">
              {(['shared', 'l2', 'global'] as MemoryTierId[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`seg-btn ${tileTier === t ? 'active' : ''}`}
                  onClick={() => setTileTier(t)}
                >
                  {t === 'shared' ? 'SRAM' : t.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
