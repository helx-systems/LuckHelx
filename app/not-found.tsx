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
          borderRadius: '8px',
          padding: '2.5rem',
          boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
        }}
      >
        <div
          style={{
            fontSize: '4rem',
            fontWeight: 800,
            fontFamily: 'var(--font-mono)',
            color: 'var(--accent-xp)',
            marginBottom: '0.5rem',
            lineHeight: 1,
          }}
        >
          404
        </div>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>{t('notfound.title')}</h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.8rem', fontSize: '0.95rem' }}>
          {t('notfound.body')}
        </p>
        <Link
          href="/"
          style={{
            display: 'inline-block',
            padding: '0.65rem 1.4rem',
            background: 'var(--accent-primary)',
            color: '#fff',
            textDecoration: 'none',
            borderRadius: '4px',
            fontWeight: 600,
            fontSize: '0.95rem',
          }}
        >
          {t('notfound.home')}
        </Link>
      </div>
    </main>
  );
}
