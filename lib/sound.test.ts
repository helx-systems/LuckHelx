import { readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reelTickTimes } from './chest-reel';

// AudioContext falso que anota cada nodo; el nombre del archivo viaja como buffer.
function fakeAudio(missing: string[] = []) {
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
  const make = (kind: string) => ({
    kind,
    gain: param(),
    pan: param(),
    playbackRate: param(),
    threshold: param(),
    knee: param(),
    ratio: param(),
    attack: param(),
    release: param(),
    buffer: null as null | { name: string },
    onended: null as null | (() => void),
    connect: vi.fn((to: unknown) => to),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  });
  const nodes: ReturnType<typeof make>[] = [];
  const node = (kind: string) => {
    const n = make(kind);
    nodes.push(n);
    return n;
  };
  const ctx = {
    currentTime: 10,
    state: 'running',
    destination: {},
    resume: vi.fn(),
    createGain: () => node('gain'),
    createBufferSource: () => node('source'),
    createStereoPanner: () => node('panner'),
    createDynamicsCompressor: () => node('compressor'),
  };
  const fetched: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const name = /\/sfx\/(.+)\.mp3/.exec(url)?.[1] ?? '';
    fetched.push(name);
    return { ok: !missing.includes(name), status: 404, arrayBuffer: async () => name };
  });
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      // 100 ms de silencio de codificador y despues sonido.
      decodeAudioData = async (name: string) => ({
        name,
        duration: 0.3,
        sampleRate: 1000,
        getChannelData: () => Float32Array.from({ length: 300 }, (_, i) => (i < 100 ? 0 : 0.5)),
      });
    }
  );
  return { ctx, nodes, fetched };
}

async function load(storage: Record<string, string> = {}, missing: string[] = []) {
  vi.resetModules();
  const fake = fakeAudio(missing);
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
  const { soundFX, SFX_NAMES } = await import('./sound');
  await soundFX.load();
  const sources = () => fake.nodes.filter((n) => n.kind === 'source');
  return {
    soundFX,
    SFX_NAMES,
    ...fake,
    sources,
    played: () => sources().map((n) => n.buffer?.name),
  };
}

const TIMES = reelTickTimes(6500, { targetOffset: 7348, pitchPx: 230, markerStartPx: 587 });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('archivos', () => {
  it('la lista que se carga es exactamente la que se publica', async () => {
    const { SFX_NAMES } = await load();
    const files = readdirSync('public/sfx').filter((f) => f.endsWith('.mp3'));
    expect([...SFX_NAMES].sort()).toEqual(files.map((f) => f.replace('.mp3', '')).sort());
  });

  it('si uno falla avisa, no suena y el resto sigue', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { soundFX, played } = await load({}, ['error']);
    expect(warn).toHaveBeenCalledTimes(1);
    soundFX.playError();
    soundFX.playForge();
    expect(played()).toEqual(['forge']);
  });

  it('volver a cargar pide solo los que faltaron', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const missing = ['error'];
    const { soundFX, played, fetched } = await load({}, missing);
    fetched.length = 0;
    missing.length = 0;
    await soundFX.load();
    expect(fetched).toEqual(['error']);
    soundFX.playError();
    expect(played()).toEqual(['error']);
  });
});

describe('que suena', () => {
  it('el premio manda: valor, costo y rareza eligen el archivo', async () => {
    const { soundFX, played } = await load();
    soundFX.playReveal({ rarity: 'rare', valueUnits: 10, costUnits: 50 });
    soundFX.playReveal('legendary');
    soundFX.playUpgradeResult(false, 'legendary');
    soundFX.playUpgradeResult(true, 'epic');
    soundFX.playUpgradeResult(true, 'legendary');
    soundFX.playDailyReveal('epic');
    soundFX.playDailyReveal('legendary');
    soundFX.playTaskComplete(999);
    soundFX.playTaskComplete(1000);
    for (const units of [99, 100, 1000]) soundFX.playSale(units);
    expect(played()).toEqual([
      'drop-quiet',
      'drop-legendary',
      'upgrade-lose',
      'upgrade-win',
      'drop-legendary',
      'wheel-win',
      'wheel-jackpot',
      'stamp',
      'stamp-big',
      'coin-1',
      'coin-2',
      'register',
    ]);
  });

  it('los clics alternan tomas y los pegados se funden', async () => {
    const { soundFX, ctx, played } = await load();
    for (let i = 0; i < 4; i++) {
      ctx.currentTime += 1;
      soundFX.ui('select');
      ctx.currentTime += 0.01;
      soundFX.ui('select');
    }
    const names = played();
    expect(names).toHaveLength(4);
    expect(names.every((n, i) => i === 0 || n !== names[i - 1])).toBe(true);
  });
});

describe('volumen', () => {
  it('es perceptual: la ganancia maestra es el cuadrado del ajuste, y se guarda el ajuste', async () => {
    const storage: Record<string, string> = { sound_volume: '0.5' };
    const { soundFX, nodes } = await load(storage);
    soundFX.playForge();
    expect(nodes[0].gain.value).toBe(0.25);
    soundFX.setVolume(0.8);
    expect(nodes[0].gain.setValueAtTime).toHaveBeenLastCalledWith(0.8 * 0.8, 10);
    expect(storage.sound_volume).toBe('0.8');
    soundFX.setVolume(1.5);
    expect(soundFX.getVolume()).toBe(0.8);
  });
});

describe('ticks del carrete', () => {
  it('cada tick arranca a su hora y salta el silencio del mp3', async () => {
    const { soundFX, sources } = await load();
    soundFX.scheduleReelTicks(TIMES, 'chest');
    expect(sources()).toHaveLength(TIMES.length);
    const calls = sources().map((n) => n.start.mock.calls[0]);
    expect(calls[calls.length - 1][0]).toBeCloseTo(10 + TIMES[TIMES.length - 1] / 1000, 3);
    expect(calls.every(([, offset]) => offset === 0.1)).toBe(true);
  });

  it('cancelar detiene cada fuente, y al terminar se desconecta', async () => {
    const { soundFX, nodes, sources } = await load();
    const cancel = soundFX.scheduleReelTicks(TIMES, 'upgrade');
    cancel();
    for (const n of sources()) {
      expect(n.stop).toHaveBeenLastCalledWith(10.03);
      n.onended?.();
    }
    expect(nodes.filter((n) => n.kind === 'gain' && n.disconnect.mock.calls.length)).toHaveLength(
      1
    );
  });

  it('cortar el armado detiene su sonido', async () => {
    const { soundFX, sources } = await load();
    soundFX.arm('daily')();
    expect(sources()[0].stop).toHaveBeenLastCalledWith(10.03);
  });
});

describe('apagado y sin Web Audio', () => {
  it('apagado no descarga ni crea nodos; al prenderlo, descarga', async () => {
    vi.resetModules();
    const fake = fakeAudio();
    vi.stubGlobal('window', {
      AudioContext: function AudioContext() {
        return fake.ctx;
      },
      localStorage: { getItem: () => 'false', setItem: vi.fn() },
    });
    const { soundFX, SFX_NAMES } = await import('./sound');
    await new Promise((resolve) => setTimeout(resolve, 5));
    soundFX.scheduleReelTicks(TIMES)();
    soundFX.arm('daily')();
    soundFX.ui('nav');
    soundFX.playReveal('legendary');
    expect(fake.nodes).toHaveLength(0);
    expect(fake.fetched).toHaveLength(0);
    soundFX.toggleSound();
    await soundFX.load();
    expect(fake.fetched).toHaveLength(SFX_NAMES.length);
  });

  it('en el servidor ningun metodo tira', async () => {
    vi.resetModules();
    const { soundFX } = await import('./sound');
    expect(() => {
      soundFX.scheduleReelTicks(TIMES)();
      soundFX.arm('chest')();
      soundFX.playReveal('epic');
      soundFX.playBattleRound();
      soundFX.playBattleRoundEnd('rare', 1);
      soundFX.playBattleEnd('tie');
      soundFX.playForgeStep(3);
      soundFX.playLevelUp();
      soundFX.playRankUp();
      soundFX.ui('confirm');
    }).not.toThrow();
  });
});
