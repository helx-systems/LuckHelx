import { describe, expect, it } from 'vitest';
import { createTestDb } from './db';
import {
  getDeterministicSkinPrice,
  getSkinPriceOrFallback,
  getSkinPrices,
  getTierFallbackPrice,
  isPriceable,
  isStale,
  parseSteamPrice,
  priceQueryNames,
  resolvePriceWithFallback,
  resolveSkinPrice,
  seedDefaultSkinPrices,
  setSkinPrice,
  TIER_FALLBACK_USD,
  wearOf,
} from './skin-prices';

describe('resolveSkinPrice', () => {
  it('takes the first wear that quotes, and reports which one it was', async () => {
    const r = await resolveSkinPrice('AK-47 | Redline', 5, async (q) =>
      q.endsWith('(Minimal Wear)') ? 42 : null
    );
    expect(r).toMatchObject({ usd: 42, wear: 'Minimal Wear', confirmed: true, requests: 2 });
  });

  it('confirms a real "no quota" once every candidate answered', async () => {
    const r = await resolveSkinPrice('AK-47 | Redline', 9, async () => null);
    expect(r).toMatchObject({ usd: null, confirmed: true, requests: 5 });
  });

  // Lo que motivó todo esto: una caída de Steam se guardaba como "esta skin no cotiza" y
  // la dejaba sin precio los 7 días enteros del stale.
  it('does not confirm anything when the request fails', async () => {
    const r = await resolveSkinPrice('AK-47 | Redline', 5, async () => {
      throw new Error('ECONNRESET');
    });
    expect(r).toMatchObject({ usd: null, confirmed: false, requests: 1 });
  });

  it('does not confirm anything when the budget cuts the candidates short', async () => {
    const r = await resolveSkinPrice('AK-47 | Redline', 2, async () => null);
    expect(r).toMatchObject({ usd: null, confirmed: false, requests: 2 });
  });

  it('spends a single request on a vanilla knife', async () => {
    const r = await resolveSkinPrice('★ Bayonet', 5, async () => 380.01);
    expect(r).toMatchObject({ usd: 380.01, wear: null, confirmed: true, requests: 1 });
  });
});

describe('parseSteamPrice', () => {
  it('reads the money string Steam returns', () => {
    expect(parseSteamPrice('$16.07')).toBe(16.07);
    expect(parseSteamPrice('$1,234.50')).toBe(1234.5);
  });

  it('returns null for anything that is not a price', () => {
    expect(parseSteamPrice(undefined)).toBeNull();
    expect(parseSteamPrice('')).toBeNull();
    expect(parseSteamPrice(16.07)).toBeNull();
  });
});

describe('price lookup shape', () => {
  // Verificado contra Steam el 2026-08-13: las skins de arma solo cotizan con desgaste en
  // el nombre, y los cuchillos vanilla solo cotizan sin el. Es al reves entre si.
  it('appends every wear for a weapon skin', () => {
    const names = priceQueryNames('MP7 | Skulls');
    expect(names[0]).toBe('MP7 | Skulls (Field-Tested)');
    expect(names).toHaveLength(5);
  });

  it('asks for a vanilla knife by its bare name', () => {
    expect(priceQueryNames('★ Bayonet')).toEqual(['★ Bayonet']);
  });

  it('treats both shapes as priceable', () => {
    expect(isPriceable('★ Bayonet')).toBe(true);
    expect(isPriceable('MP7 | Skulls')).toBe(true);
  });

  it('reports the wear that produced the price, or none for a bare name', () => {
    expect(wearOf('MP7 | Skulls (Well-Worn)', 'MP7 | Skulls')).toBe('Well-Worn');
    expect(wearOf('★ Bayonet', '★ Bayonet')).toBeNull();
  });
});

describe('skin price cache', () => {
  it('round-trips a price with the wear it came from', () => {
    const db = createTestDb();
    setSkinPrice(db, 'MP7 | Skulls', 16.07, 'Field-Tested');

    const row = getSkinPrices(db, ['MP7 | Skulls']).get('MP7 | Skulls');
    expect(row?.usd).toBe(16.07);
    expect(row?.wear).toBe('Field-Tested');
  });

  // Sin esto, cada refresco reintentaria los nombres que Steam no cotiza y el techo por
  // llamada se gastaria siempre en los mismos.
  it('remembers that a name has no price at all', () => {
    const db = createTestDb();
    setSkinPrice(db, 'Nada | Inexistente', null, null);

    const row = getSkinPrices(db, ['Nada | Inexistente']).get('Nada | Inexistente');
    expect(row).toBeDefined();
    expect(row?.usd).toBeNull();
    expect(isStale(row)).toBe(false);
  });

  it('treats a never-fetched name as stale', () => {
    expect(isStale(undefined)).toBe(true);
  });

  it('treats a price older than a week as stale', () => {
    const db = createTestDb();
    db.prepare(
      "INSERT INTO skin_prices (name, usd, wear, fetched_at) VALUES ('vieja', 1, 'Field-Tested', datetime('now', '-8 days'))"
    ).run();

    expect(isStale(getSkinPrices(db, ['vieja']).get('vieja'))).toBe(true);
  });

  it('asks for nothing when the inventory is empty', () => {
    expect(getSkinPrices(createTestDb(), []).size).toBe(0);
  });
});

describe('getTierFallbackPrice', () => {
  it('returns default tier amounts according to CS2 rarity categories', () => {
    expect(getTierFallbackPrice('common')).toBe(TIER_FALLBACK_USD.common);
    expect(getTierFallbackPrice('rare')).toBe(TIER_FALLBACK_USD.rare);
    expect(getTierFallbackPrice('epic')).toBe(TIER_FALLBACK_USD.epic);
    expect(getTierFallbackPrice('legendary')).toBe(TIER_FALLBACK_USD.legendary);
  });

  it('assigns special tier fallback to star items (knives and gloves)', () => {
    expect(getTierFallbackPrice('legendary', '★ Karambit | Doppler')).toBe(
      TIER_FALLBACK_USD.special
    );
    expect(getTierFallbackPrice('common', '★ Specialist Gloves | Fade')).toBe(
      TIER_FALLBACK_USD.special
    );
  });

  it('falls back to common tier when rarity is null, undefined, or unrecognized', () => {
    expect(getTierFallbackPrice(null)).toBe(TIER_FALLBACK_USD.common);
    expect(getTierFallbackPrice(undefined)).toBe(TIER_FALLBACK_USD.common);
    expect(getTierFallbackPrice('unknown_tier')).toBe(TIER_FALLBACK_USD.common);
  });
});

describe('resolvePriceWithFallback', () => {
  it('prefers valid cached market price over fallback', () => {
    const cached = {
      name: 'AK-47 | Redline',
      usd: 14.5,
      wear: 'Field-Tested',
      fetched_at: new Date().toISOString(),
    };
    const res = resolvePriceWithFallback(cached, 'rare', 'AK-47 | Redline');
    expect(res.usd).toBe(14.5);
    expect(res.wear).toBe('Field-Tested');
    expect(res.isFallback).toBe(false);
    expect(res.isStale).toBe(false);
  });

  it('applies fallback when cached row has null usd', () => {
    const cached = {
      name: 'P250 | Sand Dune',
      usd: null,
      wear: null,
      fetched_at: new Date().toISOString(),
    };
    const res = resolvePriceWithFallback(cached, 'common', 'P250 | Sand Dune');
    expect(res.usd).toBe(getDeterministicSkinPrice('P250 | Sand Dune', 'common'));
    expect(res.isFallback).toBe(true);
    expect(res.isStale).toBe(true);
  });

  it('applies fallback when cached is undefined', () => {
    const res = resolvePriceWithFallback(undefined, 'epic', 'M4A4 | Asiimov');
    expect(res.usd).toBe(getDeterministicSkinPrice('M4A4 | Asiimov', 'epic'));
    expect(res.isFallback).toBe(true);
    expect(res.isStale).toBe(true);
  });

  // Inventario (lo que dice el boton) y venta (lo que se acredita) resuelven por aca. Si
  // vuelve a haber dos fallbacks, una skin sin cotizacion se vende por otro monto.
  it('uses the same fallback the inventory shows, for every tier and for star items', () => {
    for (const [rarity, name] of [
      ['common', 'Nova | Mandrel'],
      ['legendary', '★ Karambit | Doppler'],
      [null, 'Sticker | Unknown'],
    ] as const) {
      expect(resolvePriceWithFallback(undefined, rarity, name).usd).toBe(
        getDeterministicSkinPrice(name, rarity)
      );
    }
  });

  it('falls back to the flat tier price only when there is no name', () => {
    expect(resolvePriceWithFallback(undefined, 'epic', null).usd).toBe(TIER_FALLBACK_USD.epic);
  });
});

describe('getSkinPriceOrFallback', () => {
  it('retrieves price from db if cached or defaults to tier fallback', () => {
    const db = createTestDb();
    setSkinPrice(db, 'Cached Skin', 9.99, 'Field-Tested');

    const cachedRes = getSkinPriceOrFallback(db, 'Cached Skin', 'rare');
    expect(cachedRes.usd).toBe(9.99);
    expect(cachedRes.isFallback).toBe(false);

    const fallbackRes = getSkinPriceOrFallback(db, 'Uncached Skin', 'legendary');
    expect(fallbackRes.usd).toBe(getDeterministicSkinPrice('Uncached Skin', 'legendary'));
    expect(fallbackRes.isFallback).toBe(true);
  });
});

describe('getDeterministicSkinPrice', () => {
  it('assigns unique, distinct prices to different skins in the same rarity tier (anti-flat-ties)', () => {
    const skinA = getDeterministicSkinPrice('Nova | Mandrel', 'common');
    const skinB = getDeterministicSkinPrice('MP9 | Featherweight', 'common');
    const skinC = getDeterministicSkinPrice('P250 | Sand Dune', 'common');

    expect(skinA).not.toBe(skinB);
    expect(skinB).not.toBe(skinC);
    expect(skinA).toBeGreaterThan(0);
    expect(skinB).toBeGreaterThan(0);
  });

  it('multiplies popular meta weapons (AWP, AK-47) higher than low-demand weapons in the same tier', () => {
    const akPrice = getDeterministicSkinPrice('AK-47 | Slate', 'rare');
    const sawedOffPrice = getDeterministicSkinPrice('Sawed-Off | Devourer', 'rare');

    expect(akPrice).toBeGreaterThan(sawedOffPrice);
  });

  it('assigns prestige valuation to star items (knives and gloves)', () => {
    const karambit = getDeterministicSkinPrice('★ Karambit | Doppler', 'special');
    const gutKnife = getDeterministicSkinPrice('★ Gut Knife | Safari Mesh', 'special');

    expect(karambit).toBeGreaterThan(300); // Premium knife
    expect(gutKnife).toBeGreaterThan(80); // Entry-level knife
    expect(karambit).toBeGreaterThan(gutKnife);
  });

  it('is strictly deterministic: identical inputs yield identical prices', () => {
    const p1 = getDeterministicSkinPrice('M4A4 | Spider Lily', 'rare');
    const p2 = getDeterministicSkinPrice('M4A4 | Spider Lily', 'rare');
    expect(p1).toBe(p2);
  });
});

describe('seedDefaultSkinPrices', () => {
  it('siembra precios de referencia como vencidos, no como cotizacion fresca', () => {
    const db = createTestDb();
    expect(seedDefaultSkinPrices(db)).toBeGreaterThan(0);
    const [name] = (
      db.prepare('SELECT name FROM skin_prices LIMIT 1').all() as { name: string }[]
    ).map((r) => r.name);
    expect(isStale(getSkinPrices(db, [name]).get(name))).toBe(true);
  });
});

it('el precio de respaldo cacheado no se mezcla entre rarezas', () => {
  const common = getDeterministicSkinPrice('Caché | Prueba', 'common');
  expect(getDeterministicSkinPrice('Caché | Prueba', 'epic')).toBeGreaterThan(common);
  expect(getDeterministicSkinPrice('Caché | Prueba', 'common')).toBe(common);
});
