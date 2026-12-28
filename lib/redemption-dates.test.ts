import { describe, expect, it } from 'vitest';
import { createTestDb, type Db } from './db';
import {
  addChestContents,
  consumeUnit,
  insertReward,
  listInventory,
  listRedemptions,
  listSales,
  recordRedemption,
  redeemIfSufficient,
  sellOneItem,
} from './rewards-store';
import { incrementXpBalance } from './settings-store';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function chestWith(db: Db, rarities: string[]) {
  const chest = insertReward(db, { type: 'chest', name: 'Caja', xpCost: 100, rarity: null });
  const items = rarities.map((rarity, i) => {
    const item = insertReward(db, { type: 'chest_item', name: `S${i}`, xpCost: 1, rarity });
    addChestContents(db, chest.id, item.id);
    return item;
  });
  return { chest, items };
}

describe('fechas de redemptions e item_sales', () => {
  // La fila de SQLite es la mas nueva del dia, pero como texto ordena antes que cualquier ISO.
  function mixedDates() {
    const db = createTestDb();
    const { chest, items } = chestWith(db, ['common']);
    const won = { ...items[0], floatValue: 0.1 };
    recordRedemption(db, {
      rewardId: chest.id,
      label: 'iso',
      xpSpent: 1,
      won,
      at: '2026-08-01T10:00:00.000Z',
    });
    recordRedemption(db, {
      rewardId: chest.id,
      label: 'sqlite',
      xpSpent: 1,
      won: { ...won, floatValue: 0.9 },
      at: '2026-08-01 20:00:00',
    });
    return { db, item: items[0] };
  }

  it('ordena por instante aunque convivan los dos formatos', () => {
    const { db } = mixedDates();
    expect(listRedemptions(db).map((r) => r.reward_name)).toEqual(['sqlite', 'iso']);
    expect(listInventory(db)[0]).toMatchObject({
      first_at: '2026-08-01T10:00:00.000Z',
      last_at: '2026-08-01T20:00:00.000Z',
      float_value: 0.1,
    });
  });

  it('consume la unidad mas vieja por instante y null cuando no queda ninguna', () => {
    const { db, item } = mixedDates();
    const burn = () => consumeUnit(db, item, { unitUsd: 0, xpCredited: 0 });
    expect(burn()?.floatValue).toBe(0.1);
    expect(burn()?.floatValue).toBe(0.9);
    expect(burn()).toBeNull();
    expect(listSales(db)).toHaveLength(2);
  });

  it('ordena las ventas por instante aunque convivan los dos formatos', () => {
    const { db, item } = mixedDates();
    const burn = (xpCredited: number, soldAt: string) =>
      consumeUnit(db, item, { unitUsd: 0, xpCredited, soldAt });
    burn(2, '2026-08-02 20:00:00');
    burn(1, '2026-08-02T10:00:00.000Z');
    expect(listSales(db).map((s) => s.xp_credited)).toEqual([2, 1]);
  });

  it('canjes y ventas nuevas se guardan en ISO', () => {
    const db = createTestDb();
    const { chest, items } = chestWith(db, ['common']);
    incrementXpBalance(db, 1000);
    redeemIfSufficient(db, chest.id, { id: items[0].id, name: 'S0', rarity: 'common' });
    sellOneItem(db, items[0].id, 50, 0.5);
    expect(db.prepare('SELECT redeemed_at a FROM redemptions').get()).toEqual({
      a: expect.stringMatching(ISO),
    });
    expect(listSales(db)[0].sold_at).toMatch(ISO);
  });
});
