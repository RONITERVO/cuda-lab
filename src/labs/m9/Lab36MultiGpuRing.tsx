import { useEffect, useState } from 'react';
import { simulateMultiGpuAllReduce, type InterconnectTopology } from '../../sim/virtualSimtExecutor';
import { CycleScrubber } from '../../components/CycleScrubber';
import type { LabRuntimeProps } from '../../curriculum/types';

export function Lab36MultiGpuRing({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const [topology, setTopology] = useState<InterconnectTopology>('pcie-parameter-server');
  const [wave, setWave] = useState(0); // 0..6 (6 = all 6 ring hops done!)
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    if (stageIndex === 0) {
      setTopology('pcie-parameter-server');
      setWave(3);
    } else if (stageIndex === 1) {
      setTopology('pcie-ring');
      setWave(0);
    } else {
      setTopology('pcie-ring');
      setWave(2);
    }
  }, [stageIndex]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setWave((w) => (w >= 6 ? 0 : w + 1)), 600);
    return () => window.clearInterval(id);
  }, [playing]);

  const sim = simulateMultiGpuAllReduce(topology, 4, 512);

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (topology !== 'pcie-parameter-server') {
        onClearDiagnostic();
        onStageComplete(0);
      } else {
        onTriggerMisconception(
          'ps-gpu0-bottleneck',
          'Parameter Server choke point: GPU 0 has to receive 3x 512MB AND send 3x 512MB over one 32 GB/s PCIe straw while peer links sit idle.'
        );
      }
    } else if (stageIndex === 1) {
      if (topology !== 'pcie-parameter-server' && wave >= 6) {
        onClearDiagnostic();
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (topology === 'nvlink-ring' && wave >= 6) {
        onClearDiagnostic();
        onStageComplete(2);
      }
    }
  }, [topology, wave, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  const isRing = topology !== 'pcie-parameter-server';
  const phaseLabel =
    !isRing
      ? 'Central GPU 0 Gather/Broadcast'
      : wave === 0
        ? 'Initial Local Gradient Shards'
        : wave <= 3
          ? `Wave ${wave}/6: Reduce-Scatter (Summing Shards)`
          : `Wave ${wave}/6: All-Gather (Broadcasting Sums)`;

  const gpuCoords = [
    { x: 52, y: 24 },
    { x: 228, y: 24 },
    { x: 228, y: 106 },
    { x: 52, y: 106 },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* 4-GPU Interconnect Topology & Shard Convergence Visualizer */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>{phaseLabel.toUpperCase()}</span>
          <span className="mono" style={{ fontWeight: 800, color: topology === 'nvlink-ring' ? 'var(--c-ok)' : 'var(--c-warn)' }}>
            {sim.allReduceTimeMs} ms ({sim.speedupVsServer}x)
          </span>
        </div>

        <svg viewBox="0 0 360 170" style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="4-GPU AllReduce Ring Topology">
          {/* Links */}
          {!isRing ? (
            <>
              {[1, 2, 3].map((g) => (
                <line
                  key={g}
                  x1={gpuCoords[g].x + 40}
                  y1={gpuCoords[g].y + 22}
                  x2={gpuCoords[0].x + 40}
                  y2={gpuCoords[0].y + 22}
                  stroke="#f25c54"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                />
              ))}
            </>
          ) : (
            <>
              {[0, 1, 2, 3].map((g) => {
                const next = (g + 1) % 4;
                const col = topology === 'nvlink-ring' ? '#76b900' : '#4ea8de';
                return (
                  <line
                    key={g}
                    x1={gpuCoords[g].x + 40}
                    y1={gpuCoords[g].y + 22}
                    x2={gpuCoords[next].x + 40}
                    y2={gpuCoords[next].y + 22}
                    stroke={col}
                    strokeWidth={topology === 'nvlink-ring' ? 3.5 : 2}
                  />
                );
              })}
            </>
          )}

          {/* 4 GPU Cards with 4 Gradient Shards each */}
          {gpuCoords.map((pos, g) => (
            <g key={g} transform={`translate(${pos.x}, ${pos.y})`}>
              <rect
                width="80"
                height="46"
                rx="4"
                fill="#161616"
                stroke={!isRing && g === 0 ? '#f25c54' : topology === 'nvlink-ring' ? '#76b900' : '#4ea8de'}
                strokeWidth="1.8"
              />
              <text x="40" y="15" textAnchor="middle" fill="#f2f2f2" fontSize="9.5" fontWeight="800" fontFamily="monospace">
                GPU {g} {!isRing && g === 0 ? '(CHOKE)' : ''}
              </text>
              {[0, 1, 2, 3].map((sh) => {
                // In ring mode: at wave 3, each GPU owns 1 fully reduced shard; by wave 6, all 4 shards are green!
                const fullySynced =
                  isRing &&
                  (wave >= 6 ||
                    (wave >= 3 && sh === (g + 1) % 4) ||
                    (wave >= 4 && sh === (g + 2) % 4) ||
                    (wave >= 5 && sh === (g + 3) % 4));
                const partial = isRing && wave > 0 && wave < 6 && !fullySynced;
                return (
                  <rect
                    key={sh}
                    x={8 + sh * 16.5}
                    y={23}
                    width="14"
                    height="15"
                    rx="3"
                    fill={fullySynced ? '#76b900' : partial ? '#f2b134' : '#323232'}
                  />
                );
              })}
            </g>
          ))}
        </svg>
      </div>

      {isRing && (
        <CycleScrubber
          cycle={wave}
          maxCycle={6}
          playing={playing}
          label="Ring Wave"
          onTogglePlay={() => setPlaying((p) => !p)}
          onChangeCycle={(w) => {
            setPlaying(false);
            setWave(w);
            onHighlightToken(w <= 3 ? 'scatter' : 'gather');
          }}
          onReset={() => { setPlaying(false); setWave(0); }}
        />
      )}

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Link Speed</span>
          <span className="metric-value reg">{sim.linkBandwidthGBs} GB/s</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Sync Time</span>
          <span className={`metric-value ${sim.allReduceTimeMs < 5 ? 'ok' : 'warn'}`}>
            {sim.allReduceTimeMs} ms
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Link Util</span>
          <span className={`metric-value ${sim.busUtilizationPct >= 85 ? 'ok' : 'err'}`}>
            {sim.busUtilizationPct}%
          </span>
        </div>
        {depth !== 'intuition' && (
          <div className="metric-tile">
            <span className="metric-label">Speedup</span>
            <span className="metric-value ok">{sim.speedupVsServer}x</span>
          </div>
        )}
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Select 4-GPU Gradient Sync Topology (512 MB Payload):
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`chip-btn ${topology === 'pcie-parameter-server' ? 'err' : ''}`}
            style={{ flex: '1 1 140px', justifyContent: 'center' }}
            onClick={() => setTopology('pcie-parameter-server')}
          >
            PCIe Parameter Server
          </button>
          <button
            type="button"
            className={`chip-btn ${topology === 'pcie-ring' ? 'active' : ''}`}
            style={{ flex: '1 1 140px', justifyContent: 'center' }}
            onClick={() => { setTopology('pcie-ring'); onHighlightToken('scatter'); }}
          >
            PCIe Ring (32 GB/s)
          </button>
          <button
            type="button"
            className={`chip-btn ${topology === 'nvlink-ring' ? 'ok' : ''}`}
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => { setTopology('nvlink-ring'); onHighlightToken('gather'); }}
          >
            NVLink 4.0 Ring (900 GB/s • NCCL Default)
          </button>
        </div>
      </div>
    </div>
  );
}
