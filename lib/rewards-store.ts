import { randomUUID } from 'crypto';
import { derivedOpenCost, isCatalogId, saleUnits } from './case-pricing';
import { rollFloatForSkin } from './cs2-float';
import type { Db } from './db';
import { expectedUnits } from './rewards';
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

// El precio de una caja del catalogo se calcula al leer, con los precios de hoy: asi sigue
// valiendo despues de refrescarlos y la UI muestra lo mismo que se cobra. La fila guarda el
// precio de Steam y no se reescribe.
function withOpenPrices(db: Db, rows: RewardRow[]): RewardRow[] {
  const chests = rows.filter((r) => r.type === 'chest' && isCatalogId(r.id));
  if (chests.length === 0) return rows;
  const only = chests.length === 1 ? [chests[0].id] : [];
  const links = db
    .prepare(
      `SELECT c.chest_id, r.name, r.rarity, p.usd
       FROM chest_contents c
       JOIN rewards r ON r.id = c.chest_item_id
       LEFT JOIN skin_prices p ON p.name = r.name
       ${only.length ? 'WHERE c.chest_id = ?' : ''}`
    )
    .all(...only) as { chest_id: string; name: string; rarity: string; usd: number | null }[];

  const { sellRate, keyCostXpUnits } = getSaleEconomy(db);
  const pools = new Map<string, { rarity: string; units: number }[]>();
  for (const { chest_id, name, rarity, usd } of links) {
    const price = resolvePriceWithFallback({ name, usd, wear: null, fetched_at: '' }, rarity, name);
    let pool = pools.get(chest_id);
    if (!pool) {
      pool = [];
      pools.set(chest_id, pool);
    }
    pool.push({ rarity, units: saleUnits(price.usd, sellRate) });
  }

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
      `SELECT r.reward_id as chestId, COUNT(*) as opens, MAX(r.redeemed_at) as lastOpenedAt
       FROM redemptions r
       JOIN rewards w ON w.id = r.reward_id AND w.type = 'chest'
       WHERE r.xp_spent > 0
       GROUP BY r.reward_id`
    )
    .all() as { chestId: string; opens: number; lastOpenedAt: string }[];
}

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
       ORDER BY redeemed_at DESC, rowid DESC`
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
              MIN(r.redeemed_at) as first_at,
              MAX(r.redeemed_at) as last_at,
              (SELECT r2.float_value FROM redemptions r2 WHERE r2.won_item_id = r.won_item_id AND r2.id NOT IN (SELECT s2.redemption_id FROM item_sales s2 WHERE s2.redemption_id IS NOT NULL) AND r2.float_value IS NOT NULL ORDER BY r2.redeemed_at ASC, r2.rowid ASC LIMIT 1) as float_value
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
    .prepare('SELECT * FROM item_sales ORDER BY sold_at DESC, rowid DESC')
    .all() as SaleRow[];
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

    const stockRow = db
      .prepare(
        `SELECT 
          (SELECT COUNT(*) FROM redemptions WHERE won_item_id = ?) -
          (SELECT COUNT(*) FROM item_sales WHERE item_id = ?) AS available`
      )
      .get(itemId, itemId) as { available: number };

    if (!stockRow || stockRow.available <= 0) return;

    const unconsumed = db
      .prepare(
        `SELECT id FROM redemptions 
         WHERE won_item_id = ? 
           AND id NOT IN (SELECT redemption_id FROM item_sales WHERE redemption_id IS NOT NULL)
         ORDER BY redeemed_at ASC, rowid ASC
         LIMIT 1`
      )
      .get(itemId) as { id: string } | undefined;

    const id = randomUUID();
    db.prepare(
      `INSERT INTO item_sales (id, item_id, item_name, item_rarity, item_image, unit_usd, xp_credited, redemption_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      itemId,
      item.name,
      item.rarity,
      item.image,
      unitUsd,
      xpCredited,
      unconsumed?.id ?? null
    );

    incrementXpBalance(db, xpCredited);
    sale = db.prepare('SELECT * FROM item_sales WHERE id = ?').get(id) as SaleRow;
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
    db.prepare(
      `INSERT INTO redemptions
         (id, reward_id, xp_spent, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity, won_item_image, float_value)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      randomUUID(),
      reward.id,
      total,
      reward.name,
      wonItem?.id ?? null,
      wonItem?.name ?? null,
      wonItem?.rarity ?? null,
      wonItem?.image ?? null,
      floatVal
    );
    redeemed = reward;
  });
  tx();

  return redeemed;
}
