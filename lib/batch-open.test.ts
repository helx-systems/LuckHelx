import { describe, expect, it } from 'vitest';
import { executeBatchOpen } from './batch-open';
import { createTestDb } from './db';
import { addChestContents, insertReward, listRedemptions } from './rewards-store';
import { getXpBalance, incrementXpBalance, setLanguage } from './settings-store';

describe('Batch Chest Opening Engine', () => {
  it('rejects batch open if count is not between 1 and 10 or user lacks XP', () => {
    const db = createTestDb();
    const chest = insertReward(db, {
      type: 'chest',
      name: 'Chroma Case',
      xpCost: 500,
      rarity: null,
    });
    const item1 = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47',
      xpCost: 100,
      rarity: 'common',
    });
    addChestContents(db, chest.id, item1.id);

    expect(() => executeBatchOpen(db, { chestId: chest.id, count: 0 })).toThrow(
      /cantidad de apertura invalida/
    );
    expect(() => executeBatchOpen(db, { chestId: chest.id, count: 20 })).toThrow(
      /cantidad de apertura invalida/
    );
    expect(() => executeBatchOpen(db, { chestId: chest.id, count: 5 })).toThrow(/Insufficient XP/);
  });

  it('successfully opens 5 chests in a single atomic transaction and awards 5 items', () => {
    const db = createTestDb();
    const chest = insertReward(db, {
      type: 'chest',
      name: 'Chroma Case',
      xpCost: 500, // 5 XP
      rarity: null,
    });

    const item1 = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47',
      xpCost: 100,
      rarity: 'common',
    });
    const item2 = insertReward(db, {
      type: 'chest_item',
      name: 'M4A4',
      xpCost: 200,
      rarity: 'rare',
    });
    addChestContents(db, chest.id, item1.id);
    addChestContents(db, chest.id, item2.id);

    // Give user 10,000 XP
    incrementXpBalance(db, 10000);

    const result = executeBatchOpen(db, { chestId: chest.id, count: 5 });

    expect(result.items.length).toBe(5);
    expect(result.totalXpSpent).toBeGreaterThan(0);
    expect(getXpBalance(db)).toBe(10000 - result.totalXpSpent);

    const redemptions = listRedemptions(db);
    expect(redemptions.length).toBe(5);
    expect(redemptions.every((r) => r.won_item_id !== null)).toBe(true);
  });

  it('is idempotent when operationId is provided without deducting XP again', () => {
    const db = createTestDb();
    const chest = insertReward(db, {
      type: 'chest',
      name: 'Chroma Case',
      xpCost: 500,
      rarity: null,
    });

    const item1 = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47',
      xpCost: 100,
      rarity: 'common',
    });
    addChestContents(db, chest.id, item1.id);

    incrementXpBalance(db, 10000);

    const opId = 'batch-op-456';
    const first = executeBatchOpen(db, { chestId: chest.id, count: 2, operationId: opId });
    const balanceAfterFirst = getXpBalance(db);

    const second = executeBatchOpen(db, { chestId: chest.id, count: 2, operationId: opId });
    const balanceAfterSecond = getXpBalance(db);

    expect(balanceAfterSecond).toBe(balanceAfterFirst);
    expect(second.items.length).toBe(first.items.length);
    expect(second.totalXpSpent).toBe(first.totalXpSpent);
  });

  it('formats insufficient balance error using formatXp', () => {
    const db = createTestDb();
    const chest = insertReward(db, {
      type: 'chest',
      name: 'Chroma Case',
      xpCost: 500,
      rarity: null,
    });
    const item1 = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47',
      xpCost: 100,
      rarity: 'common',
    });
    addChestContents(db, chest.id, item1.id);

    incrementXpBalance(db, 39);
    expect(() => executeBatchOpen(db, { chestId: chest.id, count: 1 })).toThrow(/0\.39 XP\)/);
    setLanguage(db, 'es');
    expect(() => executeBatchOpen(db, { chestId: chest.id, count: 1 })).toThrow(
      /XP insuficiente: .* \(tienes 0,39 XP\)/
    );
  });

  it('una caja con requires_key = 0 no cobra llave; con requires_key = 1 si', () => {
    const db = createTestDb();
    const chest = insertReward(db, { type: 'chest', name: 'Souvenir', xpCost: 300, rarity: null });
    const item = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47',
      xpCost: 100,
      rarity: 'common',
    });
    addChestContents(db, chest.id, item.id);
    incrementXpBalance(db, 600);

    db.prepare('UPDATE rewards SET requires_key = 0 WHERE id = ?').run(chest.id);
    executeBatchOpen(db, { chestId: chest.id, count: 2 });
    expect(getXpBalance(db)).toBe(0);

    incrementXpBalance(db, 600);
    db.prepare('UPDATE rewards SET requires_key = 1 WHERE id = ?').run(chest.id);
    expect(() => executeBatchOpen(db, { chestId: chest.id, count: 2 })).toThrow(/Insufficient XP/);
  });
});
