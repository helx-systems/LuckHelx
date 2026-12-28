'use client';

import { useI18n } from '@/components/I18nProvider';
import { IconEdit, IconTrash } from '@/components/Icons';
import type { Reward } from './types';

export default function ShopTab({
  loading,
  rewards,
  xpBalance,
  onRedeem,
  onEdit,
  onDelete,
}: {
  loading: boolean;
  rewards: Reward[];
  xpBalance: number;
  onRedeem: (r: Reward) => void;
  onEdit: (r: Reward) => void;
  onDelete: (r: Reward) => void;
}) {
  const { t, fmtXp } = useI18n();
  return (
    <section className="ledger-sheet">
      <div className="ledger-head" style={{ gridTemplateColumns: '1fr 6rem 11.5rem' }}>
        <span>{t('rw.colConcept')}</span>
        <span style={{ textAlign: 'right' }}>{t('rw.colCost')}</span>
        <span style={{ textAlign: 'right' }}>{t('rw.colAction')}</span>
      </div>

      {loading ? (
        <ul className="ledger-list">
          {[0, 1].map((i) => (
            <li
              key={i}
              className="ledger-row ghost"
              style={{ gridTemplateColumns: '1fr 6rem 11.5rem' }}
            >
              <span>&mdash;</span>
              <span className="ledger-value">&mdash;</span>
              <span />
            </li>
          ))}
        </ul>
      ) : rewards.length === 0 ? (
        <>
          <ul className="ledger-list">
            {[0, 1].map((i) => (
              <li
                key={i}
                className="ledger-row ghost"
                style={{ gridTemplateColumns: '1fr 6rem 11.5rem' }}
              >
                <span>&mdash;</span>
                <span className="ledger-value">&mdash;</span>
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
            {t('rw.shopEmpty')}
          </p>
        </>
      ) : (
        <ul className="ledger-list">
          {rewards.map((r) => {
            const canAfford = xpBalance >= r.xp_cost;
            return (
              <li
                key={r.id}
                className="ledger-row"
                style={{ gridTemplateColumns: '1fr 6rem 11.5rem' }}
              >
                <span style={{ fontWeight: 500, fontSize: 'var(--text-md)' }}>{r.name}</span>
                <span className="ledger-value">{fmtXp(r.xp_cost)} XP</span>
                <div
                  style={{
                    display: 'flex',
                    gap: '0.375rem',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                  }}
                >
                  <button className="btn-action" onClick={() => onRedeem(r)} disabled={!canAfford}>
                    {canAfford ? t('rw.redeem') : t('rw.notEnoughXp')}
                  </button>
                  <button
                    className="btn-action"
                    style={{
                      padding: '0.5rem 0.5rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                    onClick={() => onEdit(r)}
                    aria-label={t('rw.editAria')}
                    title={t('rw.editAria')}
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
                    aria-label={t('rw.deleteAria')}
                    title={t('rw.deleteAria')}
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
