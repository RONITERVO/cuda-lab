import { ArrowLeft, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  computeMasteryRank,
  decodeReceiptFromUrlToken,
  SKILL_AXES_CONFIG,
  verifyMasteryReceipt,
} from '../backend/adaptiveEngine';
import { AppHeader } from './AppHeader';
import { SkillRadarChart } from './SkillRadarChart';

interface VerifyReceiptViewProps {
  token: string;
  onBackHome: () => void;
}

/**
 * Stateless Classroom / Instructor Mastery Receipt Verifier (#/verify/<token>).
 * Verifies student completion checksums client-side without a server.
 */
export function VerifyReceiptView({ token, onBackHome }: VerifyReceiptViewProps) {
  const decoded = decodeReceiptFromUrlToken(token);
  const check = decoded ? verifyMasteryReceipt(decoded) : { valid: false, expectedSig: 'CORRUPT' };

  const rank = decoded
    ? computeMasteryRank(decoded.masteredLabs, decoded.totalLabs)
    : { title: 'Invalid', tierColor: '#f25c54', nextMilestone: 36 };

  const axes = SKILL_AXES_CONFIG.map((ax, i) => ({
    ...ax,
    scorePct: decoded?.axisScores?.[i] ?? 0,
  }));

  return (
    <>
      <AppHeader
        onBrandClick={onBackHome}
        actions={
          <button type="button" className="icon-btn" onClick={onBackHome}>
            <ArrowLeft size={15} />
            <span>Open course</span>
          </button>
        }
      >
        <div className="crumb">
          <span className="crumb-kicker">Completion verification</span>
          <span className="crumb-title">Signed Progress Receipt</span>
        </div>
      </AppHeader>

      <main className="page" style={{ maxWidth: 680, padding: '36px 20px 56px' }}>
        <div
          className="hw-card"
          style={{
            padding: 24,
            borderTop: `2px solid ${check.valid ? 'var(--brand)' : 'var(--c-err)'}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          {check.valid && decoded ? (
            <>
              <div className="diag-banner ok">
                <ShieldCheck size={20} style={{ marginTop: 2 }} />
                <div>
                  <div style={{ fontWeight: 650, fontSize: 14 }}>Authentic CUDA Lab Completion Receipt</div>
                  <div className="mono text-secondary" style={{ fontSize: 12, marginTop: 2 }}>
                    Signature: {decoded.sig} · Issued: {decoded.issuedDate}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 20,
                  alignItems: 'center',
                }}
              >
                <SkillRadarChart axes={axes} size={225} />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <div className="step-kicker">Attained tier</div>
                    <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>{rank.title}</div>
                  </div>

                  <div className="metric-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                    <div className="metric-tile">
                      <span className="metric-label">Labs completed</span>
                      <span className="metric-value ok">
                        {decoded.masteredLabs} / {decoded.totalLabs}
                      </span>
                    </div>
                    <div className="metric-tile">
                      <span className="metric-label">Stages solved</span>
                      <span className="metric-value">
                        {decoded.stagesSolved} / {decoded.totalStages}
                      </span>
                    </div>
                    <div className="metric-tile">
                      <span className="metric-label">Diagnostics</span>
                      <span className="metric-value">{decoded.bugsCaught}</span>
                    </div>
                    <div className="metric-tile">
                      <span className="metric-label">Active study</span>
                      <span className="metric-value">{decoded.activeMinutes} min</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="diag-banner err">
              <ShieldAlert size={20} style={{ marginTop: 2 }} />
              <div>
                <div style={{ fontWeight: 650, fontSize: 14 }}>Invalid or Altered Receipt</div>
                <div className="text-secondary" style={{ fontSize: 13, marginTop: 2 }}>
                  This verification URL failed cryptographic checksum validation — one or more fields were modified after export.
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
