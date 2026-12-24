'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { QuestProgress } from '@/lib/quests';
import { soundFX } from '@/lib/sound';
import { useI18n } from './I18nProvider';

interface DailyQuestsWidgetProps {
  onXpAwarded: () => void;
}

export default function DailyQuestsWidget({ onXpAwarded }: DailyQuestsWidgetProps) {
  const { t, fmtXp } = useI18n();
  const [quests, setQuests] = useState<QuestProgress[]>([]);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadQuests = useCallback(async () => {
    try {
      const res = await fetch('/api/quests');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setQuests(data.quests ?? []);
      setLoadError(null);
    } catch {
      // Sin misiones inventadas: se muestra el error en lugar de la lista, con opcion de reintentar.
      setLoadError(t('quests.loadFail'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadQuests();
  }, [loadQuests]);

  async function handleClaim(quest: QuestProgress) {
    if (claimingId || !quest.completed || quest.claimed) return;
    soundFX.ui('confirm');
    setClaimingId(quest.id);
    setClaimError(null);
    try {
      const res = await fetch('/api/quests/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questId: quest.id }),
      });
      const data = await res.json();
      if (res.ok && !data.error) {
        soundFX.playLevelUp();
        await loadQuests();
        onXpAwarded();
      } else {
        setClaimError(data?.error ?? t('quests.claimFail'));
      }
    } catch {
      setClaimError(t('quests.claimNetwork'));
    } finally {
      setClaimingId(null);
    }
  }

  if (loading) return null;

  if (loadError) {
    return (
      <div
        role="alert"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: '1rem 1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          fontSize: 'var(--text-sm)',
          color: 'var(--text-muted)',
        }}
      >
        <span>{loadError}</span>
        <button
          type="button"
          className="btn-action"
          onClick={() => {
            soundFX.ui('select');
            loadQuests();
          }}
        >
          {t('common.retry')}
        </button>
      </div>
    );
  }

  if (quests.length === 0) return null;

  const completedUnclaimed = quests.filter((q) => q.completed && !q.claimed).length;

  return (
    <div
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: '1rem 1.25rem',
        marginBottom: '1.5rem',
      }}
    >
      {claimError && (
        <div
          role="alert"
          style={{
            background: 'color-mix(in srgb, var(--error) 15%, transparent)',
            border: '1px solid var(--error)',
            color: 'var(--error)',
            padding: '0.5rem 0.75rem',
            borderRadius: 'var(--radius)',
            fontSize: 'var(--text-sm)',
            marginBottom: '0.75rem',
          }}
        >
          {claimError}
        </div>
      )}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h3 style={{ fontSize: 'var(--text-md)', margin: 0, fontWeight: 600 }}>
              {t('quests.title')}
            </h3>
            {completedUnclaimed > 0 && (
              <span
                style={{
                  fontSize: 'var(--text-xs)',
                  padding: '0.125rem 0.5rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--accent-xp)',
                  color: 'var(--bg)',
                  fontWeight: 600,
                }}
              >
                {t('quests.toClaim', { n: completedUnclaimed })}
              </span>
            )}
          </div>
          <p
            style={{
              margin: '0.125rem 0 0',
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
            }}
          >
            {t('quests.intro')}
          </p>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '0.75rem',
        }}
      >
        {quests.map((q) => {
          const progressPercent = Math.min(100, Math.floor((q.progress / q.target) * 100));

          return (
            <div
              key={q.id}
              style={{
                background: 'var(--bg)',
                border: `1px solid ${q.claimed ? 'var(--border)' : q.completed ? 'var(--accent-primary)' : 'var(--border)'}`,
                borderRadius: 'var(--radius)',
                padding: '0.75rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.5rem',
                opacity: q.claimed ? 0.6 : 1,
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.25rem',
                  }}
                >
                  <span
                    style={{
                      fontSize: 'var(--text-xs)',
                      color: q.type === 'weekly' ? 'var(--accent-xp)' : 'var(--accent-primary)',
                      fontWeight: 600,
                    }}
                  >
                    {q.type === 'weekly' ? t('recur.weekly') : t('recur.daily')}
                  </span>
                  <span
                    style={{
                      fontSize: 'var(--text-xs)',
                      color: 'var(--accent-xp)',
                      fontWeight: 600,
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    +{fmtXp(q.bonusXp)} XP
                  </span>
                </div>
                <div
                  style={{ fontWeight: 600, fontSize: 'var(--text-sm)', marginBottom: '0.25rem' }}
                >
                  {q.title}
                </div>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                  {q.description}
                </div>
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 'var(--text-xs)',
                    color: 'var(--text-muted)',
                    marginBottom: '0.25rem',
                  }}
                >
                  <span>{t('quests.progress')}</span>
                  <span className="mono-value">
                    {q.progress} / {q.target}
                  </span>
                </div>
                <div className="xp-progress-bar" style={{ height: '4px', marginBottom: '0.5rem' }}>
                  <div
                    className="xp-progress-fill"
                    style={{
                      width: `${progressPercent}%`,
                      background: q.claimed
                        ? 'var(--text-muted)'
                        : q.completed
                          ? 'var(--accent-primary)'
                          : 'var(--accent-xp)',
                    }}
                  />
                </div>

                {q.claimed ? (
                  <button
                    className="btn-action"
                    disabled
                    style={{
                      width: '100%',
                      padding: '0.25rem',
                      fontSize: 'var(--text-xs)',
                      opacity: 0.5,
                    }}
                  >
                    {t('quests.claimed')}
                  </button>
                ) : q.completed ? (
                  <button
                    className="btn-action"
                    onClick={() => handleClaim(q)}
                    disabled={claimingId === q.id}
                    style={{
                      width: '100%',
                      padding: '0.25rem',
                      fontSize: 'var(--text-xs)',
                      background: 'var(--accent-primary)',
                      color: 'var(--bg)',
                      fontWeight: 600,
                    }}
                  >
                    {claimingId === q.id ? t('quests.claiming') : t('quests.claim')}
                  </button>
                ) : (
                  <span
                    style={{
                      display: 'block',
                      textAlign: 'center',
                      fontSize: 'var(--text-xs)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {t('quests.inProgress', { n: progressPercent })}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
