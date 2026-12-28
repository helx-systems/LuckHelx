'use client';

import { useEffect, useRef, useState } from 'react';
import { preloadImages } from './chest-reel';
import type { Rarity } from './rewards';
import { soundFX } from './sound';
import type { Prize } from './sound-value';
import { VOICES, type VoiceName } from './sound-voices';

export const REEL_PREPARE_CAP_MS = 2000;
// Pausa entre que el giro frena y suena el revelado. Medida en la apertura de cajas.
export const REEL_REVEAL_DELAY_MS = 120;

export interface ReelSequenceOptions {
  /** Indica si la tira ya fue construida con el DOM montado y viewport medido */
  ready: boolean;
  /** URLs de imágenes que deben precargarse durante la preparación */
  imageUrls: string[];
  /** Duración total del giro en milisegundos */
  spinDurationMs: number;
  /** Si el giro debe saltearse inmediatamente (p. ej. botón saltar) */
  skip?: boolean;
  /** Rareza ganadora que sonará en el revelado */
  winnerRarity: Rarity;
  /** Retorna los instantes (ms) para programar los ticks de audio */
  getTickTimes: () => number[];
  /** Voz de la mecánica: armado, ticks y ventaja (default 'chest') */
  voice?: VoiceName;
  /** Valor y costo del premio: con ellos la jerarquía del revelado sale de lo que vale */
  winnerWorth?: Pick<Prize, 'valueUnits' | 'costUnits'>;
  /** Reemplaza el revelado por rareza (ruleta diaria, upgrade) */
  onReveal?: () => void;
  /** Al arrancar el giro, junto con los ticks: para animaciones por frame */
  onSpinStart?: () => void;
  /** Pausa opcional con el carrete frenado antes de llamar a onDone (p. ej. en MultiChestReel) */
  holdMs?: number;
  /** Callback al frenar el carrete (en landed) */
  onLanded?: () => void;
  /** Callback final de la secuencia */
  onDone: () => void;
  /** Techo máximo de espera en preparación (default 2000 ms) */
  prepareCapMs?: number;
}

export interface ReelSequenceState {
  preparing: boolean;
  spinning: boolean;
  landed: boolean;
}

/**
 * Prepara las imágenes con un techo máximo de tiempo.
 */
export async function prepareReelMedia(urls: string[], capMs = REEL_PREPARE_CAP_MS): Promise<void> {
  // Las imágenes son opcionales: si algo falla, el giro sigue con lo que haya. El canje ya
  // ocurrió en el servidor.
  try {
    await Promise.race([preloadImages(urls), new Promise((resolve) => setTimeout(resolve, capMs))]);
  } catch (error) {
    console.warn('preparación del giro incompleta, se sigue sin ella', error);
  }
}

/**
 * Hook reactivo compartido que unifica la secuencia de preparación, armado, doble frame de
 * commit/paint, scheduling de ticks y revelado de los carretes y el dial (#15, #29).
 */
export function useChestReelSequence({
  ready,
  imageUrls,
  spinDurationMs,
  skip = false,
  winnerRarity,
  getTickTimes,
  voice = 'chest',
  winnerWorth,
  onReveal,
  onSpinStart,
  holdMs = 0,
  onLanded,
  onDone,
  prepareCapMs = REEL_PREPARE_CAP_MS,
}: ReelSequenceOptions): ReelSequenceState {
  const [preparing, setPreparing] = useState(true);
  const [spinning, setSpinning] = useState(false);
  const [landed, setLanded] = useState(false);

  const cancelTicksRef = useRef<(() => void) | null>(null);
  const stopArmRef = useRef<(() => void) | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const latest = {
    onLanded,
    onDone,
    getTickTimes,
    winnerRarity,
    winnerWorth,
    onReveal,
    onSpinStart,
  };
  const callbacksRef = useRef(latest);
  callbacksRef.current = latest;

  const cleanup = () => {
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
    cancelTicksRef.current?.();
    stopArmRef.current?.();
  };

  const reveal = () => {
    const { onReveal: custom, winnerRarity: rarity, winnerWorth: worth } = callbacksRef.current;
    if (custom) custom();
    else soundFX.playReveal({ rarity, ...worth });
  };

  useEffect(() => {
    // Volver a false deja el hook listo para una secuencia nueva: sin esto, el siguiente
    // true arrancaba con landed ya en true.
    if (!ready) {
      setPreparing(true);
      setSpinning(false);
      setLanded(false);
      return;
    }

    let cancelled = false;
    // Una secuencia nueva no hereda el final de la anterior.
    setPreparing(true);
    setSpinning(false);
    setLanded(false);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (skip || prefersReduced) {
      setPreparing(false);
      setLanded(true);
      const timer = setTimeout(() => {
        reveal();
        callbacksRef.current.onLanded?.();
        callbacksRef.current.onDone();
      }, 0);
      timersRef.current.push(timer);
      return cleanup;
    }

    const startSpin = () => {
      if (cancelled) return;
      setPreparing(false);

      // Doble frame a propósito: el primero le da a React el commit de la tira y al
      // navegador su pintado en la posición inicial. Arrancar la transición en el mismo
      // frame que el montaje la haría saltar al destino sin animar. Recién en el segundo
      // frame, con la tira ya en pantalla, se agendan los ticks y empieza el giro juntos.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (cancelled) return;
          const tickTimes = callbacksRef.current.getTickTimes();
          cancelTicksRef.current = soundFX.scheduleReelTicks(tickTimes, voice);
          callbacksRef.current.onSpinStart?.();
          setSpinning(true);
          // El frenado se cuenta desde que arranca el giro: el revelado cae al frenar.
          timersRef.current.push(setTimeout(land, spinDurationMs + REEL_REVEAL_DELAY_MS));
        });
      });
    };

    const land = () => {
      setLanded(true);
      reveal();
      callbacksRef.current.onLanded?.();

      if (holdMs > 0) {
        const holdTimer = setTimeout(() => {
          callbacksRef.current.onDone();
        }, holdMs);
        timersRef.current.push(holdTimer);
      } else {
        callbacksRef.current.onDone();
      }
    };

    prepareReelMedia(imageUrls, prepareCapMs).then(() => {
      if (cancelled) return;
      stopArmRef.current = soundFX.arm(voice);
      // Sin sonido no hay nada que anticipar: el giro arranca enseguida.
      const lead = soundFX.isEnabled() ? VOICES[voice].leadMs : 0;
      timersRef.current.push(setTimeout(startSpin, lead));
    });

    return () => {
      cancelled = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return { preparing, spinning, landed };
}
