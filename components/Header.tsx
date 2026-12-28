'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { soundFX } from '@/lib/sound';
import type { UpdateResponse } from '@/lib/update-check';

import AchievementsModal from './AchievementsModal';
import { useAppState } from './AppStateProvider';
import HelpModal from './HelpModal';
import { useI18n } from './I18nProvider';
import { IconHelp, IconLightning, IconLogo, IconSettings, IconTrophy } from './Icons';
import { NAV_PAGES } from './nav-pages';
import PomodoroWidget from './PomodoroWidget';
import PremierAvatar from './PremierAvatar';
import PremierRatingBadge from './PremierRatingBadge';
import SettingsModal from './SettingsModal';
import SoundToggle from './SoundToggle';
import StreakBadge from './StreakBadge';
import ThemeToggle from './ThemeToggle';

export default function Header() {
  const { t, fmtXp } = useI18n();
  const { state, streak, invalidate, settingsOpen, setSettingsOpen } = useAppState();
  const pathname = usePathname();
  const balance = state?.xpBalance ?? 0;
  const completions = state?.completions ?? [];
  const [update, setUpdate] = useState<UpdateResponse | null>(null);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // Una consulta por sesion; la cache de 6 h del servidor cuida el cupo de GitHub. Si falla no se muestra nada: el error se ve en Ajustes.
  useEffect(() => {
    fetch('/api/update')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUpdate(data?.status === 'newer' ? data : null))
      .catch(() => setUpdate(null));
  }, []);

  const openWithClick = (open: (v: boolean) => void) => () => {
    soundFX.ui('nav');
    open(true);
  };
  const closeWithClick = (close: (v: boolean) => void) => () => {
    soundFX.ui('nav');
    close(false);
  };

  return (
    <>
      <AchievementsModal
        isOpen={showAchievements}
        onClose={closeWithClick(setShowAchievements)}
        xpBalance={balance}
        totalTasksCompleted={completions.filter((task) => task.status === 'credited').length}
        totalRewardsRedeemed={state?.redemptionCount ?? 0}
        currentStreak={streak ?? 0}
      />
      <HelpModal isOpen={showHelp} onClose={closeWithClick(setShowHelp)} />
      <SettingsModal
        isOpen={settingsOpen}
        onClose={closeWithClick(setSettingsOpen)}
        // Cerrar confirma el guardado; recargar la pagina cortaria un Pomodoro en marcha.
        onSaved={() => {
          invalidate();
          setSettingsOpen(false);
        }}
      />
      <header className="app-header">
        {/* Nivel 1: Identidad, Rango Premier y Utilidades del Sistema */}
        <div className="header-top-bar">
          <div className="header-identity">
            <Link href="/" className="header-brand">
              {/* Emblema vectorial canónico de LuckHelx: aro táctico, bisel de acero y monograma en Oro XP */}
              <IconLogo size={32} className="brand-icon" />
              <span className="brand-title">
                LuckHelx<span style={{ color: 'var(--accent-primary)' }}>.</span>
              </span>
            </Link>

            {/* Dynamic Premier Avatar with CS2 Tier Ring */}
            <PremierAvatar size={32} tasks={completions} xpUnits={balance} />

            {/* CS2 Premier Rating Badge */}
            <PremierRatingBadge compact tasks={completions} xpUnits={balance} />
          </div>

          <div className="header-system-controls">
            {/* Saldo de XP global persistente */}
            <div className="header-xp-pill" title={t('header.xpBalance')}>
              <IconLightning size={14} color="var(--accent-xp)" />
              <span>{state ? fmtXp(balance) : '—'} XP</span>
            </div>

            {update && (
              <a
                href={update.assetUrl ?? update.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="header-xp-pill"
                style={{
                  minHeight: '44px',
                  textDecoration: 'none',
                  color: 'var(--accent-primary)',
                }}
              >
                {t('header.updateTo', { version: update.latest })}
              </a>
            )}

            {pathname === '/rewards' && <StreakBadge streak={streak} />}

            <PomodoroWidget />
            <SoundToggle />
            <ThemeToggle />
          </div>
        </div>

        {/* Nivel 2: Barra de Pestañas de Navegación de Vistas (CS2 Hub Tabs) */}
        <nav className="header-nav-bar" aria-label={t('nav.main')}>
          {NAV_PAGES.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              className={`nav-link nav-page ${pathname === href ? 'active' : ''}`}
              aria-current={pathname === href ? 'page' : undefined}
              onClick={() => soundFX.ui('nav')}
            >
              <Icon size={16} /> {t(label)}
            </Link>
          ))}
          <button className="nav-link" onClick={openWithClick(setShowAchievements)}>
            <IconTrophy size={16} /> {t('nav.achievements')}
          </button>
          <button className="nav-link" onClick={openWithClick(setShowHelp)}>
            <IconHelp size={16} /> {t('nav.help')}
          </button>
          <button className="nav-link" onClick={openWithClick(setSettingsOpen)}>
            <IconSettings size={16} /> {t('nav.settings')}
          </button>
        </nav>
      </header>
    </>
  );
}
