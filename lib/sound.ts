'use client';

// Sintetizador sobre Web Audio, sin archivos de audio. Una sola familia en Re mayor
// pentatonica: campana FM, golpe de cuerpo, ruido filtrado y una reverb compartida.
// Cada mecanica tiene su voz de tick (lib/sound-voices.ts) y la jerarquia de los premios
// sale de su valor real (lib/sound-value.ts).

import type { Rarity } from './rewards';
import { type Prize, type RevealLevel, revealLevel, valueTier } from './sound-value';
import { planTicks, renderTick, TICK_VARIANTS, VOICES, type VoiceName } from './sound-voices';

export type UiRole = 'nav' | 'select' | 'toggle' | 'confirm';
export type BattleOutcome = 'win' | 'quietWin' | 'loss' | 'tie';

/** Dónde cuelga un sonido: la salida seca y el envío a la reverb compartida. */
interface Bus {
  dry: AudioNode;
  send: AudioNode;
  /** Si está, las fuentes se anotan para poder cortarlas. */
  sources?: AudioScheduledSourceNode[];
}

// Re mayor pentatonica: toda nota con altura sale de aca.
const D4 = 293.66;
const Fs4 = 369.99;
const A4 = 440;
const B4 = 493.88;
const D5 = 587.33;
const E5 = 659.25;
const Fs5 = 739.99;
const A5 = 880;
const B5 = 987.77;
const D6 = 1174.66;
const E6 = 1318.51;
const Fs6 = 1479.98;
const A6 = 1760;
const D7 = 2349.32;
const E7 = 2637.02;
const Fs7 = 2959.96;
const PENTA_UP = [D4, 329.63, Fs4, A4, B4, D5, E5, Fs5, A5, B5];
const RARITY_STEP: Record<Rarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 };
// Cuatro variantes de clic, para que nunca suenen dos iguales seguidas.
const CLICK_VARIANTS = [1, 0.93, 1.08, 0.87];
const CLICK_MIN_GAP_S = 0.04;

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

// Un segundo de ruido blanco, creado una sola vez por contexto. Antes cada tick generaba
// su propio buffer, y el carrete dispara decenas por apertura.
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noiseCache.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, buffer);
  }
  return buffer;
}

// Respuesta de impulso estéreo: ruido con caída exponencial, oscurecido con un pasa-bajos
// de un polo para que la cola no sisee. Canales distintos dan ancho estéreo.
function impulse(ctx: BaseAudioContext, seconds = 1.8, decay = 3.5): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let y = 0;
    for (let i = 0; i < len; i++) {
      const x = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
      y += 0.28 * (x - y);
      data[i] = y;
    }
  }
  return buffer;
}

// Variación aleatoria por reproducción: el mismo sonido repetido idéntico suena a máquina.
const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

function out(ctx: BaseAudioContext, node: AudioNode, bus: Bus, wet: number, pan: number) {
  let n = node;
  if (pan && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    n.connect(panner);
    n = panner;
  }
  n.connect(bus.dry);
  if (wet > 0) {
    const g = ctx.createGain();
    g.gain.value = wet;
    n.connect(g);
    g.connect(bus.send);
  }
}

// Ataque y caída exponenciales; nunca rampa a 0, que exponentialRamp no admite.
function env(param: AudioParam, t: number, peak: number, a: number, d: number) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(peak, t + a);
  param.exponentialRampToValueAtTime(0.0001, t + a + d);
}

interface ToneOptions {
  t: number;
  f: number;
  type?: OscillatorType;
  peak?: number;
  a?: number;
  d?: number;
  detune?: number;
  fEnd?: number;
  lp?: number;
  lpEnd?: number;
  wet?: number;
  pan?: number;
}

function tone(ctx: BaseAudioContext, bus: Bus, o: ToneOptions) {
  const { t, f, type = 'sine', peak = 0.2, a = 0.004, d = 0.3, detune = 0, fEnd, lp, lpEnd } = o;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (fEnd) osc.frequency.exponentialRampToValueAtTime(fEnd, t + a + d);
  osc.detune.value = detune;
  const g = ctx.createGain();
  env(g.gain, t, peak, a, d);
  let n: AudioNode = osc;
  if (lp) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lp, t);
    if (lpEnd) filter.frequency.exponentialRampToValueAtTime(lpEnd, t + a + d);
    osc.connect(filter);
    n = filter;
  }
  n.connect(g);
  out(ctx, g, bus, o.wet ?? 0, o.pan ?? 0);
  bus.sources?.push(osc);
  osc.start(t);
  osc.stop(t + a + d + 0.05);
}

interface NoiseOptions {
  t: number;
  dur: number;
  type?: BiquadFilterType;
  f?: number;
  fEnd?: number;
  Q?: number;
  peak?: number;
  a?: number;
  wet?: number;
  pan?: number;
}

function noise(ctx: BaseAudioContext, bus: Bus, o: NoiseOptions) {
  const { t, dur, type = 'bandpass', f = 3000, fEnd, Q = 1, peak = 0.2, a = 0.0008 } = o;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(f, t);
  if (fEnd) filter.frequency.exponentialRampToValueAtTime(fEnd, t + a + dur);
  filter.Q.value = Q;
  const g = ctx.createGain();
  env(g.gain, t, peak, a, dur);
  src.connect(filter);
  filter.connect(g);
  out(ctx, g, bus, o.wet ?? 0, o.pan ?? 0);
  bus.sources?.push(src);
  // Arranca en un punto al azar del buffer para que dos ruidos seguidos no sean idénticos.
  src.start(t, Math.random() * 0.5);
  src.stop(t + a + dur + 0.05);
}

interface BellOptions {
  t: number;
  f: number;
  peak?: number;
  d?: number;
  ratio?: number;
  index?: number;
  wet?: number;
  pan?: number;
}

// FM de dos operadores: el índice de modulación decae más rápido que la amplitud, así el
// golpe arranca brillante y se vuelve tono puro, como una campana o un vibráfono.
function bell(ctx: BaseAudioContext, bus: Bus, o: BellOptions) {
  const { t, f, peak = 0.12, d = 0.8, ratio = 3.5, index = 1.6 } = o;
  const carrier = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  carrier.frequency.value = f;
  mod.frequency.value = f * ratio;
  modGain.gain.setValueAtTime(f * index, t);
  modGain.gain.exponentialRampToValueAtTime(f * 0.01, t + d * 0.6);
  mod.connect(modGain);
  modGain.connect(carrier.frequency);
  const g = ctx.createGain();
  env(g.gain, t, peak, 0.002, d);
  carrier.connect(g);
  out(ctx, g, bus, o.wet ?? 0.2, o.pan ?? 0);
  bus.sources?.push(carrier, mod);
  carrier.start(t);
  mod.start(t);
  carrier.stop(t + d + 0.05);
  mod.stop(t + d + 0.05);
}

interface PadOptions {
  t: number;
  notes: number[];
  peak?: number;
  d?: number;
  open?: number;
  wet?: number;
}

// Acorde de sierras desafinadas (±7 cents) con filtro que se abre y se cierra: la sierra
// solo suena "retro" cuando sale cruda; filtrada y en pares suena a sinte moderno.
function pad(ctx: BaseAudioContext, bus: Bus, o: PadOptions) {
  const { t, notes, peak = 0.03, d = 1.2, open = 3200, wet = 0.35 } = o;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.7;
  filter.frequency.setValueAtTime(400, t);
  filter.frequency.exponentialRampToValueAtTime(open, t + 0.06);
  filter.frequency.exponentialRampToValueAtTime(900, t + d);
  const g = ctx.createGain();
  env(g.gain, t, 1, 0.02, d);
  filter.connect(g);
  out(ctx, g, bus, wet, 0);
  notes.forEach((f, i) => {
    for (const cents of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.detune.value = cents + (Math.random() - 0.5) * 3;
      const voice = ctx.createGain();
      voice.gain.value = peak;
      osc.connect(voice);
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = cents > 0 ? 0.3 : -0.3;
        voice.connect(panner);
        panner.connect(filter);
      } else voice.connect(filter);
      bus.sources?.push(osc);
      osc.start(t + i * 0.012);
      osc.stop(t + d + 0.1);
    }
  });
}

/** Golpe de moneda: parciales inarmonicos (1, 2.32, 4.25) en vez de una escala. */
function coin(ctx: BaseAudioContext, bus: Bus, t: number, f0: number, level = 1, pan = 0) {
  noise(ctx, bus, { t, dur: 0.01, f: 6000, Q: 1.5, peak: 0.07 * level, pan });
  for (const [r, pk, d] of [
    [1, 0.1, 0.25],
    [2.32, 0.06, 0.18],
    [4.25, 0.035, 0.12],
  ]) {
    const f = f0 * r * vary(0.004);
    tone(ctx, bus, { t, f, peak: pk * level, a: 0.001, d, wet: 0.2, pan });
  }
}

/** Golpe grave descendente. */
function sub(
  ctx: BaseAudioContext,
  bus: Bus,
  t: number,
  f: number,
  fEnd: number,
  peak: number,
  d: number
) {
  tone(ctx, bus, { t, f, fEnd, peak, a: 0.003, d });
}

type Recipe = (ctx: BaseAudioContext, bus: Bus, t: number) => void;

// Armado: anticipacion propia de cada mecanica antes del giro.
const ARM: Record<'chest' | 'upgrade' | 'daily', Recipe> = {
  // Pestillo doble metalico, golpe grave y un soplo que se abre: la caja "respira".
  chest(ctx, bus, t) {
    for (const [dt, nf, f, fEnd, lp, peak] of [
      [0, 3200, 900, 500, 4000, 0.14],
      [0.055, 2400, 700, 380, 3500, 0.12],
    ]) {
      noise(ctx, bus, { t: t + dt, dur: 0.013, f: nf, Q: 2, peak, wet: 0.15 });
      tone(ctx, bus, {
        t: t + dt,
        f,
        fEnd,
        type: 'triangle',
        lp,
        peak: 0.06,
        a: 0.001,
        d: 0.055,
        wet: 0.15,
      });
    }
    sub(ctx, bus, t + 0.055, 95, 48, 0.2, 0.22);
    noise(ctx, bus, {
      t: t + 0.065,
      dur: 0.35,
      type: 'lowpass',
      f: 500,
      fEnd: 3000,
      Q: 0.7,
      peak: 0.04,
      a: 0.12,
      wet: 0.3,
    });
  },
  // "Cargando": tono y soplo que suben.
  upgrade(ctx, bus, t) {
    tone(ctx, bus, { t, f: 110, fEnd: 330, lp: 1200, peak: 0.2, a: 0.25, d: 0.15, wet: 0.2 });
    noise(ctx, bus, { t, dur: 0.12, f: 300, fEnd: 2500, Q: 1.5, peak: 0.12, a: 0.28 });
  },
  // Campanita de feria, sin pestillo.
  daily(ctx, bus, t) {
    bell(ctx, bus, { t, f: D5, ratio: 2, index: 0.6, peak: 0.14, d: 0.4, wet: 0.3 });
    tone(ctx, bus, { t, f: A4 / 2, fEnd: A4, type: 'triangle', peak: 0.12, a: 0.01, d: 0.4 });
  },
};

// Escalera del cofre por nivel: cuanto mas valioso, mas capas y mas cola.
const DROP: Record<RevealLevel, Recipe> = {
  // Perdio plata: un toque seco y bajo, informa sin festejar.
  quiet(ctx, bus, t) {
    noise(ctx, bus, { t, dur: 0.02, type: 'lowpass', f: 700, Q: 0.7, peak: 0.1 });
    bell(ctx, bus, { t, f: D4, ratio: 2, index: 0.3, peak: 0.2, d: 0.25, wet: 0.05 });
  },
  common(ctx, bus, t) {
    noise(ctx, bus, { t, dur: 0.008, f: 2500, Q: 1.2, peak: 0.12 });
    bell(ctx, bus, { t, f: E5, ratio: 2, index: 0.8, peak: 0.34, d: 0.4, wet: 0.12 });
  },
  rare(ctx, bus, t) {
    bell(ctx, bus, { t, f: E5, index: 1.5, peak: 0.23, d: 0.9, wet: 0.3, pan: -0.15 });
    bell(ctx, bus, { t: t + 0.07, f: B5, index: 1.5, peak: 0.21, d: 1, wet: 0.35, pan: 0.15 });
    tone(ctx, bus, { t, f: E5 / 2, peak: 0.1, a: 0.01, d: 0.5, wet: 0.2 });
  },
  epic(ctx, bus, t) {
    sub(ctx, bus, t, 70, 42, 0.5, 0.45);
    noise(ctx, bus, { t, dur: 0.12, type: 'lowpass', f: 900, Q: 0.7, peak: 0.14, wet: 0.2 });
    pad(ctx, bus, { t, notes: [A4, 554.37, E5, Fs5], peak: 0.035, d: 1.1, wet: 0.35 });
    bell(ctx, bus, { t: t + 0.05, f: A5, index: 1.4, peak: 0.12, d: 1.2, wet: 0.4 });
  },
  // Subida, impacto, acorde brillante, arpegio de campanas y chispas.
  legendary(ctx, bus, t) {
    noise(ctx, bus, { t, dur: 0.33, f: 400, fEnd: 4000, Q: 2, peak: 0.085, a: 0.3, wet: 0.3 });
    const hit = t + 0.35;
    sub(ctx, bus, hit, 60, 35, 0.3, 0.7);
    noise(ctx, bus, { t: hit, dur: 0.2, type: 'lowpass', f: 1200, Q: 0.7, peak: 0.1, wet: 0.3 });
    pad(ctx, bus, { t: hit, notes: [D5, Fs5, A5, E6], peak: 0.018, d: 1.8, open: 5000, wet: 0.5 });
    [D6, Fs6, A6, D7].forEach((f, i) => {
      bell(ctx, bus, {
        t: hit + 0.05 + i * 0.07,
        f,
        index: 1.2,
        peak: 0.04,
        d: 1.2,
        wet: 0.5,
        pan: i % 2 ? 0.35 : -0.35,
      });
    });
    sparkle(ctx, bus, hit + 0.1, 14, 1.2);
  },
};

function sparkle(ctx: BaseAudioContext, bus: Bus, t: number, count: number, span: number) {
  for (let i = 0; i < count; i++) {
    noise(ctx, bus, {
      t: t + Math.random() * span,
      dur: 0.02,
      f: 7000 + Math.random() * 3000,
      Q: 4,
      peak: 0.03,
      wet: 0.6,
      pan: (Math.random() - 0.5) * 1.4,
    });
  }
}

class SoundFX {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  // Entrada de la reverb compartida. Termina en el MasterGainNode, así que el volumen
  // maestro también manda sobre la cola.
  private reverbSend: GainNode | null = null;
  private enabled: boolean = true;
  private volume: number = 0.8;
  // Buffers de tick por voz: se sintetizan una vez y se reutilizan en cada giro.
  private tickBuffers = new Map<VoiceName, AudioBuffer[]>();
  private lastClickAt = -1;
  private lastClickVariant = 0;
  constructor() {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      try {
        const stored = window.localStorage.getItem('sound_enabled');
        this.enabled = stored !== 'false';
        const storedVol = window.localStorage.getItem('sound_volume');
        if (storedVol !== null) {
          const v = Number(storedVol);
          if (Number.isFinite(v) && v >= 0 && v <= 1) this.volume = v;
        }
      } catch {}
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  /** El ajuste es perceptual: la ganancia es su cuadrado. */
  public setVolume(vol: number): void {
    if (Number.isFinite(vol) && vol >= 0 && vol <= 1) {
      this.volume = vol;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(vol * vol, this.ctx.currentTime);
      }
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        try {
          window.localStorage.setItem('sound_volume', String(vol));
        } catch {}
      }
    }
  }

  private initCtx() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        this.ctx = ctx;
        this.masterGain = ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.volume ** 2, now);

        // Limitador de seguridad, no "pegada": el compresor anterior (-18 dB, 6:1) aplastaba
        // los transitorios que hacen que un tick suene a tick.
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-10, now);
        compressor.knee.setValueAtTime(6, now);
        compressor.ratio.setValueAtTime(4, now);
        compressor.attack.setValueAtTime(0.002, now);
        compressor.release.setValueAtTime(0.15, now);
        this.masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        // Reverb compartida con respuesta generada por código: se crea una sola vez y cada
        // sonido decide cuánto le manda.
        this.tickBuffers.clear();
        this.reverbSend = ctx.createGain();
        const convolver = ctx.createConvolver();
        convolver.buffer = impulse(ctx);
        const wet = ctx.createGain();
        wet.gain.value = 0.7;
        this.reverbSend.connect(convolver);
        convolver.connect(wet);
        wet.connect(this.masterGain);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.volume ** 2, this.ctx.currentTime);
    }
  }

  /** El contexto y el bus maestro, o null si el sonido está apagado o no hay Web Audio. */
  private bus(): { ctx: AudioContext; bus: Bus } | null {
    if (!this.enabled) return null;
    this.initCtx();
    if (!this.ctx || !this.masterGain || !this.reverbSend) return null;
    return { ctx: this.ctx, bus: { dry: this.masterGain, send: this.reverbSend } };
  }

  public isEnabled() {
    return this.enabled;
  }

  public toggleSound(): boolean {
    this.enabled = !this.enabled;
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      try {
        window.localStorage.setItem('sound_enabled', String(this.enabled));
      } catch {}
    }
    return this.enabled;
  }

  private play(recipe: Recipe) {
    const s = this.bus();
    if (s) recipe(s.ctx, s.bus, s.ctx.currentTime);
  }

  // Bus propio de algo que se puede cancelar: apagarlo corta lo que suena, detener las
  // fuentes evita que lo agendado quede vivo, y al terminar se desconecta todo.
  private group(ctx: BaseAudioContext, parent: Bus) {
    const dry = ctx.createGain();
    const send = ctx.createGain();
    dry.connect(parent.dry);
    send.connect(parent.send);
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [dry, send];
    const release = () => {
      for (const node of nodes.splice(0)) node.disconnect?.();
    };
    return {
      bus: { dry, send, sources },
      nodes,
      /** Llamar cuando ya se agendo todo. */
      seal() {
        let pending = sources.length;
        for (const source of sources) {
          source.onended = () => {
            source.disconnect?.();
            if (--pending === 0) release();
          };
        }
      },
      cancel() {
        // Caída de 5 ms en vez de un corte seco, que en un parlante suena a chasquido.
        const now = ctx.currentTime;
        dry.gain.setTargetAtTime(0, now, 0.005);
        send.gain.setTargetAtTime(0, now, 0.005);
        for (const source of sources) source.stop(now + 0.03);
      },
    };
  }

  private buffersFor(ctx: BaseAudioContext, name: VoiceName): AudioBuffer[] {
    let buffers = this.tickBuffers.get(name);
    if (!buffers) {
      buffers = Array.from({ length: TICK_VARIANTS }, (_, v) => {
        const data = renderTick(VOICES[name], v, ctx.sampleRate);
        const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
        buffer.getChannelData(0).set(data);
        return buffer;
      });
      this.tickBuffers.set(name, buffers);
    }
    return buffers;
  }

  /** Sonido de armado previo al giro. Devuelve la función que lo corta (saltear). */
  public arm(voice: VoiceName): () => void {
    const s = this.bus();
    if (!s) return () => undefined;
    const group = this.group(s.ctx, s.bus);
    ARM[voice === 'upgrade' || voice === 'daily' ? voice : 'chest'](
      s.ctx,
      group.bus,
      s.ctx.currentTime
    );
    group.seal();
    return group.cancel;
  }

  /**
   * Agenda los ticks del carrete en el reloj del AudioContext, uno por instante de
   * `timesMs` (ms desde ahora; ver `reelTickTimes`). El reloj de audio no tiene el jitter
   * de los frames, así que cada tick cae donde la celda cruza el marcador.
   *
   * Devuelve la función que cancela los pendientes, para cuando se saltea la animación.
   */
  public scheduleReelTicks(timesMs: readonly number[], name: VoiceName = 'chest'): () => void {
    const s = this.bus();
    if (!s || timesMs.length === 0) return () => undefined;
    const { ctx, bus } = s;
    const voice = VOICES[name];
    const buffers = this.buffersFor(ctx, name);
    const group = this.group(ctx, bus);
    const t0 = ctx.currentTime;

    const gain = (value: number, to: AudioNode) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      group.nodes.push(node);
      return node;
    };
    // Un panner por carril, y las ganancias se comparten entre todos sus ticks.
    const lanes = voice.lanes.map(({ pan }) => {
      if (!pan || typeof ctx.createStereoPanner !== 'function') return group.bus.dry;
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(group.bus.dry);
      group.nodes.push(panner);
      return panner;
    });
    const inputs = new Map<string, GainNode>();
    const inputFor = (lane: number, level: number, tail: boolean) => {
      const key = `${lane} ${level} ${tail}`;
      let node = inputs.get(key);
      if (!node) {
        node = gain(level, lanes[lane]);
        if (tail) node.connect(gain(voice.tailWet, group.bus.send));
        inputs.set(key, node);
      }
      return node;
    };

    const durations = buffers.map((b) => b.duration);
    for (const event of planTicks(timesMs, voice, durations)) {
      const src = ctx.createBufferSource();
      src.buffer = buffers[event.variant];
      src.playbackRate.value = event.rate;
      src.connect(inputFor(event.lane, event.gain, event.tail));
      group.bus.sources.push(src);
      src.start(t0 + event.at);
    }
    if (voice.bed) group.nodes.push(...this.tensionBed(ctx, group.bus, t0, timesMs));
    group.seal();
    return group.cancel;
  }

  // Sube con la aguja (los ticks están equiespaciados en ángulo, así que marcan su avance) y
  // se retira antes de que frene: al final quedan solo los ticks espaciados.
  private tensionBed(ctx: BaseAudioContext, bus: Bus, t0: number, timesMs: readonly number[]) {
    const last = timesMs.length - 1;
    const at = (fraction: number) => t0 + timesMs[Math.round(fraction * last)] / 1000;
    const half = at(0.5);
    const end = Math.max(half + 0.05, t0 + timesMs[last] / 1000 - 0.6);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, t0);
    for (let k = 1; k <= 12; k++)
      osc.frequency.linearRampToValueAtTime(180 + (340 * k) / 12, at(k / 12));
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.06, half);
    g.gain.linearRampToValueAtTime(0.0001, end);
    osc.connect(filter);
    filter.connect(g);
    g.connect(bus.dry);
    bus.sources?.push(osc);
    osc.start(t0);
    osc.stop(end);
    return [filter, g];
  }

  /** Revelado del cofre. Con valor y costo, la jerarquía sale de lo que vale (`revealLevel`). */
  public playReveal(prize: Rarity | Prize): void {
    this.play(DROP[revealLevel(typeof prize === 'string' ? { rarity: prize } : prize)]);
  }

  /** Upgrade: binario. Ganar sube en campanas; perder se cierra y para. */
  public playUpgradeResult(won: boolean, rarity: Rarity): void {
    const s = this.bus();
    if (!s) return;
    const { ctx, bus } = s;
    const t = ctx.currentTime;
    if (won) {
      const notes = [A5, D6, A6, D7, E7, Fs7].slice(0, 3 + RARITY_STEP[rarity]);
      notes.forEach((f, i) => {
        bell(ctx, bus, { t: t + i * 0.06, f, ratio: 2, index: 0.9, peak: 0.15, d: 0.8, wet: 0.35 });
      });
      sub(ctx, bus, t, 90, 40, 0.3, 0.5);
      noise(ctx, bus, {
        t,
        dur: 0.2,
        type: 'highpass',
        f: 2000,
        fEnd: 9000,
        peak: 0.05,
        a: 0.05,
        wet: 0.3,
      });
      return;
    }
    tone(ctx, bus, {
      t,
      f: A4 / 2,
      fEnd: A4 / 8,
      type: 'sawtooth',
      lp: 2000,
      lpEnd: 200,
      peak: 0.3,
      a: 0.004,
      d: 0.45,
    });
    // La aguja se asienta: tres golpes cada vez mas separados.
    const [buffer] = this.buffersFor(ctx, 'upgrade');
    for (const dt of [0.09, 0.23, 0.45]) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.5;
      src.connect(bus.dry);
      src.start(t + dt);
    }
  }

  /** Ruleta diaria: siempre gana algo, la rareza suma notas. */
  public playDailyReveal(rarity: Rarity): void {
    this.play((ctx, bus, t) => {
      const step = RARITY_STEP[rarity];
      [D6, Fs6, A6, D7].slice(0, step + 1).forEach((f, i) => {
        bell(ctx, bus, {
          t: t + i * 0.07,
          f,
          index: 1.2,
          peak: 0.16,
          d: 0.7,
          wet: 0.4,
          pan: i % 2 ? 0.25 : -0.25,
        });
      });
      coin(ctx, bus, t + 0.02, D7, 0.8);
      if (step >= 2) sub(ctx, bus, t, 80, 45, 0.25, 0.4);
      if (step === 3) sparkle(ctx, bus, t + 0.2, 10, 0.6);
    });
  }

  /** Campana que sube un grado por ronda. */
  public playBattleRound(round: number): void {
    this.play((ctx, bus, t) => {
      const f = [D5, E5, Fs5, A5, B5][Math.min(round, 4)];
      bell(ctx, bus, { t, f, ratio: 2, index: 0.5, peak: 0.12, d: 0.3 });
    });
  }

  /** Golpe corto de cierre de ronda; la campana cae del lado que la gano (-1, 0, 1). */
  public playBattleRoundEnd(rarity: Rarity, winner: -1 | 0 | 1): void {
    this.play((ctx, bus, t) => {
      sub(ctx, bus, t, 100, 55, 0.3, 0.18);
      noise(ctx, bus, { t, dur: 0.08, type: 'lowpass', f: 900, Q: 0.7, peak: 0.12 });
      const f = [D6, E6, Fs6, A6][RARITY_STEP[rarity]];
      bell(ctx, bus, {
        t: t + 0.02,
        f,
        ratio: 2,
        index: 1,
        peak: 0.16,
        d: 0.5,
        wet: 0.3,
        pan: winner * 0.5,
      });
      coin(ctx, bus, t + 0.14, D7, 0.5, winner * 0.5);
    });
  }

  /** Barrido corto en la pausa entre rondas. */
  public playBattleGap(): void {
    this.play((ctx, bus, t) => {
      noise(ctx, bus, { t, dur: 0.15, f: 400, fEnd: 1800, Q: 1, peak: 0.08, a: 0.1, wet: 0.2 });
    });
  }

  public playBattleEnd(outcome: BattleOutcome): void {
    this.play((ctx, bus, t) => {
      const soft = (dt: number, f: number, peak: number, d: number) =>
        bell(ctx, bus, { t: t + dt, f, ratio: 2, index: 0.5, peak, d, wet: 0.25 });
      if (outcome === 'win') {
        pad(ctx, bus, { t, notes: [D4, Fs4, A4, D5], peak: 0.028, d: 1.6, open: 5000, wet: 0.45 });
        sub(ctx, bus, t, 70, 38, 0.3, 0.6);
        [A5, D6, Fs6, A6].forEach((f, i) => {
          bell(ctx, bus, { t: t + 0.05 + i * 0.09, f, index: 1.2, peak: 0.08, d: 1, wet: 0.45 });
        });
        sparkle(ctx, bus, t + 0.15, 8, 0.8);
        return;
      }
      if (outcome === 'quietWin') {
        // Ganaste el duelo, pero con menos de lo que pusiste: se avisa sin fanfarria.
        soft(0, A4, 0.16, 0.35);
        soft(0.11, D5, 0.16, 0.45);
        return;
      }
      if (outcome === 'tie') {
        soft(0, A4, 0.16, 0.3);
        soft(0.09, A4, 0.16, 0.3);
        return;
      }
      soft(0, Fs4, 0.2, 0.5);
      soft(0.18, D4, 0.2, 0.6);
      tone(ctx, bus, {
        t: t + 0.18,
        f: 110,
        fEnd: 60,
        type: 'triangle',
        lp: 500,
        peak: 0.25,
        a: 0.004,
        d: 0.35,
      });
    });
  }

  /** Trade-up: cada skin elegida sube un grado, la pila "se llena". */
  public playForgeStep(selected: number): void {
    this.play((ctx, bus, t) => {
      const f = PENTA_UP[Math.min(Math.max(selected, 0), PENTA_UP.length - 1)];
      tone(ctx, bus, { t, f, peak: 0.12, a: 0.003, d: 0.12, wet: 0.2 });
      noise(ctx, bus, { t, dur: 0.01, f: 3200, Q: 2, peak: 0.12 });
    });
  }

  /** Diez entran, uno sale: convergen 300 ms y cae el golpe de yunque. */
  public playForge(): void {
    this.play((ctx, bus, t) => {
      noise(ctx, bus, { t, dur: 0.05, f: 300, fEnd: 3000, Q: 2, peak: 0.12, a: 0.28 });
      tone(ctx, bus, { t, f: 110, fEnd: A4, peak: 0.1, a: 0.28, d: 0.04 });
      const hit = t + 0.3;
      for (const [r, peak, d] of [
        [1, 0.2, 0.9],
        [2.76, 0.11, 0.5],
        [5.4, 0.07, 0.3],
      ]) {
        tone(ctx, bus, { t: hit, f: D4 * r, peak, a: 0.001, d, wet: 0.3 });
      }
      sub(ctx, bus, hit, 70, 40, 0.35, 0.45);
      noise(ctx, bus, { t: hit, dur: 0.1, type: 'lowpass', f: 1200, Q: 0.7, peak: 0.14, wet: 0.2 });
    });
  }

  // La firma: quinta D5-A5. Vale mas, suma cola y la octava.
  public playTaskComplete(xpUnits = 0) {
    this.play((ctx, bus, t) => {
      const big = valueTier(xpUnits) >= 3;
      noise(ctx, bus, { t, dur: 0.008, f: 3000, Q: 1.2, peak: 0.06 });
      bell(ctx, bus, { t, f: D5, ratio: 2, index: 0.6, peak: 0.16, d: 0.35, wet: 0.2 });
      bell(ctx, bus, {
        t: t + 0.085,
        f: A5,
        ratio: 2,
        index: 0.6,
        peak: 0.17,
        d: big ? 0.8 : 0.55,
        wet: 0.25,
      });
      if (big)
        bell(ctx, bus, { t: t + 0.18, f: D6, ratio: 2, index: 0.6, peak: 0.11, d: 0.8, wet: 0.35 });
    });
  }

  public playLevelUp() {
    this.play((ctx, bus, t) => {
      [D5, A5, D6].forEach((f, i) => {
        bell(ctx, bus, { t: t + i * 0.09, f, ratio: 2, index: 0.8, peak: 0.16, d: 0.9, wet: 0.35 });
      });
      pad(ctx, bus, { t: t + 0.18, notes: [D4, A4, Fs5], peak: 0.02, d: 0.9, wet: 0.35 });
    });
  }

  /** Ascenso de rango Premier: la pentatonica completa hacia arriba. */
  public playRankUp() {
    this.play((ctx, bus, t) => {
      [D5, E5, Fs5, A5, B5, D6].forEach((f, i) => {
        bell(ctx, bus, {
          t: t + i * 0.085,
          f,
          ratio: 2,
          index: 1,
          peak: 0.12,
          d: i === 5 ? 1.4 : 0.5,
          wet: 0.4,
          pan: i % 2 ? 0.25 : -0.25,
        });
      });
      pad(ctx, bus, {
        t: t + 0.42,
        notes: [D4, Fs4, A4, D5],
        peak: 0.022,
        d: 1.5,
        open: 4500,
        wet: 0.45,
      });
      sub(ctx, bus, t + 0.42, 70, 40, 0.3, 0.6);
      sparkle(ctx, bus, t + 0.5, 8, 0.8);
    });
  }

  /** Un golpe de moneda bajo 1 XP, dos bajo 10 XP, tres desde 10 XP. */
  public playSale(units = 0) {
    this.play((ctx, bus, t) => {
      const hits = Math.max(1, Math.min(3, valueTier(units)));
      [A6, D7, Fs7].slice(0, hits).forEach((f, i) => {
        coin(ctx, bus, t + i * 0.075, f, 1.2);
      });
    });
  }

  // Doble golpe grave y apagado, la quinta al reves. Avisa sin castigar.
  public playError() {
    this.play((ctx, bus, t) => {
      noise(ctx, bus, { t, dur: 0.03, type: 'lowpass', f: 500, Q: 0.7, peak: 0.06 });
      tone(ctx, bus, { t, f: A4 / 2, type: 'triangle', lp: 900, peak: 0.22, a: 0.004, d: 0.12 });
      tone(ctx, bus, {
        t: t + 0.11,
        f: D4 / 2,
        type: 'triangle',
        lp: 900,
        peak: 0.22,
        a: 0.004,
        d: 0.2,
      });
    });
  }

  /** Clics por rol. Cada uno rota entre cuatro variantes sin repetir la anterior. */
  public ui(role: UiRole) {
    const s = this.bus();
    if (!s) return;
    const { ctx, bus } = s;
    const t = ctx.currentTime;
    // Dos clics pegados (un boton dentro de otro) suenan como uno.
    if (t > 0 && t - this.lastClickAt < CLICK_MIN_GAP_S) return;
    this.lastClickAt = t;
    this.lastClickVariant = (this.lastClickVariant + 1 + Math.floor(Math.random() * 3)) % 4;
    const p = CLICK_VARIANTS[this.lastClickVariant];
    if (role === 'nav') {
      noise(ctx, bus, { t, dur: 0.012, f: 2400 * p, Q: 1.4, peak: 0.2 });
      tone(ctx, bus, { t, f: 900 * p, fEnd: 560 * p, peak: 0.1, a: 0.002, d: 0.06 });
      return;
    }
    if (role === 'toggle') {
      for (const [dt, f] of [
        [0, A5],
        [0.045, D6],
      ]) {
        noise(ctx, bus, { t: t + dt, dur: 0.006, f: 4200 * p, Q: 2, peak: 0.14 });
        tone(ctx, bus, { t: t + dt, f: f * (1 + (p - 1) * 0.1), peak: 0.09, a: 0.001, d: 0.035 });
      }
      return;
    }
    noise(ctx, bus, { t, dur: 0.01, f: 4200 * p, Q: 1.4, peak: 0.3 });
    tone(ctx, bus, { t, f: 1800 * p, fEnd: 1100, peak: 0.12, a: 0.001, d: 0.03 });
    if (role === 'confirm') {
      tone(ctx, bus, { t, f: 190 * p, fEnd: 110, peak: 0.24, a: 0.001, d: 0.07 });
      tone(ctx, bus, { t: t + 0.02, f: D5, peak: 0.07, a: 0.003, d: 0.11, wet: 0.15 });
    }
  }

  // Alias mientras se migran los llamadores.
  public playClick() {
    this.ui('select');
  }
  public prepareCaseClips(_capMs?: number): Promise<void> {
    return Promise.resolve();
  }
  public playCaseUnlockClip(): (() => void) | null {
    return null;
  }
  public playCaseUnlock() {
    this.arm('chest');
  }
  public playUpgradeWhoosh() {
    this.arm('upgrade');
  }
  public playUpgradeLoss() {
    this.playUpgradeResult(false, 'common');
  }
  public playRarityDrop(rarity: Rarity) {
    this.playReveal(rarity);
  }
  public playBattleVictory() {
    this.playBattleEnd('win');
  }
  public playBattleDefeat() {
    this.playBattleEnd('loss');
  }
  public playRankPromotionSound() {
    this.playRankUp();
  }
}

export const soundFX = new SoundFX();
