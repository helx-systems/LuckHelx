import Link from 'next/link';
import { getDb } from '@/lib/db';
import { type MessageKey, translate } from '@/lib/i18n';
import { getLanguage } from '@/lib/settings-store';

export default function NotFound() {
  const lang = getLanguage(getDb());
  const t = (key: MessageKey) => translate(lang, key);
  return (
    <main
      style={{
        minHeight: '100svh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        textAlign: 'center',
        background: 'var(--bg)',
        color: 'var(--text-main)',
      }}
    >
      <div
        style={{
          maxWidth: '480px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '2.5rem',
          boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
        }}
      >
        <div
          style={{
            fontSize: 'var(--text-2xl)',
            fontWeight: 600,
            fontFamily: 'var(--font-mono)',
            color: 'var(--accent-xp)',
            marginBottom: '0.5rem',
            lineHeight: 1,
          }}
        >
          404
        </div>
        <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '1rem' }}>{t('notfound.title')}</h1>
        <p
          style={{
            color: 'var(--text-muted)',
            marginBottom: '1.75rem',
            fontSize: 'var(--text-md)',
          }}
        >
          {t('notfound.body')}
        </p>
        <Link
          href="/"
          style={{
            display: 'inline-block',
            padding: '0.75rem 1.5rem',
            background: 'var(--accent-primary)',
            color: '#fff',
            textDecoration: 'none',
            borderRadius: 'var(--radius)',
            fontWeight: 600,
            fontSize: 'var(--text-md)',
          }}
        >
          {t('notfound.home')}
        </Link>
      </div>
    </main>
  );
}
