'use client';

import FloatBar from '@/components/FloatBar';
import { useI18n } from '@/components/I18nProvider';
import { IconSparkles } from '@/components/Icons';
import SkinGradeBadge, { gradeTextColor } from '@/components/SkinGradeBadge';
import { getCs2Grade } from '@/lib/cs2-grade';
import type { RewardRow } from '@/lib/rewards-store';

export type TradeUpWonItem = RewardRow & { floatValue?: number | null };

export default function TradeUpReveal({
  item,
  onFinish,
}: {
  item: TradeUpWonItem;
  onFinish: () => void;
}) {
  const { t } = useI18n();
  const grade = getCs2Grade(item);
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        padding: '2rem 1rem',
        gap: '1.25rem',
      }}
    >
      <span
        style={{
          fontSize: 'var(--text-sm)',
          color: gradeTextColor(grade.hex),
          fontWeight: 600,
        }}
      >
        {t('tu.signed')}
      </span>

      <div
        style={{
          width: '240px',
          height: '180px',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--bg)',
          border: `3px solid ${grade.hex}`,
          boxShadow: `0 0 28px color-mix(in srgb, ${grade.hex} 40%, transparent)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
          position: 'relative',
        }}
      >
        {item.image ? (
          <img
            src={item.image}
            alt={item.name}
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
          />
        ) : (
          <IconSparkles size={48} color={grade.hex} />
        )}
      </div>

      <div>
        <h3 style={{ fontSize: 'var(--text-lg)', margin: '0 0 0.5rem' }}>{item.name}</h3>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <SkinGradeBadge grade={grade} size="md" showDot />
        </div>
        {item.floatValue !== undefined && item.floatValue !== null && (
          <div
            style={{
              marginTop: '0.75rem',
              width: '100%',
              maxWidth: '300px',
              marginInline: 'auto',
            }}
          >
            <FloatBar float={item.floatValue} showLabels />
          </div>
        )}
      </div>

      <button
        type="button"
        className="btn-action"
        onClick={onFinish}
        style={{
          marginTop: '1rem',
          padding: '0.75rem 2rem',
          fontSize: 'var(--text-md)',
          fontWeight: 600,
          background: 'var(--accent-primary)',
          color: 'var(--bg)',
        }}
      >
        {t('tu.toInventory')}
      </button>
    </div>
  );
}
