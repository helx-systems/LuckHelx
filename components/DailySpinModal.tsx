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
import { barsPath, RING, TUBE_LAYERS } from '@/lib/wheel-ring';
import { useI18n } from './I18nProvider';
import { IconClose, IconDice } from './Icons';
import Modal from './Modal';
import WheelFrame from './WheelFrame';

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
const SECTORS = DAILY_REWARDS.map((reward) => {
  const { start, end } = sectorOf(reward.type);
  return { reward, start, end, bars: barsPath(start, end) };
});
const PEG_ANGLES = Array.from({ length: 360 / PEG_PITCH_DEG }, (_, i) => i * PEG_PITCH_DEG);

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
          maxWidth: '620px',
          width: '100%',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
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
              fontSize: 'var(--text-lg)',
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
                padding: '0.375rem',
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

        <p
          style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)', margin: '0 0 1.25rem' }}
        >
          {t('spin.intro')}
        </p>

        <div className="daily-stage stage-dark" aria-hidden="true">
          <WheelFrame
            state={result ? 'won' : busy ? 'spin' : canSpin ? 'ready' : 'idle'}
            light={
              result ? REWARD_COLOR[getDailyReward(result.rewardType).rarity] : 'var(--accent-xp)'
            }
          >
            {/* El recorte evita que las esquinas del cuadrado que gira desborden la ventana */}
            <div className="wheel-layer" style={{ overflow: 'hidden', borderRadius: '50%' }}>
              <svg
                width="100%"
                height="100%"
                viewBox={`${-RING.center} ${-RING.center} ${RING.size} ${RING.size}`}
                style={{
                  display: 'block',
                  transform: `rotate(${rotated ? targetDeg : 0}deg)`,
                  transition: reduced ? 'none' : `transform ${SPIN_DURATION_MS}ms ${SPIN_EASING}`,
                }}
              >
                {/* Los demas sectores bajan de opacidad cuando se resuelve el premio */}
                {SECTORS.map(({ reward, start, end, bars }) => {
                  const mid = (start + end) / 2;
                  const dimmed = winnerType !== undefined && winnerType !== reward.type;
                  const labelY = -RING.inner + 30;
                  return (
                    <g
                      key={reward.type}
                      opacity={dimmed ? 0.16 : 1}
                      style={{ transition: 'opacity 0.3s ease' }}
                    >
                      {TUBE_LAYERS.map(({ width, alpha, core }) => (
                        <path
                          key={width}
                          d={bars}
                          fill="none"
                          stroke={core ? '#fff' : REWARD_COLOR[reward.rarity]}
                          strokeWidth={width}
                          strokeOpacity={alpha}
                          strokeLinecap="round"
                        />
                      ))}
                      <g transform={`rotate(${mid})`}>
                        {/* Contrarrota sobre su propio centro con la misma transición que la rueda */}
                        <g
                          style={{
                            transform: `rotate(${labelUprightDeg(mid, rotated ? targetDeg : 0)}deg)`,
                            transformOrigin: `0px ${labelY}px`,
                            transition: reduced
                              ? 'none'
                              : `transform ${SPIN_DURATION_MS}ms ${SPIN_EASING}`,
                          }}
                        >
                          <text
                            y={labelY}
                            fill="var(--text-main)"
                            fontSize="20"
                            fontWeight="600"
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

                {/* Un punto cada 18 grados: cada uno que pasa bajo el puntero suena como un tick */}
                {PEG_ANGLES.map((deg) => (
                  <circle
                    key={deg}
                    cy={-RING.inner + 8}
                    r="1.5"
                    fill="var(--text-dim)"
                    transform={`rotate(${deg})`}
                  />
                ))}
              </svg>
            </div>

            <div className="wheel-pointer" />
            <div className="wheel-hub wheel-hub-small">
              {result ? (
                <strong>+{fmtXp(result.xpAwarded)}</strong>
              ) : (
                <IconDice size={34} color="var(--accent-xp)" />
              )}
            </div>
          </WheelFrame>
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
            gap: '0.375rem 1rem',
            fontSize: 'var(--text-sm)',
            color: 'var(--text-muted)',
          }}
        >
          {DAILY_REWARDS.map((reward) => (
            <li
              key={reward.type}
              style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}
            >
              <span
                aria-hidden="true"
                className="stage-dark"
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
                borderRadius: 'var(--radius-lg)',
                padding: '0.75rem 1rem',
                marginBottom: '1.25rem',
              }}
            >
              <span
                style={{
                  fontSize: 'var(--text-xs)',
                  color: 'var(--accent-primary)',
                  fontWeight: 600,
                }}
              >
                {t('spin.won')}
              </span>
              <div
                style={{
                  fontSize: 'var(--text-lg)',
                  fontWeight: 600,
                  color: 'var(--accent-xp)',
                  margin: '0.25rem 0',
                }}
              >
                +{fmtXp(result.xpAwarded)} XP
              </div>
              <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                {t('spin.credited')}
              </span>
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            style={{ color: 'var(--error)', fontSize: 'var(--text-sm)', marginBottom: '1rem' }}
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
              padding: '0.75rem',
              fontSize: 'var(--text-md)',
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
              padding: '0.75rem',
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
