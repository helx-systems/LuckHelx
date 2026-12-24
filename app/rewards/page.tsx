'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BatchOpeningModal from '@/components/BatchOpeningModal';
import CaseBattleModal from '@/components/CaseBattleModal';
import ChestCard, { ChestCardSkeleton } from '@/components/ChestCard';
import ChestDetailModal from '@/components/ChestDetailModal';
import ChestReel from '@/components/ChestReel';
import CollectionsModal from '@/components/CollectionsModal';
import Confetti from '@/components/Confetti';
import ConfirmModal from '@/components/ConfirmModal';
import FloatBar from '@/components/FloatBar';
import Header from '@/components/Header';
import { useI18n } from '@/components/I18nProvider';
import {
  IconChest,
  IconClose,
  IconDashboard,
  IconEdit,
  IconGift,
  IconLedger,
  IconLightning,
  IconPlus,
  IconSwords,
  IconTrash,
  IconUpgrade,
} from '@/components/Icons';
import MobileNav from '@/components/MobileNav';
import MultiChestReel from '@/components/MultiChestReel';
import SkinGradeBadge from '@/components/SkinGradeBadge';
import StreakBadge from '@/components/StreakBadge';
import Toast, { useToast } from '@/components/Toast';
import type { BatchWonItem } from '@/lib/batch-open';
import {
  buildChestSections,
  type ChestOpens,
  chestOpenCostUnits,
  filterChests,
  GRID_PAGE_SIZE,
  type GridChest,
  type SectionId,
} from '@/lib/chest-grid';
import { highestRarity, type ReelChestItem } from '@/lib/chest-reel';
import { getCs2Grade } from '@/lib/cs2-grade';
import { chestTierOdds, type Rarity, type TierOdds } from '@/lib/rewards';
import { effectiveKeyCostUnits } from '@/lib/settings-store';
import { soundFX } from '@/lib/sound';
import { shouldElementBeInert } from '@/lib/stage-inert';
import { calculateStreakFromDates } from '@/lib/streak';
import { XP_SCALE } from '@/lib/xp';

interface Reward {
  id: string;
  type: 'shop' | 'chest' | 'chest_item';
  name: string;
  xp_cost: number;
  rarity: string | null;
  image?: string | null;
  rarity_color?: string | null;
  hasRareDrop?: boolean;
  requires_key: number;
  created_at: string;
}

type ChestReward = Reward & GridChest;

export default function RewardsPage() {
  const { t, fmtXp, parseXp } = useI18n();
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [xpBalance, setXpBalance] = useState<number>(0);
  const [streak, setStreak] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  // Texto, no número: el costo se escribe en XP con decimales ("0,39") y se convierte a
  // unidades recién al enviar. Guardar el número acá obligaba a redondear mientras el
  // usuario todavía está tipeando.
  const [xpCost, setXpCost] = useState('10');
  const [type, setType] = useState<'shop' | 'chest' | 'chest_item'>('shop');
  const [rarity, setRarity] = useState('common');
  const [editingReward, setEditingReward] = useState<Reward | null>(null);
  const [deletingReward, setDeletingReward] = useState<Reward | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Una sola apertura en curso, con todo lo que el escenario necesita. Antes esto vivía
  // en tres estados sueltos (`chestWinner`, `revealedItem`, `openingChestId`) que se
  // apagaban en momentos distintos, y el premio terminaba renderizado fuera del overlay.
  const [opening, setOpening] = useState<{
    chestId: string;
    chestName: string;
    chestImage?: string | null;
    worth: { valueUnits?: number; costUnits: number };
    item: {
      id: string;
      name: string;
      rarity: string;
      image?: string | null;
      rarityColor?: string | null;
      floatValue?: number | null;
    };
  } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [skipSpin, setSkipSpin] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [spinDurationMs, setSpinDurationMs] = useState<number | undefined>(undefined);
  const [showConfetti, setShowConfetti] = useState(false);
  const [confirmRedeemReward, setConfirmRedeemReward] = useState<Reward | null>(null);
  const [fastOpen, setFastOpen] = useState(false);
  const [batchResult, setBatchResult] = useState<{
    chestName: string;
    items: BatchWonItem[];
    totalXpSpent: number;
  } | null>(null);
  // 5x girando: los carretes corren antes de que batchResult abra la grilla.
  const [batchSpin, setBatchSpin] = useState<{
    chestName: string;
    pool: ReelChestItem[];
    result: { chestName: string; items: BatchWonItem[]; totalXpSpent: number };
    worth: { valueUnits?: number; costUnits: number };
  } | null>(null);
  const [batchOpeningId, setBatchOpeningId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'shop' | 'chests' | 'catalog'>('shop');
  const [chestContents, setChestContents] = useState<{ chestId: string; chestItemId: string }[]>(
    []
  );
  const openerRef = React.useRef<HTMLElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const [chestOpens, setChestOpens] = useState<ChestOpens[]>([]);
  const [chestSearch, setChestSearch] = useState('');
  const [chestMaxXp, setChestMaxXp] = useState('');
  const [chestRareOnly, setChestRareOnly] = useState(false);
  const [chestOrder, setChestOrder] = useState<'cost' | 'name'>('cost');
  const [chestSection, setChestSection] = useState<SectionId | null>(null);
  const [chestVisible, setChestVisible] = useState(GRID_PAGE_SIZE);
  // Por id y no el objeto: tras un canje loadRewards trae filas nuevas y el detalle sigue
  // mostrando la caja actualizada (o se cierra si se borró).
  const [detailChestId, setDetailChestId] = useState<string | null>(null);
  const allChestsRef = React.useRef<HTMLElement | null>(null);
  const [showCollections, setShowCollections] = useState(false);
  const [catalogPage, setCatalogPage] = useState(0);
  const [battleChest, setBattleChest] = useState<Reward | null>(null);
  const [keyCost, setKeyCost] = useState<number>(0);

  const { toasts, showToast, dismissToast } = useToast();

  const loadRewards = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/rewards');
      if (!res.ok) throw new Error('rewards request failed');
      const data = await res.json();
      setXpBalance(data.xpBalance ?? 0);
      setKeyCost(data.keyCostXpUnits);
      setRewards(data.rewards ?? []);
      setChestContents(data.chestContents ?? []);
      setChestOpens(data.chestOpens ?? []);

      const stateRes = await fetch('/api/state');
      if (stateRes.ok) {
        const stateData = await stateRes.json();
        setStreak(
          calculateStreakFromDates(
            (stateData.completions ?? []).map(
              (t: { completed_at: string | null }) => t.completed_at
            )
          )
        );
      }
    } catch {
      setError(t('rw.loadFail'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadRewards();
  }, [loadRewards]);

  useEffect(() => {
    setChestVisible(GRID_PAGE_SIZE);
  }, [chestSearch, chestMaxXp, chestRareOnly, chestOrder, chestSection]);

  // Duracion del giro, configurable desde Ajustes. Si la peticion falla, ChestReel se queda
  // con su default en vez de dejar el carrete sin girar.
  useEffect(() => {
    fetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.openingSound) setSpinDurationMs(data.openingSound.spinDurationMs);
      })
      .catch(() => {});
  }, []);

  // Escape hace lo mismo que el click en el fondo: si todavia gira, saltea; si ya revelo,
  // cierra. El premio no depende de esto, se decidio en el servidor antes de animar nada.
  useEffect(() => {
    if (!opening) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (revealed) closeOpening();
        else setSkipSpin(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening, revealed]);

  // Mientras el escenario esta abierto, el foco entra a el y el resto de la pagina queda
  // inert (sin Tab ni lector). El escenario nunca se marca: su region aria-live tiene que
  // seguir anunciando el premio. Los toasts tampoco: sus avisos tienen que oirse. Nodos con
  // role="alert" tampoco van inert. Al cerrar se quita inert y recien ahi el foco vuelve
  // a la tarjeta: un elemento inert no lo recibe.
  const stageOpen = !!opening;
  useEffect(() => {
    const stage = stageRef.current;
    if (!stageOpen || !stage) return;
    const main = stage.parentElement;
    const parent = main?.parentElement;

    const inertElements = new Set<HTMLElement>();

    const applyInert = () => {
      const candidates = [
        ...Array.from(main?.children ?? []),
        ...Array.from(parent?.children ?? []),
      ];
      for (const el of candidates) {
        if (el instanceof HTMLElement && shouldElementBeInert(el, stage, main)) {
          if (!el.hasAttribute('inert')) {
            el.toggleAttribute('inert', true);
            inertElements.add(el);
          }
        }
      }
    };

    applyInert();
    stage.focus();

    const observer = new MutationObserver(() => {
      applyInert();
    });
    if (main) observer.observe(main, { childList: true });
    if (parent) observer.observe(parent, { childList: true });

    return () => {
      observer.disconnect();
      for (const el of inertElements) {
        el.toggleAttribute('inert', false);
      }
      openerRef.current?.focus();
    };
    // Solo al abrir y al cerrar: cambiar de caja a mitad de apertura no pasa.
  }, [stageOpen]);

  // Quien abrió la edición: al cancelar, el formulario puede ocultarse (Cofres, Colección) y
  // el foco no puede quedar en un botón que desapareció.
  const editTriggerRef = React.useRef<HTMLElement | null>(null);

  function startEditReward(r: Reward) {
    soundFX.ui('select');
    editTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditingReward(r);
    setName(r.name);
    setXpCost(String(r.xp_cost / XP_SCALE));
    setType(r.type);
    setRarity(r.rarity ?? 'common');
  }

  function cancelEdit() {
    soundFX.ui('select');
    setEditingReward(null);
    setName('');
    setXpCost('10');
    setType('shop');
    setRarity('common');
    const trigger = editTriggerRef.current;
    editTriggerRef.current = null;
    // Tras el render que oculta el formulario. Si el disparador ya no está (el detalle de la
    // caja se cerró), va a la pestaña activa.
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus();
      else document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    });
  }

  async function saveReward() {
    if (!name.trim()) return;

    const xpCostUnits = parseXp(xpCost);
    if (xpCostUnits === null || xpCostUnits <= 0) {
      showToast(t('rw.costInvalid'), 'error');
      return;
    }

    soundFX.ui('confirm');
    setSubmitting(true);

    try {
      if (editingReward) {
        const res = await fetch(`/api/rewards/${editingReward.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            xpCostUnits,
            rarity: editingReward.type === 'chest_item' ? rarity : null,
          }),
        });
        const data = await res.json();
        if (data.error) {
          showToast(data.error, 'error');
        } else {
          showToast(t('rw.updated'), 'success');
          cancelEdit();
          await loadRewards();
        }
      } else {
        const res = await fetch('/api/rewards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            name: name.trim(),
            xpCostUnits,
            rarity: type === 'chest_item' ? rarity : null,
          }),
        });
        const data = await res.json();
        if (data.error) {
          showToast(data.error, 'error');
        } else {
          showToast(t('rw.created'), 'success');
          setName('');
          await loadRewards();
        }
      }
    } catch {
      showToast(t('rw.saveFail'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function executeDeleteReward(rewardId: string) {
    soundFX.ui('confirm');
    setDeletingReward(null);
    try {
      const res = await fetch(`/api/rewards/${rewardId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.error) {
        showToast(data.error, 'error');
      } else if (data.ok) {
        showToast(t('rw.deleted'), 'success');
        if (editingReward?.id === rewardId) {
          cancelEdit();
        }
        await loadRewards();
      }
    } catch {
      showToast(t('rw.deleteFail'), 'error');
    }
  }

  async function executeRedeem(reward: Reward) {
    if (redeemingId) return;
    soundFX.ui('confirm');
    setConfirmRedeemReward(null);
    // Se bloquea al despachar el POST, no al recibir la respuesta. El botón solo miraba
    // el estado de apertura, que se seteaba despues de la respuesta, asi que dos clicks
    // rapidos gastaban el XP dos veces.
    setRedeemingId(reward.id);
    try {
      const res = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rewardId: reward.id }),
      });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        showToast(data?.error ?? t('rw.redeemFail'), 'error');
        return;
      }
      if (reward.type === 'chest' && data.redeemed?.id) {
        setRevealed(false);
        // Sin animacion cuando el sistema la desaconseja: el giro es decoracion y el
        // canje ya ocurrio en el servidor, saltearlo no cambia el premio.
        setSkipSpin(
          fastOpen ||
            (typeof window !== 'undefined' &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        );
        setOpening({
          chestId: reward.id,
          chestName: data.chestName ?? reward.name,
          chestImage: reward.image,
          worth: { valueUnits: data.valueUnits, costUnits: reward.xp_cost + (data.keyCost ?? 0) },
          item: {
            id: data.redeemed.id,
            name: data.redeemed.name,
            rarity: data.redeemed.rarity ?? 'common',
            image: data.redeemed.image,
            rarityColor: data.redeemed.rarity_color,
            floatValue: data.redeemed.floatValue,
          },
        });
        return;
      }

      soundFX.playTaskComplete();
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 3500);
      showToast(t('rw.redeemed', { name: data.redeemed.name }), 'success');
      await loadRewards();
    } catch {
      showToast(t('rw.redeemError'), 'error');
    } finally {
      setRedeemingId(null);
    }
  }

  async function executeBatchRedeem(reward: Reward, count: number) {
    if (batchOpeningId) return;
    soundFX.ui('confirm');
    setBatchOpeningId(reward.id);
    try {
      const res = await fetch('/api/rewards/batch-redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chestId: reward.id, count }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        showToast(data.error ?? t('rw.batchFail'), 'error');
        return;
      }
      const result = {
        chestName: data.chestName,
        items: data.items as BatchWonItem[],
        totalXpSpent: data.totalXpSpent,
      };
      const worth = { valueUnits: data.valueUnits, costUnits: data.totalXpSpent };
      const pool = getPoolForChest(reward.id);
      const animate =
        !fastOpen &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
        result.items.every((it) => pool.some((p) => p.id === it.id));
      if (animate) {
        // El canje ya se cobró: el revelado por rareza lo toca el carrete al frenar.
        setBatchSpin({ chestName: result.chestName, pool, result, worth });
      } else {
        soundFX.playReveal({ rarity: bestOf(result.items), ...worth });
        setBatchResult(result);
      }
      await loadRewards();
    } catch {
      showToast(t('rw.batchFail'), 'error');
    } finally {
      setBatchOpeningId(null);
    }
  }

  function finishOpening() {
    // Sin sonido propio: el revelado por rareza ya lo toca ChestReel al frenar.
    setRevealed(true);
    // Confeti solo cuando hay algo que celebrar. Dispararlo en cada apertura, incluso con
    // una skin comun, gastaba el gesto que deberia marcar el cuchillo.
    if (opening?.item.rarity === 'legendary') {
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 4000);
    }
    loadRewards();
  }

  const bestOf = (items: BatchWonItem[]) => highestRarity(items.map((it) => it.rarity ?? 'common'));

  const batchLandedRef = React.useRef(false);

  function celebrateBatch() {
    batchLandedRef.current = true;
    if (batchSpin?.result.items.some((it) => it.rarity === 'legendary')) {
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 4000);
    }
  }

  // Terminar o saltear el 5x: el carrete se desmonta (corta ticks y desbloqueo) y abre la grilla.
  function finishBatchSpin(skipped: boolean) {
    if (!batchSpin) return;
    if (skipped && !batchLandedRef.current) {
      celebrateBatch();
      soundFX.playReveal({ rarity: bestOf(batchSpin.result.items), ...batchSpin.worth });
    }
    batchLandedRef.current = false;
    setBatchResult(batchSpin.result);
    setBatchSpin(null);
  }

  function closeOpening() {
    setOpening(null);
    setRevealed(false);
    setSkipSpin(false);
  }

  const openingChestItemIds = new Set(
    chestContents
      .filter((link) => link.chestId === opening?.chestId)
      .map((link) => link.chestItemId)
  );
  const chestItemPool = rewards
    .filter((r) => r.type === 'chest_item' && openingChestItemIds.has(r.id))
    .map((r) => ({
      id: r.id,
      name: r.name,
      // El CHECK de rewards.rarity en lib/db.ts ya garantiza que el valor esté dentro
      // del set; acá viaja como string porque llega de un fetch sin tipar.
      rarity: (r.rarity ?? 'common') as Rarity,
      image: r.image,
      rarityColor: r.rarity_color,
    }));

  // Probabilidad por tier de cada caja, calculada una vez: son 16 mil vinculos y la lista
  // pinta una fila por caja.
  const oddsByChest = useMemo(() => {
    const rarityById = new Map(rewards.map((r) => [r.id, r.rarity]));
    const raritiesByChest = new Map<string, (string | null | undefined)[]>();
    for (const link of chestContents) {
      const list = raritiesByChest.get(link.chestId) ?? [];
      list.push(rarityById.get(link.chestItemId));
      raritiesByChest.set(link.chestId, list);
    }
    const odds = new Map<string, TierOdds[]>();
    const counts = new Map<string, number>();
    for (const [chestId, rarities] of raritiesByChest) {
      odds.set(chestId, chestTierOdds(rarities));
      counts.set(chestId, rarities.length);
    }
    return { odds, counts };
  }, [rewards, chestContents]);

  const getPoolForChest = (chestId: string) => {
    const itemIds = new Set(
      chestContents.filter((link) => link.chestId === chestId).map((link) => link.chestItemId)
    );
    return rewards
      .filter((r) => r.type === 'chest_item' && itemIds.has(r.id))
      .map((r) => ({
        id: r.id,
        name: r.name,
        rarity: (r.rarity ?? 'common') as Rarity,
        image: r.image,
        rarityColor: r.rarity_color,
      }));
  };

  const shopRewards = rewards.filter((r) => r.type === 'shop');
  const chestRewards = useMemo(
    () => rewards.filter((r): r is ChestReward => r.type === 'chest'),
    [rewards]
  );
  const catalogItems = rewards.filter((r) => r.type === 'chest_item');

  const CATALOG_PER_PAGE = 20;

  const chestById = useMemo(() => new Map(chestRewards.map((c) => [c.id, c])), [chestRewards]);
  // filterChests y buildChestSections devuelven las mismas filas que reciben; el Map solo
  // recupera el tipo completo (imagen, created_at) que GridChest no declara.
  const asChestRewards = (list: GridChest[]) => list.map((c) => chestById.get(c.id) as ChestReward);
  const chestSections = useMemo(
    () => buildChestSections(chestRewards, chestOpens, keyCost),
    [chestRewards, chestOpens, keyCost]
  );
  const filteredChestRewards = asChestRewards(
    filterChests(
      chestRewards,
      {
        search: chestSearch,
        // Un filtro que no parsea no filtra: escribir "0," a medias no puede vaciar la lista.
        maxUnits: parseXp(chestMaxXp),
        rareOnly: chestRareOnly,
        section: chestSection,
        sort: chestOrder,
      },
      keyCost,
      chestOpens
    )
  );
  const visibleChestRewards = filteredChestRewards.slice(0, chestVisible);
  const activeSectionKey = chestSections.find((s) => s.id === chestSection)?.titleKey;
  const activeSectionTitle = activeSectionKey ? t(activeSectionKey) : undefined;
  const detailChest = detailChestId ? chestById.get(detailChestId) : undefined;
  const chestBusy = !!opening || !!redeemingId || !!batchOpeningId;
  const wonGrade = opening ? getCs2Grade(opening.item) : null;

  const renderChestCard = (r: ChestReward) => (
    <li key={r.id}>
      <ChestCard
        chest={{ ...r, image: r.image ?? null }}
        odds={oddsByChest.odds.get(r.id) ?? []}
        openCostUnits={chestOpenCostUnits(r, keyCost)}
        keyUnits={effectiveKeyCostUnits(r, keyCost)}
        xpBalance={xpBalance}
        itemCount={oddsByChest.counts.get(r.id) ?? 0}
        onOpen={() => {
          soundFX.ui('nav');
          openerRef.current = document.activeElement as HTMLElement | null;
          setDetailChestId(r.id);
        }}
      />
    </li>
  );

  const catalogTotalPages = Math.max(1, Math.ceil(catalogItems.length / CATALOG_PER_PAGE));
  const catalogPageClamped = Math.min(catalogPage, catalogTotalPages - 1);
  const pagedCatalogItems = catalogItems.slice(
    catalogPageClamped * CATALOG_PER_PAGE,
    catalogPageClamped * CATALOG_PER_PAGE + CATALOG_PER_PAGE
  );

  return (
    <div className="fade-in">
      <Confetti active={showConfetti} />
      <Toast toasts={toasts} onDismiss={dismissToast} />

      <ConfirmModal
        isOpen={!!confirmRedeemReward}
        title={
          confirmRedeemReward?.type === 'chest'
            ? t('rw.confirmOpenTitle')
            : t('rw.confirmRedeemTitle')
        }
        message={t(
          confirmRedeemReward?.type === 'chest' ? 'rw.confirmOpenMsg' : 'rw.confirmRedeemMsg',
          {
            xp: fmtXp(
              confirmRedeemReward
                ? confirmRedeemReward.xp_cost + effectiveKeyCostUnits(confirmRedeemReward, keyCost)
                : 0
            ),
            name: confirmRedeemReward?.name ?? '',
          }
        )}
        confirmText={t('rw.confirmSpend')}
        onConfirm={() => confirmRedeemReward && executeRedeem(confirmRedeemReward)}
        onCancel={() => {
          soundFX.ui('select');
          setConfirmRedeemReward(null);
        }}
      />

      <ConfirmModal
        isOpen={!!deletingReward}
        title={t('rw.deleteTitle')}
        message={t('rw.deleteMsg', { name: deletingReward?.name ?? '' })}
        confirmText={t('detail.delete')}
        cancelText={t('common.cancel')}
        onConfirm={() => deletingReward && executeDeleteReward(deletingReward.id)}
        onCancel={() => setDeletingReward(null)}
      />

      <main className="container">
        {error && (
          <div
            role="alert"
            style={{
              marginBottom: '1rem',
              padding: '0.5rem 1rem',
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
            }}
          >
            {error}
          </div>
        )}

        <Header xpBalance={xpBalance} right={<StreakBadge streak={streak} />}>
          <a href="/" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconDashboard size={16} /> Dashboard
          </a>
          <button className="nav-link nav-page active" aria-label={t('nav.rewards')}>
            <IconGift size={16} /> {t('nav.rewards')}
          </button>
          <a href="/inventory" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconChest size={16} /> {t('nav.inventory')}
          </a>
          <a href="/upgrade" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconUpgrade size={16} /> Upgrade
          </a>
          <a href="/ledger" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconLedger size={16} /> {t('nav.ledgerLong')}
          </a>
        </Header>

        <div style={{ marginBottom: '1.25rem' }}>
          <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.25rem' }}>
            {t('nav.rewards')}
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 'var(--text-md)' }}>
            {t('rw.intro')}
          </p>
        </div>

        {/* Escenario de apertura: carrete y reveal viven en la misma superficie. Antes el
            overlay se desmontaba al frenar y el premio aparecia como tarjeta al tope de la
            pagina, detras de lo que el usuario estaba mirando. */}
        {opening && (
          <div
            ref={stageRef}
            tabIndex={-1}
            className="reel-stage"
            role="dialog"
            aria-modal="true"
            aria-label={t('rw.opening', { name: opening.chestName })}
            onClick={() => (revealed ? closeOpening() : setSkipSpin(true))}
          >
            <div className="reel-stage-inner" onClick={(e) => e.stopPropagation()}>
              {/* Region live dentro del escenario: el resto de la pagina quedara inert. Un solo
                  texto, sin el boton. Siempre montada: una region que aparece ya llena no se anuncia. */}
              <p
                id="reel-prize-announcement"
                className="sr-only"
                aria-live="polite"
                aria-atomic="true"
              >
                {revealed && wonGrade
                  ? t('rw.won', { item: opening.item.name, grade: wonGrade.name })
                  : ''}
              </p>
              <div className="reel-stage-case">{opening.chestName}</div>

              {chestItemPool.length > 0 ? (
                <ChestReel
                  key={skipSpin ? 'skip' : 'spin'}
                  pool={chestItemPool}
                  winnerId={opening.item.id}
                  chestImage={opening.chestImage}
                  spinDurationMs={spinDurationMs}
                  skip={skipSpin}
                  worth={opening.worth}
                  onDone={finishOpening}
                />
              ) : (
                // El canje ya se cobro en el servidor: sin pool que animar, el premio se
                // muestra igual en vez de reventar dentro del efecto de montaje.
                <PoolMissingNotice
                  onMount={() => {
                    // Sin carrete no hay ChestReel que toque el revelado al frenar.
                    soundFX.playReveal({ rarity: opening.item.rarity as Rarity, ...opening.worth });
                    finishOpening();
                  }}
                />
              )}

              <div>
                {revealed && wonGrade && (
                  <>
                    {opening.item.image && (
                      <img className="reel-reveal-img" src={opening.item.image} alt="" />
                    )}
                    <h2
                      className="reel-reveal-name"
                      style={{
                        ['--cell-rarity' as string]: wonGrade.hex,
                      }}
                    >
                      {opening.item.name}
                    </h2>
                    <div
                      style={{ marginTop: '0.375rem', display: 'flex', justifyContent: 'center' }}
                    >
                      <SkinGradeBadge grade={wonGrade} size="md" showDot />
                    </div>
                    {opening.item.floatValue !== undefined && opening.item.floatValue !== null && (
                      <div
                        style={{
                          marginTop: '0.75rem',
                          width: '100%',
                          maxWidth: '320px',
                          marginInline: 'auto',
                        }}
                      >
                        <FloatBar float={opening.item.floatValue} showLabels />
                      </div>
                    )}
                    <button
                      className="btn"
                      style={{ marginTop: '1.5rem' }}
                      onClick={closeOpening}
                      // El foco salta aca en el mismo cuadro en que se llena la region live: si el lector
                      // corta el anuncio al mover el foco, la descripcion del boton lo repite.
                      aria-describedby="reel-prize-announcement"
                      // biome-ignore lint/a11y/noAutofocus: el boton aparece al revelar el premio dentro del modal; llevarle el foco es el manejo de foco del dialogo, no un salto inesperado.
                      autoFocus
                    >
                      {t('rw.continue')}
                    </button>
                  </>
                )}
              </div>

              {!revealed && <div className="reel-stage-hint">{t('reel.skipHintClick')}</div>}
            </div>
          </div>
        )}

        {/* El formulario es de la Tienda; Editar desde Cofres o Coleccion lo muestra mientras dura la edicion. */}
        <div
          className="grid"
          style={activeTab === 'shop' || editingReward ? undefined : { gridTemplateColumns: '1fr' }}
        >
          {/* Form Sidebar */}
          <aside hidden={activeTab !== 'shop' && !editingReward}>
            <section className="card">
              <h2
                className="card-title"
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
              >
                {editingReward ? (
                  <IconEdit size={16} color="var(--accent-primary)" />
                ) : (
                  <IconPlus size={16} color="var(--accent-primary)" />
                )}
                {editingReward ? t('rw.editReward') : t('rw.newReward')}
              </h2>
              <div className="form-group">
                <label htmlFor="reward-name">{t('rw.name')}</label>
                <input
                  id="reward-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('rw.namePlaceholder')}
                />
              </div>

              <div className="form-group">
                <label htmlFor="reward-cost">{t('rw.costXp')}</label>
                <input
                  id="reward-cost"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={xpCost}
                  onChange={(e) => setXpCost(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="reward-type">{t('rw.category')}</label>
                <select
                  id="reward-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as 'shop' | 'chest' | 'chest_item')}
                  disabled={!!editingReward}
                >
                  <option value="shop">{t('rw.typeShop')}</option>
                  <option value="chest">{t('rw.typeChest')}</option>
                  <option value="chest_item">{t('rw.typeItem')}</option>
                </select>
              </div>

              {(type === 'chest_item' || editingReward?.type === 'chest_item') && (
                <div className="form-group">
                  <label htmlFor="reward-rarity">{t('rw.rarityLabel')}</label>
                  <select
                    id="reward-rarity"
                    value={rarity}
                    onChange={(e) => setRarity(e.target.value)}
                  >
                    <option value="common">{t('rarityOpt.common')}</option>
                    <option value="rare">{t('rarityOpt.rare')}</option>
                    <option value="epic">{t('rarityOpt.epic')}</option>
                    <option value="legendary">{t('rarityOpt.legendary')}</option>
                  </select>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  marginTop: '0.75rem',
                }}
              >
                <button
                  className="btn"
                  onClick={saveReward}
                  disabled={submitting || !name.trim()}
                  style={{ width: '100%' }}
                >
                  {submitting ? '...' : editingReward ? t('rw.saveChanges') : t('rw.saveReward')}
                </button>
                {editingReward && (
                  <button
                    className="btn btn-secondary"
                    onClick={cancelEdit}
                    style={{ width: '100%' }}
                  >
                    {t('rw.cancelEdit')}
                  </button>
                )}
              </div>
            </section>
          </aside>

          {/* Main Rewards Display — Tabulated Ledger Sheet */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Tabs Header */}
            <div className="tabs-header" role="tablist" style={{ marginBottom: 0 }}>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'shop'}
                className={`tab-btn ${activeTab === 'shop' ? 'active' : ''}`}
                onClick={() => {
                  soundFX.ui('nav');
                  setActiveTab('shop');
                }}
              >
                {t('rw.tabShop', { n: shopRewards.length })}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'chests'}
                className={`tab-btn ${activeTab === 'chests' ? 'active' : ''}`}
                onClick={() => {
                  soundFX.ui('nav');
                  setActiveTab('chests');
                }}
              >
                {t('rw.tabChests', { n: chestRewards.length })}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'catalog'}
                className={`tab-btn ${activeTab === 'catalog' ? 'active' : ''}`}
                onClick={() => {
                  soundFX.ui('nav');
                  setActiveTab('catalog');
                }}
              >
                {t('rw.tabCatalog', { n: catalogItems.length })}
              </button>
            </div>

            {/* Shop Section */}
            {activeTab === 'shop' && (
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
                ) : shopRewards.length === 0 ? (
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
                    {shopRewards.map((r) => {
                      const canAfford = xpBalance >= r.xp_cost;
                      return (
                        <li
                          key={r.id}
                          className="ledger-row"
                          style={{ gridTemplateColumns: '1fr 6rem 11.5rem' }}
                        >
                          <span style={{ fontWeight: 500, fontSize: 'var(--text-md)' }}>
                            {r.name}
                          </span>
                          <span className="ledger-value">{fmtXp(r.xp_cost)} XP</span>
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
                              onClick={() => {
                                soundFX.ui('select');
                                openerRef.current = document.activeElement as HTMLElement | null;
                                setConfirmRedeemReward(r);
                              }}
                              disabled={!canAfford}
                            >
                              {canAfford ? t('rw.redeem') : t('rw.notEnoughXp')}
                            </button>
                            <button
                              className="btn-action"
                              style={{
                                padding: '0.5rem 0.5rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                              }}
                              onClick={() => startEditReward(r)}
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
                              onClick={() => {
                                soundFX.ui('select');
                                setDeletingReward(r);
                              }}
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
            )}

            {/* Chests Section */}
            {activeTab === 'chests' && (
              <div className="chest-tab">
                <div className="chest-toolbar">
                  <label className="chest-toggle chest-toggle-xp">
                    <input
                      type="checkbox"
                      checked={fastOpen}
                      onChange={(e) => setFastOpen(e.target.checked)}
                    />
                    <IconLightning size={13} /> {t('rw.fastOpen')}
                  </label>
                  <button
                    type="button"
                    className="btn-action chest-tool-btn"
                    onClick={() => {
                      soundFX.ui('nav');
                      setShowCollections(true);
                    }}
                  >
                    <IconLedger size={13} aria-hidden="true" /> {t('rw.album')}
                  </button>
                  <button
                    type="button"
                    className="btn-action chest-tool-btn chest-tool-btn-xp"
                    onClick={() => {
                      soundFX.ui('nav');
                      if (chestRewards.length > 0) {
                        setBattleChest(chestRewards[0]);
                      }
                    }}
                  >
                    <IconSwords size={13} aria-hidden="true" /> {t('rw.battle')}
                  </button>
                </div>

                {loading ? (
                  <ul className="chest-grid" aria-label={t('rw.chestsLoading')}>
                    <ChestCardSkeleton count={8} />
                  </ul>
                ) : chestRewards.length === 0 ? (
                  <p className="chest-empty">{t('rw.chestsEmpty')}</p>
                ) : (
                  <>
                    {/* Atajos fijos: un filtro en "Todas" no los oculta, solo la búsqueda escrita los pliega. */}
                    {!chestSearch.trim() &&
                      chestSections.map((s) => (
                        <section
                          key={s.id}
                          className="chest-section"
                          aria-labelledby={`chest-sec-${s.id}`}
                        >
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
                          <ul className="chest-grid">
                            {asChestRewards(s.chests).map(renderChestCard)}
                          </ul>
                        </section>
                      ))}

                    <section
                      ref={allChestsRef}
                      className="chest-section"
                      aria-labelledby="chest-sec-all"
                    >
                      <div className="chest-section-head">
                        <h3 id="chest-sec-all" className="chest-section-title">
                          {t('rw.all')}
                        </h3>
                        <span className="chest-section-count">
                          {t('rw.countOf', {
                            n: filteredChestRewards.length,
                            total: chestRewards.length,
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
            )}

            {/* Catalog Items Section */}
            {activeTab === 'catalog' && (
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
                  ) : catalogItems.length === 0 ? (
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
                      {pagedCatalogItems.map((r) => (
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
                              onClick={() => startEditReward(r)}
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
                              onClick={() => {
                                soundFX.ui('select');
                                setDeletingReward(r);
                              }}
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

                {catalogItems.length > 0 && (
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
                      onClick={() => setCatalogPage((p) => Math.max(0, p - 1))}
                      disabled={catalogPageClamped === 0}
                    >
                      {t('rw.prev')}
                    </button>
                    <span>
                      {t('rw.pageOf', { page: catalogPageClamped + 1, total: catalogTotalPages })}
                    </span>
                    <button
                      className="btn-action"
                      onClick={() => setCatalogPage((p) => Math.min(catalogTotalPages - 1, p + 1))}
                      disabled={catalogPageClamped >= catalogTotalPages - 1}
                    >
                      {t('rw.next')}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      {batchSpin && (
        <MultiChestReel
          chestName={batchSpin.chestName}
          pool={batchSpin.pool}
          winnerIds={batchSpin.result.items.map((it) => it.id)}
          worth={batchSpin.worth}
          spinDurationMs={spinDurationMs}
          onLanded={celebrateBatch}
          onDone={() => finishBatchSpin(false)}
          onSkip={() => finishBatchSpin(true)}
        />
      )}
      <BatchOpeningModal
        isOpen={Boolean(batchResult)}
        chestName={batchResult?.chestName ?? ''}
        items={batchResult?.items ?? []}
        totalXpSpent={batchResult?.totalXpSpent ?? 0}
        onClose={() => setBatchResult(null)}
      />

      <CollectionsModal isOpen={showCollections} onClose={() => setShowCollections(false)} />

      {detailChest && (
        <ChestDetailModal
          chest={detailChest}
          odds={oddsByChest.odds.get(detailChest.id) ?? []}
          openCostUnits={chestOpenCostUnits(detailChest, keyCost)}
          keyUnits={effectiveKeyCostUnits(detailChest, keyCost)}
          xpBalance={xpBalance}
          busy={chestBusy}
          // Todas las acciones cierran el detalle antes: el escenario de apertura y los toasts
          // no son <dialog> y quedarían debajo de él, con la página inerte (un 5x fallido no
          // mostraba nada).
          onRedeem={() => {
            soundFX.ui('select');
            setDetailChestId(null);
            setConfirmRedeemReward(detailChest);
          }}
          onBatch={() => {
            setDetailChestId(null);
            executeBatchRedeem(detailChest, 5);
          }}
          onBattle={() => {
            soundFX.ui('select');
            setDetailChestId(null);
            setBattleChest(detailChest);
          }}
          onEdit={() => {
            setDetailChestId(null);
            startEditReward(detailChest);
          }}
          onDelete={() => {
            soundFX.ui('select');
            setDetailChestId(null);
            setDeletingReward(detailChest);
          }}
          onClose={() => setDetailChestId(null)}
        />
      )}

      {battleChest && (
        <CaseBattleModal
          chest={battleChest}
          pool={getPoolForChest(battleChest.id)}
          keyCost={effectiveKeyCostUnits(battleChest, keyCost)}
          userBalance={xpBalance}
          onClose={() => setBattleChest(null)}
          onBattleComplete={() => loadRewards()}
        />
      )}

      <MobileNav activeTab="rewards" />
    </div>
  );
}

// Un cofre sin objetos vinculados no puede animar nada, pero el XP ya se gasto. Se revela
// igual, sin carrete, en vez de dejar que buildReel tire una excepcion sin capturar.
function PoolMissingNotice({ onMount }: { onMount: () => void }) {
  const { t } = useI18n();
  const firedRef = React.useRef(false);
  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    onMount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <p style={{ color: 'var(--text-muted)' }}>{t('detail.noSkins')}</p>;
}
