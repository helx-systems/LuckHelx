import type { Lang } from './i18n';
import { formatXp, XP_SCALE } from './xp';

/** USD a unidades de XP. 1 USD = 1 XP = XP_SCALE unidades; nunca se pasa USD directo a formatXp. */
export function usdToUnits(usd: number): number {
  return Math.round(usd * XP_SCALE);
}

/**
 * Texto del precio de un objeto del inventario. Un precio de fallback es una
 * estimacion por rareza, no una cotizacion: lleva `~` (la palabra "estimado" la agrega la UI).
 */
export function formatItemPrice(usd: number, isFallback: boolean, lang?: Lang): string {
  return `${isFallback ? '~' : ''}${formatXp(usdToUnits(usd), lang)} XP`;
}
