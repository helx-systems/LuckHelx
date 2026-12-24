import { describe, expect, it } from 'vitest';
import { executeCaseBattle, getBattleItemValue, listCaseBattles } from './case-battle';
import { BOTS } from './case-battle-bots';
import { createTestDb } from './db';
import { addChestContents, insertReward, listChestOpens, listInventory } from './rewards-store';
import { getXpBalance, incrementXpBalance } from './settings-store';
import { setSkinPrice } from './skin-prices';

describe('case-battle domain', () => {
  function setupTestScenario() {
    const db = createTestDb();
    // Default key cost is 0 or configured in settings; let's check balance
    incrementXpBalance(db, 10000); // 100 XP

    const chest = insertReward(db, {
      type: 'chest',
      name: 'Dreams & Nightmares Case',
      xpCost: 200, // 2.00 XP
      rarity: null,
    });

    const commonSkin = insertReward(db, {
      type: 'chest_item',
      name: 'P250 | Cyber Shell',
      xpCost: 50,
      rarity: 'common',
    });

    const rareSkin = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47 | Nightwish',
      xpCost: 500,
      rarity: 'rare',
    });

    const legendarySkin = insertReward(db, {
      type: 'chest_item',
      name: '★ Butterfly Knife | Lore',
      xpCost: 50000,
      rarity: 'legendary',
    });

    addChestContents(db, chest.id, commonSkin.id);
    addChestContents(db, chest.id, rareSkin.id);
    addChestContents(db, chest.id, legendarySkin.id);

    // Set prices in skin_prices cache
    setSkinPrice(db, commonSkin.name, 0.45, 'Field-Tested');
    setSkinPrice(db, rareSkin.name, 12.5, 'Field-Tested');
    setSkinPrice(db, legendarySkin.name, 1200.0, null);

    return { db, chest, commonSkin, rareSkin, legendarySkin };
  }

  it('rejects battle execution if user balance is insufficient', () => {
    const { db, chest } = setupTestScenario();
    // Set balance to 100, while chest cost + key is at least 200
    db.prepare('UPDATE meta SET value = ? WHERE key = ?').run('100', 'xp_balance');

    expect(() => {
      executeCaseBattle(db, { chestId: chest.id });
    }).toThrow(/Insufficient XP/);

    expect(getXpBalance(db)).toBe(100);
    expect(listCaseBattles(db)).toHaveLength(0);
  });

  it('throws when chest does not exist or has no pool items', () => {
    const { db } = setupTestScenario();

    expect(() => {
      executeCaseBattle(db, { chestId: 'non-existent' });
    }).toThrow(/cofre no encontrado/);

    const emptyChest = insertReward(db, {
      type: 'chest',
      name: 'Empty Case',
      xpCost: 100,
      rarity: null,
    });

    expect(() => {
      executeCaseBattle(db, { chestId: emptyChest.id });
    }).toThrow(/no hay objetos definidos/);
  });

  it('player win: credits 2 skins to inventory and records battle', () => {
    const { db, chest, legendarySkin, commonSkin } = setupTestScenario();
    const initialBalance = getXpBalance(db);

    const result = executeCaseBattle(db, {
      chestId: chest.id,
      botId: 'bot-clucky',
      overridePlayerItem: {
        id: legendarySkin.id,
        name: legendarySkin.name,
        rarity: 'legendary',
      },
      overrideBotItem: {
        id: commonSkin.id,
        name: commonSkin.name,
        rarity: 'common',
      },
    });

    expect(result.winner).toBe('player');
    expect(result.bot.id).toBe('bot-clucky');
    expect(result.playerItem.id).toBe(legendarySkin.id);
    expect(result.botItem.id).toBe(commonSkin.id);
    expect(result.playerItem.valueUsd).toBe(1200.0);
    expect(result.botItem.valueUsd).toBe(0.45);

    // Balance deducted exactly totalCost
    expect(getXpBalance(db)).toBe(initialBalance - result.xpSpent);

    // Inventory must now contain BOTH items!
    const inventory = listInventory(db);
    expect(inventory).toHaveLength(2);

    const wonPlayerSkin = inventory.find((i) => i.id === legendarySkin.id);
    const wonBotSkin = inventory.find((i) => i.id === commonSkin.id);

    expect(wonPlayerSkin).toBeDefined();
    expect(wonPlayerSkin?.count).toBe(1);
    expect(wonBotSkin).toBeDefined();
    expect(wonBotSkin?.count).toBe(1);

    // Battle history is recorded
    const battles = listCaseBattles(db);
    expect(battles).toHaveLength(1);
    expect(battles[0].winner).toBe('player');
    expect(battles[0].chest_id).toBe(chest.id);
    expect(battles[0].bot_id).toBe('bot-clucky');
  });

  it('bot win: player loses both items and receives 0 skins in inventory', () => {
    const { db, chest, legendarySkin, commonSkin } = setupTestScenario();
    const initialBalance = getXpBalance(db);

    const result = executeCaseBattle(db, {
      chestId: chest.id,
      botId: 'bot-gaben',
      overridePlayerItem: {
        id: commonSkin.id,
        name: commonSkin.name,
        rarity: 'common',
      },
      overrideBotItem: {
        id: legendarySkin.id,
        name: legendarySkin.name,
        rarity: 'legendary',
      },
    });

    expect(result.winner).toBe('bot');
    expect(result.bot.name).toBe('Lord Gaben');

    // Balance was deducted
    expect(getXpBalance(db)).toBe(initialBalance - result.xpSpent);

    // Inventory receives ZERO skins
    const inventory = listInventory(db);
    expect(inventory).toHaveLength(0);

    // Battle history shows bot winner
    const battles = listCaseBattles(db);
    expect(battles).toHaveLength(1);
    expect(battles[0].winner).toBe('bot');
  });

  it('sudden death tiebreaker: equal valuations trigger 50/50 roll awarding both skins to winner', () => {
    const { db, chest, commonSkin } = setupTestScenario();
    const initialBalance = getXpBalance(db);

    // rand() < 0.5 triggers player win
    const resultPlayer = executeCaseBattle(db, {
      chestId: chest.id,
      botId: 'bot-neo',
      rand: () => 0.25,
      overridePlayerItem: {
        id: commonSkin.id,
        name: commonSkin.name,
        rarity: 'common',
      },
      overrideBotItem: {
        id: commonSkin.id,
        name: commonSkin.name,
        rarity: 'common',
      },
    });

    expect(resultPlayer.winner).toBe('player');
    expect(resultPlayer.isTiebreaker).toBe(true);

    // El replay por operationId tiene que decir lo mismo que la primera respuesta.
    const replay = executeCaseBattle(db, {
      chestId: chest.id,
      operationId: resultPlayer.battleId,
    });
    expect(replay.isTiebreaker).toBe(true);
    expect(getXpBalance(db)).toBe(initialBalance - resultPlayer.xpSpent);

    // Inventory receives BOTH skins because tiebreaker is Winner Takes All!
    const inventory = listInventory(db);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].id).toBe(commonSkin.id);
    expect(inventory[0].count).toBe(2);

    const battles = listCaseBattles(db);
    expect(battles).toHaveLength(1);
    expect(battles[0].winner).toBe('player');
  });

  it('legacy tie: allowTie option preserves tie outcome where player keeps only 1 skin', () => {
    const { db, chest, commonSkin } = setupTestScenario();
    const initialBalance = getXpBalance(db);

    const result = executeCaseBattle(db, {
      chestId: chest.id,
      botId: 'bot-neo',
      allowTie: true,
      overridePlayerItem: {
        id: commonSkin.id,
        name: commonSkin.name,
        rarity: 'common',
      },
      overrideBotItem: {
        id: commonSkin.id,
        name: commonSkin.name,
        rarity: 'common',
      },
    });

    expect(result.winner).toBe('tie');
    expect(result.isTiebreaker).toBeFalsy();
    expect(getXpBalance(db)).toBe(initialBalance - result.xpSpent);

    // Inventory receives player's skin only (1 skin)
    const inventory = listInventory(db);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].id).toBe(commonSkin.id);
    expect(inventory[0].count).toBe(1);

    const battles = listCaseBattles(db);
    expect(battles).toHaveLength(1);
    expect(battles[0].winner).toBe('tie');
  });

  it('idempotency: reusing operationId returns identical cached battle without re-charging', () => {
    const { db, chest, rareSkin, commonSkin } = setupTestScenario();
    const initialBalance = getXpBalance(db);
    const operationId = 'op-battle-12345';

    const firstRun = executeCaseBattle(db, {
      chestId: chest.id,
      operationId,
      overridePlayerItem: {
        id: rareSkin.id,
        name: rareSkin.name,
        rarity: 'rare',
      },
      overrideBotItem: {
        id: commonSkin.id,
        name: commonSkin.name,
        rarity: 'common',
      },
    });

    const balanceAfterFirst = getXpBalance(db);
    expect(balanceAfterFirst).toBe(initialBalance - firstRun.xpSpent);

    // Second call with same operationId
    const secondRun = executeCaseBattle(db, {
      chestId: chest.id,
      operationId,
    });

    expect(secondRun.battleId).toBe(operationId);
    expect(secondRun.winner).toBe(firstRun.winner);
    expect(secondRun.playerItem.id).toBe(firstRun.playerItem.id);
    expect(secondRun.botItem.id).toBe(firstRun.botItem.id);

    // Balance was NOT deducted a second time!
    expect(getXpBalance(db)).toBe(balanceAfterFirst);

    // History contains only 1 row
    expect(listCaseBattles(db)).toHaveLength(1);
  });

  it('applies granular deterministic valuation when skin price is not in skin_prices (anti-flat-ties)', () => {
    const db = createTestDb();
    const val1 = getBattleItemValue(db, 'Nova | Mandrel', 'common');
    const val2 = getBattleItemValue(db, 'MP9 | Featherweight', 'common');
    expect(val1).toBeGreaterThan(0);
    expect(val2).toBeGreaterThan(0);
    // Dos skins distintas de la misma rareza ya NO empatan a números idénticos planos
    expect(val1).not.toBe(val2);

    // Rifles/francotiradores meta cotizan por encima de escopetas en el mismo tier
    const valAwp = getBattleItemValue(db, 'AWP | Atheris', 'rare');
    const valShotgun = getBattleItemValue(db, 'Nova | Wild Six', 'rare');
    expect(valAwp).toBeGreaterThan(valShotgun);
  });

  it('handles random bot selection and random drop picking when overrides are omitted', () => {
    const { db, chest } = setupTestScenario();

    const result = executeCaseBattle(db, {
      chestId: chest.id,
    });

    expect(result.battleId).toBeTruthy();
    expect(BOTS.map((b) => b.id)).toContain(result.bot.id);
    expect(['player', 'bot', 'tie']).toContain(result.winner);
  });

  it('una caja con requires_key = 0 no cobra llave en la batalla', () => {
    const { db, chest } = setupTestScenario();
    db.prepare('UPDATE rewards SET requires_key = 0 WHERE id = ?').run(chest.id);

    executeCaseBattle(db, { chestId: chest.id });

    const battle = listCaseBattles(db)[0];
    expect(battle.xp_spent).toBe(chest.xp_cost);
  });

  describe('multi-round battles (#11)', () => {
    it('N=3 victoria del jugador: descuenta 3x costo, genera 2N filas de redemptions y rounds_json con 3 elementos', () => {
      const { db, chest, legendarySkin, commonSkin } = setupTestScenario();
      const initialBalance = getXpBalance(db);
      const costPerRound = chest.xp_cost + 249;

      const result = executeCaseBattle(db, {
        chestId: chest.id,
        botId: 'bot-clucky',
        rounds: 3,
        overridePlayerItem: {
          id: legendarySkin.id,
          name: legendarySkin.name,
          rarity: 'legendary',
        },
        overrideBotItem: {
          id: commonSkin.id,
          name: commonSkin.name,
          rarity: 'common',
        },
      });

      expect(result.winner).toBe('player');
      expect(result.rounds).toHaveLength(3);
      expect(result.xpSpent).toBe(costPerRound * 3);
      expect(getXpBalance(db)).toBe(initialBalance - result.xpSpent);

      // Totales
      expect(result.playerTotalUsd).toBe(1200.0 * 3);
      expect(result.botTotalUsd).toBe(0.45 * 3);

      // Compatibilidad ronda 1
      expect(result.playerItem.id).toBe(legendarySkin.id);
      expect(result.botItem.id).toBe(commonSkin.id);

      // 2N = 6 filas en redemptions (3 propias con xp_spent = costo ronda, 3 botín con xp_spent = 0)
      const redemptions = db
        .prepare('SELECT id, xp_spent, won_item_id FROM redemptions')
        .all() as Array<{ id: string; xp_spent: number; won_item_id: string | null }>;
      expect(redemptions).toHaveLength(6);

      const playerRedemptions = redemptions.filter((r) => r.won_item_id === legendarySkin.id);
      const botRedemptions = redemptions.filter((r) => r.won_item_id === commonSkin.id);
      expect(playerRedemptions).toHaveLength(3);
      expect(botRedemptions).toHaveLength(3);

      for (const r of playerRedemptions) {
        expect(r.xp_spent).toBe(costPerRound);
      }
      for (const r of botRedemptions) {
        expect(r.xp_spent).toBe(0);
      }

      // rounds_json en case_battles
      const battles = listCaseBattles(db);
      expect(battles).toHaveLength(1);
      expect(battles[0].rounds_json).toBeTruthy();
      const storedRounds = JSON.parse(battles[0].rounds_json as string);
      expect(storedRounds).toHaveLength(3);
      expect(storedRounds[0].round).toBe(1);
      expect(storedRounds[1].round).toBe(2);
      expect(storedRounds[2].round).toBe(3);
    });

    it('N=3 derrota del jugador: descuenta 3x costo, genera N filas con won_item_id NULL', () => {
      const { db, chest, legendarySkin, commonSkin } = setupTestScenario();
      const initialBalance = getXpBalance(db);
      const costPerRound = chest.xp_cost + 249;

      const result = executeCaseBattle(db, {
        chestId: chest.id,
        botId: 'bot-gaben',
        rounds: 3,
        overridePlayerItem: {
          id: commonSkin.id,
          name: commonSkin.name,
          rarity: 'common',
        },
        overrideBotItem: {
          id: legendarySkin.id,
          name: legendarySkin.name,
          rarity: 'legendary',
        },
      });

      expect(result.winner).toBe('bot');
      expect(result.rounds).toHaveLength(3);
      expect(getXpBalance(db)).toBe(initialBalance - costPerRound * 3);

      // N = 3 filas en redemptions con won_item_id NULL y xp_spent = costo ronda
      const redemptions = db
        .prepare('SELECT id, xp_spent, won_item_id FROM redemptions')
        .all() as Array<{ id: string; xp_spent: number; won_item_id: string | null }>;
      expect(redemptions).toHaveLength(3);
      for (const r of redemptions) {
        expect(r.won_item_id).toBeNull();
        expect(r.xp_spent).toBe(costPerRound);
      }

      // 0 skins en inventario
      expect(listInventory(db)).toHaveLength(0);
    });

    it('empate en centavos resuelto por desempate 50/50 e idempotencia con rounds_json', () => {
      const { db, chest, commonSkin } = setupTestScenario();
      const initialBalance = getXpBalance(db);
      const costPerRound = chest.xp_cost + 249;
      const opId = 'multi-round-tie-op';

      // rand < 0.5 da victoria al jugador en el tiebreaker
      const result = executeCaseBattle(db, {
        chestId: chest.id,
        botId: 'bot-neo',
        rounds: 3,
        operationId: opId,
        rand: () => 0.2,
        overridePlayerItem: {
          id: commonSkin.id,
          name: commonSkin.name,
          rarity: 'common',
        },
        overrideBotItem: {
          id: commonSkin.id,
          name: commonSkin.name,
          rarity: 'common',
        },
      });

      expect(result.winner).toBe('player');
      expect(result.isTiebreaker).toBe(true);
      expect(result.playerTotalUsd).toBe(result.botTotalUsd);
      expect(result.rounds).toHaveLength(3);

      const balanceAfter = getXpBalance(db);
      expect(balanceAfter).toBe(initialBalance - costPerRound * 3);

      // Replay por operationId
      const replay = executeCaseBattle(db, {
        chestId: chest.id,
        operationId: opId,
      });

      expect(replay.battleId).toBe(opId);
      expect(replay.winner).toBe('player');
      expect(replay.isTiebreaker).toBe(true);
      expect(replay.rounds).toHaveLength(3);
      expect(replay.playerTotalUsd).toBe(result.playerTotalUsd);
      expect(replay.botTotalUsd).toBe(result.botTotalUsd);
      expect(getXpBalance(db)).toBe(balanceAfter); // no cobra de nuevo
    });

    it('gana el total acumulado, no quien lidera la primera ronda', () => {
      const { db, chest, rareSkin, commonSkin } = setupTestScenario();
      const rare = { id: rareSkin.id, name: rareSkin.name, rarity: 'rare' as const };
      const common = { id: commonSkin.id, name: commonSkin.name, rarity: 'common' as const };

      // Ronda 1: jugador 12.50 vs bot 0.45. Total: jugador 13.40 vs bot 25.45.
      const result = executeCaseBattle(db, {
        chestId: chest.id,
        botId: 'bot-neo',
        rounds: 3,
        overridePlayerItems: [rare, common, common],
        overrideBotItems: [common, rare, rare],
      });

      expect(result.rounds[0].playerItem.valueUsd).toBeGreaterThan(
        result.rounds[0].botItem.valueUsd
      );
      expect(result.winner).toBe('bot');
      expect(result.isTiebreaker).toBe(false);
    });

    it('precios distintos que redondean al mismo centavo van a desempate', () => {
      const { db, chest } = setupTestScenario();
      const a = insertReward(db, {
        type: 'chest_item',
        name: 'Glock-18 | A',
        xpCost: 100,
        rarity: 'common',
      });
      const b = insertReward(db, {
        type: 'chest_item',
        name: 'Glock-18 | B',
        xpCost: 100,
        rarity: 'common',
      });
      addChestContents(db, chest.id, a.id);
      addChestContents(db, chest.id, b.id);
      // 1.004 y 0.996 redondean los dos a 100 centavos: los totales en bruto difieren.
      setSkinPrice(db, a.name, 1.004, null);
      setSkinPrice(db, b.name, 0.996, null);
      const itemA = { id: a.id, name: a.name, rarity: 'common' as const };
      const itemB = { id: b.id, name: b.name, rarity: 'common' as const };

      const result = executeCaseBattle(db, {
        chestId: chest.id,
        botId: 'bot-neo',
        rounds: 2,
        rand: () => 0.7,
        overridePlayerItems: [itemA, itemA],
        overrideBotItems: [itemB, itemB],
      });

      expect(result.playerTotalUsd).toBe(result.botTotalUsd);
      expect(result.isTiebreaker).toBe(true);
      expect(result.winner).toBe('bot');
    });

    it('el botin del bot no cuenta como apertura: 3 rondas ganadas son 3 aperturas', () => {
      const { db, chest, legendarySkin, commonSkin } = setupTestScenario();
      executeCaseBattle(db, {
        chestId: chest.id,
        botId: 'bot-clucky',
        rounds: 3,
        overridePlayerItem: { id: legendarySkin.id, name: legendarySkin.name, rarity: 'legendary' },
        overrideBotItem: { id: commonSkin.id, name: commonSkin.name, rarity: 'common' },
      });

      expect(db.prepare('SELECT COUNT(*) as c FROM redemptions').get()).toEqual({ c: 6 });
      expect(listChestOpens(db).find((o) => o.chestId === chest.id)?.opens).toBe(3);
    });

    it('saldo insuficiente para N rondas no cobra ni escribe filas', () => {
      const { db, chest } = setupTestScenario();
      // Saldo suficiente para 1 ronda (449), pero insuficiente para 3 rondas (1347)
      db.prepare('UPDATE meta SET value = ? WHERE key = ?').run('1000', 'xp_balance');

      expect(() => {
        executeCaseBattle(db, {
          chestId: chest.id,
          rounds: 3,
        });
      }).toThrow(/Insufficient XP/);

      expect(getXpBalance(db)).toBe(1000);
      expect(listCaseBattles(db)).toHaveLength(0);
      expect(db.prepare('SELECT COUNT(*) as c FROM redemptions').get()).toEqual({ c: 0 });
    });

    it('validacion de rounds en executeCaseBattle: rechaza 0, 6, 2.5 y string, asume 1 si falta', () => {
      const { db, chest } = setupTestScenario();
      const costPerRound = chest.xp_cost + 249;

      expect(() => executeCaseBattle(db, { chestId: chest.id, rounds: 0 })).toThrow(
        /cantidad de rondas invalida/
      );
      expect(() => executeCaseBattle(db, { chestId: chest.id, rounds: 6 })).toThrow(
        /cantidad de rondas invalida/
      );
      expect(() => executeCaseBattle(db, { chestId: chest.id, rounds: 2.5 })).toThrow(
        /cantidad de rondas invalida/
      );
      expect(() =>
        executeCaseBattle(db, { chestId: chest.id, rounds: '3' as unknown as number })
      ).toThrow(/cantidad de rondas invalida/);

      // Sin rounds asume 1
      const defaultRun = executeCaseBattle(db, { chestId: chest.id });
      expect(defaultRun.rounds).toHaveLength(1);
      expect(defaultRun.xpSpent).toBe(costPerRound);
    });

    it('validacion de rounds en POST /api/case-battle devuelve 400', async () => {
      const { POST } = await import('@/app/api/case-battle/route');

      for (const invalidRounds of [0, 6, 2.5, '3']) {
        const req = new Request('http://localhost/api/case-battle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chestId: 'some-chest',
            rounds: invalidRounds,
          }),
        });
        const res = await POST(req);
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toMatch(/cantidad de rondas invalida/);
      }
    });
  });
});
