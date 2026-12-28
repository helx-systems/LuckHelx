'use client';

import { useI18n } from '@/components/I18nProvider';
import { gradeTextColor } from '@/components/SkinGradeBadge';
import type { TradeUpPreviewResult } from '@/lib/trade-up';

/** Lo que puede salir y con que probabilidad. */
export default function OutcomePreview({ preview }: { preview: TradeUpPreviewResult }) {
  const { t } = useI18n();
  return (
    <div
      style={{
        padding: '0.75rem 1rem',
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
          {t('tu.outcomes', { n: preview.totalOutcomes })}
        </span>
        <span
          style={{
            fontSize: 'var(--text-xs)',
            color: gradeTextColor(preview.targetGrade.hex),
          }}
        >
          {preview.targetGrade.name}
        </span>
      </div>

      <div
        style={{
          maxHeight: '130px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.375rem',
        }}
      >
        {preview.outcomes.map((out) => (
          <div
            key={out.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 'var(--text-sm)',
              padding: '0.25rem 0.375rem',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: out.grade.hex,
                }}
              />
              <span>{out.name}</span>
              <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>
                ({out.chestName})
              </span>
            </div>
            <span
              style={{
                fontWeight: 600,
                color: gradeTextColor(out.grade.hex),
              }}
            >
              {out.chancePercent.toFixed(1)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
