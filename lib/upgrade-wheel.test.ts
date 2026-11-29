import { describe, expect, it } from 'vitest';
import { spinProgressAt } from './chest-reel';
import {
  planUpgradeSpin,
  summarizeUpgradeEntry,
  toRarity,
  UPGRADE_SPIN_MS,
  UPGRADE_TICK_DEG,
} from './upgrade-wheel';

describe('planUpgradeSpin', () => {
  it.each([0, 137.5, 1000])('termina bajo el objetivo desde el ángulo acumulado %s', (start) => {
    const { finalAngle, totalDelta } = planUpgradeSpin(start, 211.3);
    expect(((finalAngle % 360) + 360) % 360).toBeCloseTo(211.3, 6);
    expect(totalDelta).toBeGreaterThanOrEqual(5 * 360);
    expect(totalDelta).toBeLessThan(6 * 360);
  });

  it('cada tick cae sobre una marca de 15 grados, medido con la curva compartida', () => {
    const start = 1000;
    const { totalDelta, tickTimes } = planUpgradeSpin(start, 211.3);
    expect(tickTimes.length).toBeGreaterThan(50);
    for (const t of tickTimes) {
      const angle = start + spinProgressAt(t / UPGRADE_SPIN_MS) * totalDelta;
      const off = angle % UPGRADE_TICK_DEG;
      expect(Math.min(off, UPGRADE_TICK_DEG - off)).toBeLessThan(0.05);
    }
  });

  it('los ticks crecen y no pasan de la duración', () => {
    const { tickTimes } = planUpgradeSpin(0, 90);
    for (let i = 1; i < tickTimes.length; i++)
      expect(tickTimes[i]).toBeGreaterThan(tickTimes[i - 1]);
    expect(tickTimes[tickTimes.length - 1]).toBeLessThanOrEqual(UPGRADE_SPIN_MS);
  });
});

describe('toRarity', () => {
  it('normaliza mayúsculas, null y valores desconocidos', () => {
    expect(toRarity('Legendary')).toBe('legendary');
    expect(toRarity('epic')).toBe('epic');
    expect(toRarity(null)).toBe('common');
    expect(toRarity('mythic')).toBe('common');
  });
});

describe('summarizeUpgradeEntry', () => {
  it('una skin', () => {
    expect(summarizeUpgradeEntry([{ name: 'AK-47 | Redline', qty: 1 }], 0)).toBe('AK-47 | Redline');
  });
  it('varias copias', () => {
    expect(summarizeUpgradeEntry([{ name: 'P250', qty: 3 }], 0)).toBe('P250 x3');
  });
  it('varias skins más XP', () => {
    const parts = [
      { name: 'A', qty: 1 },
      { name: 'B', qty: 2 },
      { name: 'C', qty: 1 },
      { name: 'D', qty: 2 },
    ];
    expect(summarizeUpgradeEntry(parts, 250)).toBe('A, B x2, 3 more skins and 2.50 XP');
    expect(summarizeUpgradeEntry(parts, 250, 'es')).toBe('A, B x2, 3 skins más y 2,50 XP');
  });
  it('solo XP y sin entrada', () => {
    expect(summarizeUpgradeEntry([{ name: 'A', qty: 0 }], 500)).toBe('5 XP');
    expect(summarizeUpgradeEntry([], 0)).toBe('');
  });
});
