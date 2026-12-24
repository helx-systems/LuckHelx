import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { initSchema } from './db';
import { prizeValueUnits } from './prize-value';
import { setSkinPrice } from './skin-prices';

describe('prizeValueUnits', () => {
  it('usa el precio guardado en unidades y, sin precio, el respaldo', () => {
    const db = new Database(':memory:');
    initSchema(db);
    setSkinPrice(db, 'AK-47 | Prueba', 12.34, null);
    expect(prizeValueUnits(db, 'AK-47 | Prueba', 'rare')).toBe(1234);
    expect(prizeValueUnits(db, 'Sin precio', 'common')).toBeGreaterThan(0);
  });
});
