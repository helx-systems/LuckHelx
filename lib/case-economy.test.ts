import { describe, expect, it } from 'vitest';
import { derivedOpenCost } from './case-pricing';
import { createTestDb, type Db } from './db';
import { expectedUnits } from './rewards';
import {
  addChestContents,
  getRewardById,
  listRewards,
  redeemIfSufficient,
  updateReward,
} from './rewards-store';
import { getXpBalance, incrementXpBalance } from './settings-store';
import { setSkinPrice } from './skin-prices';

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
