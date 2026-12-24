'use client';

import type React from 'react';
import { useEffect, useState } from 'react';
import { soundFX } from '@/lib/sound';
import { calculateStreakFromDates } from '@/lib/streak';
import type { UpdateResponse } from '@/lib/update-check';

import AchievementsModal from './AchievementsModal';
import HelpModal from './HelpModal';
import { useI18n } from './I18nProvider';
import { IconHelp, IconLightning, IconLogo, IconSettings, IconTrophy } from './Icons';
import PomodoroWidget from './PomodoroWidget';
import PremierAvatar from './PremierAvatar';
import PremierRatingBadge from './PremierRatingBadge';
import SettingsModal from './SettingsModal';
import SoundToggle from './SoundToggle';
import ThemeToggle from './ThemeToggle';

export interface HeaderProps {
  left?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  xpBalance?: number;
  tasks?: Array<{ completed_at: string | null; status: string }>;
  redemptionCount?: number;
  // Ajustes es controlable para que otra parte de la pagina (el aviso de la clave del Dashboard) abra el mismo modal.
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
  onSettingsSaved?: () => void;
}

export default function Header({
  left,
  right,
  children,
  xpBalance,
  tasks,
  redemptionCount,
  settingsOpen,
  onSettingsOpenChange,
  onSettingsSaved,
}: HeaderProps) {
  const { t, fmtXp } = useI18n();
  const [balance, setBalance] = useState<number>(xpBalance ?? 0);
  const [tasksList, setTasksList] = useState<
    Array<{ completed_at: string | null; status: string }>
  >(tasks ?? []);
  const [redeemed, setRedeemed] = useState<number>(redemptionCount ?? 0);
  const [update, setUpdate] = useState<UpdateResponse | null>(null);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [ownSettingsOpen, setOwnSettingsOpen] = useState(false);
  const isSettingsOpen = settingsOpen ?? ownSettingsOpen;
  const setSettingsOpen = onSettingsOpenChange ?? setOwnSettingsOpen;

  // Una consulta por montaje (Header se monta en cada pagina); la cache de 6 h del servidor cuida el cupo de GitHub. Si falla no se muestra nada: el error se ve en Ajustes.
  useEffect(() => {
    fetch('/api/update')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUpdate(data?.status === 'newer' ? data : null))
      .catch(() => setUpdate(null));
  }, []);

  useEffect(() => {
    if (xpBalance !== undefined) {
      setBalance(xpBalance);
    }
    if (tasks !== undefined) {
      setTasksList(tasks);
    }
    if (redemptionCount !== undefined) {
      setRedeemed(redemptionCount);
    }
    // Una respuesta de un efecto ya limpiado no escribe: las props pudieron llegar despues.
    let cancelled = false;
    if (xpBalance === undefined || tasks === undefined || redemptionCount === undefined) {
      fetch('/api/state')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled) return;
          if (data && typeof data.xpBalance === 'number' && xpBalance === undefined) {
            setBalance(data.xpBalance);
          }
          if (data && Array.isArray(data.completions) && tasks === undefined) {
            setTasksList(data.completions);
          }
          if (data && typeof data.redemptionCount === 'number' && redemptionCount === undefined) {
            setRedeemed(data.redemptionCount);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [xpBalance, tasks, redemptionCount]);

  const openWithClick = (open: (v: boolean) => void) => () => {
    soundFX.playClick();
    open(true);
  };
  const closeWithClick = (close: (v: boolean) => void) => () => {
    soundFX.playClick();
    close(false);
  };

  return (
    <>
      <AchievementsModal
        isOpen={showAchievements}
        onClose={closeWithClick(setShowAchievements)}
        xpBalance={balance}
        totalTasksCompleted={tasksList.filter((task) => task.status === 'credited').length}
        totalRewardsRedeemed={redeemed}
        currentStreak={calculateStreakFromDates(tasksList.map((task) => task.completed_at))}
      />
      <HelpModal isOpen={showHelp} onClose={closeWithClick(setShowHelp)} />
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={closeWithClick(setSettingsOpen)}
        // Sin loader propio, recargar: las paginas leen saldo, llave, venta y giro solo al montar.
        onSaved={onSettingsSaved ?? (() => window.location.reload())}
      />
      <header className="app-header">
        {/* Nivel 1: Identidad, Rango Premier y Utilidades del Sistema */}
        <div className="header-top-bar">
          <div className="header-identity">
            <a href="/" className="header-brand">
              {/* Emblema vectorial canónico de LuckHelx: aro táctico, bisel de acero y monograma en Oro XP */}
              <IconLogo size={32} className="brand-icon" />
              <span className="brand-title">
                LuckHelx<span style={{ color: 'var(--accent-primary)' }}>.</span>
              </span>
            </a>

            {/* Dynamic Premier Avatar with CS2 Tier Ring */}
            <PremierAvatar size={32} tasks={tasksList} xpUnits={balance} />

            {/* CS2 Premier Rating Badge */}
            <PremierRatingBadge compact tasks={tasksList} xpUnits={balance} />

            {left}
          </div>

          <div className="header-system-controls">
            {/* Saldo de XP global persistente */}
            <div className="header-xp-pill" title={t('header.xpBalance')}>
              <IconLightning size={14} color="var(--accent-xp)" />
              <span className="mono-value">{fmtXp(balance)} XP</span>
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

            {right}

            <PomodoroWidget />
            <SoundToggle />
            <ThemeToggle />
          </div>
        </div>

        {/* Nivel 2: Barra de Pestañas de Navegación de Vistas (CS2 Hub Tabs) */}
        <nav className="header-nav-bar" aria-label={t('nav.main')}>
          {children}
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
