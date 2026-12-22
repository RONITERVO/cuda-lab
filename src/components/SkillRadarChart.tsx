import type { SkillAxisScore } from '../backend/adaptiveEngine';

interface SkillRadarChartProps {
  axes: SkillAxisScore[];
  size?: number;
}

/**
 * 8-Axis Competency Radar.
 * Renders concentric 25/50/75/100% octagonal rings and a restrained brand-accent skill polygon.
 */
export function SkillRadarChart({ axes, size = 230 }: SkillRadarChartProps) {
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.285;
  const n = axes.length;

  const angleAt = (i: number) => (i / n) * Math.PI * 2 - Math.PI / 2;

  const ringPolygon = (pct: number) =>
    axes
      .map((_, i) => {
        const a = angleAt(i);
        const r = (pct / 100) * maxR;
        return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
      })
      .join(' ');

  const valuePolygon = axes
    .map((ax, i) => {
      const a = angleAt(i);
      const r = Math.max(0.07, ax.scorePct / 100) * maxR;
      return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        maxWidth: '100%',
        flexShrink: 0,
        display: 'block',
        margin: '0 auto',
      }}
      role="img"
      aria-label="8-axis GPU competency radar"
    >
      {/* Concentric Octagonal Rings */}
      {[25, 50, 75, 100].map((ring) => (
        <polygon
          key={ring}
          points={ringPolygon(ring)}
          fill={ring === 100 ? 'rgba(255, 255, 255, 0.015)' : 'none'}
          stroke={ring === 100 ? '#363636' : '#242424'}
          strokeWidth={1}
        />
      ))}

      {/* Axis Spokes & Labels */}
      {axes.map((ax, i) => {
        const a = angleAt(i);
        const x2 = cx + Math.cos(a) * maxR;
        const y2 = cy + Math.sin(a) * maxR;
        const lx = cx + Math.cos(a) * (maxR + 24);
        const ly = cy + Math.sin(a) * (maxR + 19);
        return (
          <g key={ax.id}>
            <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="#262626" strokeWidth="1" />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="9.5"
              fontWeight="600"
              fontFamily="var(--font-sans)"
              fill={ax.scorePct >= 80 ? '#f2f2f2' : '#9e9e9e'}
            >
              {ax.shortLabel}
            </text>
          </g>
        );
      })}

      {/* Competency Polygon */}
      <polygon
        points={valuePolygon}
        fill="rgba(118, 185, 0, 0.15)"
        stroke="#76b900"
        strokeWidth="1.75"
      />

      {/* Vertex Markers */}
      {axes.map((ax, i) => {
        const a = angleAt(i);
        const r = Math.max(0.07, ax.scorePct / 100) * maxR;
        const active = ax.scorePct > 0;
        return (
          <circle
            key={ax.id}
            cx={cx + Math.cos(a) * r}
            cy={cy + Math.sin(a) * r}
            r="3.2"
            fill={active ? '#76b900' : '#4a4a4a'}
            stroke="#0f0f0f"
            strokeWidth="1.2"
          />
        );
      })}
    </svg>
  );
}
