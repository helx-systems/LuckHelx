'use client';

import { usePathname } from 'next/navigation';
import { useAppState } from './AppStateProvider';
import Header from './Header';
import { useI18n } from './I18nProvider';
import MobileNav from './MobileNav';
import { NAV_PAGES } from './nav-pages';

/** Cabecera y barra movil viven aca, fuera de las paginas: navegar no las desmonta. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { failed, refresh } = useAppState();
  const pathname = usePathname();
  const inApp = NAV_PAGES.some((page) => page.href === pathname);

  return (
    <div className="app-shell">
      {inApp && (
        <div className="container shell-head">
          <Header />
        </div>
      )}
      {/* Hermano de la cabecera, no hijo: `inert` exceptua a quien contiene un alert, y adentro
          dejaba la cabecera entera activa detras del escenario de apertura. */}
      {inApp && failed && (
        <div role="alert" className="container shell-alert">
          <div className="alert error">
            <span>{t('state.loadFail')}</span>
            <button type="button" className="btn-action" onClick={refresh}>
              {t('common.retry')}
            </button>
          </div>
        </div>
      )}
      {children}
      {inApp && <MobileNav />}
    </div>
  );
}
