import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reelTickTimes } from './chest-reel';

// AudioContext falso que anota cada nodo: alcanza para contar nodos, volumen y cancelación.
function fakeContext() {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
  });
  const nodes: ReturnType<typeof node>[] = [];
  const node = (kind: string) => ({
    kind,
    gain: param(),
    frequency: param(),
    detune: param(),
    Q: param(),
    pan: param(),
    playbackRate: { ...param(), value: 1 },
    threshold: param(),
    knee: param(),
    ratio: param(),
    attack: param(),
    release: param(),
    type: '',
    buffer: null as null | { duration: number },
    onended: null as null | (() => void),
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  });
  const make = (kind: string) => () => {
    const n = node(kind);
    nodes.push(n);
    return n;
  };
  const ctx = {
    currentTime: 10,
    sampleRate: 8000,
    state: 'running',
    destination: {},
    resume: vi.fn(),
    createGain: make('gain'),
    createOscillator: make('osc'),
    createBufferSource: make('source'),
    createBiquadFilter: make('filter'),
    createStereoPanner: make('panner'),
    createDynamicsCompressor: make('compressor'),
    createConvolver: make('convolver'),
    createBuffer: vi.fn((_channels: number, length: number, rate: number) => {
      const data = new Float32Array(length);
      return { duration: length / rate, getChannelData: () => data };
    }),
  };
  return { ctx, nodes };
}

async function load(storage: Record<string, string> = {}) {
  vi.resetModules();
  const fake = fakeContext();
  vi.stubGlobal('window', {
    AudioContext: function AudioContext() {
      return fake.ctx;
    },
    localStorage: {
      getItem: (k: string) => storage[k] ?? null,
      setItem: (k: string, v: string) => {
        storage[k] = v;
      },
    },
  });
  const { soundFX } = await import('./sound');
  // El primer sonido arma el grafo fijo (master, compresor, reverb).
  soundFX.playSale(1);
  const fixed = fake.nodes.length;
  return { soundFX, ...fake, made: () => fake.nodes.slice(fixed) };
}

const TIMES = reelTickTimes(6500, { targetOffset: 7348, pitchPx: 230, markerStartPx: 587 });
const sourcesOf = (nodes: { kind: string }[]) => nodes.filter((n) => n.kind === 'source');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('volumen', () => {
  it('es perceptual: la ganancia maestra es el cuadrado del ajuste, y se guarda el ajuste', async () => {
    const storage: Record<string, string> = { sound_volume: '0.5' };
    const { soundFX, nodes } = await load(storage);
    const master = nodes[0];
    expect(master.gain.setValueAtTime).toHaveBeenLastCalledWith(0.25, 10);
    soundFX.setVolume(0.8);
    expect(master.gain.setValueAtTime).toHaveBeenLastCalledWith(0.8 * 0.8, 10);
    expect(soundFX.getVolume()).toBe(0.8);
    expect(storage.sound_volume).toBe('0.8');
    soundFX.setVolume(1.5);
    expect(soundFX.getVolume()).toBe(0.8);
  });
});

describe('ticks del carrete', () => {
  it('un tick es un nodo y los buffers se reutilizan entre giros', async () => {
    const { soundFX, ctx, made } = await load();
    const buffersBefore = ctx.createBuffer.mock.calls.length;
    soundFX.scheduleReelTicks(TIMES, 'chest');
    const first = made();
    expect(ctx.createBuffer.mock.calls.length - buffersBefore).toBe(3);
    soundFX.scheduleReelTicks(TIMES, 'chest');
    expect(ctx.createBuffer.mock.calls.length - buffersBefore).toBe(3);
    const spin = first.slice(first.findIndex((n) => n.kind === 'gain'));
    expect(sourcesOf(spin)).toHaveLength(TIMES.length);
    // Bus propio y ganancias compartidas: nada por tick aparte de la fuente.
    expect(spin.length - TIMES.length).toBeLessThanOrEqual(8);
    const starts = sourcesOf(spin).map((n) => (n as (typeof spin)[number]).start.mock.calls[0][0]);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...starts)).toBeCloseTo(10 + TIMES[TIMES.length - 1] / 1000, 3);
  });

  it('cancelar detiene cada fuente agendada y desconecta todo', async () => {
    const { soundFX, made } = await load();
    const cancel = soundFX.scheduleReelTicks(TIMES, 'upgrade');
    const spin = made();
    cancel();
    const playing = spin.filter((n) => n.kind === 'source' || n.kind === 'osc');
    expect(playing.length).toBe(TIMES.length + 1);
    for (const n of playing) {
      expect(n.stop).toHaveBeenLastCalledWith(10.03);
      n.onended?.();
    }
    for (const n of [...playing, ...spin.filter((x) => x.kind === 'gain')])
      expect(n.disconnect).toHaveBeenCalled();
  });

  it('cortar el armado tambien detiene sus fuentes', async () => {
    const { soundFX, made } = await load();
    const stop = soundFX.arm('chest');
    const arm = made();
    stop();
    const playing = arm.filter((n) => n.kind === 'source' || n.kind === 'osc');
    expect(playing.length).toBeGreaterThan(0);
    for (const n of playing) expect(n.stop).toHaveBeenLastCalledWith(10.03);
  });
});

describe('clics', () => {
  it('nunca dos variantes iguales seguidas y los pegados se funden', async () => {
    const { soundFX, ctx, made } = await load();
    const freqs: number[] = [];
    for (let i = 0; i < 30; i++) {
      ctx.currentTime += 1;
      const before = made().length;
      soundFX.ui('select');
      const osc = made()
        .slice(before)
        .find((n) => n.kind === 'osc');
      freqs.push(osc?.frequency.setValueAtTime.mock.calls[0][0]);
    }
    expect(freqs.every((f, i) => i === 0 || f !== freqs[i - 1])).toBe(true);
    const count = made().length;
    ctx.currentTime += 0.01;
    soundFX.ui('select');
    expect(made()).toHaveLength(count);
  });
});

describe('apagado y sin Web Audio', () => {
  it('con el sonido apagado no crea nodos', async () => {
    const { soundFX, made } = await load();
    soundFX.toggleSound();
    const count = made().length;
    soundFX.scheduleReelTicks(TIMES)();
    soundFX.arm('daily')();
    soundFX.ui('nav');
    soundFX.playReveal('legendary');
    soundFX.playBattleEnd('win');
    expect(made()).toHaveLength(count);
  });

  it('en el servidor ningun metodo tira', async () => {
    vi.resetModules();
    const { soundFX } = await import('./sound');
    expect(() => {
      soundFX.scheduleReelTicks(TIMES)();
      soundFX.arm('chest')();
      soundFX.playReveal({ rarity: 'rare', valueUnits: 10, costUnits: 50 });
      soundFX.playUpgradeResult(false, 'epic');
      soundFX.playDailyReveal('epic');
      soundFX.playBattleRound(0);
      soundFX.playBattleRoundEnd('rare', 1);
      soundFX.playBattleGap();
      soundFX.playForgeStep(3);
      soundFX.playForge();
      soundFX.playSale(2000);
      soundFX.playTaskComplete(5000);
      soundFX.playLevelUp();
      soundFX.playRankUp();
      soundFX.playError();
      soundFX.ui('confirm');
    }).not.toThrow();
  });
});
