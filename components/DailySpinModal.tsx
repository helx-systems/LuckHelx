'use client';

import { useEffect, useRef, useState } from 'react';
import { reelTickTimes, SPIN_EASING } from '@/lib/chest-reel';
import { useChestReelSequence } from '@/lib/chest-reel-sequence';
import type { DailySpinResult } from '@/lib/daily-spin';
import {
  DAILY_REWARDS,
  getDailyReward,
  labelUprightDeg,
  PEG_PITCH_DEG,
  SPIN_DURATION_MS,
  sectorOf,
  wheelTargetAngle,
} from '@/lib/daily-spin-wheel';
import type { Rarity } from '@/lib/rewards';
import { soundFX } from '@/lib/sound';
import { useI18n } from './I18nProvider';
import { IconClose, IconDice } from './Icons';
import Modal from './Modal';

interface DailySpinModalProps {
  isOpen: boolean;
  canSpin: boolean;
  onClose: () => void;
  onSpinCompleted: () => void;
}

const REWARD_COLOR: Record<Rarity, string> = {
  common: 'var(--rarity-common)',
  rare: 'var(--rarity-rare)',
  epic: 'var(--rarity-epic)',
  legendary: 'var(--rarity-legendary)',
};

// Sectores proporcionales a la probabilidad (180/108/54/18 grados): la rueda es su propia tabla.
const SECTORS = DAILY_REWARDS.map((reward) => ({ reward, ...sectorOf(reward.type) }));
const PEG_ANGLES = Array.from({ length: 360 / PEG_PITCH_DEG }, (_, i) => i * PEG_PITCH_DEG);

function polarToCartesian(
  centerX: number,
  centerY: number,
  radius: number,
  angleInDegrees: number
) {
  // 0 grados = arriba (12 en punto). Ángulos crecen en sentido horario.
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

function describeArc(x: number, y: number, radius: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(x, y, radius, endAngle);
  const end = polarToCartesian(x, y, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${x} ${y} L ${end.x} ${end.y} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${start.x} ${start.y} Z`;
}

// El giro se renueva a la medianoche local (misma regla que localDayKey).
function nextSpinText(locale: string, template: (day: string, time: string) => string): string {
  const next = new Date();
  next.setHours(24, 0, 0, 0);
  const day = next.toLocaleDateString(locale, { weekday: 'long' });
  const time = next.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return template(day, time);
}

export default function DailySpinModal({
  isOpen,
  canSpin,
  onClose,
  onSpinCompleted,
}: DailySpinModalProps) {
  const { t, locale, fmtXp } = useI18n();
  const [requesting, setRequesting] = useState(false);
  // Respuesta del servidor ya acreditada; arranca la secuencia de la rueda.
  const [pending, setPending] = useState<DailySpinResult | null>(null);
  const [targetDeg, setTargetDeg] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [result, setResult] = useState<DailySpinResult | null>(null);
  const [error, setError] = useState('');
  const acceptRef = useRef<HTMLButtonElement>(null);

  // Antes de cualquier return: el hook no puede depender de isOpen.
  const { spinning, landed } = useChestReelSequence({
    ready: pending !== null,
    imageUrls: [],
    spinDurationMs: SPIN_DURATION_MS,
    winnerRarity: pending ? getDailyReward(pending.rewardType).rarity : 'common',
    voice: 'daily',
    onReveal: () => {
      if (pending) soundFX.playDailyReveal(getDailyReward(pending.rewardType).rarity);
    },
    getTickTimes: () =>
      reelTickTimes(SPIN_DURATION_MS, {
        pitchPx: PEG_PITCH_DEG,
        markerStartPx: 0,
        targetOffset: targetDeg,
      }),
    onDone: () => {
      setResult(pending);
      onSpinCompleted();
    },
  });

  useEffect(() => {
    if (!isOpen) {
      setRequesting(false);
      setPending(null);
      setResult(null);
      setError('');
      setTargetDeg(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (result) acceptRef.current?.focus();
  }, [result]);

  if (!isOpen) return null;

  const busy = requesting || (pending !== null && !result);

  async function handleSpin() {
    if (busy || !canSpin) return;
    setRequesting(true);
    setError('');
    setResult(null);

    try {
      const res = await fetch('/api/daily-spin', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error ?? t('spin.error'));
        setRequesting(false);
        return;
      }
      setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      setTargetDeg(wheelTargetAngle(data.rewardType, 0, Math.random()));
      setRequesting(false);
      setPending(data);
    } catch {
      setError(t('spin.errorProcess'));
      setRequesting(false);
    }
  }

  const rotated = spinning || landed;
  const winnerType = result?.rewardType;

  return (
    <Modal onClose={busy ? () => {} : onClose} labelledBy="daily-spin-title">
      <div
        className="modal-dialog"
        style={{
          maxWidth: 'min(620px, 95vw)',
          width: '95vw',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '8px',
          textAlign: 'center',
          padding: 'clamp(1rem, 3vw, 1.5rem)',
          position: 'relative',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '0.75rem',
          }}
        >
          <h2
            id="daily-spin-title"
            style={{
              fontSize: '1.35rem',
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontWeight: 600,
            }}
          >
            <IconDice size={24} color="var(--accent-xp)" /> {t('spin.title')}
          </h2>
          {!busy && (
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '0.4rem',
                minWidth: '44px',
                minHeight: '44px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label={t('spin.close')}
            >
              <IconClose size={20} />
            </button>
          )}
        </div>

        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', margin: '0 0 1.25rem' }}>
          {t('spin.intro')}
        </p>

        {/* Ruleta Wheel Visual Graphic */}
        <div
          style={{
            position: 'relative',
            width: 'clamp(280px, min(82vw, 44vh), 480px)',
            height: 'clamp(280px, min(82vw, 44vh), 480px)',
            margin: '0 auto 1.5rem',
          }}
        >
          {/* Puntero indicador arriba (12 en punto) */}
          <div
            style={{
              position: 'absolute',
              top: '-12px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 10,
              filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.8))',
            }}
            aria-hidden="true"
          >
            <svg width="32" height="32" viewBox="0 0 32 32">
              <polygon
                points="4,2 28,2 16,28"
                fill="var(--accent-xp)"
                stroke="var(--text-main)"
                strokeWidth="2.5"
              />
            </svg>
          </div>

          {/* Rueda giratoria SVG */}
          <div
            aria-hidden="true"
            style={{
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              boxShadow: '0 6px 24px rgba(0, 0, 0, 0.35)',
              transform: `rotate(${rotated ? targetDeg : 0}deg)`,
              transition: reduced ? 'none' : `transform ${SPIN_DURATION_MS}ms ${SPIN_EASING}`,
              overflow: 'hidden',
            }}
          >
            <svg width="100%" height="100%" viewBox="0 0 360 360" style={{ display: 'block' }}>
              <defs>
                <radialGradient id="wheel-center-gradient" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="var(--bg-card)" />
                  <stop offset="100%" stopColor="var(--bg)" />
                </radialGradient>
              </defs>

              {/* Borde exterior */}
              <circle
                cx="180"
                cy="180"
                r="176"
                fill="var(--bg)"
                stroke="var(--border)"
                strokeWidth="6"
              />

              {/* Sectores: los demás bajan de opacidad cuando se resuelve el premio */}
              {SECTORS.map(({ reward, start, end }) => {
                const mid = (start + end) / 2;
                const dimmed = winnerType !== undefined && winnerType !== reward.type;
                return (
                  <g key={reward.type} opacity={dimmed ? 0.35 : 1}>
                    <path
                      d={describeArc(180, 180, 172, start, end)}
                      fill={REWARD_COLOR[reward.rarity]}
                      stroke="var(--bg)"
                      strokeWidth="2.5"
                    />
                    <g transform={`rotate(${mid}, 180, 180)`}>
                      {/* Contrarrota sobre su propio centro con la misma transición que la rueda */}
                      <g
                        style={{
                          transform: `rotate(${labelUprightDeg(mid, rotated ? targetDeg : 0)}deg)`,
                          transformOrigin: '180px 66px',
                          transition: reduced
                            ? 'none'
                            : `transform ${SPIN_DURATION_MS}ms ${SPIN_EASING}`,
                        }}
                      >
                        <text
                          x="180"
                          y="66"
                          fill="var(--on-accent)"
                          fontSize="22"
                          fontWeight="900"
                          fontFamily="var(--font-mono, monospace)"
                          textAnchor="middle"
                          dominantBaseline="central"
                        >
                          {fmtXp(reward.xpUnits)}
                        </text>
                      </g>
                    </g>
                  </g>
                );
              })}

              {/* Clavijas cada 18 grados: cada una que pasa bajo el puntero suena como un tick */}
              {PEG_ANGLES.map((deg) => {
                const p = polarToCartesian(180, 180, 167, deg);
                return (
                  <circle
                    key={deg}
                    cx={p.x}
                    cy={p.y}
                    r="3"
                    fill="var(--bg)"
                    stroke="var(--text-muted)"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Centro de la rueda */}
              <circle
                cx="180"
                cy="180"
                r="38"
                fill="url(#wheel-center-gradient)"
                stroke="var(--accent-xp)"
                strokeWidth="4"
              />
              <circle cx="180" cy="180" r="8" fill="var(--accent-xp)" />
            </svg>
          </div>
        </div>

        {/* Leyenda fuera del SVG: es lo que leen los lectores de pantalla (la rueda es aria-hidden) */}
        <ul
          aria-label={t('spin.prizes')}
          style={{
            listStyle: 'none',
            margin: '0 0 1.25rem',
            padding: 0,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '0.4rem 1rem',
            fontSize: '0.82rem',
            color: 'var(--text-muted)',
          }}
        >
          {DAILY_REWARDS.map((reward) => (
            <li key={reward.type} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span
                aria-hidden="true"
                style={{
                  width: '0.8rem',
                  height: '0.8rem',
                  borderRadius: '2px',
                  background: REWARD_COLOR[reward.rarity],
                }}
              />
              <span>
                {fmtXp(reward.xpUnits)} XP · {reward.probability}%
                {reward.type === 'jackpot' ? ` ${t('spin.jackpot')}` : ''}
              </span>
            </li>
          ))}
        </ul>

        {/* Resultado tras el giro */}
        <div role="status" aria-live="polite">
          {result && (
            <div
              style={{
                background: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                border: '1px solid var(--accent-primary)',
                borderRadius: '6px',
                padding: '0.85rem 1rem',
                marginBottom: '1.25rem',
              }}
            >
              <span
                style={{
                  fontSize: '0.78rem',
                  color: 'var(--accent-primary)',
                  fontWeight: 600,
                }}
              >
                {t('spin.won')}
              </span>
              <div
                style={{
                  fontSize: '1.3rem',
                  fontWeight: 600,
                  color: 'var(--accent-xp)',
                  margin: '0.2rem 0',
                }}
              >
                +{fmtXp(result.xpAwarded)} XP
              </div>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {t('spin.credited')}
              </span>
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            style={{ color: 'var(--error)', fontSize: '0.85rem', marginBottom: '1rem' }}
          >
            {error}
          </p>
        )}

        {!result ? (
          <button
            type="button"
            className="btn"
            style={{
              width: '100%',
              padding: '0.8rem',
              fontSize: '1rem',
              fontWeight: 600,
              background: canSpin && !busy ? 'var(--accent-xp)' : 'var(--bg)',
              color: canSpin && !busy ? 'var(--on-accent)' : 'var(--text-muted)',
              cursor: canSpin && !busy ? 'pointer' : 'not-allowed',
            }}
            onClick={handleSpin}
            disabled={busy || !canSpin}
          >
            {busy
              ? t('spin.spinning')
              : canSpin
                ? t('spin.go')
                : t('spin.already', {
                    when: nextSpinText(locale, (day, time) => t('spin.nextAt', { day, time })),
                  })}
          </button>
        ) : (
          <button
            ref={acceptRef}
            type="button"
            className="btn"
            style={{
              width: '100%',
              padding: '0.8rem',
              fontWeight: 600,
              background: 'var(--accent-primary)',
              color: 'var(--on-accent)',
            }}
            onClick={onClose}
          >
            {t('spin.accept')}
          </button>
        )}
      </div>
    </Modal>
  );
}
