import { reelTickTimes } from './chest-reel';
import { DEFAULT_LANG, type Lang, translate } from './i18n';
import { RARITIES, type Rarity } from './rewards';
import { formatXp } from './xp';

export const UPGRADE_SPIN_MS = 4500;
// Una marca fija del dial cada 15 grados: cada cruce de la aguja es un tick.
export const UPGRADE_TICK_DEG = 15;
const FULL_TURNS = 5;
const MAX_NAMED_ENTRIES = 2;

/** Rareza del objetivo para el sonido de revelado; sin dato o desconocida, 'common'. */
export function toRarity(value: string | null | undefined): Rarity {
  const key = value?.toLowerCase();
  return RARITIES.find((r) => r === key) ?? 'common';
}

/**
 * Recorrido de la aguja: 5 vueltas más lo que falta para caer en `targetRollAngle`, y los
 * instantes (ms desde el arranque) en que cruza cada marca. `startAngle` es el ángulo
 * acumulado actual; los ticks se agendan de antemano con esto, sin tick por frame.
 */
export function planUpgradeSpin(startAngle: number, targetRollAngle: number) {
  const startMod = ((startAngle % 360) + 360) % 360;
  const totalDelta = FULL_TURNS * 360 + ((targetRollAngle - startMod + 360) % 360);
  const tickTimes = reelTickTimes(UPGRADE_SPIN_MS, {
    targetOffset: totalDelta,
    pitchPx: UPGRADE_TICK_DEG,
    markerStartPx: startAngle,
  });
  return { totalDelta, finalAngle: startAngle + totalDelta, tickTimes };
}

export interface UpgradeEntryPart {
  name: string;
  qty: number;
}

/**
 * Texto de lo que se perdió: hasta 2 skins por nombre, "y N más" para el resto y el XP
 * aportado aparte. Cubre una skin, varias copias, varias skins y XP solo.
 */
export function summarizeUpgradeEntry(
  parts: UpgradeEntryPart[],
  xpUnits: number,
  lang: Lang = DEFAULT_LANG
): string {
  const picked = parts.filter((p) => p.qty > 0);
  const named = picked
    .slice(0, MAX_NAMED_ENTRIES)
    .map((p) => (p.qty > 1 ? `${p.name} x${p.qty}` : p.name));
  const restCopies = picked.slice(MAX_NAMED_ENTRIES).reduce((sum, p) => sum + p.qty, 0);
  const pieces = [...named];
  if (restCopies > 0) {
    pieces.push(
      translate(lang, restCopies === 1 ? 'upgrade.moreSkinsOne' : 'upgrade.moreSkinsOther', {
        n: restCopies,
      })
    );
  }
  if (xpUnits > 0) pieces.push(`${formatXp(xpUnits, lang)} XP`);
  if (pieces.length <= 1) return pieces[0] ?? '';
  return `${pieces.slice(0, -1).join(', ')} ${translate(lang, 'upgrade.and')} ${pieces[pieces.length - 1]}`;
}
