'use client';

import { levelFromUnits, UNITS_PER_LEVEL, XP_SCALE } from '@/lib/xp';
import AnimatedNumber from './AnimatedNumber';
import { useI18n } from './I18nProvider';

export default function XpProgressBar({ xp }: { xp: number }) {
  const { t } = useI18n();
  const currentLevel = levelFromUnits(xp);
  const unitsInLevel = xp % UNITS_PER_LEVEL;
  const progressPercent = Math.min(100, Math.max(0, (unitsInLevel / UNITS_PER_LEVEL) * 100));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 'var(--text-sm)',
        }}
      >
        <span style={{ fontSize: 'var(--text-lg)', fontWeight: 600 }}>
          {t('xpbar.level', { n: currentLevel })}
        </span>
        <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
          <strong style={{ color: 'var(--accent-xp)' }}>
            {/* El contador animado cuenta enteros: se le da el XP redondeado, y el valor
                exacto con centesimas vive en el saldo del pie. */}
            <AnimatedNumber value={Math.floor(unitsInLevel / XP_SCALE)} /> XP
          </strong>{' '}
          / 100 XP
        </span>
      </div>
      <div className="xp-progress-bar">
        <div className="xp-progress-fill" style={{ width: `${progressPercent}%` }} />
      </div>
    </div>
  );
}
