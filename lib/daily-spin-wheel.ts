import type { Rarity } from './rewards';

// Tabla de premios de la ruleta diaria. Puro: sin node ni db, para que el servidor la use
// para sortear y el modal para dibujar la rueda. La rueda es su propia tabla de
// probabilidades: el ángulo de cada sector es 360 * probabilidad.
export type DailyRewardType = 'xp_small' | 'xp_medium' | 'free_key' | 'jackpot';

export interface DailyReward {
  type: DailyRewardType;
  /** Monto en unidades de XP (100 unidades = 1 XP, ver lib/xp.ts) */
  xpUnits: number;
  /** Probabilidad en porcentaje entero; suman 100 */
  probability: number;
  /** Rareza del revelado: sale de la probabilidad, no del monto */
  rarity: Rarity;
}

// En el orden en que se dibujan los sectores, en sentido horario desde las 12 en punto.
export const DAILY_REWARDS: readonly DailyReward[] = [
  { type: 'xp_small', xpUnits: 150, probability: 50, rarity: 'common' },
  { type: 'xp_medium', xpUnits: 350, probability: 30, rarity: 'rare' },
  { type: 'free_key', xpUnits: 249, probability: 15, rarity: 'epic' },
  { type: 'jackpot', xpUnits: 1500, probability: 5, rarity: 'legendary' },
];

/** Separación entre clavijas: los ticks suenan cada vez que una pasa bajo el puntero */
export const PEG_PITCH_DEG = 18;
export const SPIN_DURATION_MS = 5000;
// Margen entre el puntero y el borde del sector, para que nunca caiga en la raya.
const EDGE_MARGIN_DEG = 3;

export function getDailyReward(type: DailyRewardType): DailyReward {
  const reward = DAILY_REWARDS.find((r) => r.type === type);
  if (!reward) throw new Error(`premio de ruleta desconocido: ${type}`);
  return reward;
}

/** Sorteo del servidor: `roll` en [0,1). Umbrales acumulados desde el premio más raro. */
export function drawDailyReward(roll: number): DailyReward {
  let cumulative = 0;
  for (const reward of [...DAILY_REWARDS].reverse()) {
    cumulative += reward.probability;
    if (roll * 100 < cumulative) return reward;
  }
  return DAILY_REWARDS[0];
}

/** Sector de un premio, en grados de la rueda (0 = arriba, horario). */
export function sectorOf(type: DailyRewardType): { start: number; end: number } {
  let start = 0;
  for (const reward of DAILY_REWARDS) {
    const end = start + (360 * reward.probability) / 100;
    if (reward.type === type) return { start, end };
    start = end;
  }
  throw new Error(`premio de ruleta desconocido: ${type}`);
}

/**
 * Rotación CSS acumulada final para que el puntero (fijo arriba) quede dentro del sector del
 * premio. Con la rueda rotada R grados, bajo el puntero está el ángulo (-R mod 360) de la
 * rueda. `rand` en [0,1) elige la posición dentro del sector, siempre a 3 grados o más de
 * los bordes: si el puntero saliera del sector, la rueda mostraría un premio y el texto
 * diría otro.
 */
export function wheelTargetAngle(
  type: DailyRewardType,
  currentDeg: number,
  rand: number,
  turns = 5
): number {
  const { start, end } = sectorOf(type);
  const half = (end - start) / 2;
  const under = start + half + (rand * 2 - 1) * (half - EDGE_MARGIN_DEG);
  const base = currentDeg + turns * 360;
  const want = (360 - under) % 360; // R mod 360 que deja `under` bajo el puntero
  return base + ((((want - base) % 360) + 360) % 360);
}

/**
 * Giro que deja derecha la cifra de un sector: la cifra vive a `mid` grados dentro de la rueda
 * y la rueda va rotada `wheelDeg`, así que contrarrotarla `-(mid + wheelDeg)` suma 0 en pantalla.
 */
export function labelUprightDeg(mid: number, wheelDeg: number): number {
  return -(mid + wheelDeg);
}
