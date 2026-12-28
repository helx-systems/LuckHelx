import type { Metadata } from 'next';
import { Barlow, Barlow_Condensed } from 'next/font/google';
import AppShell from '@/components/AppShell';
import { AppStateProvider } from '@/components/AppStateProvider';
import { I18nProvider } from '@/components/I18nProvider';
import { getDb } from '@/lib/db';
import { type MessageKey, translate } from '@/lib/i18n';
import { getLanguage } from '@/lib/settings-store';
import './globals.css';

// Lee el idioma guardado en cada pedido: el layout es dinamico (ver `dynamic`).
export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const lang = getLanguage(getDb());
  const t = (key: MessageKey) => translate(lang, key);
  return {
    title: t('meta.title'),
    description: t('meta.description'),
    metadataBase: new URL('https://luckhelx.local'),
    icons: {
      icon: '/icon.svg',
      apple: '/apple-icon.png',
    },
    alternates: {
      canonical: '/',
    },
    openGraph: {
      title: t('meta.ogTitle'),
      description: t('meta.ogDescription'),
      type: 'website',
      locale: lang === 'es' ? 'es_ES' : 'en_US',
      siteName: 'LuckHelx',
    },
    twitter: {
      card: 'summary',
      title: t('meta.ogTitle'),
      description: t('meta.ogDescription'),
    },
  };
}

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'LuckHelx',
  applicationCategory: 'ProductivityApplication',
  operatingSystem: 'Windows, Web',
  description: 'Gamified productivity and rewards system with a CS2 economy.',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
};

// Una sola familia: la condensada es para cifras grandes y titulos.
const barlow = Barlow({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});
const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600'],
  variable: '--font-display',
  display: 'swap',
});

// Runs before React hydrates — reads the saved theme (or system preference) and applies
// data-theme immediately, so there's no flash of the wrong theme on first paint.
const NO_FLASH_SCRIPT = `
(function() {
  try {
    var stored = localStorage.getItem('theme');
    var theme = stored || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {}
})();
`;

import KeyboardShortcuts from '@/components/KeyboardShortcuts';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = getLanguage(getDb());
  return (
    <html
      lang={lang}
      className={`${barlow.variable} ${barlowCondensed.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="theme-color" content="#14120f" />
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: constante del modulo, sin input del usuario; tiene que correr antes del primer pintado para que el tema no parpadee. */}
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON.stringify de una constante del modulo, sin input del usuario.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
      </head>
      <body>
        <I18nProvider initialLang={lang}>
          <KeyboardShortcuts />
          <AppStateProvider>
            <AppShell>{children}</AppShell>
          </AppStateProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
