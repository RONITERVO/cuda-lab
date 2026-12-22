import { useEffect, useState } from 'react';
import { simulate2DImageGrid } from '../../sim/indexing';
import type { ConvFilterId } from '../../sim/virtualSimtExecutor';
import { runImageKernelAsync } from '../../backend/workerClient';
import type { LabRuntimeProps } from '../../curriculum/types';

interface BlockPreset {
  label: string;
  bx: number;
  by: number;
}

const PRESETS: BlockPreset[] = [
  { label: '6x5 (30t)', bx: 6, by: 5 },
  { label: '8x4 (32t)', bx: 8, by: 4 },
  { label: '16x2 (32t)', bx: 16, by: 2 },
  { label: '8x8 (64t)', bx: 8, by: 8 },
  { label: '16x16 (256t)', bx: 16, by: 16 },
];

const FILTERS: { id: ConvFilterId; label: string }[] = [
  { id: 'identity', label: 'Original' },
  { id: 'edge-sobel', label: 'Edge Detect' },
  { id: 'sharpen', label: 'Sharpen' },
  { id: 'gaussian-blur', label: 'Blur' },
];

export function Lab06ImageTiler2D({
  stageIndex,
  depth,
  sandboxMode,
  onHighlightToken,
  onStageComplete,
  onTriggerMisconception,
  onClearDiagnostic,
}: LabRuntimeProps) {
  const W = 18;
  const H = 12;
  const [bx, setBx] = useState(8);
  const [by, setBy] = useState(4);
  const [filterId, setFilterId] = useState<ConvFilterId>('edge-sobel');
  const [pixels, setPixels] = useState<number[]>([]);
  const [picked, setPicked] = useState<{ r: number; c: number }>({ r: 5, c: 10 });
  const [taps, setTaps] = useState(0);

  useEffect(() => {
    let active = true;
    runImageKernelAsync(W, H, filterId).then((res) => {
      if (active) setPixels(res.outputPixels);
    });
    return () => {
      active = false;
    };
  }, [filterId]);

  useEffect(() => {
    if (stageIndex === 0) {
      setBx(8);
      setBy(4);
      setTaps(0);
    } else if (stageIndex === 1) {
      setBx(8);
      setBy(4);
    } else {
      setBx(16);
      setBy(16);
    }
  }, [stageIndex]);

  const sim = simulate2DImageGrid(W, H, bx, by);
  const totalW = sim.gridX * bx;
  const totalH = sim.gridY * by;

  const pickedBx = Math.floor(picked.c / bx);
  const pickedBy = Math.floor(picked.r / by);
  const pickedTx = picked.c % bx;
  const pickedTy = picked.r % by;

  useEffect(() => {
    if (sandboxMode) return;
    if (stageIndex === 0) {
      if (taps >= 2) {
        onClearDiagnostic();
        onStageComplete(0);
      }
    } else if (stageIndex === 1) {
      if (!sim.isWarpMultiple) {
        onTriggerMisconception(
          'non-warp-multiple',
          `6x5 = 30 threads is NOT a multiple of 32. Hardware allocates a full 32-lane warp per block, leaving 2 permanent dead lanes inside every block.`
        );
        onStageComplete(1);
      }
    } else if (stageIndex === 2) {
      if (sim.isWarpMultiple && sim.wastedThreads <= 72) {
        onClearDiagnostic();
        onStageComplete(2);
      } else if (!sim.isWarpMultiple) {
        onTriggerMisconception(
          'align-to-32',
          'Pick a block shape whose area (bx * by) is a multiple of 32.'
        );
      } else if (sim.wastedThreads > 72) {
        onTriggerMisconception(
          'edge-overhang',
          `${bx}x${by} overhangs the 18x12 image by ${sim.wastedThreads} wasted edge threads. Try a tighter warp-aligned block like 8x4 or 16x2.`
        );
      }
    }
  }, [taps, bx, by, sim.isWarpMultiple, sim.wastedThreads, stageIndex, sandboxMode, onStageComplete, onTriggerMisconception, onClearDiagnostic]);

  // Display capped grid cleanly so mobile SVG always looks crisp
  const viewW = Math.min(totalW, 24);
  const viewH = Math.min(totalH, 16);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)' }}>
          <span>TAP ANY PIXEL (18x12 IMAGE + BLOCK OVERHANG)</span>
          <span className="mono" style={{ color: sim.isWarpMultiple ? 'var(--c-ok)' : 'var(--c-err)' }}>
            Grid {sim.gridX}x{sim.gridY}
          </span>
        </div>

        <svg
          viewBox={`0 0 ${viewW * 16} ${viewH * 16}`}
          style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 5, background: '#0d0d0d' }}
          role="img"
          aria-label="2D image grid tiled by CUDA thread blocks"
        >
          {Array.from({ length: viewH }, (_, r) =>
            Array.from({ length: viewW }, (_, c) => {
              const inside = r < H && c < W;
              const blockXIdx = Math.floor(c / bx);
              const blockYIdx = Math.floor(r / by);
              const isPickedBlock = blockXIdx === pickedBx && blockYIdx === pickedBy;
              const isPicked = r === picked.r && c === picked.c;

              const lum = inside ? (pixels[r * W + c] ?? 0.2) : 0;
              const cyanLum = Math.round(28 + lum * 190);
              let fill = inside
                ? `rgb(${Math.round(14 + lum * 40)}, ${Math.round(28 + lum * 135)}, ${cyanLum})`
                : 'rgba(242,92,84,0.16)';
              if (inside && isPickedBlock) {
                fill = `rgb(${Math.round(24 + lum * 60)}, ${Math.round(70 + lum * 155)}, ${Math.min(255, cyanLum + 45)})`;
              }
              if (isPicked) fill = '#f2b134';

              return (
                <rect
                  key={`${r}-${c}`}
                  x={c * 16 + 1}
                  y={r * 16 + 1}
                  width={14}
                  height={14}
                  rx={2.5}
                  fill={fill}
                  stroke={inside ? '#353535' : '#7f1d1d'}
                  strokeWidth="0.8"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    if (inside) {
                      setPicked({ r, c });
                      setTaps((t) => t + 1);
                      onHighlightToken('col');
                    }
                  }}
                />
              );
            })
          )}

          {/* Block Boundary Outlines */}
          {Array.from({ length: sim.gridY }, (_, gy) =>
            Array.from({ length: sim.gridX }, (_, gx) => (
              <rect
                key={`b-${gx}-${gy}`}
                x={gx * bx * 16 + 0.5}
                y={gy * by * 16 + 0.5}
                width={Math.min(bx, viewW - gx * bx) * 16 - 1}
                height={Math.min(by, viewH - gy * by) * 16 - 1}
                fill="none"
                stroke={gx === pickedBx && gy === pickedBy ? '#76b900' : '#4ea8de'}
                strokeWidth={gx === pickedBx && gy === pickedBy ? 2.2 : 1.1}
                pointerEvents="none"
              />
            ))
          )}

          {/* True Image Boundary Box */}
          <rect
            x="0.5"
            y="0.5"
            width={W * 16 - 1}
            height={H * 16 - 1}
            fill="none"
            stroke="#f2b134"
            strokeWidth="1.8"
            strokeDasharray="4 2"
            pointerEvents="none"
          />
        </svg>

        {/* Live Pixel Coordinate Inspector */}
        <div
          className="mono"
          style={{
            fontSize: 11.5,
            background: '#101010',
            border: '1px solid var(--border-trace)',
            borderRadius: 5,
            padding: '7px 10px',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          <span style={{ color: 'var(--c-reg)' }}>
            Pixel (row={picked.r}, col={picked.c})
          </span>
          <span style={{ color: 'var(--c-shared)' }}>
            block({pickedBx},{pickedBy}) • thread({pickedTx},{pickedTy})
          </span>
          {depth === 'silicon' && (
            <span style={{ color: '#f6e0a8' }}>
              idx = {picked.r}×{W}+{picked.c} = {picked.r * W + picked.c}
            </span>
          )}
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Block Shape</span>
          <span className={`metric-value ${sim.isWarpMultiple ? 'ok' : 'err'}`}>
            {bx}×{by} ({sim.threadsPerBlock}t)
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Wasted Edge</span>
          <span className={`metric-value ${sim.wastedThreads <= 72 ? 'ok' : 'warn'}`}>
            {sim.wastedThreads} threads
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Efficiency</span>
          <span className="metric-value reg">{sim.efficiencyPct}%</span>
        </div>
      </div>

      <div className="hw-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
            Live GPU Pixel Kernel:
          </span>
          <div className="seg-group">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`seg-btn ${filterId === f.id ? 'active' : ''}`}
                onClick={() => setFilterId(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
          Reshape 2D Thread Block (dim3 blockDim):
        </div>
        <div className="chip-row">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className={`chip-btn ${bx === p.bx && by === p.by ? 'active' : ''}`}
              onClick={() => {
                setBx(p.bx);
                setBy(p.by);
                onHighlightToken('bounds');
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
