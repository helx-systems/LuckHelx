import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Sin React Testing Library: los hooks se reemplazan y los efectos se corren a mano. Alcanza
// porque lo que se prueba es la linea de tiempo de sonidos, no el render.
const fx = vi.hoisted(() => ({
  effects: [] as (() => undefined | (() => void))[],
  log: [] as string[],
  clip: true,
  t0: 0,
}));

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (initial: unknown) => [initial, () => undefined],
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
      prepareCaseClips: () => Promise.resolve(),
      playCaseUnlockClip: () => {
        if (!fx.clip) return null;
        note('unlock');
        return () => note('unlock-stop');
      },
      playCaseUnlock: () => note('unlock-synth'),
      playUpgradeWhoosh: () => note('whoosh'),
      scheduleReelTicks: () => {
        note('ticks');
        return () => note('ticks-cancel');
      },
      playReveal: (rarity: string) => note(`reveal:${rarity}`),
      playUpgradeLoss: () => note('loss'),
    },
  };
});

const { default: UpgradeWheel } = await import('@/components/upgrade/UpgradeWheel');
const { useChestReelSequence } = await import('./chest-reel-sequence');

const run = () => fx.effects.map((effect) => effect());

function upgrade(outcome: 'won' | 'lost', reduced = false) {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
  UpgradeWheel({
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
  fx.clip = true;
  fx.t0 = performance.now();
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('upgrade: linea de tiempo', () => {
  it('desbloqueo, 1 s de ventaja, ticks y revelado 120 ms tras frenar', async () => {
    upgrade('won');
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log).toEqual(['0 unlock', '1032 ticks', '5664 reveal:epic', 'end']);
  });

  it('perder suena a derrota, y sin clip el armado va junto a los ticks', async () => {
    fx.clip = false;
    upgrade('lost');
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log).toEqual(['32 whoosh', '32 ticks', '4664 loss', 'end']);
  });

  it('desmontar a mitad de giro cancela ticks y desbloqueo y no revela', async () => {
    const cleanups = upgrade('won');
    await vi.advanceTimersByTimeAsync(2000);
    for (const c of cleanups) c?.();
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log.map((l) => l.split(' ')[1])).toEqual([
      'unlock',
      'ticks',
      'ticks-cancel',
      'unlock-stop',
    ]);
  });

  it('reduced motion: solo el resultado, sin armado ni ticks', async () => {
    upgrade('won', true);
    await vi.advanceTimersByTimeAsync(100);
    expect(fx.log).toEqual(['0 reveal:epic', 'end']);
  });
});

describe('carrete: linea de tiempo del hook', () => {
  const spin = (skip = false) => {
    useChestReelSequence({
      ready: true,
      imageUrls: [],
      spinDurationMs: 3000,
      skip,
      winnerRarity: 'rare',
      getTickTimes: () => [10, 500],
      holdMs: 1000,
      onLanded: () => fx.log.push('landed'),
      onDone: () => fx.log.push('done'),
    });
    return run();
  };

  it('desbloqueo, ticks, revelado, landed y done tras la pausa', async () => {
    spin();
    await vi.advanceTimersByTimeAsync(8000);
    expect(fx.log).toEqual(['0 unlock', '1032 ticks', '4120 reveal:rare', 'landed', 'done']);
  });

  it('saltear revela sin ticks ni pausa', async () => {
    spin(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(fx.log).toEqual(['0 reveal:rare', 'landed', 'done']);
  });
});
