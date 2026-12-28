'use client';

import { useI18n } from '@/components/I18nProvider';
import type { TradeUpPreviewResult } from '@/lib/trade-up';

export default function TradeUpConfirm({
  preview,
  targetName,
  submitting,
  onCancel,
  onSign,
}: {
  preview: TradeUpPreviewResult | null;
  targetName: string | undefined;
  submitting: boolean;
  onCancel: () => void;
  onSign: () => void;
}) {
  const { t, fmtXp } = useI18n();
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        padding: '0.5rem 0',
      }}
    >
      <div
        style={{
          padding: '1rem',
          background: 'color-mix(in srgb, var(--accent-xp) 12%, transparent)',
          border: '1px solid var(--accent-xp)',
          borderRadius: 'var(--radius-lg)',
        }}
      >
        <h4 style={{ margin: '0 0 0.375rem', color: 'var(--accent-xp)' }}>
          {t('tu.confirmTitle')}
        </h4>
        <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
          {t('tu.confirmBody')} <strong>{targetName}</strong>.
        </p>
        {preview && preview.feeUnits > 0 && (
          <p style={{ margin: '0.375rem 0 0', fontSize: 'var(--text-sm)' }}>
            {t('tu.fee', { xp: fmtXp(preview.feeUnits) })}
          </p>
        )}
      </div>

      {preview && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>{t('tu.odds')}</span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.5rem',
            }}
          >
            {preview.collections.map((col) => (
              <div
                key={col.chestId}
                style={{
                  padding: '0.5rem 0.75rem',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  fontSize: 'var(--text-sm)',
                }}
              >
                <div style={{ fontWeight: 600 }}>{col.chestName}</div>
                <div style={{ color: 'var(--text-muted)' }}>
                  {t('tu.collection', {
                    n: col.inputCount,
                    pct: col.weightPercent.toFixed(1),
                    outcomes: col.outcomeCount,
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '0.75rem',
          marginTop: '1rem',
        }}
      >
        <button type="button" className="btn-action" onClick={onCancel} disabled={submitting}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className="btn-action"
          onClick={onSign}
          disabled={submitting || !preview}
          style={{
            background: 'var(--accent-primary)',
            color: 'var(--bg)',
            fontWeight: 600,
          }}
        >
          {submitting ? t('tu.signing') : t('tu.sign')}
        </button>
      </div>
    </div>
  );
}
