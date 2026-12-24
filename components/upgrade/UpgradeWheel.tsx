'use client';

import { useCallback, useEffect, useRef } from 'react';
import { spinProgressAt } from '@/lib/chest-reel';
import {
  prepareReelMedia,
  REEL_REVEAL_DELAY_MS,
  REEL_UNLOCK_LEAD_MS,
} from '@/lib/chest-reel-sequence';
import { soundFX } from '@/lib/sound';
import type { UpgradeCalculation, UpgradeOutcome } from '@/lib/upgrade';
import { formatMultiplier, formatPercent } from '@/lib/upgrade-math';
import { planUpgradeSpin, toRarity, UPGRADE_SPIN_MS, UPGRADE_TICK_DEG } from '@/lib/upgrade-wheel';
import { inSector, RING, RING_BARS } from '@/lib/wheel-ring';
import { useI18n } from '../I18nProvider';

export interface UpgradeWheelProps {
  /** null: sin entrada u objetivo valido; el dial se dibuja sin sector ni cifras. */
  calculation: UpgradeCalculation | null;
  isSpinning: boolean;
  targetRollAngle: number | null; // Ángulo [0, 360) calculado por el servidor
  outcome: UpgradeOutcome | null;
  /** Rareza del objetivo (cruda, puede ser null): decide el sonido de revelado al ganar. */
  targetRarity?: string | null;
  onSpinEnd?: () => void;
  className?: string;
}

export default function UpgradeWheel({
  calculation,
  isSpinning,
  targetRollAngle,
  outcome,
  targetRarity = null,
  onSpinEnd,
  className = '',
}: UpgradeWheelProps) {
  const { lang } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentAngleRef = useRef(0);
  const lastDrawnRef = useRef(0);
  const animFrameRef = useRef<number | null>(null);

  // Dibuja el estado completo del Canvas en un ángulo dado de la flecha
  const drawWheel = useCallback(
    (angleDeg: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // canvas no resuelve var(): se leen los tokens del tema activo.
      const css = getComputedStyle(document.documentElement);
      const token = (name: string) => css.getPropertyValue(name).trim();
      const win = token('--accent-primary');
      const ink = token('--text-main');
      const font = getComputedStyle(document.body).fontFamily;
      const { center, outer, inner } = RING;
      const rad = (deg: number) => (deg * Math.PI) / 180;
      const start = calculation?.sectorStartAngle ?? 0;
      const end = calculation?.sectorEndAngle ?? 0;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(canvas.width / RING.size, canvas.height / RING.size);
      ctx.translate(center, center);
      ctx.lineCap = 'round';

      const bars = (color: string, alphaAt: (deg: number) => number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = RING.barWidth;
        for (const deg of RING_BARS) {
          const alpha = alphaAt(deg);
          if (alpha <= 0) continue;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.rotate(rad(deg));
          ctx.beginPath();
          ctx.moveTo(0, -inner);
          ctx.lineTo(0, -outer);
          ctx.stroke();
          ctx.restore();
        }
      };

      // 1. Aro apagado, con una estela tras el puntero proporcional a su velocidad
      const trail = Math.min(75, Math.max(0, angleDeg - lastDrawnRef.current) * 5);
      lastDrawnRef.current = angleDeg;
      bars(ink, (deg) => {
        const behind = (((angleDeg - deg) % 360) + 360) % 360;
        return behind < trail ? 0.14 + 0.5 * (1 - behind / trail) : 0.14;
      });

      // 2. Zona que gana: recortada en su angulo exacto, no redondeada a la marca mas cercana
      if (calculation) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, outer + 4, rad(start - 90), rad(end - 90));
        ctx.closePath();
        ctx.clip();
        bars(win, () => 1);
        ctx.restore();
      }

      // 3. Linea interior: el mismo sector, legible aunque sea de un grado
      ctx.lineCap = 'butt';
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.14;
      ctx.beginPath();
      ctx.arc(0, 0, inner - 9, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (calculation) {
        ctx.lineWidth = 4;
        ctx.strokeStyle = win;
        ctx.beginPath();
        ctx.arc(0, 0, inner - 9, rad(start - 90), rad(end - 90));
        ctx.stroke();
      }

      // Un punto por cada marca que suena al pasar el puntero
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.35;
      for (let deg = 0; deg < 360; deg += UPGRADE_TICK_DEG) {
        ctx.beginPath();
        ctx.arc((inner - 18) * Math.sin(rad(deg)), (inner - 18) * Math.cos(rad(deg)), 1.5, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 4. Centro: la probabilidad manda, el multiplicador acompana
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (calculation) {
        ctx.fillStyle = ink;
        ctx.font = `600 46px ${font}`;
        ctx.fillText(`${formatPercent(calculation.winPercentage, lang)}%`, 0, -8);
        ctx.font = `500 18px ${font}`;
        ctx.globalAlpha = 0.7;
        ctx.fillText(`${formatMultiplier(calculation.multiplier, lang)}x`, 0, 30);
        ctx.globalAlpha = 1;
      } else {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 5;
        ctx.strokeStyle = ink;
        for (const [y, alpha] of [
          [-14, 0.45],
          [8, 0.2],
        ]) {
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.moveTo(-20, y + 10);
          ctx.lineTo(0, y - 10);
          ctx.lineTo(20, y + 10);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // 5. Puntero: por fuera del aro, con un hilo que cruza las marcas para leer el borde.
      // Toma el color de la zona sobre la que esta, sin adelantar el resultado.
      const color = calculation && inSector(angleDeg, start, end) ? win : ink;
      ctx.rotate(rad(angleDeg));
      ctx.lineCap = 'butt';
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(0, -inner + 4);
      ctx.lineTo(0, -outer - 6);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -outer - 4);
      ctx.lineTo(-9, -outer - 19);
      ctx.lineTo(9, -outer - 19);
      ctx.closePath();
      ctx.fill();
    },
    [calculation, lang]
  );

  // Redibujar rueda estática al montar o cambiar cálculos
  useEffect(() => {
    if (!canvasRef.current) return;
    const redraw = () => drawWheel(currentAngleRef.current);
    redraw();
    // El canvas no se entera solo del cambio de tema ni de que la fuente termino de cargar.
    document.fonts.ready.then(redraw);
    const themeObserver = new MutationObserver(redraw);
    themeObserver.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => themeObserver.disconnect();
  }, [drawWheel]);

  // Todo lo que el giro lee va por ref: el padre recrea los callbacks en cada render y, como
  // dependencia, reiniciaría el giro a mitad de camino.
  const live = useRef({ drawWheel, onSpinEnd, targetRollAngle, outcome, targetRarity });
  live.current = { drawWheel, onSpinEnd, targetRollAngle, outcome, targetRarity };

  const ready = isSpinning && targetRollAngle !== null;

  // Misma secuencia que el carrete de cajas (useChestReelSequence): preparar el clip, sonar el
  // desbloqueo, 1 s de ventaja, ticks agendados de antemano y revelado a +REEL_REVEAL_DELAY_MS.
  // No se usa el hook porque el cierre distingue ganar (revelado) de perder (sonido propio).
  useEffect(() => {
    if (!ready) return;

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let cancelTicks: (() => void) | null = null;
    let stopUnlock: (() => void) | null = null;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const startAngle = currentAngleRef.current;
    const plan = planUpgradeSpin(startAngle, live.current.targetRollAngle ?? 0);

    const finish = () => {
      currentAngleRef.current = plan.finalAngle;
      live.current.drawWheel(plan.finalAngle);
      if (live.current.outcome === 'won') soundFX.playReveal(toRarity(live.current.targetRarity));
      else soundFX.playUpgradeLoss();
      live.current.onSpinEnd?.();
    };

    if (reduced) {
      timers.push(setTimeout(finish, 0));
    } else {
      const animate = (t0: number) => {
        const step = (now: number) => {
          const progress = Math.min(1, (now - t0) / UPGRADE_SPIN_MS);
          live.current.drawWheel(startAngle + plan.totalDelta * spinProgressAt(progress));
          if (progress < 1) {
            animFrameRef.current = requestAnimationFrame(step);
          } else {
            live.current.drawWheel(plan.finalAngle);
            timers.push(setTimeout(finish, REEL_REVEAL_DELAY_MS));
          }
        };
        animFrameRef.current = requestAnimationFrame(step);
      };

      const startSpin = (unlockPlayed: boolean) => {
        // Doble frame: el primero pinta el dial quieto y en el segundo arrancan juntos el
        // reloj de audio de los ticks y el de la animación.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (cancelled) return;
            if (!unlockPlayed) soundFX.playUpgradeWhoosh();
            cancelTicks = soundFX.scheduleReelTicks(plan.tickTimes);
            animate(performance.now());
          })
        );
      };

      prepareReelMedia([]).then(() => {
        if (cancelled) return;
        stopUnlock = soundFX.playCaseUnlockClip();
        if (stopUnlock) timers.push(setTimeout(() => startSpin(true), REEL_UNLOCK_LEAD_MS));
        else startSpin(false);
      });
    }

    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
      if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current);
      cancelTicks?.();
      stopUnlock?.();
    };
  }, [ready]);

  // El contenedor escala con el ancho disponible (360 px de pantalla no admiten 320 fijos
  // mas el padding de la tarjeta); el bitmap interno queda en 640 px.
  return (
    <div className={`upgrade-wheel-canvas-container ${className}`}>
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: canvas decorativo, no enfocable (decision 13) */}
      <canvas
        ref={canvasRef}
        width={640}
        height={640}
        aria-hidden="true"
        className="upgrade-wheel-canvas"
      />
    </div>
  );
}
