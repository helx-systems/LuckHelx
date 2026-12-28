import type { Db } from './db';
import { usdToUnits } from './inventory-price';
import { getSkinPriceOrFallback } from './skin-prices';

/** Valor de mercado de una skin en unidades de XP, con el mismo respaldo que la venta. */
export function prizeValueUnits(db: Db, name: string, rarity?: string | null): number {
  return usdToUnits(getSkinPriceOrFallback(db, name, rarity).usd);
}
