import { describe, expect, it } from 'vitest';
import { reelTickTimes, spinProgressAt } from './chest-reel';
import {
  DAILY_REWARDS,
  type DailyRewardType,
  drawDailyReward,
  labelUprightDeg,
  PEG_PITCH_DEG,
  SPIN_DURATION_MS,
  sectorOf,
  wheelTargetAngle,
} from './daily-spin-wheel';

// Valores literales a propósito: la economía no se mueve sin que este test lo note.
const EXPECTED: Record<DailyRewardType, { prob: number; units: number; range: [number, number] }> =
  {
    xp_small: { prob: 50, units: 150, range: [0, 180] },
    xp_medium: { prob: 30, units: 350, range: [180, 288] },
    free_key: { prob: 15, units: 249, range: [288, 342] },
    jackpot: { prob: 5, units: 1500, range: [342, 360] },
  };
const TYPES = Object.keys(EXPECTED) as DailyRewardType[];

// Medida independiente de lo que usa el código: ángulo de la rueda bajo el puntero.
const underPointer = (rotationDeg: number) => ((-rotationDeg % 360) + 360) % 360;

describe('tabla de la ruleta diaria', () => {
  it('probabilidades y montos fijos, sumando 100', () => {
    expect(DAILY_REWARDS.reduce((s, r) => s + r.probability, 0)).toBe(100);
    for (const r of DAILY_REWARDS) {
      expect(r.probability).toBe(EXPECTED[r.type].prob);
      expect(r.xpUnits).toBe(EXPECTED[r.type].units);
    }
  });

  it('la rareza sale de la probabilidad', () => {
    expect(DAILY_REWARDS.map((r) => r.rarity)).toEqual(['common', 'rare', 'epic', 'legendary']);
  });

  it('el sorteo del servidor respeta los umbrales 5/20/50', () => {
    const cases: [number, DailyRewardType][] = [
      [0, 'jackpot'],
      [0.0499, 'jackpot'],
      [0.05, 'free_key'],
      [0.1999, 'free_key'],
      [0.2, 'xp_medium'],
      [0.4999, 'xp_medium'],
      [0.5, 'xp_small'],
      [0.9999, 'xp_small'],
    ];
    for (const [roll, type] of cases) expect(drawDailyReward(roll).type).toBe(type);
  });

  it('la frecuencia del sorteo coincide con la tabla', () => {
    const counts: Record<string, number> = {};
    const N = 10000;
    for (let i = 0; i < N; i++) {
      const t = drawDailyReward((i + 0.5) / N).type;
      counts[t] = (counts[t] ?? 0) + 1;
    }
    for (const t of TYPES) expect(counts[t]).toBe((N * EXPECTED[t].prob) / 100);
  });
});

describe('wheelTargetAngle', () => {
  it('deja el puntero dentro del sector, a 3 grados o más de los bordes', () => {
    for (const type of TYPES) {
      const [lo, hi] = EXPECTED[type].range;
      for (const currentDeg of [0, 37.5, 1800, 2000.25]) {
        for (const rand of [0, 0.5, 0.9999]) {
          const target = wheelTargetAngle(type, currentDeg, rand);
          const a = underPointer(target);
          expect(a, `${type} cur=${currentDeg} rand=${rand}`).toBeGreaterThanOrEqual(lo + 3 - 1e-9);
          expect(a, `${type} cur=${currentDeg} rand=${rand}`).toBeLessThanOrEqual(hi - 3 + 1e-9);
          expect(target).toBeGreaterThan(currentDeg + 4 * 360);
        }
      }
    }
  });

  it('cada tick cae sobre una clavija de 18 grados y la última clavija suena', () => {
    for (const type of TYPES) {
      const start = 37.5;
      const target = wheelTargetAngle(type, start, 0.3);
      const offset = target - start;
      const ticks = reelTickTimes(SPIN_DURATION_MS, {
        pitchPx: PEG_PITCH_DEG,
        markerStartPx: start,
        targetOffset: offset,
      });
      expect(ticks.length).toBeGreaterThan(20);
      // Los que caerían a menos de 25 ms del anterior se descartan: al arrancar hay menos ticks que clavijas.
      expect(ticks.length).toBeLessThanOrEqual(Math.floor(target / 18) - Math.floor(start / 18));
      for (let i = 0; i < ticks.length; i++) {
        expect(ticks[i]).toBeGreaterThan(0);
        expect(ticks[i]).toBeLessThanOrEqual(SPIN_DURATION_MS);
        if (i > 0) expect(ticks[i]).toBeGreaterThan(ticks[i - 1]);
        // Rotación de la rueda en ese instante, con la misma curva que el CSS.
        const rotation = start + spinProgressAt(ticks[i] / SPIN_DURATION_MS) * offset;
        expect(rotation / 18, `tick ${i}`).toBeCloseTo(Math.round(rotation / 18), 3);
        // Y el ángulo de la rueda bajo el puntero en ese instante es múltiplo de 18.
        const a = underPointer(rotation);
        expect(Math.min(a % 18, 18 - (a % 18))).toBeLessThan(0.02);
      }
      const lastPeg = Math.floor(target / 18) * 18;
      const lastTickRotation =
        start + spinProgressAt(ticks[ticks.length - 1] / SPIN_DURATION_MS) * offset;
      expect(lastTickRotation).toBeCloseTo(lastPeg, 1);
    }
  });
});

describe('cifras de la ruleta', () => {
  it('quedan derechas en pantalla: (mid + R + giro) mod 360 == 0 para cada sector y cada R', () => {
    for (const type of TYPES) {
      const { start, end } = sectorOf(type);
      const mid = (start + end) / 2;
      for (const wheel of [
        0,
        90,
        1234.5,
        wheelTargetAngle(type, 0, 0.3),
        wheelTargetAngle(type, 720, 0.9),
      ]) {
        const onScreen = (((mid + wheel + labelUprightDeg(mid, wheel)) % 360) + 360) % 360;
        expect(onScreen, `${type} R=${wheel}`).toBeCloseTo(0, 9);
      }
    }
  });
});
