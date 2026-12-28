'use client';

import { getCs2Grade } from '@/lib/cs2-grade';
import { XP_SCALE } from '@/lib/xp';
import FloatBar from './FloatBar';
import { useI18n } from './I18nProvider';
import { IconClose } from './Icons';
import Modal from './Modal';
import SkinGradeBadge from './SkinGradeBadge';

export interface SkinDetailItem {
  id: string;
  name: string;
  rarity: string | null;
  rarity_color?: string | null;
  chest_id?: string | null;
  image: string | null;
  count: number;
  first_at: string;
  last_at: string;
  priceUsd: number | null;
  priceWear: string | null;
  priceStale: boolean;
  priceIsFallback?: boolean;
  floatValue?: number | null;
}

interface SkinDetailModalProps {
  item: SkinDetailItem | null;
  sellRate: number;
  onClose: () => void;
  onSell: (item: SkinDetailItem) => void;
  selling: boolean;
}

function formatDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export default function SkinDetailModal({
  item,
  sellRate,
  onClose,
  onSell,
  selling,
}: SkinDetailModalProps) {
  const { t, locale, fmtXp } = useI18n();
  if (!item) return null;

  const grade = getCs2Grade(item);
  const steamMarketUrl = `https://steamcommunity.com/market/listings/730/${encodeURIComponent(item.name)}`;
  const sellXpValue =
    item.priceUsd !== null ? Math.max(1, Math.round(item.priceUsd * XP_SCALE * sellRate)) : null;

  return (
    <Modal onClose={onClose}>
      <div
        className="modal-dialog"
        style={{
          maxWidth: '520px',
          borderTop: `4px solid ${grade.hex}`,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: '1rem',
          }}
        >
          <div>
            <div style={{ marginBottom: '0.375rem' }}>
              <SkinGradeBadge grade={grade} size="sm" showDot />
            </div>
            <h2 style={{ fontSize: 'var(--text-lg)', margin: 0 }}>{item.name}</h2>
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
            }}
            aria-label={t('skin.close')}
          >
            <IconClose size={20} />
          </button>
        </div>

        <div
          style={{
            background: 'rgba(0,0,0,0.25)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            padding: '1.5rem',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: '1.25rem',
            minHeight: '180px',
          }}
        >
          {item.image ? (
            <img
              src={item.image}
              alt={item.name}
              style={{
                maxHeight: '160px',
                maxWidth: '100%',
                objectFit: 'contain',
                filter: 'drop-shadow(0 6px 12px rgba(0,0,0,0.4))',
              }}
            />
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>{t('skin.noImage')}</span>
          )}
        </div>

        {item.floatValue !== undefined && item.floatValue !== null && (
          <div style={{ marginBottom: '1.25rem' }}>
            <FloatBar float={item.floatValue} showLabels />
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: '0.75rem',
            marginBottom: '1.25rem',
            fontSize: 'var(--text-sm)',
          }}
        >
          <div
            style={{
              background: 'var(--bg-card)',
              padding: '0.5rem',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>
              {t('skin.qty')}
            </div>
            <div style={{ fontWeight: 600, fontSize: 'var(--text-md)', marginTop: '0.25rem' }}>
              &times;{item.count}
            </div>
          </div>
          <div
            style={{
              background: 'var(--bg-card)',
              padding: '0.5rem',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>
              {t('skin.wear')}
            </div>
            <div style={{ fontWeight: 600, marginTop: '0.25rem' }}>
              {item.priceWear ?? t('skin.wearStd')}
            </div>
          </div>
          <div
            style={{
              background: 'var(--bg-card)',
              padding: '0.5rem',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>
              {item.priceIsFallback ? t('skin.priceBase') : t('skin.priceRef')}
            </div>
            <div
              style={{
                fontWeight: 600,
                color: 'var(--accent-xp)',
                fontSize: 'var(--text-md)',
                marginTop: '0.25rem',
              }}
            >
              {item.priceUsd !== null ? (
                <>
                  ${item.priceUsd.toFixed(2)}
                  {item.priceIsFallback ? (
                    <span
                      style={{
                        fontSize: 'var(--text-xs)',
                        color: 'var(--text-muted)',
                        marginLeft: '0.375rem',
                        fontWeight: 400,
                      }}
                    >
                      {t('skin.base')}
                    </span>
                  ) : item.priceStale ? (
                    <span
                      style={{
                        fontSize: 'var(--text-xs)',
                        color: 'var(--text-muted)',
                        marginLeft: '0.375rem',
                        fontWeight: 400,
                      }}
                    >
                      {t('skin.stale')}
                    </span>
                  ) : null}
                </>
              ) : (
                t('skin.unpriced')
              )}
            </div>
          </div>
        </div>

        <div
          style={{
            fontSize: 'var(--text-sm)',
            color: 'var(--text-muted)',
            marginBottom: '1.25rem',
          }}
        >
          <div>{t('skin.first', { date: formatDate(item.first_at, locale) })}</div>
          {item.count > 1 && (
            <div>{t('skin.last', { date: formatDate(item.last_at, locale) })}</div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {sellXpValue !== null && (
            <button
              type="button"
              className="btn-action"
              style={{ flex: 1, minWidth: '160px', padding: '0.5rem' }}
              onClick={() => onSell(item)}
              disabled={selling}
            >
              {selling
                ? t('skin.selling')
                : t('skin.sellOne', {
                    xp: fmtXp(sellXpValue),
                    usd: item.priceUsd ? item.priceUsd.toFixed(2) : '0.00',
                  })}
            </button>
          )}
          <a
            href={steamMarketUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-action"
            style={{
              flex: 1,
              minWidth: '160px',
              textAlign: 'center',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--border)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
            }}
          >
            {t('skin.market')}
          </a>
        </div>
      </div>
    </Modal>
  );
}
