import { describe, expect, it } from 'vitest';
import { MAX_VOICES, planTicks, renderTick, TICK_VARIANTS, VOICES } from './sound-voices';

const DUR = [0.03, 0.03, 0.03];
// Generador fijo para que el plan sea reproducible.
const seq = () => {
  let i = 0;
  return () => {
    i = (i * 31 + 7) % 101;
    return i / 101;
  };
};
// Desacelera: huecos de 40 a 400 ms.
const TIMES = [0, 40, 80, 130, 200, 300, 450, 700, 1100];

describe('planTicks', () => {
  it('el pitch cae al frenar, segun el hueco y no el indice', () => {
    const rates = planTicks(TIMES, VOICES.chest, DUR, seq()).map((e) => e.rate);
    expect(rates[1]).toBeGreaterThan(rates[5] + 0.04);
    expect(rates[5]).toBeGreaterThan(rates[8]);
    // Mismo hueco, mismo pitch (salvo el 2% de variacion) al principio y al final.
    const even = planTicks([0, 100, 200, 300, 400, 500], VOICES.chest, DUR, seq()).map(
      (e) => e.rate
    );
    expect(Math.abs(even[0] - even[5])).toBeLessThan(0.05);
  });

  it('nunca repite la variante dos veces seguidas', () => {
    const v = planTicks(TIMES, VOICES.chest, DUR, Math.random).map((e) => e.variant);
    expect(v.every((x, i) => i === 0 || x !== v[i - 1])).toBe(true);
  });

  it('solo los ultimos cuatro van con reverb', () => {
    const tail = planTicks(TIMES, VOICES.chest, DUR, seq()).map((e) => e.tail);
    expect(tail).toEqual([false, false, false, false, false, true, true, true, true]);
  });

  it('nunca supera el techo de voces simultaneas', () => {
    const dense = Array.from({ length: 80 }, (_, i) => i * 25);
    const long = [0.5, 0.5, 0.5];
    const events = planTicks(dense, VOICES.multi, long, seq());
    const worst = Math.max(
      ...events.map(
        (e) => events.filter((o) => o.at <= e.at && o.at + long[o.variant] / o.rate > e.at).length
      )
    );
    expect(worst).toBe(MAX_VOICES);
  });

  it('la lengueta de la diaria rebota solo con huecos largos', () => {
    const events = planTicks(TIMES, VOICES.daily, DUR, seq());
    // Huecos de mas de 140 ms: 150, 250 y 400.
    expect(events).toHaveLength(TIMES.length + 3);
  });

  it('el 5x suma cuatro carretes atras y la batalla dos lados', () => {
    expect(planTicks([0, 300], VOICES.multi, DUR, seq())).toHaveLength(10);
    const lanes = planTicks([100, 400], VOICES.battle, DUR, seq()).map((e) => e.lane);
    expect(lanes).toEqual([0, 1, 0, 1]);
  });

  it('sin ticks no hay plan', () => {
    expect(planTicks([], VOICES.upgrade, DUR)).toEqual([]);
  });
});

describe('renderTick', () => {
  it('cada voz y variante da un buffer corto, audible y sin saturar', () => {
    for (const voice of Object.values(VOICES)) {
      for (let v = 0; v < TICK_VARIANTS; v++) {
        const data = renderTick(voice, v, 44100);
        const peak = data.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
        expect(data.length).toBeLessThan(44100 * 0.08);
        expect(peak).toBeGreaterThan(0.05);
        expect(peak).toBeLessThan(1);
      }
    }
  });
});
