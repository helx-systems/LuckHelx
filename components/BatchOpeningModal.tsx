'use client';

import React, { useMemo } from 'react';
import type { BatchWonItem } from '@/lib/batch-open';
import { type Cs2GradeInfo, getCs2Grade } from '@/lib/cs2-grade';
import FloatBar from './FloatBar';
import { useI18n } from './I18nProvider';
import { IconClose } from './Icons';
import Modal from './Modal';
import SkinGradeBadge from './SkinGradeBadge';

interface BatchOpeningModalProps {
  isOpen: boolean;
  chestName: string;
  items: BatchWonItem[];
  totalXpSpent: number;
  onClose: () => void;
}

export default function BatchOpeningModal({
  isOpen,
  chestName,
  items,
  totalXpSpent,
  onClose,
}: BatchOpeningModalProps) {
  const { t, fmtXp } = useI18n();
  const gradeCounts = useMemo(() => {
    if (!items || items.length === 0) return [];
    const map = new Map<string, { grade: Cs2GradeInfo; count: number }>();
    for (const item of items) {
      const grade = getCs2Grade(item);
      const existing = map.get(grade.id) ?? { grade, count: 0 };
      existing.count += 1;
      map.set(grade.id, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.grade.rank - a.grade.rank);
  }, [items]);

  if (!isOpen || items.length === 0) return null;

  return (
    <Modal onClose={onClose}>
      <div
        className="modal-dialog"
        style={{
          maxWidth: 'min(780px, 94vw)',
          width: '100%',
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg)',
          padding: 'clamp(1rem, 3vw, 1.5rem)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h2 style={{ fontSize: 'clamp(1.2rem, 3vw, 1.45rem)', margin: 0, fontWeight: 600 }}>
              {t('batch.title', { name: chestName, n: items.length })}
            </h2>
            <p
              style={{
                color: 'var(--text-muted)',
                margin: '0.25rem 0 0',
                fontSize: 'var(--text-sm)',
              }}
            >
              {t('batch.spent')}{' '}
              <strong style={{ color: 'var(--accent-xp)' }}>{fmtXp(totalXpSpent)} XP</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '0.25rem',
              minWidth: '44px',
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label={t('batch.close')}
          >
            <IconClose size={20} />
          </button>
        </div>

        {/* CS2 Grade Breakdown Pills */}
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            marginBottom: '1.25rem',
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
          aria-label={t('batch.gradeSummary')}
        >
          {gradeCounts.map(({ grade, count }) => (
            <div
              key={grade.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.375rem',
              }}
            >
              <SkinGradeBadge grade={grade} size="xs" showDot />
              <span
                style={{
                  fontSize: 'var(--text-xs)',
                  fontFamily: 'var(--font-mono, monospace)',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                }}
              >
                &times;{count}
              </span>
            </div>
          ))}
        </div>

        {/* Drops Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(clamp(115px, 28vw, 135px), 1fr))',
            gap: '0.75rem',
            maxHeight: '380px',
            overflowY: 'auto',
            paddingRight: '0.25rem',
            marginBottom: '1.25rem',
          }}
        >
          {items.map((item, idx) => {
            const grade = getCs2Grade(item);

            return (
              <div
                key={idx}
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderBottom: `3px solid ${grade.hex}`,
                  borderRadius: 'var(--radius-lg)',
                  padding: '0.75rem 0.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: '0.25rem',
                  boxShadow:
                    grade.id === 'extraordinary'
                      ? '0 0 14px rgba(255, 215, 0, 0.25)'
                      : '0 2px 6px rgba(0, 0, 0, 0.3)',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '65px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      style={{
                        maxHeight: '58px',
                        maxWidth: '100%',
                        objectFit: 'contain',
                        filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.6))',
                      }}
                      loading="lazy"
                    />
                  ) : (
                    <span className="reel-item-blank" style={{ width: '80px', height: '50px' }} />
                  )}
                </div>
                <span
                  style={{
                    fontSize: 'var(--text-xs)',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: '100%',
                  }}
                  title={item.name}
                >
                  {item.name}
                </span>
                <SkinGradeBadge grade={grade} size="xs" variant="text" />
                {item.floatValue !== undefined && item.floatValue !== null && (
                  <div style={{ width: '100%', padding: '0 0.125rem' }}>
                    <FloatBar float={item.floatValue} compact />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
          <button
            type="button"
            className="btn"
            style={{ padding: '0.75rem 1.5rem', minHeight: '44px', fontWeight: 600 }}
            onClick={onClose}
          >
            {t('batch.save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
