'use client';

import { useI18n } from '@/components/I18nProvider';
import { IconEdit, IconTrash } from '@/components/Icons';
import SkinGradeBadge from '@/components/SkinGradeBadge';
import type { Reward } from './types';

export default function CatalogTab({
  loading,
  items,
  total,
  page,
  totalPages,
  onPage,
  onEdit,
  onDelete,
}: {
  loading: boolean;
  items: Reward[];
  total: number;
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  onEdit: (r: Reward) => void;
  onDelete: (r: Reward) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <section className="ledger-sheet">
        <div className="ledger-head" style={{ gridTemplateColumns: '1fr 7rem 6.5rem' }}>
          <span>{t('rw.colConcept')}</span>
          <span>{t('rw.colRarity')}</span>
          <span style={{ textAlign: 'right' }}>{t('rw.colAction')}</span>
        </div>

        {loading ? (
          <ul className="ledger-list">
            {[0, 1].map((i) => (
              <li
                key={i}
                className="ledger-row ghost"
                style={{ gridTemplateColumns: '1fr 7rem 6.5rem' }}
              >
                <span>&mdash;</span>
                <span>&mdash;</span>
                <span />
              </li>
            ))}
          </ul>
        ) : total === 0 ? (
          <>
            <ul className="ledger-list">
              {[0, 1].map((i) => (
                <li
                  key={i}
                  className="ledger-row ghost"
                  style={{ gridTemplateColumns: '1fr 7rem 6.5rem' }}
                >
                  <span>&mdash;</span>
                  <span>&mdash;</span>
                  <span />
                </li>
              ))}
            </ul>
            <p
              style={{
                textAlign: 'center',
                padding: '1rem 0 1.5rem',
                color: 'var(--text-muted)',
                margin: 0,
              }}
            >
              {t('rw.catalogEmpty')}
            </p>
          </>
        ) : (
          <ul className="ledger-list">
            {items.map((r) => (
              <li
                key={r.id}
                className="ledger-row"
                style={{ gridTemplateColumns: '1fr 7rem 6.5rem' }}
              >
                <span
                  style={{
                    fontWeight: 500,
                    fontSize: 'var(--text-md)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  {r.image && (
                    <img
                      src={r.image}
                      alt={r.name}
                      style={{ width: '32px', height: '24px', objectFit: 'contain' }}
                    />
                  )}
                  {r.name}
                </span>
                <div>
                  <SkinGradeBadge item={r} size="xs" />
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: '0.375rem',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                  }}
                >
                  <button
                    className="btn-action"
                    style={{
                      padding: '0.5rem 0.5rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                    onClick={() => onEdit(r)}
                    aria-label={t('rw.editPrize')}
                    title={t('rw.editPrize')}
                  >
                    <IconEdit size={15} />
                  </button>
                  <button
                    className="btn-action"
                    style={{
                      padding: '0.5rem 0.5rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                    onClick={() => onDelete(r)}
                    aria-label={t('rw.deletePrize')}
                    title={t('rw.deletePrize')}
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {total > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '0.75rem',
            marginTop: '0.75rem',
            fontSize: 'var(--text-sm)',
            color: 'var(--text-muted)',
          }}
        >
          <button
            className="btn-action"
            onClick={() => onPage(Math.max(0, page - 1))}
            disabled={page === 0}
          >
            {t('rw.prev')}
          </button>
          <span>{t('rw.pageOf', { page: page + 1, total: totalPages })}</span>
          <button
            className="btn-action"
            onClick={() => onPage(Math.min(totalPages - 1, page + 1))}
            disabled={page >= totalPages - 1}
          >
            {t('rw.next')}
          </button>
        </div>
      )}
    </>
  );
}
