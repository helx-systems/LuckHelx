import { describe, expect, it } from 'vitest';
import { DAILY_REWARDS, sectorOf } from './daily-spin-wheel';
import { barsPath, inSector, RING_BARS } from './wheel-ring';

describe('aro de las ruletas', () => {
  it('reparte las marcas segun la probabilidad de cada premio', () => {
    for (const { type, probability } of DAILY_REWARDS) {
      const { start, end } = sectorOf(type);
      const bars = RING_BARS.filter((deg) => inSector(deg, start, end));
      expect(bars.length / RING_BARS.length).toBeCloseTo(probability / 100, 10);
    }
  });

  it('acepta angulos acumulados y sectores que cruzan las 12', () => {
    expect(inSector(1805, 0, 10)).toBe(true);
    expect(inSector(1815, 0, 10)).toBe(false);
    expect(inSector(5, 350, 370)).toBe(true);
    expect(inSector(345, 350, 370)).toBe(false);
  });

  it('dibuja una marca por cada grado de sector', () => {
    expect(barsPath().match(/M/g)).toHaveLength(RING_BARS.length);
    expect(barsPath(0, 18).match(/M/g)).toHaveLength(6);
  });

  it('el borde inicial gana y el final no', () => {
    expect(inSector(90, 90, 180)).toBe(true);
    expect(inSector(180, 90, 180)).toBe(false);
  });
});
