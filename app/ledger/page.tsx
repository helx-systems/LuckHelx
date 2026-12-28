'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppState } from '@/components/AppStateProvider';
import { useI18n } from '@/components/I18nProvider';
import { IconDownload } from '@/components/Icons';
import { gradeTextColor } from '@/components/SkinGradeBadge';
import StreakBadge from '@/components/StreakBadge';
import Toast, { useToast } from '@/components/Toast';
import { soundFX } from '@/lib/sound';

interface LedgerEntry {
  id: string;
  kind: 'credit' | 'debit';
  label: string;
  xp: number;
  at: string;
  wonItem: { name: string; rarity: string | null; image: string | null } | null;
}

import { getCs2Color } from '@/lib/cs2-grade';
import { formatShortDate } from '@/lib/date';

const LEDGER_PAGE_SIZE = 50;

export default function LedgerPage() {
  const { t, fmtXp, locale } = useI18n();
  const [xpBalance, setXpBalance] = useState<number>(0);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const { streak, refresh, dataVersion } = useAppState();
  const [loading, setLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(LEDGER_PAGE_SIZE);
  // "Ver más" lleva el foco al primer movimiento nuevo; si no, el teclado y el lector se
  // quedan en el botón, que ya bajó, sin enterarse de lo que apareció arriba.
  const [revealFrom, setRevealFrom] = useState<number | null>(null);
  const firstRevealedRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (revealFrom !== null) firstRevealedRef.current?.focus();
  }, [revealFrom]);
  const [error, setError] = useState('');

  const { toasts, dismissToast } = useToast();

  // Cambiar de idioma rehace la carga: una respuesta vieja que llega tarde no toca la página.
  const loadReqRef = useRef(0);
  const loadLedger = useCallback(async () => {
    const req = ++loadReqRef.current;
    const current = () => req === loadReqRef.current;
    setError('');
    try {
      const res = await fetch('/api/ledger');
      if (!res.ok) throw new Error('ledger request failed');
      const data = await res.json();
      if (!current()) return;
      setXpBalance(data.xpBalance ?? 0);
      setEntries(data.entries ?? []);
    } catch {
      if (current()) setError(t('ledger.loadFail'));
    } finally {
      if (current()) setLoading(false);
    }
  }, [t]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `dataVersion` repite la carga cuando Ajustes o el Pomodoro cambian los datos.
  useEffect(() => {
    refresh();
    loadLedger();
    return () => {
      loadReqRef.current++;
    };
  }, [loadLedger, refresh, dataVersion]);

  return (
    <div className="fade-in">
      <Toast toasts={toasts} onDismiss={dismissToast} />

      <main className="container">
        {error && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.5rem 1rem',
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          <div>
            <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.25rem' }}>
              {t('nav.ledgerLong')}
            </h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 'var(--text-md)' }}>
              {t('ledger.intro')}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <a
              href="/api/export/csv"
              download={t('csv.filename')}
              className="btn-action"
              style={{
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.375rem',
                padding: '0.375rem 0.75rem',
                fontSize: 'var(--text-sm)',
              }}
              onClick={() => soundFX.ui('confirm')}
            >
              <IconDownload size={14} /> {t('ledger.exportCsv')}
            </a>
            <StreakBadge streak={streak} />
          </div>
        </div>

        <div className="ledger-meta">
          <span>{t('ledger.meta', { n: entries.length, streak: streak ?? '—' })}</span>
          <span style={{ fontSize: 'var(--text-sm)', color: 'var(--accent-xp)', fontWeight: 600 }}>
            {t('ledger.available', { xp: fmtXp(xpBalance) })}
          </span>
        </div>

        <section className="ledger-sheet">
          <div className="ledger-head ledger-statement">
            <span>{t('dash.colDate')}</span>
            <span>{t('dash.colConcept')}</span>
            <span style={{ textAlign: 'right' }}>XP</span>
          </div>

          {loading ? (
            <ul className="ledger-list">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className="ledger-row ledger-statement ghost" aria-hidden="true">
                  <span className="ledger-date">&mdash;</span>
                  <span>&mdash;</span>
                  <span className="ledger-value">&mdash;</span>
                </li>
              ))}
            </ul>
          ) : entries.length === 0 ? (
            <>
              <ul className="ledger-list">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="ledger-row ledger-statement ghost" aria-hidden="true">
                    <span className="ledger-date">&mdash;</span>
                    <span>&mdash;</span>
                    <span className="ledger-value">&mdash;</span>
                  </li>
                ))}
              </ul>
              <p
                style={{
                  textAlign: 'center',
                  padding: '1rem 0 1.5rem',
                  color: 'var(--text-muted)',
                  margin: 0,
                }}
              >
                {t('ledger.empty')}
              </p>
            </>
          ) : (
            <ul className="ledger-list">
              {entries.slice(0, visibleCount).map((entry, i) => (
                <li
                  key={entry.id}
                  className="ledger-row ledger-statement"
                  ref={i === revealFrom ? firstRevealedRef : undefined}
                  tabIndex={i === revealFrom ? -1 : undefined}
                >
                  <span className="ledger-date" style={{ color: 'var(--text-muted)' }}>
                    {formatShortDate(entry.at, locale)}
                  </span>
                  <span style={{ fontWeight: 500, fontSize: 'var(--text-md)' }}>
                    {entry.label}
                    {entry.wonItem && (
                      <span
                        className="ledger-drop"
                        style={{
                          color: gradeTextColor(getCs2Color(entry.wonItem)),
                        }}
                      >
                        {entry.wonItem.name}
                      </span>
                    )}
                  </span>
                  <span
                    className="ledger-value"
                    style={{
                      color: entry.xp >= 0 ? 'var(--accent-primary)' : 'var(--rarity-common)',
                    }}
                  >
                    {entry.xp > 0 ? `+${fmtXp(entry.xp)}` : fmtXp(entry.xp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!loading && entries.length > visibleCount && (
            <button
              type="button"
              className="btn-action"
              style={{ display: 'block', margin: '1rem auto' }}
              onClick={() => {
                setRevealFrom(visibleCount);
                setVisibleCount((n) => n + LEDGER_PAGE_SIZE);
              }}
            >
              {t('ledger.showMore', { n: entries.length - visibleCount })}
            </button>
          )}

          <div className="ledger-foot">
            <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
              {t('dash.totalBalance')}
            </span>
            <span className="ledger-total">{fmtXp(xpBalance)} XP</span>
          </div>
        </section>
      </main>
    </div>
  );
}
