'use client';

import { useI18n } from '@/components/I18nProvider';
import { IconUpgrade } from '@/components/Icons';
import type { UpgradeRow } from '@/lib/upgrade';
import { formatPercent } from '@/lib/upgrade-math';

export default function UpgradeHistory({
  loading,
  rows,
}: {
  loading: boolean;
  rows: UpgradeRow[];
}) {
  const { t, lang, fmtXp } = useI18n();
  return (
    <div style={{ marginTop: '2rem', marginBottom: '3rem' }}>
      <h2
        style={{
          fontSize: 'var(--text-lg)',
          marginBottom: '0.75rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.375rem',
        }}
      >
        <IconUpgrade size={17} /> {t('upg.history')}
      </h2>
      {loading ? (
        <div
          style={{
            padding: '1rem',
            color: 'var(--text-muted)',
            textAlign: 'center',
            fontSize: 'var(--text-sm)',
          }}
        >
          {t('upg.historyLoading')}
        </div>
      ) : rows.length === 0 ? (
        <div
          style={{
            padding: '1.25rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
            background: 'var(--bg-card)',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--border)',
            fontSize: 'var(--text-sm)',
          }}
        >
          {t('upg.historyEmpty')}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {rows.slice(0, 8).map((row) => (
            <div
              key={row.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                background: 'var(--bg-card)',
                border: `1px solid ${row.outcome === 'won' ? 'color-mix(in srgb, var(--accent-primary) 40%, transparent)' : 'var(--border)'}`,
                borderRadius: 'var(--radius-lg)',
                fontSize: 'var(--text-sm)',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span
                  style={{
                    padding: '0.125rem 0.5rem',
                    borderRadius: 'var(--radius)',
                    fontSize: 'var(--text-xs)',
                    fontWeight: 600,
                    background:
                      row.outcome === 'won'
                        ? 'color-mix(in srgb, var(--accent-primary) 20%, transparent)'
                        : 'color-mix(in srgb, var(--error) 15%, transparent)',
                    color: 'var(--text-main)',
                  }}
                >
                  {row.outcome === 'won' ? t('upg.won') : t('upg.lostShort')}
                </span>
                <span style={{ fontWeight: 600 }}>{row.target_item_name}</span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  color: 'var(--text-muted)',
                }}
              >
                <span>
                  {t('upg.probability', {
                    pct: formatPercent((row.win_probability ?? 0) * 100, lang),
                  })}
                </span>
                <span
                  style={{
                    color: row.outcome === 'won' ? 'var(--accent-primary)' : 'var(--text-muted)',
                  }}
                >
                  {fmtXp(row.target_value_cents)} XP
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
