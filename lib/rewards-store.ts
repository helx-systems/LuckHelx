import { randomUUID } from 'crypto';
import { derivedOpenCost, isCatalogId, saleUnits } from './case-pricing';
import type { ReelChestItem } from './chest-reel';
import { rollFloatForSkin } from './cs2-float';
import type { Db } from './db';
import { chestTierOdds, expectedUnits, type TierOdds } from './rewards';
import {
  effectiveKeyCostUnits,
  getSaleEconomy,
  getXpBalance,
  incrementXpBalance,
} from './settings-store';
import { resolvePriceWithFallback } from './skin-prices';

export interface RewardRow {
  id: string;
  type: 'shop' | 'chest' | 'chest_item';
  name: string;
  xp_cost: number;
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | string | null;
  image: string | null;
  rarity_color: string | null;
  created_at: string;
  requires_key: number;
}

type PoolEntry = { rarity: string | null; units: number };

/** Rareza y valor de venta de cada skin, por caja. Tasa cada skin una vez y no una por caja. */
function chestPools(db: Db, chestId?: string): Map<string, PoolEntry[]> {
  const args = chestId === undefined ? [] : [chestId];
  const links = db
    .prepare(
      `SELECT chest_id, chest_item_id FROM chest_contents ${args.length ? 'WHERE chest_id = ?' : ''}`
    )
    .raw()
    .all(...args) as [string, string][];
  const items = db
    .prepare(
      `SELECT r.id, r.name, r.rarity, p.usd
       FROM rewards r LEFT JOIN skin_prices p ON p.name = r.name
       ${args.length ? 'WHERE r.id IN (SELECT chest_item_id FROM chest_contents WHERE chest_id = ?)' : ''}`
    )
    .raw()
    .all(...args) as [string, string, string | null, number | null][];

  const { sellRate } = getSaleEconomy(db);
  const entries = new Map<string, PoolEntry>();
  for (const [id, name, rarity, usd] of items) {
    const price = resolvePriceWithFallback({ name, usd, wear: null, fetched_at: '' }, rarity, name);
    entries.set(id, { rarity, units: saleUnits(price.usd, sellRate) });
  }
  const pools = new Map<string, PoolEntry[]>();
  for (const [chest, itemId] of links) {
    const entry = entries.get(itemId);
    if (!entry) continue;
    const pool = pools.get(chest);
    if (pool) pool.push(entry);
    else pools.set(chest, [entry]);
  }
  return pools;
}

// El precio de una caja del catalogo se calcula al leer, con los precios de hoy: asi sigue
// valiendo despues de refrescarlos y la UI muestra lo mismo que se cobra. La fila guarda el
// precio de Steam y no se reescribe.
function withOpenPrices(db: Db, rows: RewardRow[], loaded?: Map<string, PoolEntry[]>): RewardRow[] {
  const chests = rows.filter((r) => r.type === 'chest' && isCatalogId(r.id));
  if (chests.length === 0) return rows;
  const pools = loaded ?? chestPools(db, chests.length === 1 ? chests[0].id : undefined);
  const { keyCostXpUnits } = getSaleEconomy(db);

  return rows.map((row) => {
    const pool = row.type === 'chest' && isCatalogId(row.id) ? pools.get(row.id) : undefined;
    if (!pool) return row;
    const key = effectiveKeyCostUnits(row, keyCostXpUnits);
    const total = derivedOpenCost(expectedUnits(pool), row.xp_cost + key);
    return { ...row, xp_cost: Math.max(1, total - key) };
  });
}

export function listRewards(db: Db): RewardRow[] {
  const rows = db
    .prepare('SELECT * FROM rewards ORDER BY created_at ASC, rowid ASC')
    .all() as RewardRow[];
  return withOpenPrices(db, rows);
}

export interface RewardSummary extends RewardRow {
  odds?: TierOdds[];
  itemCount?: number;
  hasRareDrop?: boolean;
}

/**
 * Tienda y cajas, sin las skins: son 11 mil filas que ninguna pestaña muestra enteras. De
 * cada caja viaja lo que la tarjeta pinta, ya calculado.
 */
export function listRewardSummaries(db: Db): RewardSummary[] {
  const rows = db
    .prepare("SELECT * FROM rewards WHERE type <> 'chest_item' ORDER BY created_at ASC, rowid ASC")
    .all() as RewardRow[];
  const pools = chestPools(db);
  return withOpenPrices(db, rows, pools).map((row) => {
    if (row.type !== 'chest') return row;
    const pool = pools.get(row.id) ?? [];
    const odds = chestTierOdds(pool.map((i) => i.rarity));
    return {
      ...row,
      odds,
      itemCount: pool.length,
      hasRareDrop: odds.some((o) => o.rarity === 'legendary'),
    };
  });
}

export function countChestItems(db: Db): number {
  return (
    db.prepare("SELECT COUNT(*) as n FROM rewards WHERE type = 'chest_item'").get() as { n: number }
  ).n;
}

export function listChestItems(db: Db, limit: number, offset: number): RewardRow[] {
  return db
    .prepare(
      `SELECT * FROM rewards WHERE type = 'chest_item'
       ORDER BY created_at ASC, rowid ASC LIMIT ? OFFSET ?`
    )
    .all(limit, offset) as RewardRow[];
}

/** Lo que el carrete necesita de cada skin de una caja, en el orden del catalogo. */
export function getReelPool(db: Db, chestId: string): ReelChestItem[] {
  return db
    .prepare(
      `SELECT r.id, r.name, COALESCE(r.rarity, 'common') as rarity, r.image, r.rarity_color as rarityColor
       FROM chest_contents c JOIN rewards r ON r.id = c.chest_item_id
       WHERE c.chest_id = ?
       ORDER BY r.created_at ASC, r.rowid ASC`
    )
    .all(chestId) as ReelChestItem[];
}

export function insertReward(
  db: Db,
  input: {
    type: RewardRow['type'];
    name: string;
    xpCost: number;
    rarity: RewardRow['rarity'];
    image?: string | null;
    rarityColor?: string | null;
  }
): RewardRow {
  if (!Number.isFinite(input.xpCost) || !Number.isInteger(input.xpCost) || input.xpCost <= 0) {
    throw new Error('costo invalido');
  }

  const id = randomUUID();
  db.prepare(
    'INSERT INTO rewards (id, type, name, xp_cost, rarity, image, rarity_color) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    input.type,
    input.name,
    input.xpCost,
    input.rarity,
    input.image ?? null,
    input.rarityColor ?? null
  );
  return getRewardById(db, id)!;
}

export function getRewardById(db: Db, id: string): RewardRow | null {
  const row = db.prepare('SELECT * FROM rewards WHERE id = ?').get(id) as RewardRow | undefined;
  return row ? withOpenPrices(db, [row])[0] : null;
}

// Type is deliberately not editable — changing 'chest' <-> 'chest_item' after the
// fact could silently invalidate an existing chest's prize pool.
export function updateReward(
  db: Db,
  id: string,
  input: { name: string; xpCost: number; rarity: RewardRow['rarity'] }
): RewardRow {
  const existing = getRewardById(db, id);
  if (!existing) throw new Error('recompensa no encontrada');

  // El formulario reenvia el precio calculado: si no lo tocaron, queda el listado.
  const listed = db.prepare('SELECT xp_cost FROM rewards WHERE id = ?').get(id) as RewardRow;
  db.prepare('UPDATE rewards SET name = ?, xp_cost = ?, rarity = ? WHERE id = ?').run(
    input.name,
    input.xpCost === existing.xp_cost ? listed.xp_cost : input.xpCost,
    existing.type === 'chest_item' ? input.rarity : null,
    id
  );
  return getRewardById(db, id)!;
}

// Toda tabla historica que apunta a rewards(id) con FK: redemptions, trade_ups, case_battles
// y upgrades. Mirar solo redemptions dejaba pasar la skin objetivo de un upgrade perdido,
// que no genera canje, y el DELETE fallaba despues con el error opaco de la FK. Es una
// regla explicita y no el error de la FK porque un ledger no puede quedar huerfano.
//
// Todo en una transaccion: los links de chest_contents se borran antes que la fila, y si
// el DELETE final fallara, el cofre no puede quedarse sin su pool.
export function deleteReward(db: Db, id: string): void {
  const existing = getRewardById(db, id);
  if (!existing) throw new Error('recompensa no encontrada');

  const { refs } = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM redemptions WHERE reward_id = ?)
            + (SELECT COUNT(*) FROM trade_ups WHERE result_reward_id = ?)
            + (SELECT COUNT(*) FROM case_battles WHERE chest_id = ?)
            + (SELECT COUNT(*) FROM upgrades WHERE target_item_id = ?) AS refs`
    )
    .get(id, id, id, id) as { refs: number };
  if (refs > 0) {
    throw new Error(
      'no se puede borrar una recompensa que ya fue canjeada o figura en el historial'
    );
  }

  db.transaction(() => {
    // chest_contents referencia rewards(id) por las dos columnas: un cofre arrastra sus
    // propios links, y un premio puede estar listado en cofres que siguen existiendo.
    db.prepare('DELETE FROM chest_contents WHERE chest_id = ? OR chest_item_id = ?').run(id, id);
    db.prepare('DELETE FROM rewards WHERE id = ?').run(id);
  })();
}

export function addChestContents(db: Db, chestId: string, chestItemId: string): void {
  db.prepare('INSERT OR IGNORE INTO chest_contents (chest_id, chest_item_id) VALUES (?, ?)').run(
    chestId,
    chestItemId
  );
}

export function getChestPool(db: Db, chestId: string): RewardRow[] {
  return db
    .prepare(
      `SELECT rewards.* FROM rewards
       JOIN chest_contents ON chest_contents.chest_item_id = rewards.id
       WHERE chest_contents.chest_id = ?`
    )
    .all(chestId) as RewardRow[];
}

export function listChestContents(db: Db): { chestId: string; chestItemId: string }[] {
  return db
    .prepare('SELECT chest_id as chestId, chest_item_id as chestItemId FROM chest_contents')
    .all() as {
    chestId: string;
    chestItemId: string;
  }[];
}

// Una batalla inserta además una fila del bot con xp_spent = 0 sobre la misma caja: solo
// cuenta la fila que cobró, para que una batalla sea una apertura y no dos.
export function listChestOpens(db: Db): { chestId: string; opens: number; lastOpenedAt: string }[] {
  return db
    .prepare(
      `SELECT r.reward_id as chestId, COUNT(*) as opens, MAX(${isoOf('r.redeemed_at')}) as lastOpenedAt
       FROM redemptions r
       JOIN rewards w ON w.id = r.reward_id AND w.type = 'chest'
       WHERE r.xp_spent > 0
       GROUP BY r.reward_id`
    )
    .all() as { chestId: string; opens: number; lastOpenedAt: string }[];
}

// Las filas viejas mezclan ISO con el `datetime('now')` de SQLite: como texto, dentro de un
// mismo dia ordenan mal, y la UI lee el segundo como hora local. Se unifica al leer porque el
// historial no se reescribe.
const isoOf = (column: string) => `strftime('%Y-%m-%dT%H:%M:%fZ', ${column})`;

export function countRedemptions(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) as count FROM redemptions').get() as { count: number };
  return row.count;
}

export interface RedemptionRow {
  id: string;
  reward_id: string;
  reward_name: string;
  xp_spent: number;
  redeemed_at: string;
  won_item_id: string | null;
  won_item_name: string | null;
  won_item_rarity: string | null;
  won_item_image: string | null;
  float_value: number | null;
}

// Sin JOIN a rewards: el nombre sale de la copia que se guardó al canjear, así que
// renombrar o borrar la recompensa hoy no reescribe el movimiento de hace tres meses.
export function listRedemptions(db: Db): RedemptionRow[] {
  return db
    .prepare(
      `SELECT id, reward_id, reward_name_snapshot as reward_name, xp_spent, redeemed_at,
              won_item_id, won_item_name, won_item_rarity, won_item_image, float_value
       FROM redemptions
       ORDER BY ${isoOf('redeemed_at')} DESC, rowid DESC`
    )
    .all() as RedemptionRow[];
}

export interface InventoryRow {
  id: string;
  name: string;
  rarity: string | null;
  rarity_color?: string | null;
  chest_id?: string | null;
  image: string | null;
  count: number;
  first_at: string;
  last_at: string;
  float_value?: number | null;
}

/**
 * El inventario no es una tabla: es lo que dicen los canjes. Cada apertura ya guarda el
 * objeto que salió, así que agrupar por él da lo que el usuario tiene, sin duplicar el
 * dato en otro lado donde pueda desincronizarse.
 *
 * Los canjes previos a la migración del snapshot quedan afuera: de esos no se guardó
 * nunca qué salió y no hay de dónde recuperarlo.
 */
export function listInventory(db: Db): InventoryRow[] {
  // Lo que tenés es lo que ganaste menos lo que vendiste. Vender no borra el canje: el
  // movimiento de XP de aquel día sigue en el ledger, y la venta se suma como hecho nuevo.
  return db
    .prepare(
      `SELECT r.won_item_id as id,
              r.won_item_name as name,
              r.won_item_rarity as rarity,
              rw.rarity_color as rarity_color,
              (SELECT cc.chest_id FROM chest_contents cc WHERE cc.chest_item_id = r.won_item_id LIMIT 1) as chest_id,
              r.won_item_image as image,
              COUNT(*) - (SELECT COUNT(*) FROM item_sales s WHERE s.item_id = r.won_item_id) as count,
              MIN(${isoOf('r.redeemed_at')}) as first_at,
              MAX(${isoOf('r.redeemed_at')}) as last_at,
              (SELECT r2.float_value FROM redemptions r2 WHERE r2.won_item_id = r.won_item_id AND r2.id NOT IN (SELECT s2.redemption_id FROM item_sales s2 WHERE s2.redemption_id IS NOT NULL) AND r2.float_value IS NOT NULL ORDER BY ${isoOf('r2.redeemed_at')} ASC, r2.rowid ASC LIMIT 1) as float_value
       FROM redemptions r
       LEFT JOIN rewards rw ON rw.id = r.won_item_id
       WHERE r.won_item_id IS NOT NULL
       GROUP BY r.won_item_id
       HAVING count > 0
       ORDER BY count DESC, last_at DESC`
    )
    .all() as InventoryRow[];
}

export interface SaleRow {
  id: string;
  item_id: string;
  item_name: string;
  item_rarity: string | null;
  item_image: string | null;
  unit_usd: number | null;
  xp_credited: number;
  sold_at: string;
  redemption_id?: string | null;
}

export function listSales(db: Db): SaleRow[] {
  return db
    .prepare(`SELECT * FROM item_sales ORDER BY ${isoOf('sold_at')} DESC, rowid DESC`)
    .all() as SaleRow[];
}

/** Unidades de un objeto que siguen en el inventario: las ganadas menos las consumidas. */
export function availableUnits(db: Db, itemId: string): number {
  const row = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM redemptions WHERE won_item_id = ?) -
              (SELECT COUNT(*) FROM item_sales WHERE item_id = ?) AS available`
    )
    .get(itemId, itemId) as { available: number };
  return row.available;
}

/**
 * Saca del inventario la unidad mas vieja sin consumir (venta, trade-up o upgrade) y devuelve
 * su float. Null si no queda ninguna. Va siempre dentro de la transaccion de quien llama.
 */
export function consumeUnit(
  db: Db,
  item: { id: string; name: string; rarity: string | null; image: string | null },
  sale: { unitUsd: number | null; xpCredited: number; soldAt?: string }
): { saleId: string; floatValue: number | null } | null {
  if (availableUnits(db, item.id) <= 0) return null;
  // Puede faltar aunque haya stock: las ventas viejas no guardaban que unidad consumian.
  const unit = db
    .prepare(
      `SELECT id, float_value FROM redemptions
       WHERE won_item_id = ?
         AND id NOT IN (SELECT redemption_id FROM item_sales WHERE redemption_id IS NOT NULL)
       ORDER BY ${isoOf('redeemed_at')} ASC, rowid ASC
       LIMIT 1`
    )
    .get(item.id) as { id: string; float_value: number | null } | undefined;
  const saleId = randomUUID();
  db.prepare(
    `INSERT INTO item_sales (id, item_id, item_name, item_rarity, item_image, unit_usd, xp_credited, sold_at, redemption_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    saleId,
    item.id,
    item.name,
    item.rarity,
    item.image,
    sale.unitUsd,
    sale.xpCredited,
    sale.soldAt ?? new Date().toISOString(),
    unit?.id ?? null
  );
  return { saleId, floatValue: unit?.float_value ?? null };
}

/** Unico escritor de `redemptions`: la fecha va siempre en ISO. */
export function recordRedemption(
  db: Db,
  r: {
    rewardId: string;
    label: string;
    xpSpent: number;
    won?: {
      id: string;
      name: string;
      rarity: string | null;
      image?: string | null;
      floatValue?: number | null;
    };
    at?: string;
  }
): void {
  db.prepare(
    `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity, won_item_image, float_value)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    randomUUID(),
    r.rewardId,
    r.xpSpent,
    r.at ?? new Date().toISOString(),
    r.label,
    r.won?.id ?? null,
    r.won?.name ?? null,
    r.won?.rarity ?? null,
    r.won?.image ?? null,
    r.won?.floatValue ?? null
  );
}

/**
 * Vende una unidad y acredita el XP. Devuelve null si ya no queda ninguna, que es lo que
 * pasa cuando llegan dos clicks seguidos: el chequeo de stock y la inserción van en la
 * misma transacción justamente para que el segundo no cobre por algo que ya no existe.
 */
export function sellOneItem(
  db: Db,
  itemId: string,
  xpCredited: number,
  unitUsd: number | null
): SaleRow | null {
  let sale: SaleRow | null = null;

  const tx = db.transaction(() => {
    const item = db
      .prepare(
        `SELECT won_item_id as id, won_item_name as name, won_item_rarity as rarity, won_item_image as image
         FROM redemptions 
         WHERE won_item_id = ? 
         LIMIT 1`
      )
      .get(itemId) as
      | { id: string; name: string; rarity: string | null; image: string | null }
      | undefined;

    if (!item) return;

    const consumed = consumeUnit(db, item, { unitUsd, xpCredited });
    if (!consumed) return;

    incrementXpBalance(db, xpCredited);
    sale = db.prepare('SELECT * FROM item_sales WHERE id = ?').get(consumed.saleId) as SaleRow;
  });
  tx();

  return sale;
}

export interface WonItem {
  id: string;
  name: string;
  rarity: string;
  image?: string | null;
  floatValue?: number | null;
}

/**
 * `extraXp` es el costo de la llave en las aperturas de cofre. Se cobra y se registra
 * junto al precio de la caja: el ledger tiene que decir lo que salió del bolsillo, no solo
 * lo que figuraba en la etiqueta.
 */
export function redeemIfSufficient(
  db: Db,
  rewardId: string,
  wonItem?: WonItem,
  extraXp = 0
): RewardRow | null {
  const reward = getRewardById(db, rewardId);
  if (!reward) throw new Error('recompensa no encontrada');

  const total = reward.xp_cost + extraXp;
  const floatVal =
    wonItem?.floatValue !== undefined
      ? wonItem.floatValue
      : wonItem?.name
        ? rollFloatForSkin(wonItem.name)
        : null;

  let redeemed: RewardRow | null = null;
  const tx = db.transaction(() => {
    if (getXpBalance(db) < total) return;
    incrementXpBalance(db, -total);
    recordRedemption(db, {
      rewardId: reward.id,
      label: reward.name,
      xpSpent: total,
      won: wonItem && { ...wonItem, floatValue: floatVal },
    });
    redeemed = reward;
  });
  tx();

  return redeemed;
}
