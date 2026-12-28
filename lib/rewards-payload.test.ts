import { describe, expect, it } from 'vitest';
import { createTestDb, type Db } from './db';
import { chestTierOdds } from './rewards';
import {
  addChestContents,
  countChestItems,
  getReelPool,
  insertReward,
  listChestItems,
  listRewardSummaries,
} from './rewards-store';

function chestWith(db: Db, rarities: string[]) {
  const chest = insertReward(db, { type: 'chest', name: 'Caja', xpCost: 100, rarity: null });
  const items = rarities.map((rarity, i) => {
    const item = insertReward(db, { type: 'chest_item', name: `S${i}`, xpCost: 1, rarity });
    addChestContents(db, chest.id, item.id);
    return item;
  });
  return { chest, items };
}

describe('listRewardSummaries', () => {
  it('manda tienda y cajas sin las skins, con odds, conteo y rareza especial', () => {
    const db = createTestDb();
    insertReward(db, { type: 'shop', name: 'cafe', xpCost: 5, rarity: null });
    const { chest } = chestWith(db, ['common', 'common', 'legendary']);
    const rows = listRewardSummaries(db);
    expect(rows.map((r) => r.type)).toEqual(['shop', 'chest']);
    const row = rows.find((r) => r.id === chest.id);
    expect(row?.itemCount).toBe(3);
    expect(row?.hasRareDrop).toBe(true);
    expect(row?.odds).toEqual(chestTierOdds(['common', 'legendary']));
  });

  it('una caja vacia no tiene odds ni rareza especial', () => {
    const db = createTestDb();
    chestWith(db, []);
    expect(listRewardSummaries(db)[0]).toMatchObject({
      odds: [],
      itemCount: 0,
      hasRareDrop: false,
    });
  });
});

describe('catalogo y pool', () => {
  it('pagina las skins sin saltos ni repetidos', () => {
    const db = createTestDb();
    const { items } = chestWith(db, ['common', 'rare', 'epic', 'common', 'rare']);
    const pages = [0, 2, 4].flatMap((offset) => listChestItems(db, 2, offset));
    expect(pages.map((r) => r.id)).toEqual(items.map((r) => r.id));
    expect(countChestItems(db)).toBe(5);
  });

  it('el pool trae solo las skins de esa caja', () => {
    const db = createTestDb();
    const { chest, items } = chestWith(db, ['common', 'epic']);
    chestWith(db, ['rare']);
    expect(getReelPool(db, chest.id).map((r) => r.id)).toEqual(items.map((r) => r.id));
  });
});
