'use client';

import React, { useEffect, useState } from 'react';
import { soundFX } from '@/lib/sound';
import { useI18n } from './I18nProvider';
import { IconVolumeOff, IconVolumeOn } from './Icons';

export default function SoundToggle() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    setEnabled(soundFX.isEnabled());
  }, []);

  function toggle() {
    const next = soundFX.toggleSound();
    setEnabled(next);
    if (next) soundFX.ui('toggle');
  }

  return (
    <button
      className="theme-toggle"
      onClick={toggle}
      aria-label={t('sound.toggle')}
      title={enabled ? t('sound.on') : t('sound.off')}
    >
      {enabled ? <IconVolumeOn size={17} /> : <IconVolumeOff size={17} />}
    </button>
  );
}
