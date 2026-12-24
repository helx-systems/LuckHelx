'use client';

import { useCallback, useEffect, useRef } from 'react';
import { spinProgressAt } from '@/lib/chest-reel';
import { useChestReelSequence } from '@/lib/chest-reel-sequence';
import { soundFX } from '@/lib/sound';
import type { UpgradeCalculation, UpgradeOutcome } from '@/lib/upgrade';
import { formatMultiplier, formatPercent } from '@/lib/upgrade-math';
import { planUpgradeSpin, toRarity, UPGRADE_SPIN_MS, UPGRADE_TICK_DEG } from '@/lib/upgrade-wheel';
import { barsPath, RING, RING_BARS, TUBE_LAYERS } from '@/lib/wheel-ring';
import { useI18n } from '../I18nProvider';
import WheelFrame, { type WheelState } from '../WheelFrame';

// Radio del cubo central (.wheel-hub), en unidades del lienzo de 360.
const HUB_RADIUS = 74;

export interface UpgradeWheelProps {
  state: WheelState;
  /** Color de la rareza del objetivo: enciende la zona que gana. */
  light: string;
  /** null: sin entrada u objetivo valido; el dial se dibuja sin sector ni cifras. */
  calculation: UpgradeCalculation | null;
  isSpinning: boolean;
  targetRollAngle: number | null; // Ángulo [0, 360) calculado por el servidor
  outcome: UpgradeOutcome | null;
  /** Rareza del objetivo (cruda, puede ser null): decide el sonido de revelado al ganar. */
  targetRarity?: string | null;
  onSpinEnd?: () => void;
}

export default function UpgradeWheel({
  state,
  light,
  calculation,
  isSpinning,
  targetRollAngle,
  outcome,
  targetRarity = null,
  onSpinEnd,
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
      const css = getComputedStyle(canvas);
      const token = (name: string) => css.getPropertyValue(name).trim();
      const light = token('--light');
      const ink = token('--text-main');
      const { center, outer, inner } = RING;
      const rad = (deg: number) => (deg * Math.PI) / 180;
      const start = calculation?.sectorStartAngle ?? 0;
      const end = calculation?.sectorEndAngle ?? 0;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(canvas.width / RING.size, canvas.height / RING.size);
      ctx.translate(center, center);
      ctx.lineCap = 'round';

      // 1. Tubos apagados
      const allBars = new Path2D(barsPath());
      ctx.strokeStyle = ink;
      ctx.lineWidth = RING.barWidth;
      ctx.globalAlpha = 0.11;
      ctx.stroke(allBars);
      ctx.globalAlpha = 1;

      // 2. Zona que gana: recortada en su angulo exacto, no redondeada a la marca mas cercana
      if (calculation) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, outer + 8, rad(start - 90), rad(end - 90));
        ctx.closePath();
        ctx.clip();
        for (const { width, alpha, core } of TUBE_LAYERS) {
          ctx.globalAlpha = alpha;
          ctx.lineWidth = width;
          ctx.strokeStyle = core ? '#fff' : light;
          ctx.stroke(allBars);
        }
        ctx.restore();
      }

      // 3. Estela: los tubos que la aguja acaba de cruzar quedan al rojo vivo un instante
      const trail = Math.min(90, Math.max(0, angleDeg - lastDrawnRef.current) * 6);
      lastDrawnRef.current = angleDeg;
      if (trail > 1) {
        ctx.strokeStyle = '#fff4d6';
        ctx.lineWidth = RING.barWidth + 1;
        for (const deg of RING_BARS) {
          const behind = (((angleDeg - deg) % 360) + 360) % 360;
          if (behind >= trail) continue;
          ctx.globalAlpha = 0.9 * (1 - behind / trail) ** 2;
          ctx.stroke(new Path2D(barsPath(deg - 1, deg + 1)));
        }
        ctx.globalAlpha = 1;
      }

      // 4. Filo interior: el mismo sector, legible aunque sea de un grado
      ctx.lineCap = 'butt';
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.12;
      ctx.beginPath();
      ctx.arc(0, 0, inner - 8, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (calculation) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = light;
        ctx.beginPath();
        ctx.arc(0, 0, inner - 8, rad(start - 90), rad(end - 90));
        ctx.stroke();
      }
      // Un punto por cada marca que suena al pasar la aguja
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.3;
      for (let deg = 0; deg < 360; deg += UPGRADE_TICK_DEG) {
        ctx.beginPath();
        ctx.arc((inner - 16) * Math.sin(rad(deg)), (inner - 16) * Math.cos(rad(deg)), 1.4, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 5. Aguja afilada: nace detras del cubo central y cruza los tubos
      ctx.rotate(rad(angleDeg));
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, -outer - 7);
      ctx.lineTo(7, -HUB_RADIUS);
      ctx.lineTo(-7, -HUB_RADIUS);
      ctx.closePath();
      ctx.fillStyle = '#fff4d6';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(0, -outer - 7);
      ctx.lineTo(7, -HUB_RADIUS);
      ctx.lineTo(0, -HUB_RADIUS);
      ctx.closePath();
      ctx.fillStyle = '#c9a869';
      ctx.fill();
    },
    [calculation]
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
  }, [drawWheel, light]);

  // El giro lee por ref: el padre recrea los callbacks en cada render.
  const live = useRef({ drawWheel, onSpinEnd, targetRollAngle, outcome, targetRarity });
  live.current = { drawWheel, onSpinEnd, targetRollAngle, outcome, targetRarity };

  const ready = isSpinning && targetRollAngle !== null;

  // Recorrido de este giro: se calcula una vez y arranca donde quedó la aguja.
  const planRef = useRef<ReturnType<typeof planUpgradeSpin> | null>(null);
  const startRef = useRef(0);
  const plan = () => {
    if (!planRef.current) {
      startRef.current = currentAngleRef.current;
      planRef.current = planUpgradeSpin(startRef.current, live.current.targetRollAngle ?? 0);
    }
    return planRef.current;
  };
  const stopAnimation = () => {
    if (animFrameRef.current !== null) cancelAnimationFrame(animFrameRef.current);
  };

  useEffect(() => {
    if (!ready) return;
    return () => {
      stopAnimation();
      planRef.current = null;
    };
  }, [ready]);

  useChestReelSequence({
    ready,
    imageUrls: [],
    spinDurationMs: UPGRADE_SPIN_MS,
    voice: 'upgrade',
    winnerRarity: toRarity(targetRarity),
    getTickTimes: () => plan().tickTimes,
    onSpinStart: () => {
      const { totalDelta } = plan();
      const t0 = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - t0) / UPGRADE_SPIN_MS);
        live.current.drawWheel(startRef.current + totalDelta * spinProgressAt(progress));
        if (progress < 1) animFrameRef.current = requestAnimationFrame(step);
      };
      animFrameRef.current = requestAnimationFrame(step);
    },
    onReveal: () =>
      soundFX.playUpgradeResult(
        live.current.outcome === 'won',
        toRarity(live.current.targetRarity)
      ),
    onDone: () => {
      stopAnimation();
      currentAngleRef.current = plan().finalAngle;
      live.current.drawWheel(currentAngleRef.current);
      live.current.onSpinEnd?.();
    },
  });

  return (
    <div className="upgrade-wheel" aria-hidden="true">
      <WheelFrame state={state} light={light}>
        <canvas ref={canvasRef} width={760} height={760} className="wheel-layer" />
        <div className="wheel-hub">
          <strong>
            {calculation ? `${formatPercent(calculation.winPercentage, lang)}%` : '0%'}
          </strong>
          <span>{calculation ? `${formatMultiplier(calculation.multiplier, lang)}x` : '—'}</span>
        </div>
      </WheelFrame>
    </div>
  );
}
