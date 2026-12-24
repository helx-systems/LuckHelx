'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ConfirmModal from '@/components/ConfirmModal';
import Header from '@/components/Header';
import { useI18n } from '@/components/I18nProvider';
import {
  IconChest,
  IconDashboard,
  IconGift,
  IconLedger,
  IconSparkles,
  IconUpgrade,
} from '@/components/Icons';
import MobileNav from '@/components/MobileNav';
import SkinDetailModal, { type SkinDetailItem } from '@/components/SkinDetailModal';
import SkinGradeBadge, { SkinCardSkeleton } from '@/components/SkinGradeBadge';
import TradeUpModal from '@/components/TradeUpModal';
import { GRID_PAGE_SIZE } from '@/lib/chest-grid';
import { getCs2Grade } from '@/lib/cs2-grade';
import { formatFloat } from '@/lib/cs2-wear';
import type { MessageKey } from '@/lib/i18n';
import { formatItemPrice, usdToUnits } from '@/lib/inventory-price';
import { soundFX } from '@/lib/sound';
import { XP_SCALE } from '@/lib/xp';

interface InventoryItem {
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

import { filterAndSortInventory } from '@/lib/inventory-filter';

const RARITY_OPTIONS: { id: string; label: MessageKey }[] = [
  { id: 'all', label: 'inv.filterAll' },
  { id: 'legendary', label: 'inv.filterLegendary' },
  { id: 'epic', label: 'inv.filterEpic' },
  { id: 'rare', label: 'inv.filterRare' },
  { id: 'common', label: 'inv.filterCommon' },
];

const SORT_OPTIONS: { id: string; label: MessageKey }[] = [
  { id: 'price-desc', label: 'inv.sortPriceDesc' },
  { id: 'price-asc', label: 'inv.sortPriceAsc' },
  { id: 'newest', label: 'inv.sortNewest' },
  { id: 'oldest', label: 'inv.sortOldest' },
  { id: 'name', label: 'inv.sortName' },
];

const SELL_CONFIRM_MIN_UNITS = 1000; // 10 XP

export default function InventoryPage() {
  const { t, lang, fmtXp } = useI18n();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalUsd, setTotalUsd] = useState(0);
  const [pendingPrices, setPendingPrices] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pricing, setPricing] = useState(false);
  const [selling, setSelling] = useState<string | null>(null);
  const [confirmingSale, setConfirmingSale] = useState<InventoryItem | null>(null);
  const [visibleCount, setVisibleCount] = useState(GRID_PAGE_SIZE);
  // "Ver más" lleva el foco a la primera tarjeta nueva (mismo criterio que el estado de cuenta).
  const [revealFrom, setRevealFrom] = useState<number | null>(null);
  const firstRevealedRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (revealFrom !== null) firstRevealedRef.current?.focus();
  }, [revealFrom]);
  const [sellRate, setSellRate] = useState(1.0);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [search, setSearch] = useState('');
  const [rarityFilter, setRarityFilter] = useState('all');
  const [sortBy, setSortBy] = useState('price-desc');
  const [dropStats, setDropStats] = useState<any>(null);

  // Modals
  const [inspectingItem, setInspectingItem] = useState<SkinDetailItem | null>(null);
  const [showTradeUpModal, setShowTradeUpModal] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/inventory');
      if (!res.ok) throw new Error('inventory request failed');
      const data = await res.json();
      setItems(data.items ?? []);
      setTotalItems(data.totalItems ?? 0);
      setTotalUsd(data.totalUsd ?? 0);
      setPendingPrices(data.pendingPrices ?? 0);
      if (data.dropStats) setDropStats(data.dropStats);
    } catch {
      setError(t('inv.loadFail'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.saleEconomy) setSellRate(data.saleEconomy.sellRate);
      })
      .catch(() => {});
  }, []);

  const sellUnitsOf = (item: InventoryItem) =>
    Math.max(1, Math.round((item.priceUsd ?? 0) * XP_SCALE * sellRate));

  // Vender no se deshace: lo que vale 10 XP o más pide confirmación, lo barato sale de un clic.
  function requestSell(item: InventoryItem) {
    if (selling) return;
    if (sellUnitsOf(item) >= SELL_CONFIRM_MIN_UNITS) setConfirmingSale(item);
    else sell(item);
  }

  async function sell(item: InventoryItem) {
    if (selling) return;
    soundFX.playClick();
    setSelling(item.id);
    setError('');
    try {
      const res = await fetch('/api/inventory/sell', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: item.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.error) {
        soundFX.playError();
        setError(data?.error ?? t('inv.sellFail'));
        return;
      }
      if (inspectingItem?.id === item.id) {
        setInspectingItem(null);
      }
      const credited = data?.xpCredited ?? sellUnitsOf(item);
      soundFX.playSale(credited);
      setSuccessMessage(t('inv.sold', { xp: fmtXp(credited) }));
      await load();
    } catch {
      soundFX.playError();
      setError(t('inv.sellFail'));
    } finally {
      setSelling(null);
    }
  }

  async function refreshPrices() {
    soundFX.playClick();
    setPricing(true);
    setError('');
    try {
      const res = await fetch('/api/inventory/prices', { method: 'POST' });
      if (!res.ok) throw new Error('price request failed');
      await load();
    } catch {
      setError(t('inv.priceFail'));
    } finally {
      setPricing(false);
    }
  }

  const filteredItems = useMemo(() => {
    return filterAndSortInventory(items, {
      search,
      rarity: rarityFilter,
      sortBy: (sortBy === 'newest' ? 'recent' : sortBy === 'name' ? 'name-asc' : sortBy) as any,
    });
  }, [items, search, rarityFilter, sortBy]);

  useEffect(() => {
    setVisibleCount(GRID_PAGE_SIZE);
    setRevealFrom(null);
  }, [search, rarityFilter, sortBy]);

  const legendaryCount = useMemo(() => {
    return items.filter((i) => i.rarity === 'legendary').reduce((acc, curr) => acc + curr.count, 0);
  }, [items]);

  return (
    <div className="fade-in">
      <main className="container">
        {error && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.6rem 0.9rem',
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '4px',
            }}
          >
            {error}
          </div>
        )}

        {successMessage && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.6rem 0.9rem',
              fontSize: '0.85rem',
              color: 'var(--accent-primary)',
              background: 'rgba(34, 197, 94, 0.1)',
              border: '1px solid var(--accent-primary)',
              borderRadius: '4px',
              fontWeight: 600,
            }}
          >
            {successMessage}
          </div>
        )}

        <Header>
          <a href="/" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconDashboard size={16} /> Dashboard
          </a>
          <a href="/rewards" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconGift size={16} /> {t('nav.rewards')}
          </a>
          <button className="nav-link nav-page active" aria-label={t('nav.inventory')}>
            <IconChest size={16} /> {t('nav.inventory')}
          </button>
          <a href="/upgrade" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconUpgrade size={16} /> Upgrade
          </a>
          <a href="/ledger" className="nav-link nav-page" onClick={() => soundFX.playClick()}>
            <IconLedger size={16} /> {t('nav.ledgerLong')}
          </a>
        </Header>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h1 style={{ fontSize: '1.8rem', marginBottom: '0.25rem' }}>{t('inv.title')}</h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.95rem' }}>
              {t('inv.intro')}
            </p>
          </div>
          <button
            className="btn-action"
            onClick={() => {
              soundFX.playClick();
              setShowTradeUpModal(true);
            }}
            style={{
              background: 'var(--accent-xp)',
              color: '#000',
              borderColor: 'var(--accent-xp)',
              fontWeight: 700,
            }}
          >
            <IconSparkles size={16} /> {t('inv.tradeUp')}
          </button>
        </div>

        {/* Stats & Filters Bar */}
        <div
          className="ledger-meta"
          style={{ flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}
        >
          <span>
            {t('inv.distinct', { distinct: items.length, total: totalItems })}
            {legendaryCount > 0 && ` · ${t('inv.legendaryCount', { n: legendaryCount })}`}
          </span>
          {totalUsd > 0 && (
            <span className="mono-value" style={{ fontSize: '0.9rem', color: 'var(--accent-xp)' }}>
              {items.some((i) => i.priceIsFallback) ? '~' : ''}
              {t('inv.xpRef', { xp: fmtXp(usdToUnits(totalUsd)) })}
            </span>
          )}

          {dropStats && dropStats.totalOpened > 0 && (
            <span
              title={t('inv.luckTitle', {
                opened: dropStats.totalOpened,
                luck: dropStats.luckScorePercent,
                common: dropStats.rarityCounts.common,
                rare: dropStats.rarityCounts.rare,
                epic: dropStats.rarityCounts.epic,
                legendary: dropStats.rarityCounts.legendary,
              })}
              style={{
                fontSize: '0.78rem',
                padding: '0.15rem 0.5rem',
                borderRadius: '4px',
                background:
                  dropStats.luckRating === 'lucky'
                    ? 'rgba(34, 197, 94, 0.15)'
                    : dropStats.luckRating === 'unlucky'
                      ? 'color-mix(in srgb, var(--error) 12%, transparent)'
                      : 'var(--bg-card)',
                color:
                  dropStats.luckRating === 'lucky'
                    ? 'var(--accent-primary)'
                    : dropStats.luckRating === 'unlucky'
                      ? 'color-mix(in srgb, var(--error) 70%, var(--text-main))'
                      : 'var(--text-muted)',
                border: '1px solid var(--border)',
                cursor: 'default',
                fontWeight: 600,
              }}
            >
              {t('inv.luck')}{' '}
              {dropStats.luckRating === 'lucky'
                ? t('inv.luckHigh')
                : dropStats.luckRating === 'unlucky'
                  ? t('inv.luckLow')
                  : t('inv.luckAvg')}{' '}
              ({dropStats.luckScorePercent}%)
            </span>
          )}

          <div
            style={{
              display: 'flex',
              gap: '0.5rem',
              flexWrap: 'wrap',
              alignItems: 'center',
              marginLeft: 'auto',
            }}
          >
            <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
              {RARITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => {
                    soundFX.playClick();
                    setRarityFilter(opt.id);
                  }}
                  style={{
                    fontSize: '0.75rem',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '3px',
                    border: `1px solid ${rarityFilter === opt.id ? 'var(--accent-primary)' : 'var(--border)'}`,
                    background: rarityFilter === opt.id ? 'var(--accent-primary)' : 'transparent',
                    color: rarityFilter === opt.id ? 'var(--bg)' : 'var(--text-muted)',
                    cursor: 'pointer',
                    fontWeight: rarityFilter === opt.id ? 700 : 400,
                  }}
                >
                  {t(opt.label)}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label={t('inv.sortAria')}
              style={{
                fontSize: '0.8rem',
                padding: '0.25rem 0.5rem',
                borderRadius: '3px',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                border: '1px solid var(--border)',
              }}
            >
              {SORT_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {t(s.label)}
                </option>
              ))}
            </select>

            <input
              type="text"
              placeholder={t('inv.search')}
              aria-label={t('inv.searchAria')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '160px', padding: '0.3rem 0.6rem', fontSize: '0.82rem' }}
            />
          </div>
        </div>

        {items.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              margin: '0.75rem 0 0.5rem',
            }}
          >
            <button className="btn-action" onClick={refreshPrices} disabled={pricing}>
              {pricing ? t('inv.refreshing') : t('inv.refresh')}
            </button>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              {pendingPrices > 0 ? t('inv.pending', { n: pendingPrices }) : t('inv.pricesFresh')}
            </span>
          </div>
        )}

        {loading ? (
          <div className="inventory-grid">
            <SkinCardSkeleton count={8} />
          </div>
        ) : filteredItems.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', padding: '2rem 0', textAlign: 'center' }}>
            {search || rarityFilter !== 'all' ? t('inv.noMatch') : t('inv.empty')}
          </p>
        ) : (
          <div className="inventory-grid">
            {filteredItems.slice(0, visibleCount).map((item, i) => {
              const grade = getCs2Grade(item);

              return (
                <article
                  key={item.id}
                  className="inventory-card"
                  ref={i === revealFrom ? firstRevealedRef : undefined}
                  tabIndex={i === revealFrom ? -1 : undefined}
                  style={{
                    ['--cell-rarity' as string]: grade.hex,
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    soundFX.playClick();
                    setInspectingItem(item);
                  }}
                >
                  <div className="inventory-art">
                    {item.image ? (
                      <img src={item.image} alt="" loading="lazy" />
                    ) : (
                      <span className="reel-item-blank" />
                    )}
                    {item.count > 1 && <span className="inventory-count">&times;{item.count}</span>}
                  </div>
                  <button
                    type="button"
                    className="inventory-name"
                    style={{
                      background: 'none',
                      border: 0,
                      padding: 0,
                      color: 'inherit',
                      fontFamily: 'inherit',
                      lineHeight: 'inherit',
                      fontSize: '0.86rem',
                      cursor: 'pointer',
                    }}
                    title={t('inv.viewDetail')}
                  >
                    {item.name}
                  </button>
                  <div
                    style={{
                      marginTop: '0.15rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.35rem',
                    }}
                  >
                    <SkinGradeBadge grade={grade} size="xs" variant="text" />
                    {item.floatValue !== undefined && item.floatValue !== null && (
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontFamily: 'var(--font-mono, monospace)',
                          color: 'var(--text-muted)',
                          fontWeight: 600,
                        }}
                        title={t('inv.floatTitle', { float: formatFloat(item.floatValue, 4) })}
                      >
                        {formatFloat(item.floatValue, 4)}
                      </span>
                    )}
                  </div>
                  {item.priceUsd !== null && (
                    <>
                      <span
                        className="inventory-price"
                        title={
                          item.priceIsFallback
                            ? t('inv.priceFallback')
                            : item.priceWear
                              ? t('inv.priceSteamWear', { wear: item.priceWear })
                              : t('inv.priceSteam')
                        }
                      >
                        {formatItemPrice(item.priceUsd, !!item.priceIsFallback, lang)}
                        {item.priceIsFallback && <em> {t('inv.estimated')}</em>}
                        {item.count > 1 && <em> {t('inv.each')}</em>}
                      </span>
                      <button
                        type="button"
                        className="btn-action"
                        style={{ marginTop: '0.35rem', width: '100%' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          requestSell(item);
                        }}
                        disabled={selling !== null}
                      >
                        {selling === item.id
                          ? t('inv.selling')
                          : t('inv.sellFor', { xp: fmtXp(sellUnitsOf(item)) })}
                      </button>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {!loading && filteredItems.length > visibleCount && (
          <button
            type="button"
            className="btn-action"
            style={{ display: 'block', margin: '1rem auto 0' }}
            onClick={() => {
              setRevealFrom(visibleCount);
              setVisibleCount((n) => n + GRID_PAGE_SIZE);
            }}
          >
            {t('inv.showMore', { n: filteredItems.length - visibleCount })}
          </button>
        )}
      </main>

      <SkinDetailModal
        item={inspectingItem}
        sellRate={sellRate}
        onClose={() => setInspectingItem(null)}
        onSell={requestSell}
        selling={selling !== null}
      />

      <ConfirmModal
        isOpen={confirmingSale !== null}
        title={t('inv.confirmTitle')}
        message={
          confirmingSale
            ? t('inv.confirmMsg', {
                name: confirmingSale.name,
                xp: fmtXp(sellUnitsOf(confirmingSale)),
              })
            : ''
        }
        confirmText={t('inv.sell')}
        onConfirm={() => {
          const item = confirmingSale;
          setConfirmingSale(null);
          if (item) sell(item);
        }}
        onCancel={() => setConfirmingSale(null)}
      />

      <TradeUpModal
        isOpen={showTradeUpModal}
        onClose={() => setShowTradeUpModal(false)}
        onSuccess={load}
        inventory={items}
      />

      <MobileNav activeTab="inventory" />
    </div>
  );
}
