// Voces de tick por mecanica y plan de un giro. Puro (sin AudioContext) para poder probarlo.
// Cada voz se sintetiza una sola vez en unos pocos buffers: un tick es un solo nodo, y el
// pitch se logra con playbackRate.

export type VoiceName = 'chest' | 'multi' | 'battle' | 'upgrade' | 'daily';

type Layer =
  | { kind: 'noise'; f: number; q: number; dur: number; peak: number }
  | {
      kind: 'tone';
      wave: 'sine' | 'triangle';
      f: number;
      fEnd: number;
      a: number;
      dur: number;
      peak: number;
      lp?: number;
    };

export interface Lane {
  pan: number;
  rate: number;
  gain: number;
  /** Desfase fijo y aleatorio, en segundos. */
  delay: number;
  jitter: number;
}

export interface Voice {
  layers: Layer[];
  /** playbackRate al frenar y a velocidad maxima. */
  pitch: [number, number];
  lanes: Lane[];
  /** Ventaja del sonido de armado antes de que arranque el giro. */
  leadMs: number;
  /** Envio a la reverb de los ultimos ticks, los del frenado. */
  tailWet: number;
  /** Lengueta que rebota: si el hueco supera gapS, un segundo golpe mas bajo. */
  rebound?: { gapS: number; delayS: number; gain: number };
  /** Tono de tension que sube con la aguja y se retira antes de frenar. */
  bed?: boolean;
}

const solo: Lane = { pan: 0, rate: 1, gain: 1, delay: 0, jitter: 0 };
const side = (pan: number): Lane => ({ pan, rate: 1, gain: 0.35, delay: 0, jitter: 0.02 });

// Chasquido (ruido agudo), cuerpo plastico y golpe grave: la receta aprobada por el dueño.
const CHEST_LAYERS: Layer[] = [
  { kind: 'noise', f: 5200, q: 0.9, dur: 0.006, peak: 0.45 },
  {
    kind: 'tone',
    wave: 'triangle',
    f: 2400,
    fEnd: 1500,
    a: 0.0006,
    dur: 0.028,
    peak: 0.18,
    lp: 6000,
  },
  { kind: 'tone', wave: 'sine', f: 190, fEnd: 120, a: 0.001, dur: 0.03, peak: 0.18 },
];

export const VOICES: Record<VoiceName, Voice> = {
  chest: { layers: CHEST_LAYERS, pitch: [0.8, 1.05], lanes: [solo], leadMs: 500, tailWet: 0.3 },
  // 5x: un carrete al frente y cuatro atras, abiertos en estereo.
  multi: {
    layers: CHEST_LAYERS,
    pitch: [0.8, 1.05],
    lanes: [{ ...solo, gain: 0.85 }, side(-0.5), side(-0.25), side(0.25), side(0.5)],
    leadMs: 500,
    tailWet: 0.3,
  },
  // Duelo: jugador a la izquierda, bot a la derecha, 7% mas grave y apenas atrasado.
  battle: {
    layers: CHEST_LAYERS,
    pitch: [0.85, 1.05],
    lanes: [
      { ...solo, pan: -0.6 },
      { pan: 0.6, rate: 0.93, gain: 0.8, delay: 0.014, jitter: 0 },
    ],
    leadMs: 500,
    tailWet: 0.2,
  },
  // Pawl metalico: mas agudo y corto, sin golpe grave.
  upgrade: {
    layers: [
      { kind: 'noise', f: 4800, q: 2.5, dur: 0.004, peak: 0.44 },
      { kind: 'tone', wave: 'sine', f: 2100, fEnd: 1300, a: 0.0005, dur: 0.022, peak: 0.17 },
      { kind: 'tone', wave: 'sine', f: 5650, fEnd: 5650, a: 0.0005, dur: 0.016, peak: 0.07 },
    ],
    pitch: [0.6, 1.1],
    lanes: [solo],
    leadMs: 400,
    tailWet: 0.25,
    bed: true,
  },
  // Lengueta de madera contra clavija.
  daily: {
    layers: [
      { kind: 'tone', wave: 'sine', f: 1050, fEnd: 620, a: 0.001, dur: 0.05, peak: 0.3, lp: 3000 },
      { kind: 'noise', f: 1900, q: 1, dur: 0.005, peak: 0.16 },
    ],
    pitch: [0.7, 1.05],
    lanes: [solo],
    leadMs: 500,
    tailWet: 0.28,
    rebound: { gapS: 0.14, delayS: 0.022, gain: 0.5 },
  },
};

/** Techo de voces sonando a la vez: lo que sobre no se agenda. */
export const MAX_VOICES = 12;
const TAIL_TICKS = 4;
// Medido: deja el pico de los ticks en -14 dBFS o menos con el volumen por defecto.
const TICK_LEVEL = 0.48;
export const TICK_VARIANTS = 3;
const VARIANT_F = [1, 0.96, 1.045];
const VARIANT_PEAK = [1, 0.9, 1.08];

// Generador determinista: las variantes suenan igual en cada sesion.
function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Biquad de la especificacion de Web Audio (bandpass de pico 0 dB y pasa-bajos).
function biquad(type: 'bandpass' | 'lowpass', f: number, q: number, sampleRate: number) {
  const w = (2 * Math.PI * Math.min(f, sampleRate * 0.45)) / sampleRate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const b = type === 'bandpass' ? [alpha, 0, -alpha] : [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  const a0 = 1 + alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x: number) => {
    const y = (b[0] * x + b[1] * x1 + b[2] * x2 + 2 * cos * y1 - (1 - alpha) * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** La variante `variant` de una voz como muestras mono. */
export function renderTick(voice: Voice, variant: number, sampleRate: number): Float32Array {
  const rand = mulberry(variant + 1);
  const length = (l: Layer) => (l.kind === 'noise' ? 0.0008 : l.a) + l.dur;
  const data = new Float32Array(Math.ceil(Math.max(...voice.layers.map(length)) * sampleRate));
  for (const layer of voice.layers) {
    const a = layer.kind === 'noise' ? 0.0008 : layer.a;
    const total = length(layer);
    const peak = layer.peak * TICK_LEVEL * VARIANT_PEAK[variant];
    let filter = (x: number) => x;
    if (layer.kind === 'noise')
      filter = biquad('bandpass', layer.f * VARIANT_F[variant], layer.q, sampleRate);
    else if (layer.lp) filter = biquad('lowpass', layer.lp, 1.12, sampleRate);
    let phase = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate;
      if (t > total) break;
      // Ataque y caida exponenciales, como `env` en el resto de las recetas.
      const gain =
        t < a
          ? 0.0001 * (peak / 0.0001) ** (t / a)
          : peak * (0.0001 / peak) ** ((t - a) / layer.dur);
      let x: number;
      if (layer.kind === 'noise') {
        x = rand() * 2 - 1;
      } else {
        const f = layer.f * (layer.fEnd / layer.f) ** (t / total);
        phase += (f * VARIANT_F[variant]) / sampleRate;
        const s = Math.sin(2 * Math.PI * phase);
        x = layer.wave === 'sine' ? s : (2 / Math.PI) * Math.asin(s);
      }
      data[i] += filter(x) * gain;
    }
  }
  return data;
}

export interface TickEvent {
  /** Segundos desde el arranque del giro. */
  at: number;
  lane: number;
  variant: number;
  rate: number;
  gain: number;
  /** Es uno de los ultimos ticks: va con reverb. */
  tail: boolean;
}

/**
 * Plan de un giro: pitch segun la velocidad (el espacio entre ticks), variantes sin repetir
 * dos veces seguidas y techo de voces. `durations` son los segundos de cada variante.
 */
export function planTicks(
  timesMs: readonly number[],
  voice: Voice,
  durations: readonly number[],
  rand: () => number = Math.random
): TickEvent[] {
  const gaps = timesMs.map((t, i) => (i ? t - timesMs[i - 1] : (timesMs[1] ?? Infinity) - t));
  const vMax = Math.max(...gaps.map((g) => 1 / g));
  const [pMin, pMax] = voice.pitch;
  const events: TickEvent[] = [];
  voice.lanes.forEach((lane, laneIndex) => {
    let variant = Math.floor(rand() * durations.length);
    timesMs.forEach((ms, i) => {
      // Siempre distinta de la anterior.
      variant = (variant + 1 + Math.floor(rand() * (durations.length - 1))) % durations.length;
      const speed = vMax > 0 ? Math.sqrt(1 / gaps[i] / vMax) : 0;
      const rate = (pMin + (pMax - pMin) * speed) * lane.rate * (1 + (rand() * 2 - 1) * 0.02);
      const at = Math.max(0, ms / 1000 + lane.delay + (rand() * 2 - 1) * lane.jitter);
      const event = {
        at,
        lane: laneIndex,
        variant,
        rate,
        gain: lane.gain,
        tail: i >= timesMs.length - TAIL_TICKS,
      };
      events.push(event);
      const { rebound } = voice;
      if (rebound && i > 0 && gaps[i] > rebound.gapS * 1000) {
        events.push({ ...event, at: at + rebound.delayS, gain: lane.gain * rebound.gain });
      }
    });
  });
  // A igual instante gana el primer carril.
  events.sort((a, b) => a.at - b.at || a.lane - b.lane);
  const ends: number[] = [];
  return events.filter((e) => {
    for (let i = ends.length - 1; i >= 0; i--) if (ends[i] <= e.at) ends.splice(i, 1);
    if (ends.length >= MAX_VOICES) return false;
    ends.push(e.at + durations[e.variant] / e.rate);
    return true;
  });
}
