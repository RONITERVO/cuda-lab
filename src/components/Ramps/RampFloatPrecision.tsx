import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { encodeFloatFormat, type FloatFormat } from '../../sim/tensorCores';

const PRESETS = [
  { label: '3.14159', val: 3.14159 },
  { label: '1,024', val: 1024 },
  { label: '65,504 (FP16 max)', val: 65504 },
  { label: '80,000 (Overflow)', val: 80000 },
  { label: '0.00002 (Tiny)', val: 0.00002 },
];

export function RampFloatPrecision({ onComplete }: { onComplete: () => void }) {
  const [format, setFormat] = useState<FloatFormat>('FP16');
  const [value, setValue] = useState<number>(3.14159);
  const enc = encodeFloatFormat(value, format);

  const pickFormat = (f: FloatFormat) => {
    setFormat(f);
    onComplete();
  };

  const pickVal = (v: number) => {
    setValue(v);
    onComplete();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="diag-banner info">
        <span>
          Compare how <strong>FP32</strong>, <strong>FP16</strong>, and <strong>BF16</strong> split their bits between <strong>Exponent (range)</strong> and <strong>Mantissa (precision)</strong>.
        </span>
      </div>

      <div className="seg-group" style={{ width: '100%' }}>
        {(['FP32', 'FP16', 'BF16'] as FloatFormat[]).map((f) => (
          <button
            key={f}
            type="button"
            style={{ flex: 1 }}
            className={`seg-btn ${format === f ? 'active' : ''}`}
            onClick={() => pickFormat(f)}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="chip-row">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className={`chip-btn ${value === p.val ? 'active' : ''}`}
            onClick={() => pickVal(p.val)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Live Bit Layout Visualizer */}
      <div className="hw-canvas-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 12, fontSize: 11, flexWrap: 'wrap' }}>
          <span style={{ color: '#f25c54', fontWeight: 700 }}>Sign (1b)</span>
          <span style={{ color: '#f2b134', fontWeight: 700 }}>
            Exponent ({enc.exponentBits.length}b = Range)
          </span>
          <span style={{ color: '#4ea8de', fontWeight: 700 }}>
            Mantissa ({enc.mantissaBits.length}b = Precision)
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
          <span
            className="mono"
            style={{
              width: 24,
              height: 28,
              borderRadius: 5,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 12,
              fontWeight: 700,
              background: 'rgba(242,92,84,0.2)',
              border: '1px solid #f25c54',
              color: '#f7cfcc',
            }}
          >
            {enc.signBit}
          </span>
          {enc.exponentBits.map((b, i) => (
            <span
              key={`e-${i}`}
              className="mono"
              style={{
                width: 22,
                height: 28,
                borderRadius: 5,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                fontWeight: 700,
                background: 'rgba(242,177,52,0.2)',
                border: '1px solid #f2b134',
                color: '#faefd2',
              }}
            >
              {b}
            </span>
          ))}
          {enc.mantissaBits.map((b, i) => (
            <span
              key={`m-${i}`}
              className="mono"
              style={{
                width: 20,
                height: 28,
                borderRadius: 5,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
                fontWeight: 700,
                background: 'rgba(78,168,222,0.16)',
                border: '1px solid #4ea8de',
                color: '#e3f0fa',
              }}
            >
              {b}
            </span>
          ))}
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-tile">
          <span className="metric-label">Input</span>
          <span className="metric-value">{value}</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Stored ({format})</span>
          <span className={`metric-value ${enc.overflow || enc.underflow ? 'err' : 'ok'}`}>
            {enc.overflow ? 'Infinity' : enc.underflow ? '0 (Underflow)' : Number(enc.reconstructed.toPrecision(6))}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Rel Error</span>
          <span className={`metric-value ${enc.overflow ? 'err' : 'reg'}`}>
            {enc.overflow ? 'INF' : `${enc.relErrorPct}%`}
          </span>
        </div>
      </div>

      {enc.overflow ? (
        <div className="diag-banner err">
          <AlertTriangle size={18} />
          <span>
            <strong>FP16 overflow.</strong> With only 5 exponent bits, FP16 tops out at 65,504. Switch to <strong>BF16</strong> (8 exponent bits like FP32) or <strong>FP32</strong> to keep it finite!
          </span>
        </div>
      ) : (
        <div className="diag-banner ok">
          <CheckCircle2 size={18} />
          <span>
            {format === 'BF16'
              ? 'BF16 trades mantissa bits for FP32\'s 8-bit exponent — ideal for AI Tensor Cores.'
              : format === 'FP16'
                ? 'FP16 has sharper mantissa precision than BF16, but overflows past 65,504.'
                : 'FP32 is the gold-standard accumulator format inside Tensor Core MMA instructions.'}
          </span>
        </div>
      )}
    </div>
  );
}
