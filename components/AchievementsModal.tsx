'use client';

import { useState } from 'react';
import { type AchievementCategory, evaluateAchievements } from '@/lib/achievements';
import type { MessageKey } from '@/lib/i18n';
import { useI18n } from './I18nProvider';
import {
  IconCheck,
  IconChest,
  IconClose,
  IconCrown,
  IconFlame,
  IconLightning,
  IconMedal,
  IconShield,
  IconSwords,
  IconTarget,
  IconTrophy,
} from './Icons';
import Modal from './Modal';

function renderAchievementIcon(achId: string, unlocked: boolean) {
  const color = unlocked ? 'var(--accent-primary)' : 'var(--text-muted)';
  if (achId === 'task_100') return <IconCrown size={22} color={color} />;
  if (achId === 'task_50') return <IconFlame size={22} color={color} />;
  if (achId === 'task_10') return <IconLightning size={22} color={color} />;
  if (achId.startsWith('task_')) return <IconTarget size={22} color={color} />;
  if (achId === 'streak_30' || achId === 'streak_14') return <IconShield size={22} color={color} />;
  if (achId.startsWith('streak_')) return <IconFlame size={22} color={color} />;
  if (achId.startsWith('xp_')) return <IconMedal size={22} color={color} />;
  if (achId.includes('trade_up')) return <IconSwords size={22} color={color} />;
  if (achId.startsWith('cs2_')) return <IconChest size={22} color={color} />;
  return <IconTrophy size={22} color={color} />;
}

interface AchievementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  xpBalance: number;
  totalTasksCompleted: number;
  totalRewardsRedeemed: number;
  currentStreak?: number;
}

const CATEGORY_TABS: { id: 'all' | AchievementCategory; label: MessageKey }[] = [
  { id: 'all', label: 'ach.tab.all' },
  { id: 'tasks', label: 'ach.tab.tasks' },
  { id: 'streaks', label: 'ach.tab.streaks' },
  { id: 'economy', label: 'ach.tab.economy' },
  { id: 'cs2', label: 'ach.tab.cs2' },
];

export default function AchievementsModal({
  isOpen,
  onClose,
  xpBalance,
  totalTasksCompleted,
  totalRewardsRedeemed,
  currentStreak = 1,
}: AchievementsModalProps) {
  const { t } = useI18n();
  const [selectedCategory, setSelectedCategory] = useState<'all' | AchievementCategory>('all');

  if (!isOpen) return null;

  const allAchievements = evaluateAchievements({
    totalTasksCompleted,
    currentStreak,
    lifetimeXp: xpBalance,
    totalRewardsRedeemed,
  });

  const filteredAchievements = allAchievements.filter(
    (a) => selectedCategory === 'all' || a.category === selectedCategory
  );

  const unlockedCount = allAchievements.filter((a) => a.unlocked).length;

  return (
    <Modal onClose={onClose}>
      <div className="modal-dialog" style={{ maxWidth: '620px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <IconTrophy size={24} color="var(--accent-xp)" />
            <div>
              <h2 style={{ fontSize: '1.4rem', margin: 0 }}>{t('ach.title')}</h2>
              <p style={{ color: 'var(--text-muted)', margin: '0.15rem 0 0', fontSize: '0.85rem' }}>
                {t('ach.unlocked', { n: unlockedCount, total: allAchievements.length })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '0.2rem',
            }}
            aria-label={t('ach.close')}
          >
            <IconClose size={20} />
          </button>
        </div>

        {/* Category Tabs */}
        <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          {CATEGORY_TABS.map((tab) => (
            <button
              type="button"
              key={tab.id}
              onClick={() => setSelectedCategory(tab.id)}
              style={{
                fontSize: '0.78rem',
                padding: '0.25rem 0.65rem',
                borderRadius: '4px',
                border: `1px solid ${selectedCategory === tab.id ? 'var(--accent-primary)' : 'var(--border)'}`,
                background:
                  selectedCategory === tab.id ? 'var(--accent-primary)' : 'var(--bg-card)',
                color: selectedCategory === tab.id ? '#000' : 'var(--text-muted)',
                cursor: 'pointer',
                fontWeight: selectedCategory === tab.id ? 700 : 500,
              }}
            >
              {t(tab.label)}
            </button>
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            maxHeight: '420px',
            overflowY: 'auto',
            paddingRight: '0.25rem',
          }}
        >
          {filteredAchievements.map((ach) => (
            <div
              key={ach.id}
              style={{
                background: 'var(--bg-card)',
                border: `1px solid ${ach.unlocked ? 'var(--accent-primary)' : 'var(--border)'}`,
                borderRadius: '6px',
                padding: '0.85rem 1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
                opacity: ach.unlocked ? 1 : 0.6,
                transition: 'border-color 0.15s ease',
              }}
            >
              <div
                style={{
                  fontSize: '1.6rem',
                  width: '44px',
                  height: '44px',
                  borderRadius: '6px',
                  background: 'rgba(0,0,0,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {renderAchievementIcon(ach.id, ach.unlocked)}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.2rem',
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                    {t(`ach.${ach.id}.name` as MessageKey)}
                  </span>
                  {ach.unlocked ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        color: 'var(--accent-primary)',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <IconCheck size={12} /> {t('ach.done')}
                    </span>
                  ) : (
                    <span
                      style={{
                        color: 'var(--text-muted)',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {ach.current} / {ach.target}
                    </span>
                  )}
                </div>
                <p
                  style={{ color: 'var(--text-muted)', margin: '0 0 0.4rem', fontSize: '0.82rem' }}
                >
                  {t(`ach.${ach.id}.desc` as MessageKey)}
                </p>
                <div className="xp-progress-bar" style={{ height: '4px' }}>
                  <div
                    className="xp-progress-fill"
                    style={{
                      width: `${ach.progressPercent}%`,
                      background: ach.unlocked ? 'var(--accent-primary)' : 'var(--text-muted)',
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
