import { useEffect, useState } from 'react';
import { Check, Copy, Download, Link2, RotateCcw, ShieldCheck, Upload, X } from 'lucide-react';
import { LABS, MODULES } from '../curriculum/catalog';
import { useCourse } from '../curriculum/state';
import {
  computeMasteryRank,
  computeSkillRadar,
  createMasteryReceipt,
  encodeReceiptToUrlToken,
} from '../backend/adaptiveEngine';
import { SkillRadarChart } from './SkillRadarChart';

interface MasteryReportModalProps {
  open: boolean;
  onClose: () => void;
}

export function MasteryReportModal({ open, onClose }: MasteryReportModalProps) {
  const { state, isLabMastered, exportProgressJson, importProgressJson, resetProgress } = useCourse();
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const masteredLabs = LABS.filter((l) => isLabMastered(l.id));
  const totalStages = LABS.length * 3;
  const completedStages = LABS.reduce((sum, l) => {
    const e = state.labs[l.id];
    return sum + (e?.fastTracked ? 3 : (e?.stagesCompleted.length ?? 0));
  }, 0);
  const totalSeconds = Object.values(state.labs).reduce((s, e) => s + (e.timeSpentSec ?? 0), 0);
  const uniqueMisconceptions = Object.values(state.labs).reduce(
    (s, e) => s + (e.misconceptionsEncountered?.length ?? 0),
    0
  );

  const skillAxes = computeSkillRadar(state.labs);
  const rank = computeMasteryRank(masteredLabs.length, LABS.length);

  const receipt = createMasteryReceipt({
    masteredLabs: masteredLabs.length,
    totalLabs: LABS.length,
    stagesSolved: completedStages,
    totalStages,
    rampsDone: state.rampsCompleted.length,
    bugsCaught: uniqueMisconceptions,
    activeMinutes: Math.floor(totalSeconds / 60),
    gpusTested: state.gpusExplored.length,
    axisScores: skillAxes.map((a) => a.scorePct),
  });

  const handleDownload = () => {
    const blob = new Blob([exportProgressJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cuda-lab-progress.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportProgressJson());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      handleDownload();
    }
  };

  const handleShareVerifyLink = async () => {
    const token = encodeReceiptToUrlToken(receipt);
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}#/verify/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      window.location.hash = `#/verify/${token}`;
      onClose();
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importProgressJson(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Course progress and verification report"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-panel">
        <div className="sheet-header">
          <div>
            <div className="sheet-title">CUDA Lab Mastery Receipt</div>
            <div className="sheet-sub">
              Tier: <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{rank.title}</strong> ·{' '}
              <span className="mono">{receipt.sig}</span>
            </div>
          </div>
          <button type="button" className="icon-btn ghost" onClick={onClose} aria-label="Close report">
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 16,
            alignItems: 'center',
          }}
        >
          <SkillRadarChart axes={skillAxes} size={215} />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="metric-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="metric-tile">
                <span className="metric-label">Labs completed</span>
                <span className="metric-value ok">
                  {masteredLabs.length} / {LABS.length}
                </span>
              </div>
              <div className="metric-tile">
                <span className="metric-label">Stages solved</span>
                <span className="metric-value">
                  {completedStages} / {totalStages}
                </span>
              </div>
              <div className="metric-tile">
                <span className="metric-label">Diagnostics hit</span>
                <span className="metric-value">{uniqueMisconceptions}</span>
              </div>
              <div className="metric-tile">
                <span className="metric-label">Active study</span>
                <span className="metric-value">{Math.floor(totalSeconds / 60)} min</span>
              </div>
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%' }}
              onClick={handleShareVerifyLink}
            >
              {copiedLink ? <ShieldCheck size={16} /> : <Link2 size={16} />}
              {copiedLink ? `Verification link copied (${receipt.sig})` : 'Copy signed verification link'}
            </button>
          </div>
        </div>

        {/* Per-Module Breakdown */}
        <div>
          <div className="step-kicker" style={{ marginBottom: 8 }}>Module completion</div>
          <div
            style={{
              border: '1px solid var(--border-trace)',
              borderRadius: 6,
              overflow: 'hidden',
              background: 'var(--bg-inset)',
            }}
          >
            {MODULES.map((m, idx) => {
              const done = m.labIds.filter((id) => isLabMastered(id)).length;
              const pct = Math.round((done / m.labIds.length) * 100);
              return (
                <div
                  key={m.id}
                  style={{
                    padding: '9px 12px',
                    borderTop: idx === 0 ? 'none' : '1px solid var(--border-trace)',
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) 90px 40px',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <span className="mono text-muted" style={{ marginRight: 8 }}>
                      {String(m.number).padStart(2, '0')}
                    </span>
                    {m.title}
                  </span>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span
                    className={`mono ${pct === 100 ? 'brand-text' : 'text-muted'}`}
                    style={{ fontSize: 12, textAlign: 'right' }}
                  >
                    {done}/{m.labIds.length}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Backup Actions */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn-secondary" style={{ flex: 1 }} onClick={handleDownload}>
            <Download size={15} />
            Export JSON
          </button>
          <button type="button" className="btn-secondary" onClick={handleCopy}>
            {copied ? <Check size={15} style={{ color: 'var(--brand)' }} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy JSON'}
          </button>
          <label className="btn-secondary" style={{ cursor: 'pointer' }}>
            <Upload size={15} />
            Import
            <input
              type="file"
              accept="application/json"
              onChange={handleFileImport}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        <div style={{ borderTop: '1px solid var(--border-trace)', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="text-muted" style={{ fontSize: 12 }}>
            Progress is saved locally in your browser (IndexedDB + localStorage).
          </span>
          {!confirmReset ? (
            <button
              type="button"
              className="chip-btn"
              onClick={() => setConfirmReset(true)}
              style={{ color: 'var(--c-err)' }}
            >
              <RotateCcw size={13} /> Reset progress
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="chip-btn" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="chip-btn err"
                onClick={() => {
                  resetProgress();
                  setConfirmReset(false);
                }}
              >
                Confirm reset
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
