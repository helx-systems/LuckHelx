'use client';

import { useEffect, useState } from 'react';
import { useI18n } from './I18nProvider';
import { IconMoon, IconSun } from './Icons';

export default function ThemeToggle() {
  const { t } = useI18n();
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    const current = document.documentElement.getAttribute('data-theme');
    if (current === 'light' || current === 'dark') setTheme(current);
  }, []);

  function toggle() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
  }

  return (
    <button className="theme-toggle" onClick={toggle} aria-label={t('theme.toggle')}>
      {theme === 'light' ? <IconMoon size={16} /> : <IconSun size={16} />}
    </button>
  );
}
