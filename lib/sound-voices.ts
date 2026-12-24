// Voces de tick por mecanica y plan de un giro. Puro (sin AudioContext) para poder probarlo.
// Cada voz son cuatro tomas grabadas del mismo golpe; el pitch se logra con playbackRate.

export type VoiceName = 'chest' | 'multi' | 'battle' | 'upgrade' | 'daily';

export interface Lane {
  pan: number;
  rate: number;
  gain: number;
  /** Desfase fijo y aleatorio, en segundos. */
  delay: number;
  jitter: number;
}

export interface Voice {
  /** Prefijo de sus tomas en public/sfx. */
  tick: string;
  /** playbackRate al frenar y a velocidad maxima. */
  pitch: [number, number];
  lanes: Lane[];
  /** Ventaja del sonido de armado antes de que arranque el giro. */
  leadMs: number;
  /** Lengueta que rebota: si el hueco supera gapS, un segundo golpe mas bajo. */
  rebound?: { gapS: number; delayS: number; gain: number };
}

export const TICK_TAKES = [1, 2, 3, 4] as const;

const solo: Lane = { pan: 0, rate: 1, gain: 1, delay: 0, jitter: 0 };
const side = (pan: number): Lane => ({ pan, rate: 1, gain: 0.35, delay: 0, jitter: 0.02 });

export const VOICES: Record<VoiceName, Voice> = {
  // Matraca sobre madera.
  chest: { tick: 'tick-case', pitch: [0.88, 1.06], lanes: [solo], leadMs: 500 },
  // 5x: un carrete al frente y cuatro atras, abiertos en estereo.
  multi: {
    tick: 'tick-case',
    pitch: [0.88, 1.06],
    lanes: [{ ...solo, gain: 0.85 }, side(-0.5), side(-0.25), side(0.25), side(0.5)],
    leadMs: 500,
  },
  // Tambor de revolver: jugador a la izquierda, bot a la derecha, 7% mas grave y apenas atrasado.
  battle: {
    tick: 'tick-duel',
    pitch: [0.9, 1.06],
    lanes: [
      { ...solo, pan: -0.6 },
      { pan: 0.6, rate: 0.93, gain: 0.8, delay: 0.014, jitter: 0 },
    ],
    leadMs: 500,
  },
  // Trinquete de acero.
  upgrade: { tick: 'tick-dial', pitch: [0.85, 1.08], lanes: [solo], leadMs: 400 },
  // Lengueta contra las clavijas de una ruleta de feria.
  daily: {
    tick: 'tick-wheel',
    pitch: [0.88, 1.06],
    lanes: [solo],
    leadMs: 500,
    rebound: { gapS: 0.14, delayS: 0.022, gain: 0.4 },
  },
};

/** Techo de voces sonando a la vez: lo que sobre no se agenda. */
export const MAX_VOICES = 12;

export interface TickEvent {
  /** Segundos desde el arranque del giro. */
  at: number;
  lane: number;
  variant: number;
  rate: number;
  /** Relativa al carril. */
  gain: number;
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
        gain: 1,
      };
      events.push(event);
      const { rebound } = voice;
      if (rebound && i > 0 && gaps[i] > rebound.gapS * 1000) {
        events.push({ ...event, at: at + rebound.delayS, gain: rebound.gain });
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
