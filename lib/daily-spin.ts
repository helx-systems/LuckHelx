import { randomUUID } from 'crypto';
import { type DailyRewardType, drawDailyReward } from './daily-spin-wheel';
import { localDayKey } from './date';
import type { Db } from './db';
import { translate } from './i18n';
import { getLanguage, incrementXpBalance } from './settings-store';
import { formatXp } from './xp';

export interface DailySpinStatus {
  canSpin: boolean;
  lastSpunDate: string | null;
}

export interface DailySpinResult {
  rewardType: DailyRewardType;
  label: string;
  xpAwarded: number; // in XP units
}

export function getDailySpinStatus(
  db: Db,
  dateIso: string = new Date().toISOString()
): DailySpinStatus {
  const dateKey = localDayKey(new Date(dateIso));
  const row = db.prepare('SELECT spin_date FROM daily_spins WHERE spin_date = ?').get(dateKey) as
    | { spin_date: string }
    | undefined;

  return {
    canSpin: !row,
    lastSpunDate: row?.spin_date ?? null,
  };
}

export function executeDailySpin(
  db: Db,
  dateIso: string = new Date().toISOString()
): DailySpinResult {
  const status = getDailySpinStatus(db, dateIso);
  if (!status.canSpin) {
    throw new Error(translate(getLanguage(db), 'err.spin.used'));
  }

  const dateKey = localDayKey(new Date(dateIso));
  const now = new Date().toISOString();

  // Probabilidades y montos en DAILY_REWARDS (50/30/15/5 %; 1.50, 3.50, 2.49 y 15.00 XP).
  const { type: rewardType, xpUnits: xpAwardedUnits } = drawDailyReward(Math.random());
  const label = `+${formatXp(xpAwardedUnits)} XP`;
  const spinId = randomUUID();

  db.transaction(() => {
    db.prepare(
      'INSERT INTO daily_spins (id, spin_date, reward_type, xp_awarded, spun_at) VALUES (?, ?, ?, ?, ?)'
    ).run(spinId, dateKey, rewardType, xpAwardedUnits, now);

    incrementXpBalance(db, xpAwardedUnits);
  })();

  return {
    rewardType,
    label,
    xpAwarded: xpAwardedUnits,
  };
}
