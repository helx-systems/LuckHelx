'use client';

import { useI18n } from '@/components/I18nProvider';
import { IconCheck } from '@/components/Icons';
import SkinGradeBadge from '@/components/SkinGradeBadge';
import { getCs2Grade } from '@/lib/cs2-grade';
import type { UpgradeTargetCatalogItem } from '@/lib/upgrade-math';
import Approx from './Approx';

export interface InventoryItem {
  id: string;
  name: string;
  rarity: string | null;
  image: string | null;
  count: number;
  priceUsd: number | null;
  priceIsFallback: boolean;
}

export function EntryCard({
  item,
  valueCents,
  qty,
  locked,
  onToggle,
}: {
  item: InventoryItem;
  valueCents: number;
  qty: number;
  locked: boolean;
  onToggle: () => void;
}) {
  const { t, fmtXp } = useI18n();
  const grade = getCs2Grade(item);
  return (
    <button
      type="button"
      className="upg-card"
      aria-pressed={qty > 0}
      disabled={locked}
      title={`${item.name}: ${item.priceIsFallback ? `${t('upg.approx')} ` : ''}${fmtXp(valueCents)} XP`}
      style={{ borderBottom: `3px solid ${grade.hex}` }}
      onClick={onToggle}
    >
      {item.image && <img src={item.image} alt="" className="upg-img" loading="lazy" />}
      <span className="upg-name">{item.name}</span>
      <SkinGradeBadge grade={grade} size="xs" variant="text" />
      <span className="upg-price">
        {item.priceIsFallback && <Approx />}
        {fmtXp(valueCents)} XP
        {!item.priceIsFallback && <span className="upg-chip">{t('upg.market')}</span>}
      </span>
      {item.count > 1 && (
        <span className="upg-qty">{t('upg.qtyOf', { qty, count: item.count })}</span>
      )}
      {qty > 0 && (
        <span className="upg-check" aria-hidden="true">
          <IconCheck size={11} color="var(--on-accent)" />
        </span>
      )}
    </button>
  );
}

export function TargetCard({
  target,
  picked,
  locked,
  onPick,
}: {
  target: UpgradeTargetCatalogItem;
  picked: boolean;
  locked: boolean;
  onPick: () => void;
}) {
  const { t, fmtXp } = useI18n();
  const grade = getCs2Grade(target);
  return (
    <button
      type="button"
      data-target-id={target.id}
      className="upg-card upg-card-target"
      aria-pressed={picked}
      disabled={locked}
      title={`${target.name}: ${target.priceIsFallback ? `${t('upg.approx')} ` : ''}${fmtXp(target.valueCents)} XP`}
      style={{ borderBottom: `3px solid ${grade.hex}` }}
      onClick={onPick}
    >
      {target.image && <img src={target.image} alt="" className="upg-img" loading="lazy" />}
      <span className="upg-name">{target.name}</span>
      <SkinGradeBadge grade={grade} size="xs" variant="text" />
      <span className="upg-price" style={{ color: 'var(--accent-xp)' }}>
        {target.priceIsFallback && <Approx />}
        {fmtXp(target.valueCents)} XP
        {!target.priceIsFallback && <span className="upg-chip">{t('upg.market')}</span>}
      </span>
      {picked && (
        <span className="upg-check upg-check-target" aria-hidden="true">
          <IconCheck size={11} color="var(--on-accent)" />
        </span>
      )}
    </button>
  );
}
