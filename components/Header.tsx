'use client';

import type React from 'react';
import { useEffect, useState } from 'react';
import type { UpdateResponse } from '@/lib/update-check';

import { useI18n } from './I18nProvider';
import { IconLightning, IconLogo } from './Icons';
import PomodoroWidget from './PomodoroWidget';
import PremierAvatar from './PremierAvatar';
import PremierRatingBadge from './PremierRatingBadge';
import SoundToggle from './SoundToggle';
import ThemeToggle from './ThemeToggle';

export interface HeaderProps {
  left?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  xpBalance?: number;
  tasks?: Array<{ completed_at: string | null; status: string }>;
}

export default function Header({ left, right, children, xpBalance, tasks }: HeaderProps) {
  const { t, fmtXp } = useI18n();
  const [balance, setBalance] = useState<number>(xpBalance ?? 0);
  const [tasksList, setTasksList] = useState<
    Array<{ completed_at: string | null; status: string }>
  >(tasks ?? []);
  const [update, setUpdate] = useState<UpdateResponse | null>(null);

  // Una consulta por montaje (Header se monta en cada pagina); la cache de 6 h del servidor cuida el cupo de GitHub. Si falla no se muestra nada: el error se ve en Ajustes.
  useEffect(() => {
    fetch('/api/update')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUpdate(data?.status === 'newer' ? data : null))
      // Sin red el encabezado no avisa nada; el error con Reintentar se muestra en Ajustes.
      .catch(() => setUpdate(null));
  }, []);

  useEffect(() => {
    if (xpBalance !== undefined) {
      setBalance(xpBalance);
    }
    if (tasks !== undefined) {
      setTasksList(tasks);
    }
    if (xpBalance === undefined || tasks === undefined) {
      fetch('/api/state')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && typeof data.xpBalance === 'number' && xpBalance === undefined) {
            setBalance(data.xpBalance);
          }
          if (data && Array.isArray(data.tasks) && tasks === undefined) {
            setTasksList(data.tasks);
          }
        })
        .catch(() => {});
    }
  }, [xpBalance, tasks]);

  return (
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
              style={{ minHeight: '44px', textDecoration: 'none', color: 'var(--accent-primary)' }}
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
      {children && (
        <nav className="header-nav-bar" aria-label={t('nav.main')}>
          {children}
        </nav>
      )}
    </header>
  );
}
