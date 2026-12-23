import { describe, expect, it } from 'vitest';
import { exportBackup, isValidBackup, restoreBackup } from './backup';
import { executeCaseBattle } from './case-battle';
import { createTestDb, initSchema } from './db';
import {
  addChestContents,
  insertReward,
  listChestContents,
  listInventory,
  listRewards,
  redeemIfSufficient,
} from './rewards-store';
import { getDeepseekKey, getXpBalance, incrementXpBalance, setDeepseekKey } from './settings-store';
import { setSkinPrice } from './skin-prices';
import { insertTask } from './tasks-store';
import { executeUpgrade, rotateProvablyFairSeed } from './upgrade';

describe('backup', () => {
  it('restaurar conserva la clave de API que ya tiene la base', () => {
    const db = createTestDb();
    setDeepseekKey(db, 'sk-actual');
    const backup = exportBackup(db);
    restoreBackup(db, backup);
    expect(getDeepseekKey(db)).toBe('sk-actual');

    const conClaveVieja = { ...backup, meta: [{ key: 'deepseek_api_key', value: 'sk-vieja' }] };
    restoreBackup(db, conClaveVieja);
    expect(getDeepseekKey(db)).toBe('sk-actual');
  });

  it('un respaldo viejo que trae la clave la restaura en una base sin clave', () => {
    const db = createTestDb();
    const backup = exportBackup(db);
    restoreBackup(db, { ...backup, meta: [{ key: 'deepseek_api_key', value: 'sk-vieja' }] });
    expect(getDeepseekKey(db)).toBe('sk-vieja');
  });

  it('exports every table', () => {
    const db = createTestDb();
    incrementXpBalance(db, 42);
    setDeepseekKey(db, 'sk-test');
    insertTask(db, {
      title: 'a',
      description: '',
      descriptionNormalized: 'a',
      xpValue: 10,
      xpReasoning: 'r',
    });
    insertReward(db, { type: 'shop', name: 'coffee', xpCost: 10, rarity: null });

    const backup = exportBackup(db);

    expect(backup.version).toBe(3);
    expect(backup.tasks).toHaveLength(1);
    expect(backup.rewards).toHaveLength(1);
    expect(backup.meta.find((m) => m.key === 'xp_balance')?.value).toBe('42');
    // La clave es un secreto: no sale en el respaldo.
    expect(JSON.stringify(backup)).not.toContain('sk-test');
  });

  it('round-trips through export -> restore into a fresh db', () => {
    const source = createTestDb();
    incrementXpBalance(source, 75);
    setDeepseekKey(source, 'sk-round-trip');
    insertTask(source, {
      title: 'lavar platos',
      description: '',
      descriptionNormalized: 'lavar platos',
      xpValue: 15,
      xpReasoning: 'r',
    });
    insertReward(source, { type: 'shop', name: 'coffee', xpCost: 10, rarity: null });

    const backup = exportBackup(source);

    const target = createTestDb();
    restoreBackup(target, backup);

    expect(getXpBalance(target)).toBe(75);
    expect(getDeepseekKey(target)).toBeNull();
    expect(listRewards(target).map((r) => r.name)).toEqual(['coffee']);
  });

  it('round-trips a chest and its chest_contents links', () => {
    const source = createTestDb();
    const chest = insertReward(source, { type: 'chest', name: 'caja', xpCost: 20, rarity: null });
    const item = insertReward(source, {
      type: 'chest_item',
      name: 'cuchillo',
      xpCost: 5,
      rarity: 'legendary',
      image: 'https://example.test/knife.png',
      rarityColor: '#ffd700',
    });
    addChestContents(source, chest.id, item.id);

    const backup = exportBackup(source);

    const target = createTestDb();
    restoreBackup(target, backup);

    expect(listChestContents(target)).toEqual([{ chestId: chest.id, chestItemId: item.id }]);
    const restoredItem = listRewards(target).find((r) => r.id === item.id);
    expect(restoredItem?.image).toBe('https://example.test/knife.png');
    expect(restoredItem?.rarity_color).toBe('#ffd700');
  });

  it('restore replaces existing data rather than appending to it', () => {
    const db = createTestDb();
    insertReward(db, { type: 'shop', name: 'old-reward', xpCost: 5, rarity: null });
    const backup = exportBackup(createTestDb()); // an empty db's backup

    restoreBackup(db, backup);

    expect(listRewards(db)).toHaveLength(0);
  });

  it('ignores unknown keys while restoring imported rows', () => {
    const source = createTestDb();
    insertReward(source, { type: 'shop', name: 'coffee', xpCost: 10, rarity: null });
    const backup = exportBackup(source);
    backup.rewards = [{ ...backup.rewards[0], unexpected: 'value' }];

    expect(() => restoreBackup(createTestDb(), backup)).not.toThrow();
  });

  it('validates a well-formed backup and rejects malformed ones', () => {
    const db = createTestDb();
    const backup = exportBackup(db);

    expect(isValidBackup(backup)).toBe(true);
    expect(isValidBackup(null)).toBe(false);
    expect(isValidBackup({})).toBe(false);
    // Los respaldos viejos se siguen aceptando: lo que no traen queda vacío.
    expect(isValidBackup({ ...backup, version: 1 })).toBe(true);
    expect(isValidBackup({ ...backup, version: 2 })).toBe(true);
    expect(isValidBackup({ ...backup, version: 4 })).toBe(false);
    expect(isValidBackup({ ...backup, tasks: 'not-an-array' })).toBe(false);
  });

  // Un respaldo de antes de la escala trae los montos en XP entero. Restaurarlo tal cual
  // dejaba el saldo cien veces chico; escalarlo y NO marcar la escala hacía que el próximo
  // arranque lo multiplicara otra vez. Las dos mitades tienen que pasar juntas.
  describe('un respaldo en la escala vieja', () => {
    const oldBackup = {
      version: 2 as const,
      exportedAt: '2026-08-01T00:00:00.000Z',
      meta: [
        { key: 'xp_balance', value: '250' },
        { key: 'key_cost_xp', value: '8' },
        { key: 'deepseek_api_key', value: 'sk-x' },
      ],
      tasks: [
        {
          id: 't1',
          title: 'lavar',
          description: '',
          description_normalized: 'lavar',
          xp_value: 40,
          xp_reasoning: 'r',
          status: 'credited',
          created_at: '2026-08-01 00:00:00',
          completed_at: '2026-08-01 00:00:00',
        },
      ],
      rewards: [
        {
          id: 'c1',
          type: 'chest',
          name: 'Caja: A',
          xp_cost: 169,
          rarity: null,
          image: null,
          rarity_color: null,
          created_at: '2026-08-01 00:00:00',
        },
      ],
      chestContents: [],
      redemptions: [
        { id: 'd1', reward_id: 'c1', xp_spent: 169, redeemed_at: '2026-08-01 00:00:00' },
      ],
    };

    it('scales every amount exactly once and marks the new scale', () => {
      const db = createTestDb();
      expect(isValidBackup(oldBackup)).toBe(true);
      restoreBackup(db, oldBackup);

      expect(getXpBalance(db)).toBe(25000);
      expect((db.prepare('SELECT xp_value v FROM tasks').get() as { v: number }).v).toBe(4000);
      expect((db.prepare('SELECT xp_cost c FROM rewards').get() as { c: number }).c).toBe(16900);
      expect((db.prepare('SELECT xp_spent s FROM redemptions').get() as { s: number }).s).toBe(
        16900
      );
      expect(
        (db.prepare("SELECT value FROM meta WHERE key = 'key_cost_xp'").get() as { value: string })
          .value
      ).toBe('800');

      // Sin esta marca, el siguiente initSchema vuelve a multiplicar por cien.
      expect(
        (db.prepare("SELECT value FROM meta WHERE key = 'xp_scale'").get() as { value: string })
          .value
      ).toBe('100');
      initSchema(db);
      expect(getXpBalance(db)).toBe(25000);
    });

    it('leaves a non-XP setting untouched', () => {
      const db = createTestDb();
      restoreBackup(db, oldBackup);
      expect(getDeepseekKey(db)).toBe('sk-x');
    });
  });

  // El respaldo se quedó atrás cuando entraron el inventario y la reventa: exportaba los
  // canjes sin el arma que salió, y ni item_sales ni skin_prices. Restaurar ese archivo
  // devolvía la base con el inventario vacío.
  it('carries the won item, the sales and the prices through a round-trip', () => {
    const db = createTestDb();
    const chest = insertReward(db, { type: 'chest', name: 'Caja: A', xpCost: 10, rarity: null });
    const skin = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47 | Redline',
      xpCost: 1,
      rarity: 'epic',
    });
    incrementXpBalance(db, 100);
    redeemIfSufficient(db, chest.id, { id: skin.id, name: skin.name, rarity: 'epic', image: null });
    setSkinPrice(db, 'AK-47 | Redline', 16.07, 'Field-Tested');

    const backup = exportBackup(db);
    expect(backup.redemptions[0].won_item_name).toBe('AK-47 | Redline');
    expect(backup.skinPrices).toHaveLength(1);

    const fresh = createTestDb();
    restoreBackup(fresh, backup);

    expect(listInventory(fresh)).toHaveLength(1);
    const restored = fresh.prepare('SELECT * FROM skin_prices').all() as Record<string, unknown>[];
    expect(restored[0].usd).toBe(16.07);
  });

  it('carries float_value in redemptions and redemption_id in item_sales through a round-trip', () => {
    const db = createTestDb();
    const chest = insertReward(db, { type: 'chest', name: 'Caja: Test', xpCost: 10, rarity: null });
    const skin = insertReward(db, {
      type: 'chest_item',
      name: 'M4A4 | The Emperor',
      xpCost: 1,
      rarity: 'legendary',
    });
    incrementXpBalance(db, 100);
    redeemIfSufficient(db, chest.id, {
      id: skin.id,
      name: skin.name,
      rarity: 'legendary',
      image: null,
    });

    const redRow = db
      .prepare('SELECT id FROM redemptions WHERE won_item_id = ?')
      .get(skin.id) as { id: string };

    // Explicitly update redemption float
    db.prepare('UPDATE redemptions SET float_value = 0.123456 WHERE id = ?').run(redRow.id);
    db.prepare(
      `INSERT INTO item_sales (id, item_id, item_name, item_rarity, item_image, unit_usd, xp_credited, redemption_id)
       VALUES ('sale-1', ?, 'M4A4 | The Emperor', 'legendary', null, 25.0, 2500, ?)`
    ).run(skin.id, redRow.id);

    const backup = exportBackup(db);
    expect(backup.redemptions[0].float_value).toBe(0.123456);
    expect(backup.itemSales?.[0]?.redemption_id).toBe(redRow.id);

    const fresh = createTestDb();
    restoreBackup(fresh, backup);

    const restoredRed = fresh
      .prepare('SELECT float_value FROM redemptions WHERE id = ?')
      .get(redRow.id) as { float_value: number };
    expect(restoredRed.float_value).toBe(0.123456);
    const restoredSale = fresh
      .prepare('SELECT redemption_id FROM item_sales WHERE id = ?')
      .get('sale-1') as { redemption_id: string };
    expect(restoredSale.redemption_id).toBe(redRow.id);
  });

  it('preserves quest_claims and daily_spins across export and restore', () => {
    const source = createTestDb();
    source
      .prepare(
        `INSERT INTO quest_claims (id, quest_id, claimed_date, xp_awarded, claimed_at)
       VALUES ('qc-1', 'daily_tasks_2026-08-28', '2026-08-28', 2500, '2026-08-28 10:00:00')`
      )
      .run();

    source
      .prepare(
        `INSERT INTO daily_spins (id, spin_date, reward_type, xp_awarded, spun_at)
       VALUES ('spin-1', '2026-08-28', 'jackpot', 15000, '2026-08-28 09:00:00')`
      )
      .run();

    const backup = exportBackup(source);
    expect(backup.questClaims).toHaveLength(1);
    expect(backup.dailySpins).toHaveLength(1);

    const target = createTestDb();
    restoreBackup(target, backup);

    const restoredQuests = target.prepare('SELECT * FROM quest_claims').all() as any[];
    const restoredSpins = target.prepare('SELECT * FROM daily_spins').all() as any[];

    expect(restoredQuests).toHaveLength(1);
    expect(restoredQuests[0].quest_id).toBe('daily_tasks_2026-08-28');
    expect(restoredSpins).toHaveLength(1);
    expect(restoredSpins[0].reward_type).toBe('jackpot');
  });

  // case_battles y upgrades apuntan a rewards con FK. Sin vaciarlas antes, restaurar sobre
  // una base que ya tuviera una sola batalla fallaba entera al borrar rewards; y sin
  // exportarlas, un respaldo perdia ese historial y las semillas que lo verifican.
  it('round-trips case battles, upgrades, seeds and premier ratings over a db that has them', () => {
    const db = createTestDb();
    incrementXpBalance(db, 100000);
    const chest = insertReward(db, { type: 'chest', name: 'Caja', xpCost: 100, rarity: null });
    const skin = insertReward(db, {
      type: 'chest_item',
      name: 'AK-47 | Slate',
      xpCost: 100,
      rarity: 'rare',
    });
    addChestContents(db, chest.id, skin.id);
    executeCaseBattle(db, { chestId: chest.id, allowTie: true });
    executeUpgrade(db, { targetItemId: skin.id, xpSpentCents: 100 });
    rotateProvablyFairSeed(db);
    db.prepare(
      `INSERT INTO premier_ratings (id, rating, raw_rating, tier, streak_multiplier, recorded_date)
       VALUES ('pr-1', 1200, 1180, 'gray', 1.0, '2026-10-28')`
    ).run();

    const count = (table: string) =>
      (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
    const tables = ['case_battles', 'upgrades', 'provably_fair_seeds', 'premier_ratings'];
    const before = Object.fromEntries(tables.map((t) => [t, count(t)]));
    expect(before).toEqual({
      case_battles: 1,
      upgrades: 1,
      provably_fair_seeds: 2,
      premier_ratings: 1,
    });

    const backup = exportBackup(db);
    expect(isValidBackup(JSON.parse(JSON.stringify(backup)))).toBe(true);
    restoreBackup(db, backup);

    expect(Object.fromEntries(tables.map((t) => [t, count(t)]))).toEqual(before);
    const revealed = db
      .prepare("SELECT COUNT(*) AS c FROM provably_fair_seeds WHERE status = 'revealed'")
      .get() as { c: number };
    expect(revealed.c).toBe(1);
  });

  it('un respaldo sin requires_key deja 1 en cada cofre y uno con 0 lo conserva', () => {
    const source = createTestDb();
    insertReward(source, { type: 'chest', name: 'Case A', xpCost: 50, rarity: null });
    const backup = exportBackup(source);
    const { requires_key: _omit, ...legacyRow } = backup.rewards[0] as Record<string, unknown>;

    const legacy = createTestDb();
    restoreBackup(legacy, { ...backup, rewards: [legacyRow] });
    expect(listRewards(legacy)[0].requires_key).toBe(1);

    const kept = createTestDb();
    restoreBackup(kept, { ...backup, rewards: [{ ...legacyRow, requires_key: 0 }] });
    expect(listRewards(kept)[0].requires_key).toBe(0);
  });

  it('round-trips una batalla de 3 rondas y restaura un respaldo sin rounds_json con NULL', () => {
    const source = createTestDb();
    incrementXpBalance(source, 20000);
    const chest = insertReward(source, { type: 'chest', name: 'caja', xpCost: 200, rarity: null });
    const itemA = insertReward(source, {
      type: 'chest_item',
      name: 'skin-a',
      xpCost: 50,
      rarity: 'common',
    });
    const itemB = insertReward(source, {
      type: 'chest_item',
      name: 'skin-b',
      xpCost: 500,
      rarity: 'rare',
    });
    addChestContents(source, chest.id, itemA.id);
    addChestContents(source, chest.id, itemB.id);

    const battle = executeCaseBattle(source, {
      chestId: chest.id,
      rounds: 3,
    });
    expect(battle.rounds).toHaveLength(3);

    const backup = exportBackup(source);
    expect(backup.caseBattles).toHaveLength(1);
    expect(backup.caseBattles![0].rounds_json).toBeTruthy();

    const target = createTestDb();
    restoreBackup(target, backup);

    const restoredBattles = target.prepare('SELECT * FROM case_battles').all() as Array<{
      id: string;
      rounds_json: string | null;
    }>;
    expect(restoredBattles).toHaveLength(1);
    expect(restoredBattles[0].rounds_json).toBe(backup.caseBattles![0].rounds_json);
    const parsedRounds = JSON.parse(restoredBattles[0].rounds_json as string);
    expect(parsedRounds).toHaveLength(3);

    // Respaldo sin rounds_json restaura con NULL
    const legacyBackup = {
      ...backup,
      caseBattles: [
        {
          ...backup.caseBattles![0],
        },
      ],
    };
    delete (legacyBackup.caseBattles![0] as Record<string, unknown>).rounds_json;

    const targetLegacy = createTestDb();
    restoreBackup(targetLegacy, legacyBackup);

    const restoredLegacy = targetLegacy.prepare('SELECT * FROM case_battles').all() as Array<{
      id: string;
      rounds_json: string | null;
    }>;
    expect(restoredLegacy).toHaveLength(1);
    expect(restoredLegacy[0].rounds_json).toBeNull();
  });
});
