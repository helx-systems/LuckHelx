'use client';

import { useCallback, useEffect, useRef } from 'react';
import { spinProgressAt } from '@/lib/chest-reel';
import { useChestReelSequence } from '@/lib/chest-reel-sequence';
import { soundFX } from '@/lib/sound';
import type { UpgradeCalculation, UpgradeOutcome } from '@/lib/upgrade';
import { formatMultiplier, formatPercent } from '@/lib/upgrade-math';
import { planUpgradeSpin, toRarity, UPGRADE_SPIN_MS, UPGRADE_TICK_DEG } from '@/lib/upgrade-wheel';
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
  const animFrameRef = useRef<number | null>(null);

  // Dibuja el estado completo del Canvas en un ángulo dado de la flecha
  const drawWheel = useCallback(
    (angleDeg: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // canvas no resuelve var(): se leen los tokens del tema activo. El escenario es oscuro
      // en los dos temas (--reel-*), igual que el carrete de cajas.
      const css = getComputedStyle(document.documentElement);
      const token = (name: string) => css.getPropertyValue(name).trim();
      const moss = token('--accent-primary');
      const stageBg = token('--reel-bg');
      const hubBg = token('--reel-cell');
      const ink = token('--reel-text');
      const marker = token('--reel-marker');
      const width = canvas.width;
      const height = canvas.height;
      const cx = width / 2;
      const cy = height / 2;
      const radius = width / 2 - 20;

      ctx.clearRect(0, 0, width, height);

      // 1. Fondo del dial / sector de pérdida
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
      ctx.fillStyle = stageBg;
      ctx.fill();
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 6;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.restore();

      // 2. Sector de victoria
      // 0 grados es las 12 en punto (-Math.PI / 2)
      if (calculation) {
        const startAngleRad = (calculation.sectorStartAngle * Math.PI) / 180 - Math.PI / 2;
        const endAngleRad = (calculation.sectorEndAngle * Math.PI) / 180 - Math.PI / 2;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius - 2, startAngleRad, endAngleRad, false);
        ctx.closePath();

        ctx.fillStyle = moss;
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = moss;
        ctx.stroke();
        ctx.restore();
      }

      // 3. Marcas perimetrales de precisión (cada UPGRADE_TICK_DEG grados)
      ctx.save();
      ctx.strokeStyle = ink;
      for (let i = 0; i < 360 / UPGRADE_TICK_DEG; i++) {
        const rad = (i * UPGRADE_TICK_DEG * Math.PI) / 180 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(cx + (radius - 4) * Math.cos(rad), cy + (radius - 4) * Math.sin(rad));
        ctx.lineTo(cx + (radius - 14) * Math.cos(rad), cy + (radius - 14) * Math.sin(rad));
        ctx.globalAlpha = i % 2 === 0 ? 0.55 : 0.28;
        ctx.lineWidth = i % 2 === 0 ? 3 : 1.5;
        ctx.stroke();
      }
      ctx.restore();

      // 4. Borde exterior con bisel
      ctx.save();
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius + 4, 0, 2 * Math.PI);
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // 5. Centro fijo con porcentaje y multiplicador
      const hubRadius = radius * 0.46;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, hubRadius, 0, 2 * Math.PI);
      ctx.fillStyle = hubBg;
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 3;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.restore();

      // Texto de probabilidad y multiplicador, bajo el eje de la aguja para que no lo tape
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 42px monospace';
      ctx.fillStyle = moss;
      ctx.fillText(
        calculation ? `${formatPercent(calculation.winPercentage, lang)}%` : '—',
        cx,
        cy + 40
      );
      if (calculation) {
        ctx.font = '700 26px monospace';
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = ink;
        ctx.fillText(`${formatMultiplier(calculation.multiplier, lang)}x`, cx, cy + 82);
      }
      ctx.restore();

      // 6. La flecha giratoria
      // angleDeg: 0° apunta a las 12 en punto
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((angleDeg * Math.PI) / 180);

      // Sombra de la aguja
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 3;

      // Cuerpo de la aguja
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(-2, -radius + 32);
      ctx.lineTo(2, -radius + 32);
      ctx.lineTo(4, 0);
      ctx.fillStyle = marker;
      ctx.fill();

      // Punta triangular, con contorno claro para que se lea sobre el sector verde
      ctx.beginPath();
      ctx.moveTo(0, -radius + 6);
      ctx.lineTo(-11, -radius + 30);
      ctx.lineTo(11, -radius + 30);
      ctx.closePath();
      ctx.fillStyle = marker;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink;
      ctx.stroke();

      // Perno central
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, 2 * Math.PI);
      ctx.fillStyle = hubBg;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = marker;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, 2 * Math.PI);
      ctx.fillStyle = marker;
      ctx.fill();

      ctx.restore();
    },
    [calculation, lang]
  );

  // Redibujar rueda estática al montar o cambiar cálculos
  useEffect(() => {
    drawWheel(currentAngleRef.current);
  }, [drawWheel]);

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
