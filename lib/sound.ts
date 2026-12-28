'use client';

// Reproductor de grabaciones CC0 (public/sfx, autores en CREDITS.md). Cada evento es un solo
// archivo ya mezclado por scripts/build-sfx.py; aca solo se elige cual, cuando y con que variacion.

import type { Rarity } from './rewards';
import { type Prize, revealLevel, valueTier } from './sound-value';
import { planTicks, TICK_TAKES, VOICES, type VoiceName } from './sound-voices';

export type UiRole = 'nav' | 'select' | 'toggle' | 'confirm';
export type BattleOutcome = 'win' | 'quietWin' | 'loss' | 'tie';

// Subir al cambiar cualquier archivo: el navegador los guarda un año (next.config.js).
const SFX_VERSION = 1;
const CLICK_MIN_GAP_S = 0.04;

const UI = {
  nav: ['ui-page-1', 'ui-page-2'],
  select: ['ui-select-1', 'ui-select-2'],
  toggle: ['ui-toggle'],
  confirm: ['ui-confirm'],
} as const satisfies Record<UiRole, readonly string[]>;

const ARM: Record<VoiceName, string> = {
  chest: 'arm-case',
  multi: 'arm-case',
  battle: 'arm-case',
  upgrade: 'arm-dial',
  daily: 'arm-wheel',
};

const BATTLE_END: Record<BattleOutcome, string> = {
  win: 'duel-win',
  // Ganaste el duelo, pero con menos de lo que pusiste: se avisa sin fanfarria.
  quietWin: 'coin-2',
  loss: 'duel-lose',
  tie: 'duel-tie',
};

/** Todo lo que se carga, en orden: primero los clics, que son lo primero que se usa. */
export const SFX_NAMES: readonly string[] = [
  ...Object.values(UI).flat(),
  ...new Set(Object.values(VOICES).flatMap((v) => TICK_TAKES.map((n) => `${v.tick}-${n}`))),
  ...new Set(Object.values(ARM)),
  ...['quiet', 'common', 'rare', 'epic', 'legendary'].map((level) => `drop-${level}`),
  'upgrade-win',
  'upgrade-lose',
  'wheel-win',
  'wheel-jackpot',
  'bell',
  'duel-hit',
  'duel-win',
  'duel-lose',
  'duel-tie',
  'stack-1',
  'stack-2',
  'stack-3',
  'forge',
  'stamp',
  'stamp-big',
  'level-up',
  'rank-up',
  'coin-1',
  'coin-2',
  'register',
  'error',
];

interface Clip {
  buffer: AudioBuffer;
  /** El mp3 agrega silencio al principio: sin saltarlo, los ticks llegan tarde. */
  offset: number;
}

function firstSound(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  const i = data.findIndex((x) => Math.abs(x) > 0.003);
  return i > 0 ? i / buffer.sampleRate : 0;
}

class SoundFX {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled: boolean = true;
  private volume: number = 0.8;
  private clips = new Map<string, Clip>();
  private loading: Promise<void> | null = null;
  private lastClickAt = -1;
  private turn = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.enabled = window.localStorage.getItem('sound_enabled') !== 'false';
      const storedVol = window.localStorage.getItem('sound_volume');
      if (storedVol !== null) {
        const v = Number(storedVol);
        if (Number.isFinite(v) && v >= 0 && v <= 1) this.volume = v;
      }
    } catch (error) {
      console.warn('sin acceso a los ajustes de sonido guardados', error);
    }
    if (this.enabled) setTimeout(() => this.load(), 0);
  }

  /** Baja y decodifica todo una vez. OfflineAudioContext no necesita un gesto del usuario. */
  public load(): Promise<void> {
    this.loading ??= (async () => {
      const decoder = new OfflineAudioContext(1, 1, 44100);
      for (const name of SFX_NAMES) {
        if (this.clips.has(name)) continue;
        try {
          const res = await fetch(`/sfx/${name}.mp3?v=${SFX_VERSION}`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buffer = await decoder.decodeAudioData(await res.arrayBuffer());
          this.clips.set(name, { buffer, offset: firstSound(buffer) });
        } catch (error) {
          console.warn(`no se pudo cargar el sonido ${name}`, error);
        }
      }
      // Si falto alguno, el proximo load() reintenta solo esos.
      if (this.clips.size < SFX_NAMES.length) this.loading = null;
    })();
    return this.loading;
  }

  public getVolume(): number {
    return this.volume;
  }

  /** El ajuste es perceptual: la ganancia es su cuadrado. */
  public setVolume(vol: number): void {
    if (!Number.isFinite(vol) || vol < 0 || vol > 1) return;
    this.volume = vol;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(vol * vol, this.ctx.currentTime);
    }
    this.save('sound_volume', String(vol));
  }

  public isEnabled() {
    return this.enabled;
  }

  public toggleSound(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) this.load();
    this.save('sound_enabled', String(this.enabled));
    return this.enabled;
  }

  private save(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      console.warn('no se pudo guardar el ajuste de sonido', error);
    }
  }

  /** El contexto y la salida, o null si el sonido está apagado o no hay Web Audio. */
  private output(): { ctx: AudioContext; out: GainNode } | null {
    if (!this.enabled || typeof window === 'undefined' || !window.AudioContext) return null;
    if (!this.ctx || !this.masterGain) {
      this.ctx = new window.AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume ** 2;
      // Limitador: solo actua cuando se juntan varios sonidos fuertes.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.knee.value = 3;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      this.masterGain.connect(limiter);
      limiter.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return { ctx: this.ctx, out: this.masterGain };
  }

  private play(name: string, { rate = 1, gain = 1, pan = 0 } = {}): () => void {
    const o = this.output();
    const clip = this.clips.get(name);
    if (!o || !clip) return () => undefined;
    const src = o.ctx.createBufferSource();
    src.buffer = clip.buffer;
    // Variacion minima: el mismo sonido repetido identico suena a maquina.
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * 0.02);
    const g = o.ctx.createGain();
    g.gain.value = gain;
    const panner = o.ctx.createStereoPanner();
    panner.pan.value = pan;
    src.connect(g).connect(panner).connect(o.out);
    src.onended = () => panner.disconnect();
    src.start(0, clip.offset);
    // Caída de 5 ms en vez de un corte seco, que en un parlante suena a chasquido.
    return () => {
      g.gain.setTargetAtTime(0, o.ctx.currentTime, 0.005);
      src.stop(o.ctx.currentTime + 0.03);
    };
  }

  /** Sonido de armado previo al giro. Devuelve la función que lo corta (saltear). */
  public arm(voice: VoiceName): () => void {
    return this.play(ARM[voice]);
  }

  /**
   * Agenda los ticks del carrete en el reloj del AudioContext, uno por instante de
   * `timesMs` (ms desde ahora; ver `reelTickTimes`). El reloj de audio no tiene el jitter
   * de los frames, así que cada tick cae donde la celda cruza el marcador.
   *
   * Devuelve la función que cancela los pendientes, para cuando se saltea la animación.
   */
  public scheduleReelTicks(timesMs: readonly number[], name: VoiceName = 'chest'): () => void {
    const voice = VOICES[name];
    const o = this.output();
    const takes = TICK_TAKES.map((n) => this.clips.get(`${voice.tick}-${n}`)).filter(
      (c): c is Clip => c !== undefined
    );
    if (!o || takes.length < 2 || timesMs.length === 0) return () => undefined;
    const { ctx, out } = o;
    const t0 = ctx.currentTime;
    const bus = ctx.createGain();
    bus.connect(out);
    // Un panner y una ganancia por carril, compartidos entre todos sus ticks.
    const lanes = voice.lanes.map(({ pan, gain }) => {
      const g = ctx.createGain();
      g.gain.value = gain;
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      g.connect(panner).connect(bus);
      return g;
    });
    const durations = takes.map((c) => c.buffer.duration - c.offset);
    const sources = planTicks(timesMs, voice, durations).map((event) => {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      g.gain.value = event.gain;
      src.buffer = takes[event.variant].buffer;
      src.playbackRate.value = event.rate;
      src.connect(g).connect(lanes[event.lane]);
      src.start(t0 + event.at, takes[event.variant].offset);
      return src;
    });
    let pending = sources.length;
    for (const src of sources) {
      src.onended = () => {
        if (--pending === 0) bus.disconnect();
      };
    }
    return () => {
      bus.gain.setTargetAtTime(0, ctx.currentTime, 0.005);
      for (const src of sources) src.stop(ctx.currentTime + 0.03);
    };
  }

  /** Revelado del cofre. Con valor y costo, la jerarquía sale de lo que vale (`revealLevel`). */
  public playReveal(prize: Rarity | Prize): void {
    this.play(`drop-${revealLevel(typeof prize === 'string' ? { rarity: prize } : prize)}`);
  }

  public playUpgradeResult(won: boolean, rarity: Rarity): void {
    if (!won) this.play('upgrade-lose');
    else this.play(rarity === 'legendary' ? 'drop-legendary' : 'upgrade-win');
  }

  /** Ruleta diaria: siempre gana algo; solo el premio mayor lleva fanfarria. */
  public playDailyReveal(rarity: Rarity): void {
    this.play(rarity === 'legendary' ? 'wheel-jackpot' : 'wheel-win');
  }

  public playBattleRound(): void {
    this.play('bell');
  }

  /** Golpe de cierre de ronda, del lado que la gano (-1, 0, 1). */
  public playBattleRoundEnd(rarity: Rarity, winner: -1 | 0 | 1): void {
    this.play('duel-hit', { pan: winner * 0.5 });
    if (rarity === 'epic' || rarity === 'legendary') this.play('coin-2', { pan: winner * 0.5 });
  }

  public playBattleEnd(outcome: BattleOutcome): void {
    this.play(BATTLE_END[outcome]);
  }

  /** Trade-up: cada skin elegida cae sobre la pila, apenas mas aguda que la anterior. */
  public playForgeStep(selected: number): void {
    this.play(`stack-${(selected % 3) + 1}`, { rate: 1 + Math.min(selected, 9) * 0.025 });
  }

  public playForge(): void {
    this.play('forge');
  }

  /** Sello de goma en el libro; desde 10 XP suena tambien la caja. */
  public playTaskComplete(xpUnits = 0) {
    this.play(valueTier(xpUnits) >= 3 ? 'stamp-big' : 'stamp');
  }

  public playLevelUp() {
    this.play('level-up');
  }

  /** Ascenso de rango Premier. */
  public playRankUp() {
    this.play('rank-up');
  }

  /** Una moneda bajo 1 XP, varias bajo 10 XP, la registradora desde 10 XP. */
  public playSale(units = 0) {
    const tier = valueTier(units);
    this.play(tier >= 3 ? 'register' : tier === 2 ? 'coin-2' : 'coin-1');
  }

  public playError() {
    this.play('error');
  }

  /** Clics por rol, alternando tomas. */
  public ui(role: UiRole) {
    const o = this.output();
    if (!o) return;
    // Dos clics pegados (un boton dentro de otro) suenan como uno.
    const t = o.ctx.currentTime;
    if (t > 0 && t - this.lastClickAt < CLICK_MIN_GAP_S) return;
    this.lastClickAt = t;
    const takes = UI[role];
    this.play(takes[this.turn++ % takes.length]);
  }
}

export const soundFX = new SoundFX();
