import { describe, expect, it } from 'vitest';
import {
  clampXpUnits,
  DIFFICULTIES,
  DIFFICULTY_XP_UNITS,
  formatXp,
  levelFromUnits,
  MAX_XP_UNITS,
  MIN_XP_UNITS,
  normalizeDescription,
  parseChosenXp,
  parseXpInput,
  toXpUnits,
  XP_SCALE,
} from './xp';

describe('clampXpUnits', () => {
  it("converts the model's whole XP into units", () => {
    expect(clampXpUnits(42)).toBe(4200);
  });

  it('clamps above the maximum', () => {
    expect(clampXpUnits(999999)).toBe(MAX_XP_UNITS);
  });

  it('clamps below the minimum', () => {
    expect(clampXpUnits(-5)).toBe(MIN_XP_UNITS);
  });

  it('falls back to the minimum on a non-finite value', () => {
    expect(clampXpUnits(NaN)).toBe(MIN_XP_UNITS);
  });

  it('keeps the 5..100 XP range the prompt asks the model for', () => {
    expect(MIN_XP_UNITS).toBe(5 * XP_SCALE);
    expect(MAX_XP_UNITS).toBe(100 * XP_SCALE);
  });
});

describe('formatXp', () => {
  it('drops the decimals when the amount is whole XP', () => {
    expect(formatXp(1200)).toBe('12');
    expect(formatXp(0)).toBe('0');
    expect(formatXp(1200, 'es')).toBe('12');
  });

  it('defaults to English', () => {
    expect(formatXp(39)).toBe('0.39');
  });

  // Lo que motivó toda la escala: la caja más barata del catálogo.
  it('shows the cents of a sub-XP amount', () => {
    expect(formatXp(30, 'en')).toBe('0.30');
    expect(formatXp(39, 'en')).toBe('0.39');
    expect(formatXp(5, 'en')).toBe('0.05');
    expect(formatXp(30, 'es')).toBe('0,30');
    expect(formatXp(39, 'es')).toBe('0,39');
    expect(formatXp(5, 'es')).toBe('0,05');
  });

  it('groups thousands and keeps the sign, per language', () => {
    expect(formatXp(1693700, 'en')).toBe('16,937');
    expect(formatXp(-250, 'en')).toBe('-2.50');
    expect(formatXp(123456789, 'en')).toBe('1,234,567.89');
    expect(formatXp(1693700, 'es')).toBe('16.937');
    expect(formatXp(-250, 'es')).toBe('-2,50');
    expect(formatXp(123456789, 'es')).toBe('1.234.567,89');
  });
});

describe('parseXpInput', () => {
  it('es accepts a comma or a dot as the decimal separator', () => {
    expect(parseXpInput('12,5', 'es')).toBe(1250);
    expect(parseXpInput('12.5', 'es')).toBe(1250);
  });

  it('en reads the dot as decimal and drops commas as thousands separators', () => {
    expect(parseXpInput('12.5', 'en')).toBe(1250);
    expect(parseXpInput('1,234.5', 'en')).toBe(123450);
    expect(parseXpInput('1,000', 'en')).toBe(100000);
    // Coma decimal por costumbre: se rechaza, no se lee cien veces mas cara.
    expect(parseXpInput('0,39', 'en')).toBeNull();
    expect(parseXpInput('1,5', 'en')).toBeNull();
    expect(parseXpInput('12,50', 'en')).toBeNull();
  });

  it('reads a whole number as whole XP', () => {
    expect(parseXpInput('8')).toBe(800);
  });

  // `Number('')` es 0 y `Number('abc')` es NaN: los dos pasaban como monto valido si esto
  // devolviera un numero en vez de null.
  it('rejects anything that is not a number', () => {
    for (const lang of ['en', 'es'] as const) {
      expect(parseXpInput('', lang)).toBeNull();
      expect(parseXpInput('   ', lang)).toBeNull();
      expect(parseXpInput('abc', lang)).toBeNull();
      expect(parseXpInput('-5', lang)).toBeNull();
    }
    expect(parseXpInput('1,2,3', 'es')).toBeNull();
  });

  it('round-trips through formatXp in both languages', () => {
    for (const lang of ['en', 'es'] as const) {
      for (const units of [39, 1200, 250, 10000]) {
        expect(parseXpInput(formatXp(units, lang), lang)).toBe(units);
      }
    }
    // En es el punto de miles se lee como decimal (comportamiento heredado): solo en es.
    expect(parseXpInput(formatXp(1693700, 'en'), 'en')).toBe(1693700);
  });
});

describe('toXpUnits', () => {
  it('always lands on an integer, so no cent survives as a float', () => {
    expect(Number.isInteger(toXpUnits(0.1 + 0.2))).toBe(true);
    expect(toXpUnits(0.1 + 0.2)).toBe(30);
  });
});

describe('normalizeDescription', () => {
  it('collapses whitespace and lowercases', () => {
    expect(normalizeDescription('  Lavar   EL Auto ')).toBe('lavar el auto');
  });
});

describe('levelFromUnits', () => {
  it.each([
    [0, 1],
    [9999, 1],
    [10000, 2],
    [75829, 8],
  ])('%i unidades -> nivel %i', (units, level) => {
    expect(levelFromUnits(units)).toBe(level);
  });
});

describe('parseChosenXp', () => {
  it('returns null when nothing was chosen', () => {
    expect(parseChosenXp(undefined, undefined)).toBeNull();
  });

  it('maps every difficulty to its XP in units', () => {
    expect(DIFFICULTIES.map((d) => DIFFICULTY_XP_UNITS[d])).toEqual([500, 1000, 2500, 5000, 10000]);
    expect(parseChosenXp('hard', undefined)).toEqual({ units: 5000, reasoning: 'difficulty:hard' });
  });

  it('rejects an unknown difficulty', () => {
    expect(parseChosenXp('legendary', undefined)).toHaveProperty('error');
  });

  it('accepts manual units inside the clamp and prefers them over difficulty', () => {
    expect(parseChosenXp('epic', 1234)).toEqual({ units: 1234, reasoning: 'manual' });
    expect(parseChosenXp(undefined, MIN_XP_UNITS)).toEqual({
      units: MIN_XP_UNITS,
      reasoning: 'manual',
    });
    expect(parseChosenXp(undefined, MAX_XP_UNITS)).toEqual({
      units: MAX_XP_UNITS,
      reasoning: 'manual',
    });
  });

  it('rejects manual units above the cap, below the floor, fractional or as a string', () => {
    for (const bad of [MAX_XP_UNITS + 1, MIN_XP_UNITS - 1, 1000.5, '1000', NaN]) {
      expect(parseChosenXp(undefined, bad)).toHaveProperty('error');
    }
  });
});
