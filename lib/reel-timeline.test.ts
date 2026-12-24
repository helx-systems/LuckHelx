import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Sin React Testing Library: los hooks se reemplazan y los efectos se corren a mano. Alcanza
// porque lo que se prueba es la linea de tiempo de sonidos, no el render.
const fx = vi.hoisted(() => ({
  effects: [] as (() => undefined | (() => void))[],
  log: [] as string[],
  sets: [] as unknown[],
  enabled: true,
  t0: 0,
}));

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (initial: unknown) => [initial, (value: unknown) => fx.sets.push(value)],
  useEffect: (effect: () => undefined) => fx.effects.push(effect),
  useRef: (current: unknown) => ({ current }),
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
}));
vi.mock('@/components/I18nProvider', () => ({ useI18n: () => ({ lang: 'es' }) }));
vi.mock('./sound', () => {
  const note = (name: string) => fx.log.push(`${Math.round(performance.now() - fx.t0)} ${name}`);
  return {
    soundFX: {
      isEnabled: () => fx.enabled,
      arm: (voice: string) => {
        note(`arm:${voice}`);
        return () => note('arm-stop');
      },
      scheduleReelTicks: (_times: number[], voice: string) => {
        note(`ticks:${voice}`);
        return () => note('ticks-cancel');
      },
      playReveal: (prize: { rarity: string }) => note(`reveal:${prize.rarity}`),
      playUpgradeResult: (won: boolean, rarity: string) =>
        note(`upgrade:${won ? 'won' : 'lost'}:${rarity}`),
    },
  };
});

const { default: UpgradeWheel } = await import('@/components/upgrade/UpgradeWheel');
const { useChestReelSequence } = await import('./chest-reel-sequence');

const run = () => fx.effects.map((effect) => effect());

function upgrade(outcome: 'won' | 'lost', reduced = false) {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
  UpgradeWheel({
    state: 'spin',
    light: '#fff',
    calculation: null,
    isSpinning: true,
    targetRollAngle: 90,
    outcome,
    targetRarity: 'epic',
    onSpinEnd: () => fx.log.push('end'),
  });
  return run();
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'performance'],
  });
  // Frames fijos de 16 ms: el rAF falso de vitest depende del reloj absoluto.
  vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) =>
    setTimeout(() => cb(performance.now()), 16)
  );
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  fx.effects.length = 0;
  fx.log.length = 0;
  fx.enabled = true;
  fx.t0 = performance.now();
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('upgrade: linea de tiempo', () => {
  it('armado, ventaja de 400 ms, ticks y resultado 120 ms tras frenar', async () => {
    upgrade('won');
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log).toEqual(['0 arm:upgrade', '432 ticks:upgrade', '5052 upgrade:won:epic', 'end']);
  });

  it('perder llega en el mismo instante que ganar', async () => {
    upgrade('lost');
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log[2]).toBe('5052 upgrade:lost:epic');
  });

  it('con el sonido apagado no hay ventaja que esperar', async () => {
    fx.enabled = false;
    upgrade('won');
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log[1]).toBe('32 ticks:upgrade');
  });

  it('desmontar a mitad de giro cancela ticks y armado y no revela', async () => {
    const cleanups = upgrade('won');
    await vi.advanceTimersByTimeAsync(2000);
    for (const c of cleanups) c?.();
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log.map((l) => l.split(' ')[1])).toEqual([
      'arm:upgrade',
      'ticks:upgrade',
      'ticks-cancel',
      'arm-stop',
    ]);
  });

  it('reduced motion: solo el resultado, sin armado ni ticks', async () => {
    upgrade('won', true);
    await vi.advanceTimersByTimeAsync(100);
    expect(fx.log).toEqual(['0 upgrade:won:epic', 'end']);
  });
});

describe('carrete: linea de tiempo del hook', () => {
  const spin = (extra: Partial<Parameters<typeof useChestReelSequence>[0]> = {}) => {
    useChestReelSequence({
      ready: true,
      imageUrls: [],
      spinDurationMs: 3000,
      winnerRarity: 'rare',
      getTickTimes: () => [10, 500],
      holdMs: 1000,
      onLanded: () => fx.log.push('landed'),
      onDone: () => fx.log.push('done'),
      ...extra,
    });
    return run();
  };

  it('armado, ticks, revelado 120 ms tras frenar, landed y done tras la pausa', async () => {
    spin();
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log).toEqual([
      '0 arm:chest',
      '532 ticks:chest',
      '3652 reveal:rare',
      'landed',
      'done',
    ]);
  });

  it('onReveal reemplaza el revelado por rareza', async () => {
    spin({ onReveal: () => fx.log.push('propio'), voice: 'daily' });
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log).toEqual(['0 arm:daily', '532 ticks:daily', 'propio', 'landed', 'done']);
  });

  it('saltear revela sin ticks ni pausa', async () => {
    spin({ skip: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(fx.log).toEqual(['0 reveal:rare', 'landed', 'done']);
  });

  it('una secuencia nueva arranca sin heredar spinning ni landed', () => {
    fx.sets.length = 0;
    spin();
    expect(fx.sets).toEqual([true, false, false]);
  });
});
