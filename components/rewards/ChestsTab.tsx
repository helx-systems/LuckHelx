'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import ChestCard, { ChestCardSkeleton } from '@/components/ChestCard';
import { useI18n } from '@/components/I18nProvider';
import { IconClose, IconLedger, IconLightning, IconSwords } from '@/components/Icons';
import {
  buildChestSections,
  type ChestOpens,
  chestOpenCostUnits,
  filterChests,
  GRID_PAGE_SIZE,
  type GridChest,
  type SectionId,
} from '@/lib/chest-grid';
import { effectiveKeyCostUnits } from '@/lib/settings-store';
import { soundFX } from '@/lib/sound';
import type { ChestReward } from './types';

export default function ChestsTab({
  active,
  loading,
  chests,
  opens,
  keyCost,
  xpBalance,
  fastOpen,
  onFastOpen,
  onAlbum,
  onBattle,
  onDetail,
}: {
  active: boolean;
  loading: boolean;
  chests: ChestReward[];
  opens: ChestOpens[];
  keyCost: number;
  xpBalance: number;
  fastOpen: boolean;
  onFastOpen: (on: boolean) => void;
  onAlbum: () => void;
  onBattle: () => void;
  onDetail: (r: ChestReward) => void;
}) {
  const { t, parseXp } = useI18n();
  const [chestSearch, setChestSearch] = useState('');
  const [chestMaxXp, setChestMaxXp] = useState('');
  const [chestRareOnly, setChestRareOnly] = useState(false);
  const [chestOrder, setChestOrder] = useState<'cost' | 'name'>('cost');
  const [chestSection, setChestSection] = useState<SectionId | null>(null);
  const [chestVisible, setChestVisible] = useState(GRID_PAGE_SIZE);
  const allChestsRef = useRef<HTMLElement | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: cualquier filtro nuevo vuelve a la primera tanda.
  useEffect(() => {
    setChestVisible(GRID_PAGE_SIZE);
  }, [chestSearch, chestMaxXp, chestRareOnly, chestOrder, chestSection]);

  const chestById = useMemo(() => new Map(chests.map((c) => [c.id, c])), [chests]);
  // filterChests y buildChestSections devuelven las mismas filas que reciben; el Map solo
  // recupera el tipo completo (imagen, created_at) que GridChest no declara.
  const asChestRewards = (list: GridChest[]) => list.map((c) => chestById.get(c.id) as ChestReward);
  const chestSections = useMemo(
    () => buildChestSections(chests, opens, keyCost),
    [chests, opens, keyCost]
  );
  const filteredChestRewards = asChestRewards(
    filterChests(
      chests,
      {
        search: chestSearch,
        // Un filtro que no parsea no filtra: escribir "0," a medias no puede vaciar la lista.
        maxUnits: parseXp(chestMaxXp),
        rareOnly: chestRareOnly,
        section: chestSection,
        sort: chestOrder,
      },
      keyCost,
      opens
    )
  );
  const visibleChestRewards = filteredChestRewards.slice(0, chestVisible);
  const activeSectionKey = chestSections.find((s) => s.id === chestSection)?.titleKey;
  const activeSectionTitle = activeSectionKey ? t(activeSectionKey) : undefined;

  const renderChestCard = (r: ChestReward) => (
    <li key={r.id}>
      <ChestCard
        chest={{ ...r, image: r.image ?? null }}
        odds={r.odds ?? []}
        openCostUnits={chestOpenCostUnits(r, keyCost)}
        keyUnits={effectiveKeyCostUnits(r, keyCost)}
        xpBalance={xpBalance}
        itemCount={r.itemCount ?? 0}
        onOpen={() => onDetail(r)}
      />
    </li>
  );

  if (!active) return null;
  return (
    <div className="chest-tab">
      <div className="chest-toolbar">
        <label className="chest-toggle chest-toggle-xp">
          <input
            type="checkbox"
            checked={fastOpen}
            onChange={(e) => onFastOpen(e.target.checked)}
          />
          <IconLightning size={13} /> {t('rw.fastOpen')}
        </label>
        <button type="button" className="btn-action chest-tool-btn" onClick={onAlbum}>
          <IconLedger size={13} aria-hidden="true" /> {t('rw.album')}
        </button>
        <button
          type="button"
          className="btn-action chest-tool-btn chest-tool-btn-xp"
          onClick={onBattle}
        >
          <IconSwords size={13} aria-hidden="true" /> {t('rw.battle')}
        </button>
      </div>

      {loading ? (
        <ul className="chest-grid" aria-label={t('rw.chestsLoading')}>
          <ChestCardSkeleton count={8} />
        </ul>
      ) : chests.length === 0 ? (
        <p className="chest-empty">{t('rw.chestsEmpty')}</p>
      ) : (
        <>
          {/* Atajos fijos: un filtro en "Todas" no los oculta, solo la búsqueda escrita los pliega. */}
          {!chestSearch.trim() &&
            chestSections.map((s) => (
              <section key={s.id} className="chest-section" aria-labelledby={`chest-sec-${s.id}`}>
                <div className="chest-section-head">
                  <h3 id={`chest-sec-${s.id}`} className="chest-section-title">
                    {t(s.titleKey)}
                  </h3>
                  <button
                    type="button"
                    className="btn-action chest-tool-btn"
                    onClick={() => {
                      soundFX.ui('nav');
                      setChestSection(s.id);
                      allChestsRef.current?.scrollIntoView({ block: 'start' });
                    }}
                  >
                    {t('rw.viewAll', { n: s.total })}
                  </button>
                </div>
                <ul className="chest-grid">{asChestRewards(s.chests).map(renderChestCard)}</ul>
              </section>
            ))}

          <section ref={allChestsRef} className="chest-section" aria-labelledby="chest-sec-all">
            <div className="chest-section-head">
              <h3 id="chest-sec-all" className="chest-section-title">
                {t('rw.all')}
              </h3>
              <span className="chest-section-count">
                {t('rw.countOf', {
                  n: filteredChestRewards.length,
                  total: chests.length,
                })}
              </span>
            </div>
            <div className="chest-filters">
              <input
                type="search"
                aria-label={t('rw.searchCase')}
                placeholder={t('rw.search')}
                value={chestSearch}
                onChange={(e) => setChestSearch(e.target.value)}
                className="chest-filter-search"
              />
              <input
                type="number"
                aria-label={t('rw.maxXpAria')}
                placeholder={t('rw.maxXp')}
                min="0"
                step="0.01"
                value={chestMaxXp}
                onChange={(e) => setChestMaxXp(e.target.value)}
                className="chest-filter-max"
              />
              <label className="chest-toggle">
                <input
                  type="checkbox"
                  checked={chestRareOnly}
                  onChange={(e) => setChestRareOnly(e.target.checked)}
                />
                {t('rw.rareOnly')}
              </label>
              <select
                aria-label={t('rw.sortAria')}
                value={chestOrder}
                onChange={(e) => setChestOrder(e.target.value as 'cost' | 'name')}
                className="chest-filter-order"
              >
                <option value="cost">{t('rw.sortCost')}</option>
                <option value="name">{t('rw.sortName')}</option>
              </select>
              {chestSection && (
                <button
                  type="button"
                  className="chest-chip"
                  onClick={() => setChestSection(null)}
                  aria-label={t('rw.removeFilter', { name: activeSectionTitle ?? '' })}
                >
                  {activeSectionTitle}
                  <IconClose size={12} aria-hidden="true" />
                </button>
              )}
            </div>

            {filteredChestRewards.length === 0 ? (
              <p className="chest-empty">{t('rw.noMatch')}</p>
            ) : (
              <ul className="chest-grid">{visibleChestRewards.map(renderChestCard)}</ul>
            )}

            {filteredChestRewards.length > visibleChestRewards.length && (
              <button
                type="button"
                className="btn-action chest-more"
                onClick={() => setChestVisible((n) => n + GRID_PAGE_SIZE)}
              >
                {t('rw.showMore', {
                  n: filteredChestRewards.length - visibleChestRewards.length,
                })}
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}
