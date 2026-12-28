'use client';

import type { Dispatch, SetStateAction } from 'react';
import { useI18n } from '@/components/I18nProvider';
import { IconLightning } from '@/components/Icons';
import { soundFX } from '@/lib/sound';

/** Aporte de XP directo o complementario a la entrada. */
export default function XpContribution({
  balance,
  cents,
  onChange,
  locked,
}: {
  balance: number;
  cents: number;
  onChange: Dispatch<SetStateAction<number>>;
  locked: boolean;
}) {
  const { t, fmtXp } = useI18n();
  return (
    <div className="upg-xp-box">
      <div className="upg-xp-header">
        <span className="upg-xp-title">
          <IconLightning size={16} color="var(--accent-xp)" /> {t('upg.addXp')}
        </span>
        <span className="upg-xp-bal">
          {t('upg.balance')} <strong>{fmtXp(balance)}</strong>
        </span>
      </div>
      <div className="upg-xp-body">
        <div className="upg-xp-input-wrapper">
          <input
            type="number"
            min={0}
            max={Number((balance / 100).toFixed(2))}
            step={0.5}
            value={cents > 0 ? (cents / 100).toString() : ''}
            placeholder="0.00"
            disabled={locked || balance <= 0}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              if (Number.isNaN(val) || val <= 0) {
                onChange(0);
              } else {
                const cents = Math.min(Math.round(val * 100), balance);
                onChange(cents);
              }
            }}
            className="upg-xp-input"
            aria-label={t('upg.xpAria')}
          />
          <span className="upg-xp-unit">XP</span>
        </div>
        <div className="upg-xp-actions">
          <button
            type="button"
            className="btn-action upg-quick-btn"
            disabled={locked || balance < 100}
            onClick={() => {
              soundFX.ui('select');
              onChange((prev) => Math.min(prev + 100, balance));
            }}
          >
            +1 XP
          </button>
          <button
            type="button"
            className="btn-action upg-quick-btn"
            disabled={locked || balance < 250}
            onClick={() => {
              soundFX.ui('select');
              onChange((prev) => Math.min(prev + 250, balance));
            }}
          >
            +2.50 XP
          </button>
          <button
            type="button"
            className="btn-action upg-quick-btn"
            disabled={locked || balance < 500}
            onClick={() => {
              soundFX.ui('select');
              onChange((prev) => Math.min(prev + 500, balance));
            }}
          >
            +5 XP
          </button>
          <button
            type="button"
            className="btn-action upg-quick-btn"
            disabled={locked || balance <= 0 || cents === balance}
            onClick={() => {
              soundFX.ui('select');
              onChange(balance);
            }}
          >
            {t('upg.max')}
          </button>
          {cents > 0 && (
            <button
              type="button"
              className="btn-action upg-quick-btn"
              disabled={locked}
              onClick={() => {
                soundFX.ui('select');
                onChange(0);
              }}
              title={t('upg.removeXp')}
            >
              &times;
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
