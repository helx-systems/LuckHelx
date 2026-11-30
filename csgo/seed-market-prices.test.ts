import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { initSchema } from '../lib/db';
import { buildMarket, pickMarketPrice, seedMarketPrices } from './seed-market-prices.js';

const item = (market_hash_name: string, median_price: number | null, suggested_price = 0) => ({
  market_hash_name,
  median_price,
  suggested_price,
});

describe('pickMarketPrice', () => {
  const market = new Map(
    [
      item('AK-47 | Redline (Minimal Wear)', 30),
      item('AK-47 | Redline (Field-Tested)', 14),
      item('★ Bayonet', 380),
      item('Music Kit | Dren, Gunman Taco Truck', 4),
      item('P250 | Sand Dune (Field-Tested)', null, 0.05),
    ].map((i) => [i.market_hash_name, i])
  );

  it('prefiere Field-Tested y guarda el desgaste', () => {
    expect(pickMarketPrice('AK-47 | Redline', market)).toEqual({ usd: 14, wear: 'Field-Tested' });
  });
  it('cotiza cuchillos vanilla y music kits sin desgaste', () => {
    expect(pickMarketPrice('★ Bayonet', market)).toEqual({ usd: 380, wear: null });
    expect(pickMarketPrice('Music Kit | Dren, Gunman Taco Truck', market)).toEqual({
      usd: 4,
      wear: null,
    });
  });
  it('cotiza stickers, parches y grafitis guardados sin su categoría', () => {
    const cat = new Map(
      [
        item('Sticker | Vox Eminor | Katowice 2014', 120),
        item('Patch | Silver', 2),
        item('Sealed Graffiti | Lambda (Bazooka Pink)', 0.04),
      ].map((i) => [i.market_hash_name, i])
    );
    expect(pickMarketPrice('Vox Eminor | Katowice 2014', cat)).toEqual({ usd: 120, wear: null });
    expect(pickMarketPrice('Silver', cat)).toEqual({ usd: 2, wear: null });
    expect(pickMarketPrice('Lambda (Bazooka Pink)', cat)?.usd).toBe(0.04);
  });
  it('usa el precio sugerido si no hay mediana, y null si no cotiza', () => {
    expect(pickMarketPrice('P250 | Sand Dune', market)?.usd).toBe(0.05);
    expect(pickMarketPrice('M4A4 | Howl', market)).toBeNull();
  });
});

describe('buildMarket', () => {
  it('con hashes repetidos por fase se queda la cotización más baja, en cualquier orden', () => {
    const fases = [
      item('★ Bayonet | Doppler (Factory New)', null),
      item('★ Bayonet | Doppler (Factory New)', 2502.52),
      item('★ Bayonet | Doppler (Factory New)', 359.44),
      item('★ Bayonet | Doppler (Factory New)', 1244.23),
    ];
    for (const list of [fases, [...fases].reverse()]) {
      expect(pickMarketPrice('★ Bayonet | Doppler', buildMarket(list))?.usd).toBe(359.44);
    }
  });
});

describe('seedMarketPrices', () => {
  it('escribe ausentes y obsoletos, sin pisar un precio fresco', () => {
    const db = new Database(':memory:');
    initSchema(db);
    const reward = db.prepare(
      "INSERT INTO rewards (id, name, type, rarity, xp_cost) VALUES (?, ?, 'chest_item', 'common', 1)"
    );
    reward.run('a', 'AK-47 | Redline');
    reward.run('b', '★ Bayonet');
    reward.run('c', 'M4A4 | Howl');
    db.prepare(
      "INSERT INTO rewards (id, name, type, xp_cost) VALUES ('chest', 'Caja', 'chest', 1)"
    ).run();
    for (const id of ['a', 'b', 'c']) {
      db.prepare('INSERT INTO chest_contents (chest_id, chest_item_id) VALUES (?, ?)').run(
        'chest',
        id
      );
    }
    db.prepare(
      "INSERT INTO skin_prices (name, usd, wear, fetched_at) VALUES ('AK-47 | Redline', 99, 'Field-Tested', datetime('now'))"
    ).run();
    db.prepare(
      "INSERT INTO skin_prices (name, usd, wear, fetched_at) VALUES ('★ Bayonet', 1, NULL, datetime('now', '-30 days'))"
    ).run();

    const res = seedMarketPrices(db, [
      item('AK-47 | Redline (Field-Tested)', 14),
      item('★ Bayonet', 380),
    ]);

    expect(res).toEqual({ names: 3, written: 1 });
    const usd = (name: string) =>
      (
        db.prepare('SELECT usd FROM skin_prices WHERE name = ?').get(name) as
          | { usd: number }
          | undefined
      )?.usd;
    expect(usd('AK-47 | Redline')).toBe(99);
    expect(usd('★ Bayonet')).toBe(380);
    expect(usd('M4A4 | Howl')).toBeUndefined();
  });
});
