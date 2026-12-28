import { describe, expect, it } from 'vitest';
import { battleEnd, revealLevel, valueTier } from './sound-value';

describe('valueTier', () => {
  it('corta en 0,10 / 1 / 10 / 100 XP', () => {
    expect([0, 9, 10, 99, 100, 999, 1000, 9999, 10000].map(valueTier)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3, 4,
    ]);
  });
});

describe('revealLevel', () => {
  it('un premio que vale menos de lo que costo no se celebra, por raro que sea', () => {
    expect(revealLevel({ rarity: 'legendary', valueUnits: 199, costUnits: 200 })).toBe('quiet');
    expect(revealLevel({ rarity: 'common', valueUnits: 200, costUnits: 200 })).toBe('rare');
  });

  it('el valor sube el nivel sobre la rareza y la rareza es el piso', () => {
    expect(revealLevel({ rarity: 'common', valueUnits: 1500, costUnits: 100 })).toBe('epic');
    expect(revealLevel({ rarity: 'legendary', valueUnits: 500, costUnits: 100 })).toBe('legendary');
    expect(revealLevel({ rarity: 'common', valueUnits: 12000 })).toBe('legendary');
    expect(revealLevel({ rarity: 'common', valueUnits: 5 })).toBe('common');
  });

  it('sin valor conocido manda la rareza', () => {
    expect(revealLevel({ rarity: 'epic', costUnits: 500 })).toBe('epic');
  });
});

describe('battleEnd', () => {
  const base = { playerTotalUsd: 1.5, botTotalUsd: 0.5, xpSpent: 200 };
  it('solo celebra si los dos lotes cubren la entrada', () => {
    expect(battleEnd({ ...base, winner: 'player' })).toBe('win');
    expect(battleEnd({ ...base, winner: 'player', xpSpent: 201 })).toBe('quietWin');
    expect(battleEnd({ ...base, winner: 'bot' })).toBe('loss');
    expect(battleEnd({ ...base, winner: 'tie' })).toBe('tie');
  });
});
