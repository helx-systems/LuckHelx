'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Header from '@/components/Header';
import { useI18n } from '@/components/I18nProvider';
import {
  IconChest,
  IconDashboard,
  IconDownload,
  IconGift,
  IconLedger,
  IconUpgrade,
} from '@/components/Icons';
import MobileNav from '@/components/MobileNav';
import { gradeTextColor } from '@/components/SkinGradeBadge';
import StreakBadge from '@/components/StreakBadge';
import Toast, { useToast } from '@/components/Toast';
import { soundFX } from '@/lib/sound';
import { calculateStreakFromDates } from '@/lib/streak';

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
  const [streak, setStreak] = useState(1);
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

      const stateRes = await fetch('/api/state');
      if (stateRes.ok) {
        const stateData = await stateRes.json();
        if (!current()) return;
        setStreak(
          calculateStreakFromDates(
            (stateData.completions ?? []).map(
              (t: { completed_at: string | null }) => t.completed_at
            )
          )
        );
      }
    } catch {
      if (current()) setError(t('ledger.loadFail'));
    } finally {
      if (current()) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadLedger();
    return () => {
      loadReqRef.current++;
    };
  }, [loadLedger]);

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

        <Header>
          <a href="/" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconDashboard size={16} /> Dashboard
          </a>
          <a href="/rewards" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconGift size={16} /> {t('nav.rewards')}
          </a>
          <a href="/inventory" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconChest size={16} /> {t('nav.inventory')}
          </a>
          <a href="/upgrade" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconUpgrade size={16} /> Upgrade
          </a>
          <button className="nav-link nav-page active" aria-label={t('nav.ledgerLong')}>
            <IconLedger size={16} /> {t('nav.ledgerLong')}
          </button>
        </Header>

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
              onClick={() => soundFX.playClick()}
            >
              <IconDownload size={14} /> {t('ledger.exportCsv')}
            </a>
            <StreakBadge streak={streak} />
          </div>
        </div>

        <div className="ledger-meta">
          <span>{t('ledger.meta', { n: entries.length, streak })}</span>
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

      <MobileNav activeTab="ledger" />
    </div>
  );
}
