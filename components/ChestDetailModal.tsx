'use client';

import { useEffect, useState } from 'react';
import { chestDisplayName, RARITY_KEY } from '@/components/ChestCard';
import { useI18n } from '@/components/I18nProvider';
import { IconClose, IconEdit, IconSwords, IconTrash } from '@/components/Icons';
import { type ChestPriceSummary, formatPercent } from '@/lib/chest-grid';
import type { TierOdds } from '@/lib/rewards';
import { steamThumb } from '@/lib/steam-image';

import Modal from './Modal';

interface ChestDetailModalProps {
  chest: { id: string; name: string; xp_cost: number; image?: string | null };
  odds: TierOdds[];
  openCostUnits: number;
  keyUnits: number;
  xpBalance: number;
  /** Hay una apertura, un lote o un canje en curso: ninguna acción puede despacharse. */
  busy: boolean;
  onRedeem: () => void;
  onBatch: () => void;
  onBattle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const BATCH_COUNT = 5;

export default function ChestDetailModal({
  chest,
  odds,
  openCostUnits,
  keyUnits,
  xpBalance,
  busy,
  onRedeem,
  onBatch,
  onBattle,
  onEdit,
  onDelete,
  onClose,
}: ChestDetailModalProps) {
  const { t, lang, fmtXp } = useI18n();
  const [summary, setSummary] = useState<ChestPriceSummary | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Mejor premio, retorno y cobertura salen de una ruta por caja: calcularlos para las 477
  // en cada render de la grilla es justo lo que la spec descarta.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` solo existe para repetir el pedido desde Reintentar.
  useEffect(() => {
    const ctrl = new AbortController();
    setSummary(null);
    setError('');
    fetch(`/api/rewards/${encodeURIComponent(chest.id)}/summary`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok)
          throw new Error(data?.error ?? t('detail.responseStatus', { status: res.status }));
        // Un 200 con un cuerpo que no parsea no puede dejar el detalle en "Calculando" para siempre.
        if (!data || typeof data.marketCount !== 'number') throw new Error(t('detail.badResponse'));
        setSummary(data as ChestPriceSummary);
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setError(t('detail.priceFail', { reason: e instanceof Error ? e.message : String(e) }));
      });
    return () => ctrl.abort();
  }, [chest.id, attempt, t]);

  const canAfford = xpBalance >= openCostUnits;

  return (
    <Modal onClose={onClose}>
      <div className="modal-dialog chest-detail">
        <div className="chest-detail-head">
          <h2 className="chest-detail-title">{chestDisplayName(chest.name)}</h2>
          <button
            type="button"
            className="btn-action chest-detail-close"
            onClick={onClose}
            aria-label={t('detail.close')}
          >
            <IconClose size={16} />
          </button>
        </div>

        <div className="chest-detail-lead">
          {chest.image && <img src={steamThumb(chest.image)} alt="" width={160} height={120} />}
          <div>
            <p className="chest-detail-label">{t('detail.cost')}</p>
            <p className="chest-detail-cost">{fmtXp(openCostUnits)} XP</p>
            {keyUnits > 0 && (
              <p className="chest-card-breakdown">
                {t('detail.breakdown', { case: fmtXp(chest.xp_cost), key: fmtXp(keyUnits) })}
              </p>
            )}
          </div>
        </div>

        {odds.length > 0 && (
          <div className="chest-detail-block">
            <p className="chest-detail-label">{t('detail.odds')}</p>
            <span className="chest-odds">
              {odds.map(({ rarity, percent }) => (
                <span key={rarity} className="chest-odds-tier">
                  <span
                    className="chest-odds-dot"
                    style={{ background: `var(--rarity-${rarity})` }}
                    aria-hidden="true"
                  />
                  {t(RARITY_KEY[rarity])} {formatPercent(percent, lang)}
                </span>
              ))}
            </span>
          </div>
        )}

        <div className="chest-detail-block" aria-live="polite">
          {error ? (
            <div className="chest-detail-error" role="alert">
              <p>{error}</p>
              <button type="button" className="btn-action" onClick={() => setAttempt((n) => n + 1)}>
                {t('common.retry')}
              </button>
            </div>
          ) : !summary ? (
            <p className="chest-detail-muted">{t('detail.calculating')}</p>
          ) : (
            <div className="chest-detail-facts">
              <p className="chest-detail-label">{t('detail.best')}</p>
              {summary.best ? (
                <p className="chest-detail-best">
                  <span>{summary.best.name}</span>
                  <span className="chest-detail-num">{fmtXp(summary.best.usdUnits)} XP</span>
                  {summary.best.isFallback && (
                    <span className="chest-detail-tag">{t('detail.estimated')}</span>
                  )}
                </p>
              ) : (
                <p className="chest-detail-muted">{t('detail.noSkins')}</p>
              )}
              {summary.evRatio !== null && (
                <p>
                  {t('detail.returnEst')}{' '}
                  <span className="chest-detail-num">
                    {formatPercent(summary.evRatio * 100, lang)}
                  </span>
                </p>
              )}
              {summary.marketCount === 0 && summary.itemCount > 0 && (
                <p>
                  <span className="chest-detail-tag">{t('detail.estPrices')}</span>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="chest-detail-actions">
          <button type="button" className="btn" onClick={onRedeem} disabled={!canAfford || busy}>
            {canAfford
              ? t('detail.openFor', { xp: fmtXp(openCostUnits) })
              : t('chest.short', { xp: fmtXp(openCostUnits - xpBalance) })}
          </button>
          <div className="chest-detail-secondary">
            <button
              type="button"
              className="btn-action"
              onClick={onBatch}
              disabled={xpBalance < openCostUnits * BATCH_COUNT || busy}
              title={t('detail.batchTitle')}
              aria-label={t('detail.batchAria', { n: BATCH_COUNT })}
            >
              {busy ? '…' : `${BATCH_COUNT}x`}
            </button>
            <button
              type="button"
              className="btn-action"
              onClick={onBattle}
              disabled={!canAfford || busy}
              title={t('detail.battleTitle')}
              aria-label={t('detail.battleAria')}
            >
              <IconSwords size={12} aria-hidden="true" /> 1v1
            </button>
            <button type="button" className="btn-action" onClick={onEdit}>
              <IconEdit size={14} aria-hidden="true" /> {t('detail.edit')}
            </button>
            <button type="button" className="btn-action" onClick={onDelete}>
              <IconTrash size={14} aria-hidden="true" /> {t('detail.delete')}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
