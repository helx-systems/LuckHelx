'use client';

import React from 'react';
import { useI18n } from './I18nProvider';
import { IconFlame } from './Icons';

interface StreakBadgeProps {
  /** Null: todavia no se sabe. */
  streak: number | null;
}

export default function StreakBadge({ streak }: StreakBadgeProps) {
  const { t } = useI18n();

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.375rem',
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        color: 'var(--accent-xp)',
        padding: '0.375rem 0.75rem',
        borderRadius: 'var(--radius)',
        fontWeight: 600,
        fontSize: 'var(--text-sm)',
      }}
      title={t('streak.title')}
    >
      <IconFlame size={15} />
      <span>
        <span>{streak ?? '—'}</span> {streak === 1 ? t('streak.dayOne') : t('streak.dayOther')}
      </span>
    </div>
  );
}
