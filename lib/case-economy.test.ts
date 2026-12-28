import { afterEach, describe, expect, it, vi } from 'vitest';
import { derivedOpenCost } from './case-pricing';
import { createTestDb, type Db } from './db';
import { expectedUnits } from './rewards';
import {
  addChestContents,
  getRewardById,
  listRewardSummaries,
  listRewards,
  redeemIfSufficient,
  updateReward,
} from './rewards-store';
import { getXpBalance, incrementXpBalance } from './settings-store';
import { setSkinPrice } from './skin-prices';
import { calculateTradeUpProbabilities, executeTradeUp } from './trade-up';

const add = (
  db: Db,
  id: string,
  type: string,
  xpCost: number,
  rarity: string,
  color: string | null = null
) =>
  db
    .prepare(
      'INSERT INTO rewards (id, type, name, xp_cost, rarity, rarity_color) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(id, type, id, xpCost, rarity, color);

function chestWith(prefix: string, listed: number, usd: number) {
  const db = createTestDb();
  add(db, `${prefix}-caja`, 'chest', listed, 'rare');
  add(db, `${prefix}-skin`, 'chest_item', 100, 'common');
  addChestContents(db, `${prefix}-caja`, `${prefix}-skin`);
  setSkinPrice(db, `${prefix}-skin`, usd, null);
  // Sin llave: el costo de abrir es solo el precio de la caja.
  db.prepare('UPDATE rewards SET requires_key = 0').run();
  return db;
}

const price = (db: Db, id = 'csgo-caja') => getRewardById(db, id)?.xp_cost as number;
const stored = (db: Db) =>
  (db.prepare("SELECT xp_cost FROM rewards WHERE type = 'chest'").get() as { xp_cost: number })
    .xp_cost;

describe('precio de las cajas del catalogo', () => {
  it('sube el precio hasta devolver a lo sumo el 90 %, sin reescribir la fila', () => {
    const db = chestWith('csgo', 1, 10);
    expect(price(db)).toBe(1112);
    expect(stored(db)).toBe(1);
    expect(listRewards(db).find((r) => r.type === 'chest')?.xp_cost).toBe(1112);
  });

  it('con llave, la tarjeta y el cobro muestran el mismo costo y la llave no se suma dos veces', () => {
    const db = chestWith('csgo', 1, 10);
    db.prepare('UPDATE rewards SET requires_key = 1').run();
    expect(price(db)).toBe(1112 - 249);
    expect(listRewardSummaries(db)[0].xp_cost).toBe(1112 - 249);
    incrementXpBalance(db, 2000);
    const before = getXpBalance(db);
    redeemIfSufficient(db, 'csgo-caja', undefined, 249);
    expect(before - getXpBalance(db)).toBe(1112);
  });

  it('nunca abarata el precio listado', () => {
    expect(price(chestWith('csgo', 100_000, 10))).toBe(100_000);
    expect(derivedOpenCost(1000, 1200)).toBe(1200);
  });

  it('sigue valiendo al refrescar precios y cobra lo que muestra', () => {
    const db = chestWith('csgo', 1000, 10);
    setSkinPrice(db, 'csgo-skin', 40, null);
    const shown = price(db);
    expect(4000 / shown).toBeLessThanOrEqual(0.9);
    incrementXpBalance(db, shown);
    redeemIfSufficient(db, 'csgo-caja');
    expect(getXpBalance(db)).toBe(0);
  });

  it('editar solo el nombre no graba el precio calculado', () => {
    const db = chestWith('csgo', 1, 10);
    updateReward(db, 'csgo-caja', { name: 'otra', xpCost: price(db), rarity: null });
    expect(stored(db)).toBe(1);
    updateReward(db, 'csgo-caja', { name: 'otra', xpCost: 5000, rarity: null });
    expect(stored(db)).toBe(5000);
  });

  it('una caja armada por el usuario conserva su precio', () => {
    expect(price(chestWith('mia', 1, 10), 'mia-caja')).toBe(1);
  });

  it('el valor esperado usa la tabla de tiers', () => {
    const items = [
      { rarity: 'common', units: 100 },
      { rarity: 'legendary', units: 10_000 },
    ];
    expect(expectedUnits(items)).toBeCloseTo((78.68 * 100 + 1.5 * 10_000) / 80.18, 6);
  });
});

function contract(prefix: string) {
  const db = createTestDb();
  add(db, `${prefix}-caja`, 'chest', 100, 'rare');
  add(db, `${prefix}-in`, 'chest_item', 100, 'common', '#4b69ff');
  add(db, `${prefix}-out`, 'chest_item', 100, 'rare', '#8847ff');
  addChestContents(db, `${prefix}-caja`, `${prefix}-in`);
  addChestContents(db, `${prefix}-caja`, `${prefix}-out`);
  setSkinPrice(db, `${prefix}-in`, 1, null);
  setSkinPrice(db, `${prefix}-out`, 25, null);
  for (let i = 0; i < 10; i++) {
    db.prepare(
      `INSERT INTO redemptions (id, reward_id, xp_spent, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
       VALUES (?, ?, 0, 'x', ?, ?, 'common')`
    ).run(`r${i}`, `${prefix}-caja`, `${prefix}-in`, `${prefix}-in`);
  }
  return { db, ids: Array<string>(10).fill(`${prefix}-in`) };
}

const count = (db: Db, table: string) =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('cargo del trade-up', () => {
  afterEach(() => vi.restoreAllMocks());

  // Entran 10 x 100, sale 2500: el cargo es 1500.
  it('cobra lo que anuncia la vista previa y lo deja en el historial', () => {
    const { db, ids } = contract('csgo');
    expect(calculateTradeUpProbabilities(db, ids).feeUnits).toBe(1500);
    incrementXpBalance(db, 2000);
    executeTradeUp(db, { itemIds: ids });
    expect(getXpBalance(db)).toBe(500);
    expect(
      db.prepare('SELECT xp_spent FROM redemptions WHERE won_item_id = ?').get('csgo-out')
    ).toEqual({ xp_spent: 1500 });
  });

  it('sin saldo para el cargo no consume ni anota nada', () => {
    const { db, ids } = contract('csgo');
    // El mensaje dice cuanto falta: no es el rechazo generico del saldo.
    expect(() => executeTradeUp(db, { itemIds: ids })).toThrow(/15 XP/);
    expect(count(db, 'item_sales')).toBe(0);
    expect(count(db, 'trade_ups')).toBe(0);
    expect(count(db, 'redemptions')).toBe(10);
  });

  it('el flujo por rareza tambien cobra', () => {
    const { db, ids } = contract('csgo');
    // Grados mezclados: la vista previa falla y sortea por rareza en todo el catalogo.
    db.prepare("UPDATE redemptions SET won_item_id = 'csgo-otra' WHERE id = 'r9'").run();
    add(db, 'csgo-otra', 'chest_item', 100, 'common', '#b0c3d9');
    setSkinPrice(db, 'csgo-otra', 1, null);
    ids[9] = 'csgo-otra';
    db.prepare("UPDATE redemptions SET won_item_name = 'csgo-otra' WHERE id = 'r9'").run();
    incrementXpBalance(db, 2000);
    executeTradeUp(db, { inputRarity: 'common', itemIds: ids });
    expect(getXpBalance(db)).toBe(500);
  });

  it('rechaza si el cargo no es el que se vio, sin consumir nada', () => {
    const { db, ids } = contract('csgo');
    incrementXpBalance(db, 10_000);
    const seen = calculateTradeUpProbabilities(db, ids).feeUnits;
    setSkinPrice(db, 'csgo-out', 40, null);
    expect(() => executeTradeUp(db, { itemIds: ids, expectedFeeUnits: seen })).toThrow();
    expect(count(db, 'item_sales')).toBe(0);
    expect(getXpBalance(db)).toBe(10_000);
    executeTradeUp(db, { itemIds: ids, expectedFeeUnits: 3000 });
    expect(getXpBalance(db)).toBe(7000);
  });

  it('entre skins del usuario no hay cargo', () => {
    const { db, ids } = contract('mia');
    executeTradeUp(db, { itemIds: ids });
    expect(count(db, 'trade_ups')).toBe(1);
  });
});
