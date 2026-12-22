import { Activity } from 'lucide-react';
import { REF_GPU } from '../sim/hardware';
import { useCourse } from '../curriculum/state';
import type { GpuHardwareSpec, RooflinePoint } from '../sim/types';

interface RooflineHudProps {
  current?: RooflinePoint | null;
  trail?: RooflinePoint[];
  showTensorRoof?: boolean;
  gpu?: GpuHardwareSpec;
  /** Render without outer card chrome when hosted inside a mobile sheet. */
  bare?: boolean;
}

/**
 * Log-log SVG Roofline Plot:
 * - Multi-GPU architecture scaling (plots selected GPU vs Reference baseline roof)
 * - X-axis: Arithmetic Intensity 0.05 .. 600 FLOP/Byte (log10)
 * - Y-axis: Throughput 10 .. 1,200,000 GFLOP/s (log10, accommodates H100 989 TFLOP/s)
 */
export function RooflineHud({
  current,
  trail = [],
  showTensorRoof = true,
  gpu: propGpu,
  bare = false,
}: RooflineHudProps) {
  const { activeGpu } = useCourse();
  const gpu = propGpu ?? activeGpu ?? REF_GPU;

  const W = 340;
  const H = 205;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const minX = Math.log10(0.05);
  const maxX = Math.log10(600);
  const minY = Math.log10(10);
  const maxY = Math.log10(1200000);

  const mapX = (ai: number) => {
    const clamped = Math.max(0.05, Math.min(600, ai));
    return padL + ((Math.log10(clamped) - minX) / (maxX - minX)) * plotW;
  };

  const mapY = (gflops: number) => {
    const clamped = Math.max(10, Math.min(1200000, gflops));
    return padT + plotH - ((Math.log10(clamped) - minY) / (maxY - minY)) * plotH;
  };

  const fp32Ridge = gpu.peakFp32Gflops / gpu.peakBandwidthGBs;
  const tcRidge = gpu.peakTensorFp16Gflops / gpu.peakBandwidthGBs;

  const fp32Path = `M ${mapX(0.05)} ${mapY(0.05 * gpu.peakBandwidthGBs)} L ${mapX(fp32Ridge)} ${mapY(gpu.peakFp32Gflops)} L ${mapX(600)} ${mapY(gpu.peakFp32Gflops)}`;
  const tcPath = `M ${mapX(fp32Ridge)} ${mapY(gpu.peakFp32Gflops)} L ${mapX(tcRidge)} ${mapY(gpu.peakTensorFp16Gflops)} L ${mapX(600)} ${mapY(gpu.peakTensorFp16Gflops)}`;

  const isCustomGpu = gpu.name !== REF_GPU.name;
  const refRidge = REF_GPU.peakFp32Gflops / REF_GPU.peakBandwidthGBs;
  const refGhostPath = `M ${mapX(0.05)} ${mapY(0.05 * REF_GPU.peakBandwidthGBs)} L ${mapX(refRidge)} ${mapY(REF_GPU.peakFp32Gflops)} L ${mapX(600)} ${mapY(REF_GPU.peakFp32Gflops)}`;

  const xTicks = [0.1, 1, 10, 50, 250];
  const yTicks = [
    { val: 100, label: '0.1T' },
    { val: 2000, label: '2T' },
    { val: 25000, label: '25T' },
    { val: 300000, label: '300T' },
  ];

  const vectorHint =
    !current
      ? null
      : current.achievedGflops < current.attainableGflops * 0.65
        ? 'Below ceiling: coalesce loads, resolve bank conflicts, or overlap stalls.'
        : current.regime === 'memory-bound'
          ? 'Memory-bound: cache and reuse tiles in shared memory or registers.'
          : 'Compute-bound: saturate Tensor Cores and pipeline memory transfers.';

  const bwLabel =
    gpu.peakBandwidthGBs >= 1000
      ? `${(gpu.peakBandwidthGBs / 1000).toFixed(2)} TB/s`
      : `${gpu.peakBandwidthGBs} GB/s`;

  return (
    <div className={bare ? undefined : 'hw-card'} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        {!bare ? (
          <div className="panel-title">
            <Activity size={15} />
            <span>Roofline</span>
            <span className="mono text-muted" style={{ fontSize: 11.5, fontWeight: 400 }}>
              {bwLabel}
            </span>
          </div>
        ) : (
          <span className="mono text-muted" style={{ fontSize: 12 }}>
            HBM peak: {bwLabel} · Ridge: {fp32Ridge.toFixed(0)} FLOP/B
          </span>
        )}
        {current && (
          <span className={`tag ${current.regime === 'compute-bound' ? 'brand' : ''}`}>
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: current.regime === 'compute-bound' ? 'var(--c-ok)' : 'var(--c-global)',
              }}
            />
            {current.regime === 'compute-bound' ? 'Compute-bound' : 'Memory-bound'}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{
          width: '100%',
          height: 'auto',
          display: 'block',
          background: '#0b0b0b',
          borderRadius: 6,
          border: '1px solid var(--border-trace)',
        }}
        role="img"
        aria-label="GPU Roofline Chart"
      >
        {/* Grid lines */}
        {yTicks.map((yt) => {
          const y = mapY(yt.val);
          return (
            <g key={yt.val}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#1d1d1d" strokeDasharray="2 3" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="8.5" fill="#7a7a7a" fontFamily="var(--font-mono)">
                {yt.label}
              </text>
            </g>
          );
        })}
        {xTicks.map((xt) => {
          const x = mapX(xt);
          return (
            <g key={xt}>
              <line x1={x} y1={padT} x2={x} y2={H - padB} stroke="#1d1d1d" strokeDasharray="2 3" />
              <text x={x} y={H - padB + 12} textAnchor="middle" fontSize="8.5" fill="#7a7a7a" fontFamily="var(--font-mono)">
                {xt}
              </text>
            </g>
          );
        })}

        {/* Axes */}
        <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="#2e2e2e" />
        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="#2e2e2e" />

        <text x={padL + plotW / 2} y={H - 4} textAnchor="middle" fontSize="8.5" fill="#8f8f8f">
          Arithmetic Intensity (FLOPs / Byte) · Ridge = {fp32Ridge.toFixed(0)}
        </text>

        {/* Reference baseline roof when comparing different GPU hardware */}
        {isCustomGpu && (
          <path d={refGhostPath} fill="none" stroke="#525252" strokeWidth="1.2" strokeDasharray="2 3" opacity="0.7" />
        )}

        {/* Active GPU FP32 Roofline */}
        <path d={fp32Path} fill="none" stroke="#4ea8de" strokeWidth="1.8" />
        <text x={W - padR - 4} y={mapY(gpu.peakFp32Gflops) + 10} textAnchor="end" fontSize="8" fill="#4ea8de" fontFamily="var(--font-mono)">
          FP32 {(gpu.peakFp32Gflops / 1000).toFixed(0)} TF/s
        </text>

        {/* Active GPU Tensor Core Roofline */}
        {showTensorRoof && (
          <>
            <path d={tcPath} fill="none" stroke="#f2b134" strokeWidth="1.6" strokeDasharray="4 2" />
            <text x={W - padR - 4} y={Math.max(12, mapY(gpu.peakTensorFp16Gflops) - 4)} textAnchor="end" fontSize="8" fill="#f2b134" fontFamily="var(--font-mono)">
              Tensor {(gpu.peakTensorFp16Gflops / 1000).toFixed(0)} TF/s
            </text>
          </>
        )}

        {/* Memory slope label */}
        <text x={mapX(0.32)} y={mapY(0.32 * gpu.peakBandwidthGBs) - 6} fontSize="8" fill="#a77ee6" fontFamily="var(--font-mono)">
          {bwLabel}
        </text>

        {/* Historical trail dots */}
        {trail.map((pt, idx) => (
          <circle
            key={pt.label + idx}
            cx={mapX(pt.arithmeticIntensity)}
            cy={mapY(pt.achievedGflops)}
            r={2.5}
            fill="#666666"
            opacity={0.7}
          />
        ))}

        {/* Live current kernel pin */}
        {current && (
          <g>
            <line
              x1={mapX(current.arithmeticIntensity)}
              y1={mapY(current.attainableGflops)}
              x2={mapX(current.arithmeticIntensity)}
              y2={mapY(current.achievedGflops)}
              stroke="#f25c54"
              strokeWidth="1.2"
              strokeDasharray="2 2"
            />
            <circle
              cx={mapX(current.arithmeticIntensity)}
              cy={mapY(current.achievedGflops)}
              r={7}
              fill="rgba(118, 185, 0, 0.18)"
            />
            <circle
              cx={mapX(current.arithmeticIntensity)}
              cy={mapY(current.achievedGflops)}
              r={4}
              fill="#76b900"
              stroke="#0a0a0a"
              strokeWidth="1.5"
            />
          </g>
        )}
      </svg>

      {vectorHint && (
        <div
          style={{
            fontSize: 12.5,
            color: 'var(--text-secondary)',
            background: 'var(--bg-inset)',
            padding: '7px 10px',
            borderRadius: 4,
            border: '1px solid var(--border-trace)',
            borderLeft: '2px solid var(--brand)',
          }}
        >
          {vectorHint}
        </div>
      )}

      {current && (
        <div className="metric-grid">
          <div className="metric-tile">
            <span className="metric-label">AI (FLOP/B)</span>
            <span className="metric-value reg">{current.arithmeticIntensity}</span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Throughput</span>
            <span className="metric-value ok">
              {current.achievedGflops >= 1000
                ? `${(current.achievedGflops / 1000).toFixed(1)} TF/s`
                : `${current.achievedGflops} GF/s`}
            </span>
          </div>
          <div className="metric-tile">
            <span className="metric-label">Peak Util</span>
            <span className="metric-value warn">{current.utilizationPct}%</span>
          </div>
        </div>
      )}
    </div>
  );
}
