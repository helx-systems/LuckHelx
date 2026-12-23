import { describe, expect, it } from 'vitest';
import { formatItemPrice, usdToUnits } from './inventory-price';

describe('inventory-price', () => {
  it('convierte USD a unidades redondeando el flotante', () => {
    expect(usdToUnits(0.29)).toBe(29); // 0.29 * 100 = 28.999999999999996
    expect(usdToUnits(120)).toBe(12000);
  });

  it('un precio de mercado va sin tilde', () => {
    expect(formatItemPrice(2.5, false)).toBe('2.50 XP');
    expect(formatItemPrice(2.5, false, 'es')).toBe('2,50 XP');
  });

  it('un precio de fallback lleva ~', () => {
    expect(formatItemPrice(0.5, true)).toBe('~0.50 XP');
    expect(formatItemPrice(0.5, true, 'es')).toBe('~0,50 XP');
  });

  it('no formatea USD como si fueran unidades (1 USD = 1 XP, no 0,01)', () => {
    expect(formatItemPrice(1, false)).toBe('1 XP');
  });
});
