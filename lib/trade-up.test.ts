import { randomUUID } from 'crypto';
import { describe, expect, it } from 'vitest';
import { createTestDb } from './db';
import { addChestContents, insertReward } from './rewards-store';
import { setLanguage } from './settings-store';
import { calculateTradeUpProbabilities, executeTradeUp } from './trade-up';

describe('trade-up contracts', () => {
  it('rejects invalid input rarity or count != 10', () => {
    const db = createTestDb();
    expect(() =>
      executeTradeUp(db, {
        inputRarity: 'legendary' as any,
        itemIds: ['1', '2'],
      })
    ).toThrow(/rareza de entrada invalida/);

    expect(() =>
      executeTradeUp(db, {
        inputRarity: 'common',
        itemIds: ['1', '2'],
      })
    ).toThrow(/requiere exactamente 10 skins/);
  });

  it('successfully burns 10 common items and yields a rare item', () => {
    const db = createTestDb();

    // Insert 10 common items and 1 rare target item
    const commonItems = [];
    for (let i = 0; i < 10; i++) {
      const common = insertReward(db, {
        type: 'chest_item',
        name: `Common Skin ${i}`,
        xpCost: 100,
        rarity: 'common',
      });
      commonItems.push(common);

      // Seed them into redemptions so user owns them
      db.prepare(
        `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
         VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'common')`
      ).run(randomUUID(), common.id, common.id, common.name);
    }

    const rareTarget = insertReward(db, {
      type: 'chest_item',
      name: 'Rare Upgraded AK-47',
      xpCost: 500,
      rarity: 'rare',
    });

    const result = executeTradeUp(db, {
      inputRarity: 'common',
      itemIds: commonItems.map((c) => c.id),
    });

    expect(result.targetRarity).toBe('rare');
    expect(result.wonItem.id).toBe(rareTarget.id);
    expect(result.wonItem.name).toBe('Rare Upgraded AK-47');

    // Check that ALL 10 items are no longer available in inventory
    for (const item of commonItems) {
      const remaining = db
        .prepare(
          `SELECT COUNT(*) - (SELECT COUNT(*) FROM item_sales WHERE item_id = ?) as count
           FROM redemptions WHERE won_item_id = ?`
        )
        .get(item.id, item.id) as { count: number };
      expect(remaining.count).toBe(0);
    }

    // Check that won item is in inventory
    const wonCount = db
      .prepare(
        `SELECT COUNT(*) - (SELECT COUNT(*) FROM item_sales WHERE item_id = ?) as count
         FROM redemptions WHERE won_item_id = ?`
      )
      .get(rareTarget.id, rareTarget.id) as { count: number };
    expect(wonCount.count).toBe(1);
  });

  it('is idempotent when operationId is provided', () => {
    const db = createTestDb();

    const commonItems = [];
    for (let i = 0; i < 10; i++) {
      const common = insertReward(db, {
        type: 'chest_item',
        name: `Common Skin ${i}`,
        xpCost: 100,
        rarity: 'common',
      });
      commonItems.push(common);

      db.prepare(
        `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
         VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'common')`
      ).run(randomUUID(), common.id, common.id, common.name);
    }

    insertReward(db, {
      type: 'chest_item',
      name: 'Rare M4A4',
      xpCost: 500,
      rarity: 'rare',
    });

    const opId = 'trade-up-op-123';
    const first = executeTradeUp(db, {
      inputRarity: 'common',
      itemIds: commonItems.map((c) => c.id),
      operationId: opId,
    });

    const second = executeTradeUp(db, {
      inputRarity: 'common',
      itemIds: commonItems.map((c) => c.id),
      operationId: opId,
    });

    expect(second.tradeUpId).toBe(first.tradeUpId);
    expect(second.wonItem.id).toBe(first.wonItem.id);
  });

  it('rejects trade-up inside transaction if user does not own all 10 items', () => {
    const db = createTestDb();
    const common = insertReward(db, {
      type: 'chest_item',
      name: 'Common Skin 1',
      xpCost: 100,
      rarity: 'common',
    });
    insertReward(db, {
      type: 'chest_item',
      name: 'Rare M4A4',
      xpCost: 500,
      rarity: 'rare',
    });
    for (let i = 0; i < 5; i++) {
      db.prepare(
        `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
         VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'common')`
      ).run(randomUUID(), common.id, common.id, common.name);
    }

    expect(() =>
      executeTradeUp(db, {
        inputRarity: 'common',
        itemIds: Array(10).fill(common.id),
      })
    ).toThrow(/do not have enough copies/);

    setLanguage(db, 'es');
    expect(() =>
      executeTradeUp(db, { inputRarity: 'common', itemIds: Array(10).fill(common.id) })
    ).toThrow(/No tienes suficientes copias/);
  });

  it('names the fallback collection and the mixed-grade error in the stored language', () => {
    const db = createTestDb();
    const mk = (name: string, rarity: string, rarityColor: string) =>
      insertReward(db, { type: 'chest_item', name, xpCost: 50, rarity, rarityColor });
    const a = mk('Milspec Item', 'common', '#4b69ff');
    const b = mk('Restricted Item', 'rare', '#8847ff');
    const items = Array(10).fill(a.id);

    const en = calculateTradeUpProbabilities(db, items);
    expect(en.collections.map((c) => c.chestName)).toEqual(['General Collection']);
    setLanguage(db, 'es');
    const es = calculateTradeUpProbabilities(db, items);
    expect(es.collections.map((c) => c.chestName)).toEqual(['Colección General']);
    expect(() =>
      calculateTradeUpProbabilities(db, [...Array(5).fill(a.id), ...Array(5).fill(b.id)])
    ).toThrow(/Todas las skins deben ser del mismo grado/);
  });

  describe('calculo de probabilidades y coleccion de CS2', () => {
    it('calcula probabilidades proporcionales exactas entre dos cajas', () => {
      const db = createTestDb();

      // Cajas
      const crateA = insertReward(db, { type: 'chest', name: 'Snakebite Case', xpCost: 100, rarity: null });
      const crateB = insertReward(db, { type: 'chest', name: 'Fracture Case', xpCost: 100, rarity: null });

      // Insumos Mil-Spec (#4b69ff)
      const inputA = insertReward(db, {
        type: 'chest_item',
        name: 'M4A4 | Insumo A',
        xpCost: 50,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });
      const inputB = insertReward(db, {
        type: 'chest_item',
        name: 'Glock | Insumo B',
        xpCost: 50,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });

      // Salidas Restricted (#8847ff): 2 en caja A, 1 en caja B
      const outA1 = insertReward(db, {
        type: 'chest_item',
        name: 'AK-47 | Salida A1',
        xpCost: 200,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      const outA2 = insertReward(db, {
        type: 'chest_item',
        name: 'USP-S | Salida A2',
        xpCost: 200,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      const outB1 = insertReward(db, {
        type: 'chest_item',
        name: 'Desert Eagle | Salida B1',
        xpCost: 200,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });

      // Vincular a chest_contents
      db.prepare('INSERT INTO chest_contents (chest_id, chest_item_id) VALUES (?, ?), (?, ?), (?, ?), (?, ?), (?, ?)').run(
        crateA.id, inputA.id,
        crateA.id, outA1.id,
        crateA.id, outA2.id,
        crateB.id, inputB.id,
        crateB.id, outB1.id
      );

      // 6 de caja A y 4 de caja B
      const itemIds = [
        ...Array(6).fill(inputA.id),
        ...Array(4).fill(inputB.id),
      ];

      const preview = calculateTradeUpProbabilities(db, itemIds);

      expect(preview.inputGrade.id).toBe('milspec');
      expect(preview.targetGrade.id).toBe('restricted');
      expect(preview.collections).toHaveLength(2);

      const colA = preview.collections.find((c) => c.chestId === crateA.id);
      const colB = preview.collections.find((c) => c.chestId === crateB.id);

      expect(colA?.weightPercent).toBe(60);
      expect(colA?.outcomeCount).toBe(2);
      expect(colA?.outcomes[0].chancePercent).toBeCloseTo(30, 1);
      expect(colA?.outcomes[1].chancePercent).toBeCloseTo(30, 1);

      expect(colB?.weightPercent).toBe(40);
      expect(colB?.outcomeCount).toBe(1);
      expect(colB?.outcomes[0].chancePercent).toBeCloseTo(40, 1);

      const totalChance = preview.outcomes.reduce((sum, o) => sum + o.chancePercent, 0);
      expect(totalChance).toBeCloseTo(100, 1);
    });

    it('ejecuta trade-up y garantiza resultado de la misma caja cuando las 10 provienen de ella', () => {
      const db = createTestDb();

      const crate = insertReward(db, { type: 'chest', name: 'Kilowatt Case', xpCost: 100, rarity: null });
      const input = insertReward(db, {
        type: 'chest_item',
        name: 'Dual Berettas | Hide',
        xpCost: 20,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });
      const output = insertReward(db, {
        type: 'chest_item',
        name: 'AWP | Chrome Cannon',
        xpCost: 500,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });

      db.prepare('INSERT INTO chest_contents (chest_id, chest_item_id) VALUES (?, ?), (?, ?)').run(
        crate.id, input.id,
        crate.id, output.id
      );

      // El usuario es dueño de 10 copias
      for (let i = 0; i < 10; i++) {
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
           VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'common')`
        ).run(randomUUID(), crate.id, input.id, input.name);
      }

      const res = executeTradeUp(db, {
        itemIds: Array(10).fill(input.id),
      });

      expect(res.wonItem.id).toBe(output.id);
      expect(res.wonItem.name).toBe('AWP | Chrome Cannon');
    });

    it('calcula probabilidades proporcionales exactas entre dos colecciones distintas', () => {
      const db = createTestDb();

      // Caso A con 2 candidatos objetivo de grado Restricted
      const crateA = insertReward(db, { type: 'chest', name: 'Case A', xpCost: 100, rarity: null });
      const inputA = insertReward(db, {
        type: 'chest_item',
        name: 'MilSpec A',
        xpCost: 20,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });
      const targetA1 = insertReward(db, {
        type: 'chest_item',
        name: 'Target A1',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      const targetA2 = insertReward(db, {
        type: 'chest_item',
        name: 'Target A2',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      db.prepare('INSERT INTO chest_contents (chest_id, chest_item_id) VALUES (?, ?), (?, ?), (?, ?)').run(
        crateA.id, inputA.id,
        crateA.id, targetA1.id,
        crateA.id, targetA2.id
      );

      // Caso B con 4 candidatos objetivo de grado Restricted
      const crateB = insertReward(db, { type: 'chest', name: 'Case B', xpCost: 100, rarity: null });
      const inputB = insertReward(db, {
        type: 'chest_item',
        name: 'MilSpec B',
        xpCost: 20,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });
      const targetB1 = insertReward(db, {
        type: 'chest_item',
        name: 'Target B1',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      const targetB2 = insertReward(db, {
        type: 'chest_item',
        name: 'Target B2',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      const targetB3 = insertReward(db, {
        type: 'chest_item',
        name: 'Target B3',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      const targetB4 = insertReward(db, {
        type: 'chest_item',
        name: 'Target B4',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });
      db.prepare(
        'INSERT INTO chest_contents (chest_id, chest_item_id) VALUES (?, ?), (?, ?), (?, ?), (?, ?), (?, ?)'
      ).run(
        crateB.id, inputB.id,
        crateB.id, targetB1.id,
        crateB.id, targetB2.id,
        crateB.id, targetB3.id,
        crateB.id, targetB4.id
      );

      // 6 slots de A y 4 slots de B
      const itemIds = [...Array(6).fill(inputA.id), ...Array(4).fill(inputB.id)];
      const preview = calculateTradeUpProbabilities(db, itemIds);

      expect(preview.inputGrade.id).toBe('milspec');
      expect(preview.targetGrade.id).toBe('restricted');
      expect(preview.totalOutcomes).toBe(6);

      // Probabilidad de A1 y A2: (6/10) * (1/2) * 100 = 30%
      const probA1 = preview.outcomes.find((o) => o.id === targetA1.id);
      const probA2 = preview.outcomes.find((o) => o.id === targetA2.id);
      expect(probA1?.chancePercent).toBeCloseTo(30.0, 4);
      expect(probA2?.chancePercent).toBeCloseTo(30.0, 4);

      // Probabilidad de B1, B2, B3, B4: (4/10) * (1/4) * 100 = 10%
      const probB1 = preview.outcomes.find((o) => o.id === targetB1.id);
      const probB4 = preview.outcomes.find((o) => o.id === targetB4.id);
      expect(probB1?.chancePercent).toBeCloseTo(10.0, 4);
      expect(probB4?.chancePercent).toBeCloseTo(10.0, 4);

      // Suma total = 100%
      const sum = preview.outcomes.reduce((acc, o) => acc + o.chancePercent, 0);
      expect(sum).toBeCloseTo(100.0, 4);
    });

    it('rechaza cuando se mezclan skins de distintos grados de CS2', () => {
      const db = createTestDb();

      const milspec = insertReward(db, {
        type: 'chest_item',
        name: 'Milspec Item',
        xpCost: 50,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });
      const restricted = insertReward(db, {
        type: 'chest_item',
        name: 'Restricted Item',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });

      const itemIds = [
        ...Array(5).fill(milspec.id),
        ...Array(5).fill(restricted.id),
      ];

      expect(() => calculateTradeUpProbabilities(db, itemIds)).toThrow(
        /All skins must be the same grade/
      );
    });

    it('rechaza en executeTradeUp skins de grado Covert no elegible', () => {
      const db = createTestDb();

      const covert = insertReward(db, {
        type: 'chest_item',
        name: 'Covert Item',
        xpCost: 500,
        rarity: 'epic',
        rarityColor: '#eb4b4b',
      });

      for (let i = 0; i < 10; i++) {
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
           VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'epic')`
        ).run(randomUUID(), covert.id, covert.id, covert.name);
      }

      expect(() =>
        executeTradeUp(db, {
          itemIds: Array(10).fill(covert.id),
        })
      ).toThrow(/cannot be used in trade-up contracts/);
    });

    it('rechaza en executeTradeUp mezclas heterogeneas sin inputGrade explicito', () => {
      const db = createTestDb();

      const milspec = insertReward(db, {
        type: 'chest_item',
        name: 'Milspec Item',
        xpCost: 50,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });
      const restricted = insertReward(db, {
        type: 'chest_item',
        name: 'Restricted Item',
        xpCost: 100,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });

      for (let i = 0; i < 5; i++) {
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
           VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'common')`
        ).run(randomUUID(), milspec.id, milspec.id, milspec.name);
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity)
           VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'rare')`
        ).run(randomUUID(), restricted.id, restricted.id, restricted.name);
      }

      const itemIds = [...Array(5).fill(milspec.id), ...Array(5).fill(restricted.id)];

      expect(() =>
        executeTradeUp(db, {
          itemIds,
        })
      ).toThrow(/All items must be the same grade/);
    });

    it('consumes specific redemptions in item_sales and calculates Valve float', () => {
      const db = createTestDb();
      const crate = insertReward(db, {
        type: 'chest',
        name: 'Snakebite Case',
        xpCost: 100,
        rarity: null,
      });

      const milspec = insertReward(db, {
        type: 'chest_item',
        name: 'M4A4 | Insumo A',
        xpCost: 50,
        rarity: 'common',
        rarityColor: '#4b69ff',
      });
      const restricted = insertReward(db, {
        type: 'chest_item',
        name: 'AK-47 | Redline',
        xpCost: 200,
        rarity: 'rare',
        rarityColor: '#8847ff',
      });

      addChestContents(db, crate.id, milspec.id);
      addChestContents(db, crate.id, restricted.id);

      // Crear 10 redemptions con floats conocidos
      const redemptionIds: string[] = [];
      for (let i = 0; i < 10; i++) {
        const rId = randomUUID();
        redemptionIds.push(rId);
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity, float_value)
           VALUES (?, ?, 0, datetime('now'), 'Chest', ?, ?, 'common', ?)`
        ).run(rId, milspec.id, milspec.id, milspec.name, 0.1 * i);
      }

      const res = executeTradeUp(db, {
        itemIds: Array(10).fill(milspec.id),
      });

      expect(res.wonItem.id).toBe(restricted.id);
      // Media de los floats consumidos (0,45) llevada al rango 0,1-0,7 de la Redline.
      expect(res.wonItem.floatValue).toBeCloseTo(0.37, 5);

      // Verificar que las 10 ventas en item_sales tienen su redemption_id asignado
      const sales = db
        .prepare('SELECT redemption_id FROM item_sales WHERE item_id = ?')
        .all(milspec.id) as { redemption_id: string }[];
      expect(sales).toHaveLength(10);
      const usedIds = sales.map((s) => s.redemption_id);
      for (const rId of redemptionIds) {
        expect(usedIds).toContain(rId);
      }
    });
  });
});
