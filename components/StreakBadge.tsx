'use client';

import React from 'react';
import { useI18n } from './I18nProvider';
import { IconFlame } from './Icons';

interface StreakBadgeProps {
  streak?: number;
}

export default function StreakBadge({ streak = 1 }: StreakBadgeProps) {
  const { t } = useI18n();
  const displayStreak = Number.isFinite(streak) && streak >= 0 ? Math.floor(streak) : 1;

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
        <span className="mono-value">{displayStreak}</span>{' '}
        {displayStreak === 1 ? t('streak.dayOne') : t('streak.dayOther')}
      </span>
    </div>
  );
}
