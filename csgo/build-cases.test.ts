import { afterEach, describe, expect, it, vi } from 'vitest';
import { crateXpCost, fillFromSkinport, resolvePrice } from './build-cases.js';

type Cache = Record<string, { usd: number | null; fetchedAt: string; source?: string }>;

const old = '2000-01-01T00:00:00.000Z';
const now = '2026-01-01T00:00:00.000Z';
const crates = ['steam', 'empty', 'absent', 'previous', 'unlisted'].map((name) => ({
  name,
  market_hash_name: name,
}));
const market = new Map<
  string,
  { median_price: number | null; suggested_price: number; quantity: number }
>([
  ['steam', { median_price: 99, suggested_price: 99, quantity: 9 }],
  ['empty', { median_price: 5, suggested_price: 4, quantity: 3 }],
  ['absent', { median_price: 137, suggested_price: 7, quantity: 2 }],
  ['previous', { median_price: null, suggested_price: 8, quantity: 0 }],
]);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('precios de caja', () => {
  it('Skinport rellena solo lo que Steam no cotizo y marca la fuente', () => {
    const cache: Cache = {
      steam: { usd: 2, fetchedAt: old },
      empty: { usd: null, fetchedAt: old },
      previous: { usd: 1, fetchedAt: old, source: 'skinport' },
    };
    expect(fillFromSkinport(cache, crates, market, now)).toBe(3);
    expect(cache).toEqual({
      steam: { usd: 2, fetchedAt: old },
      empty: { usd: 5, fetchedAt: now, source: 'skinport' },
      absent: { usd: 7, fetchedAt: now, source: 'skinport' },
      previous: { usd: 8, fetchedAt: now, source: 'skinport' },
    });
  });

  it('un Steam sin precio no borra la cotizacion guardada', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ success: false }) }));
    const cache: Cache = { x: { usd: 3, fetchedAt: old, source: 'skinport' } };
    const price = resolvePrice({ market_hash_name: 'x' }, cache);
    await vi.runAllTimersAsync();
    expect(await price).toBe(3);
    expect(cache.x).toEqual({ usd: 3, fetchedAt: old, source: 'skinport' });
  });

  it('offline no consulta Steam', async () => {
    vi.stubGlobal('fetch', () => {
      throw new Error('no debia llamar');
    });
    const cache: Cache = { x: { usd: 3, fetchedAt: old } };
    expect(await resolvePrice({ market_hash_name: 'x' }, cache, true)).toBe(3);
    expect(await resolvePrice({ market_hash_name: 'y' }, cache, true)).toBeNull();
  });

  it('sin cotizacion conserva el costo anterior', () => {
    expect(crateXpCost(null, 350)).toBe(350);
    expect(crateXpCost(null, undefined)).toBe(150);
    expect(crateXpCost(2, 350)).toBe(200);
  });
});
