import type { Rarity } from './rewards';

// El sonido se decide por lo que vale el premio de verdad: 100 unidades = 1 XP = US$1.
// Ninguna regla infla un evento para que se sienta mejor.

export type ValueTier = 0 | 1 | 2 | 3 | 4;

const TIER_FROM_UNITS = [10, 100, 1000, 10000];

/** Cortes: 0,10 / 1 / 10 / 100 XP. */
export function valueTier(units: number): ValueTier {
  return TIER_FROM_UNITS.filter((min) => units >= min).length as ValueTier;
}

/** 'quiet': valio menos de lo que costo, no se celebra. */
export type RevealLevel = Rarity | 'quiet';

export interface Prize {
  rarity: Rarity;
  /** Valor de mercado del premio; sin dato manda la rareza. */
  valueUnits?: number;
  /** Lo que costo conseguirlo (cofre + llave, entrada, objetos entregados). */
  costUnits?: number;
}

const LEVEL_BY_TIER: Rarity[] = ['common', 'common', 'rare', 'epic', 'legendary'];
const RARITY_TIER: Record<Rarity, number> = { common: 1, rare: 2, epic: 3, legendary: 4 };

export function revealLevel({ rarity, valueUnits, costUnits }: Prize): RevealLevel {
  if (valueUnits === undefined) return rarity;
  if (costUnits !== undefined && valueUnits < costUnits) return 'quiet';
  return LEVEL_BY_TIER[Math.max(valueTier(valueUnits), RARITY_TIER[rarity])];
}

/** Cierre de una batalla: ganarla con menos valor del que costó no lleva fanfarria. */
export function battleEnd(result: {
  winner: 'player' | 'bot' | 'tie';
  playerTotalUsd: number;
  botTotalUsd: number;
  xpSpent: number;
}): 'win' | 'quietWin' | 'loss' | 'tie' {
  if (result.winner === 'bot') return 'loss';
  if (result.winner === 'tie') return 'tie';
  // El ganador se lleva los dos lotes; 100 unidades = US$1.
  const wonUnits = Math.round((result.playerTotalUsd + result.botTotalUsd) * 100);
  return wonUnits >= result.xpSpent ? 'win' : 'quietWin';
}
