import Link from 'next/link';
import { getDb } from '@/lib/db';
import { type MessageKey, translate } from '@/lib/i18n';
import { getLanguage } from '@/lib/settings-store';

// Lee el idioma guardado en cada pedido, igual que el layout.
export const dynamic = 'force-dynamic';

export function generateMetadata() {
  const lang = getLanguage(getDb());
  return {
    title: `${translate(lang, 'terms.title')} — LuckHelx`,
    description: translate(lang, 'terms.description'),
  };
}

const SECTIONS: { title: MessageKey; body: MessageKey }[] = [
  { title: 'terms.s1.title', body: 'terms.s1.body' },
  { title: 'terms.s2.title', body: 'terms.s2.body' },
  { title: 'terms.s3.title', body: 'terms.s3.body' },
];

export default function TermsPage() {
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

      <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '1rem' }}>{t('terms.title')}</h1>
      <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>{t('legal.updated')}</p>

      {SECTIONS.map((section) => (
        <section key={section.title} style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.5rem' }}>{t(section.title)}</h2>
          <p>{t(section.body)}</p>
        </section>
      ))}
    </main>
  );
}
