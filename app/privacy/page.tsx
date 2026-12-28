import Link from 'next/link';
import { getDb } from '@/lib/db';
import { type MessageKey, translate } from '@/lib/i18n';
import { getLanguage } from '@/lib/settings-store';

// Lee el idioma guardado en cada pedido, igual que el layout.
export const dynamic = 'force-dynamic';

export function generateMetadata() {
  const lang = getLanguage(getDb());
  return {
    title: `${translate(lang, 'privacy.title')} — LuckHelx`,
    description: translate(lang, 'privacy.description'),
  };
}

const SECTIONS: { title: MessageKey; body: MessageKey }[] = [
  { title: 'privacy.s2.title', body: 'privacy.s2.body' },
  { title: 'privacy.s3.title', body: 'privacy.s3.body' },
  { title: 'privacy.s4.title', body: 'privacy.s4.body' },
];

export default function PrivacyPage() {
  const lang = getLanguage(getDb());
  const t = (key: MessageKey) => translate(lang, key);

  return (
    <main
      style={{
        maxWidth: '800px',
        margin: '0 auto',
        padding: '3rem 1.5rem',
        color: 'var(--text-main)',
        lineHeight: 1.6,
      }}
    >
      <div style={{ marginBottom: '2rem' }}>
        <Link
          href="/"
          style={{
            color: 'var(--accent-xp)',
            textDecoration: 'none',
            fontSize: 'var(--text-sm)',
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 44,
          }}
        >
          {t('legal.back')}
        </Link>
      </div>

      <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '1rem' }}>{t('privacy.title')}</h1>
      <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>{t('legal.updated')}</p>

      <section style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.5rem' }}>
          {t('privacy.s1.title')}
        </h2>
        <p>
          {t('privacy.s1.pre')}
          <strong>{t('privacy.s1.strong')}</strong>
          {t('privacy.s1.post')}
        </p>
      </section>

      {SECTIONS.map((section) => (
        <section key={section.title} style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.5rem' }}>{t(section.title)}</h2>
          <p>{t(section.body)}</p>
        </section>
      ))}
    </main>
  );
}
