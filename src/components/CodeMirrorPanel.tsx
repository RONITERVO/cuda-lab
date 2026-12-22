import type { ReactNode } from 'react';
import { Code2, X } from 'lucide-react';
import type { CodeLineToken } from '../curriculum/types';
import { useCourse } from '../curriculum/state';
import { compileLabToSass, PIPE_META } from '../sim/sassCompiler';

interface CodeMirrorPanelProps {
  labId: string;
  lines: CodeLineToken[];
  highlightedToken: string | null;
  onSelectToken: (token: string | null) => void;
  /** Render without the outer card chrome (e.g. inside a sheet that already has a header). */
  bare?: boolean;
}

const KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'return', 'const', 'struct', 'sizeof', 'auto', 'break', 'continue',
  'template', 'typename', 'static', 'inline', 'unsigned', 'volatile', 'extern', 'switch', 'case', 'new', 'delete',
]);
const TYPES = new Set([
  'int', 'float', 'double', 'void', 'char', 'bool', 'half', 'size_t', 'float2', 'float4', 'int4', 'uint8_t',
  'uint32_t', 'int8_t', 'dim3', '__half', '__nv_bfloat16', 'long', 'short',
]);

/** Tiny CUDA C++ tokenizer for display-only syntax colouring. */
function highlightCuda(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  const commentIdx = code.indexOf('//');
  const body = commentIdx >= 0 ? code.slice(0, commentIdx) : code;
  const comment = commentIdx >= 0 ? code.slice(commentIdx) : '';
  const re = /("(?:[^"\\]|\\.)*")|(\b\d+(?:\.\d+)?f?\b)|(\b__\w+__\b|\bcuda\w+\b|\b(?:threadIdx|blockIdx|blockDim|gridDim|warpSize)\b|<<<|>>>)|([A-Za-z_]\w*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(body))) {
    if (m.index > last) out.push(<span key={k++} className="tok-plain">{body.slice(last, m.index)}</span>);
    const [tok, str, num, cuda, ident] = m;
    let cls = 'tok-plain';
    if (str) cls = 'tok-string';
    else if (num) cls = 'tok-number';
    else if (cuda) cls = 'tok-cuda';
    else if (ident && KEYWORDS.has(ident)) cls = 'tok-keyword';
    else if (ident && TYPES.has(ident)) cls = 'tok-type';
    out.push(<span key={k++} className={cls}>{tok}</span>);
    last = m.index + tok.length;
  }
  if (last < body.length) out.push(<span key={k++} className="tok-plain">{body.slice(last)}</span>);
  if (comment) out.push(<span key={k++} className="tok-comment">{comment}</span>);
  return out;
}

export function CodeMirrorPanel({
  labId,
  lines,
  highlightedToken,
  onSelectToken,
  bare,
}: CodeMirrorPanelProps) {
  const { state, setCodeViewMode } = useCourse();
  const mode = state.codeViewMode;
  const sassLines = compileLabToSass(labId);

  const activeCuda = lines.find((l) => highlightedToken && l.tokenKey === highlightedToken);
  const activeSass = sassLines.find((s) => highlightedToken && s.tokenKey === highlightedToken);
  const hasSelection = Boolean(mode === 'sass' ? activeSass : activeCuda);

  return (
    <div className={bare ? undefined : 'hw-card'} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        {!bare && (
          <div className="panel-title">
            <Code2 size={15} />
            <span>Code</span>
          </div>
        )}

        <div className="seg-group" role="group" aria-label="Code view">
          <button
            type="button"
            className={`seg-btn ${mode === 'cuda' ? 'active' : ''}`}
            style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
            aria-pressed={mode === 'cuda'}
            onClick={() => setCodeViewMode('cuda')}
          >
            CUDA C++
          </button>
          <button
            type="button"
            className={`seg-btn ${mode === 'sass' ? 'active' : ''}`}
            style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
            aria-pressed={mode === 'sass'}
            onClick={() => setCodeViewMode('sass')}
          >
            GPU SASS
          </button>
        </div>
      </div>

      {mode === 'cuda' ? (
        <div className="code-block" role="list" aria-label="CUDA C++ source">
          {lines.map((line, i) => {
            const isHl = Boolean(highlightedToken && line.tokenKey === highlightedToken);
            return (
              <div
                key={i}
                role="listitem"
                className={`code-line ${isHl ? 'highlighted' : ''}`}
                onClick={() => onSelectToken(isHl ? null : line.tokenKey ?? null)}
                title={line.note}
              >
                <span className="code-line-num">{i + 1}</span>
                <span>{highlightCuda(line.code)}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="code-block" role="list" aria-label="SASS disassembly">
          {sassLines.map((inst, i) => {
            const isHl = Boolean(highlightedToken && inst.tokenKey === highlightedToken);
            const pipeMeta = PIPE_META[inst.pipe];
            return (
              <div
                key={i}
                role="listitem"
                className={`code-line ${isHl ? 'highlighted' : ''}`}
                style={{ alignItems: 'center' }}
                onClick={() => onSelectToken(isHl ? null : inst.tokenKey ?? null)}
                title={`${pipeMeta.label} · ~${inst.cycles} cycles`}
              >
                <span className="code-line-num" style={{ minWidth: 40, flexShrink: 0 }}>{inst.pcHex}</span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    padding: '0 5px',
                    borderRadius: 3,
                    color: pipeMeta.color,
                    border: `1px solid ${pipeMeta.color}55`,
                    minWidth: 40,
                    flexShrink: 0,
                    textAlign: 'center',
                    lineHeight: '16px',
                  }}
                >
                  {inst.pipe}
                </span>
                <span style={{ color: '#f2f2f2', fontWeight: 600, minWidth: 108, flexShrink: 0 }}>{inst.opcode}</span>
                <span style={{ color: '#a3a3a3', flexShrink: 0 }}>{inst.operands}</span>
              </div>
            );
          })}
        </div>
      )}

      <div
        style={{
          fontSize: 13,
          lineHeight: 1.5,
          color: hasSelection ? 'var(--text-primary)' : 'var(--text-muted)',
          padding: hasSelection ? '9px 12px' : '0 2px',
          background: hasSelection ? 'var(--bg-inset)' : 'transparent',
          border: hasSelection ? '1px solid var(--border-trace)' : 'none',
          borderLeft: hasSelection ? '2px solid var(--brand)' : 'none',
          borderRadius: 4,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 8,
        }}
      >
        <span>
          {mode === 'sass'
            ? activeSass
              ? (
                <>
                  <strong style={{ fontWeight: 600 }}>{PIPE_META[activeSass.pipe].label}</strong>
                  <span className="text-muted"> · ~{activeSass.cycles} cycles</span>
                  <br />
                  {activeSass.explain}
                </>
              )
              : 'Select an instruction to see which SM pipe executes it and its latency.'
            : activeCuda
              ? activeCuda.note
              : 'Select a line to see how it maps to the hardware.'}
        </span>
        {highlightedToken && hasSelection && (
          <button
            type="button"
            className="icon-btn ghost"
            style={{ minWidth: 24, minHeight: 24, padding: 0, flexShrink: 0 }}
            onClick={() => onSelectToken(null)}
            aria-label="Clear selection"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
