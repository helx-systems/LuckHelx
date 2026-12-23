'use client';

import { useCallback, useMemo } from 'react';
import type { MessageKey } from '@/lib/i18n';
import {
  calculatePremierRating,
  derivePremierStatsFromTasks,
  type PremierRatingProgress,
} from '@/lib/ranks';
import { soundFX } from '@/lib/sound';
import { useI18n } from './I18nProvider';
import { IconLightning, IconTrendingDown } from './Icons';

export interface PremierRatingBadgeProps {
  /**
   * Valor de rating directo o progreso completo.
   */
  rating?: number;
  progress?: PremierRatingProgress;
  tasks?: Array<{ completed_at: string | null; status: string }>;
  xpUnits?: number;
  dailyQuestsCompleted?: number;
  /**
   * Modo compacto para el Header o barras superiores.
   */
  compact?: boolean;
  /**
   * Callback interactivo opcional al hacer click.
   */
  onClick?: () => void;
  /**
   * Si es true, reproduce sonido de promoción cuando se activa.
   */
  playSound?: boolean;
  className?: string;
}

export default function PremierRatingBadge({
  rating,
  progress: customProgress,
  tasks,
  xpUnits = 0,
  dailyQuestsCompleted = 0,
  compact = false,
  onClick,
  playSound = false,
  className = '',
}: PremierRatingBadgeProps) {
  const { t, locale } = useI18n();
  const tn = useCallback((tr: { id: string }) => t(`premier.${tr.id}` as MessageKey), [t]);
  const currentProgress = useMemo<PremierRatingProgress>(() => {
    if (customProgress) return customProgress;

    if (tasks && tasks.length > 0) {
      return derivePremierStatsFromTasks(tasks, xpUnits, new Date(), dailyQuestsCompleted);
    }

    if (typeof rating === 'number') {
      return calculatePremierRating({
        basePoints: rating,
        weeklyCompletedTasks: 0,
        streakDays: 0,
      });
    }

    // Default: Calibrating novice
    return calculatePremierRating({
      weeklyCompletedTasks: 0,
      streakDays: 0,
    });
  }, [customProgress, tasks, xpUnits, dailyQuestsCompleted, rating]);

  const {
    rating: effectiveRating,
    tier,
    nextTier,
    progressPercent,
    isDecayed,
    decayAmount,
    daysInactive,
    streakMultiplier,
    formattedRating,
  } = currentProgress;

  const handleClick = () => {
    if (playSound) {
      soundFX.playRankPromotionSound();
    }
    if (onClick) {
      onClick();
    }
  };

  const tooltipText = useMemo(() => {
    const parts = [
      t('premier.tipTitle', { rating: formattedRating }),
      t('premier.tipBand', { name: tn(tier), tier: tier.tier }),
      t('premier.tipStreak', { mult: streakMultiplier.toFixed(2) }),
    ];

    if (nextTier) {
      const ptsToNext = nextTier.minRating - effectiveRating;
      parts.push(
        t('premier.tipToNext', { pts: ptsToNext.toLocaleString(locale), name: tn(nextTier) })
      );
    } else {
      parts.push(t('premier.tipMax'));
    }

    if (isDecayed) {
      parts.push(
        t('premier.tipDecay', {
          pts: decayAmount.toLocaleString(locale),
          days: daysInactive,
        })
      );
    } else if (daysInactive === 2) {
      parts.push(t('premier.tipWarn'));
    }

    return parts.join(' • ');
  }, [
    formattedRating,
    tier,
    streakMultiplier,
    nextTier,
    effectiveRating,
    isDecayed,
    decayAmount,
    daysInactive,
    tn,
    t,
    locale,
  ]);

  if (compact) {
    return (
      // biome-ignore lint/a11y/useAriaPropsSupportedByRole: el role es button o group segun onClick y los dos admiten aria-label; biome no evalua el ternario.
      <div
        className={`premier-rating-badge compact ${className}`}
        // Sin onClick (el header) no es un boton: anunciarlo como tal promete una accion que no
        // existe. Como group sigue leyendose el aria-label con el rating.
        role={onClick ? 'button' : 'group'}
        tabIndex={onClick ? 0 : undefined}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (onClick && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            handleClick();
          }
        }}
        title={tooltipText}
        aria-label={t('premier.badgeAria', {
          rating: formattedRating,
          name: tn(tier),
          pct: progressPercent,
        })}
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: '2px',
          padding: '0.25rem 0.65rem',
          borderRadius: '4px',
          backgroundColor: 'var(--bg-card)',
          border: `1px solid ${tier.borderColor}`,
          boxShadow: `0 0 10px ${tier.glowColor}`,
          cursor: onClick ? 'pointer' : 'default',
          userSelect: 'none',
          position: 'relative',
          overflow: 'hidden',
          minWidth: '105px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: tier.color,
                boxShadow: `0 0 6px ${tier.color}`,
                display: 'inline-block',
              }}
              aria-hidden="true"
            />
            <span
              style={{
                fontSize: '0.65rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: `color-mix(in oklab, ${tier.color} 45%, var(--text-main))`,
                fontFamily: 'var(--font-mono, monospace)',
              }}
            >
              {tn(tier)}
            </span>
          </div>

          <span
            style={{
              fontSize: '0.8rem',
              fontWeight: 800,
              fontFamily: 'var(--font-mono, monospace)',
              color: `color-mix(in oklab, ${tier.color} 80%, var(--text-main))`,
              letterSpacing: '0.02em',
            }}
          >
            {formattedRating}
          </span>
        </div>

        {/* Progress Bar towards next tier */}
        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('premier.progressTo', {
            name: nextTier ? tn(nextTier) : t('premier.maxTier'),
          })}
          style={{
            width: '100%',
            height: '3px',
            backgroundColor: 'var(--border)',
            borderRadius: '2px',
            overflow: 'hidden',
            marginTop: '2px',
          }}
        >
          <div
            style={{
              width: `${progressPercent}%`,
              height: '100%',
              backgroundColor: tier.color,
              boxShadow: `0 0 4px ${tier.color}`,
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <section
      className={`premier-rating-widget ${className}`}
      title={tooltipText}
      aria-label={t('premier.panel')}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
        padding: '0.85rem 1.15rem',
        borderRadius: '8px',
        backgroundColor: 'var(--bg-card)',
        border: `1px solid ${tier.borderColor}`,
        boxShadow: `0 4px 20px ${tier.glowColor}`,
        position: 'relative',
        userSelect: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          <div
            style={{
              width: '12px',
              height: '12px',
              borderRadius: '2px',
              backgroundColor: tier.color,
              boxShadow: `0 0 10px ${tier.color}`,
              transform: 'rotate(45deg)',
            }}
            aria-hidden="true"
          />
          <div>
            <div
              style={{
                fontSize: '0.7rem',
                textTransform: 'uppercase',
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: `color-mix(in oklab, ${tier.color} 45%, var(--text-main))`,
                fontFamily: 'var(--font-mono, monospace)',
              }}
            >
              {t('premier.header', { name: tn(tier) })}
            </div>
            <div
              style={{
                fontSize: '1.5rem',
                fontWeight: 900,
                fontFamily: 'var(--font-mono, monospace)',
                color: `color-mix(in oklab, ${tier.color} 45%, var(--text-main))`,
                textShadow: `0 0 16px ${tier.glowColor}`,
                lineHeight: 1.1,
                marginTop: '2px',
              }}
            >
              {formattedRating}
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginLeft: '4px',
                }}
              >
                {t('premier.pts')}
              </span>
            </div>
          </div>
        </div>

        <div
          style={{
            textAlign: 'right',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '2px',
          }}
        >
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.15rem 0.45rem',
              borderRadius: '4px',
              backgroundColor: 'var(--bg)',
              color: 'var(--accent-xp)',
              fontFamily: 'var(--font-mono, monospace)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
            }}
          >
            <IconLightning size={11} />{' '}
            {t('premier.streakChip', { mult: streakMultiplier.toFixed(2) })}
          </span>

          {isDecayed && (
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                color: 'var(--error)',
                fontFamily: 'var(--font-mono, monospace)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
              }}
            >
              <IconTrendingDown size={11} /> {t('premier.decayChip', { pts: decayAmount })}
            </span>
          )}
        </div>
      </div>

      {/* Progress Bar towards Next Tier */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.72rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>
            {t('premier.bandRange', {
              name: tn(tier),
              min: tier.minRating.toLocaleString(locale),
            })}
          </span>
          <span
            style={{
              color: nextTier
                ? `color-mix(in oklab, ${tier.color} 45%, var(--text-main))`
                : 'var(--text-muted)',
              fontWeight: 600,
            }}
          >
            {nextTier
              ? t('premier.tipToNext', {
                  pts: (nextTier.minRating - effectiveRating).toLocaleString(locale),
                  name: tn(nextTier),
                })
              : t('premier.maxRank')}
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('premier.nextAria', { pct: progressPercent })}
          style={{
            width: '100%',
            height: '6px',
            backgroundColor: 'var(--border)',
            borderRadius: '3px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${progressPercent}%`,
              height: '100%',
              backgroundColor: tier.color,
              boxShadow: `0 0 8px ${tier.color}`,
              transition: 'width 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </div>

        {/* Scoring Rules Legend */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.68rem',
            color: 'var(--text-muted)',
            borderTop: '1px solid var(--border)',
            paddingTop: '0.45rem',
            marginTop: '0.25rem',
            fontFamily: 'var(--font-mono, monospace)',
            flexWrap: 'wrap',
            gap: '0.25rem',
          }}
        >
          <span>{t('premier.ruleTask')}</span>
          <span>{t('premier.ruleQuest')}</span>
          <span>{t('premier.ruleInactive')}</span>
        </div>
      </div>
    </section>
  );
}
