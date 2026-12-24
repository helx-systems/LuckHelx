export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

// Debe seguir coincidiendo con el CHECK de rewards.rarity en lib/db.ts.
export const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

export interface ChestItem {
  id: string;
  name: string;
  rarity: Rarity;
}

// Probabilidad por tier, no por objeto. Ponderar objeto por objeto hacía que la rareza
// dependiera de cuántas variantes trajera cada tier: una caja con 65 cuchillos y 3 skins
// comunes entregaba el tier más raro más de la mitad de las veces.
//
// CS2 real usa 79,92 / 15,98 / 3,84 / 0,26. El 0,26% está calibrado para un juego con
// millones de aperturas pagas; acá el usuario es uno solo, y a una caja por día ese
// número pone el primer cuchillo a 15 meses de distancia. 1,5% lo deja raro (uno cada
// ~65 aperturas) sin volverlo un evento que nunca llega.
//
// Los 1,24 puntos que se le sumaron al legendary salen de common, para que la tabla sume
// 100 y el 1,5% sea real: con common en 79,92 el total daba 101,24 y la renormalización
// dejaba al legendary en 1,48%.
export const TIER_ODDS: Record<Rarity, number> = {
  common: 78.68,
  rare: 15.98,
  epic: 3.84,
  legendary: 1.5,
};

// `rewards.rarity` admite NULL en SQLite, y una fila vieja o cargada a mano sin rareza
// dejaba `TIER_ODDS[rarity]` en undefined: con eso el total y la tirada quedaban en NaN,
// ninguna comparación se cumplía y el sorteo caía siempre al último tier por descarte.
// Sin tier no hay forma de saber qué tan raro es un objeto, así que cuenta como común.
export function tierOf(item: ChestItem): Rarity {
  return TIER_ODDS[item.rarity] === undefined ? 'common' : item.rarity;
}

export function pickChestItem<T extends ChestItem>(
  items: T[],
  rand: () => number = Math.random
): T {
  if (items.length === 0) throw new Error('cannot pick from an empty chest');

  const byTier = new Map<Rarity, T[]>();
  for (const item of items) {
    const key = tierOf(item);
    const tier = byTier.get(key);
    if (tier) tier.push(item);
    else byTier.set(key, [item]);
  }

  // Renormalizado sobre los tiers que la caja realmente tiene: sin esto, una caja sin
  // legendary dejaría un 1,5% del rango donde la tirada no cae en ningún tier.
  const total = [...byTier.keys()].reduce((sum, rarity) => sum + TIER_ODDS[rarity], 0);
  let roll = rand() * total;

  for (const [rarity, tierItems] of byTier) {
    roll -= TIER_ODDS[rarity];
    if (roll < 0) return tierItems[Math.floor(rand() * tierItems.length)];
  }

  const lastTier = [...byTier.values()][byTier.size - 1];
  return lastTier[Math.floor(rand() * lastTier.length)];
}

export interface TierOdds {
  rarity: Rarity;
  percent: number;
}

// Lo que realmente sortea una caja concreta: TIER_ODDS renormalizado sobre los tiers que la caja
// tiene, con la misma regla que pickChestItem (sin rareza cuenta como comun). Mostrar la tabla
// global mentiria en toda caja sin legendario, que son la mayoria de las capsulas.
export function chestTierOdds(rarities: Iterable<string | null | undefined>): TierOdds[] {
  const present = new Set<Rarity>();
  for (const rarity of rarities) {
    present.add(tierOf({ id: '', name: '', rarity: rarity as Rarity }));
  }
  const total = [...present].reduce((sum, rarity) => sum + TIER_ODDS[rarity], 0);
  return RARITIES.filter((rarity) => present.has(rarity)).map((rarity) => ({
    rarity,
    percent: (TIER_ODDS[rarity] / total) * 100,
  }));
}

/** Valor esperado de una apertura: la misma regla de sorteo que `pickChestItem`. */
export function expectedUnits(items: { rarity: string | null; units: number }[]): number {
  const tier = (i: { rarity: string | null }) =>
    tierOf({ id: '', name: '', rarity: i.rarity as Rarity });
  return chestTierOdds(items.map((i) => i.rarity)).reduce((ev, { rarity, percent }) => {
    const same = items.filter((i) => tier(i) === rarity);
    return ev + ((percent / 100) * same.reduce((sum, i) => sum + i.units, 0)) / same.length;
  }, 0);
}
