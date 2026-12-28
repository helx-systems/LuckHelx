'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppState } from '@/components/AppStateProvider';
import BatchOpeningModal from '@/components/BatchOpeningModal';
import CaseBattleModal from '@/components/CaseBattleModal';
import ChestDetailModal from '@/components/ChestDetailModal';
import CollectionsModal from '@/components/CollectionsModal';
import Confetti from '@/components/Confetti';
import ConfirmModal from '@/components/ConfirmModal';
import { useI18n } from '@/components/I18nProvider';
import MultiChestReel from '@/components/MultiChestReel';
import CatalogTab from '@/components/rewards/CatalogTab';
import ChestsTab from '@/components/rewards/ChestsTab';
import OpeningStage from '@/components/rewards/OpeningStage';
import RewardForm from '@/components/rewards/RewardForm';
import ShopTab from '@/components/rewards/ShopTab';
import type { ChestReward, Opening, Reward } from '@/components/rewards/types';
import Toast, { useToast } from '@/components/Toast';
import type { BatchWonItem } from '@/lib/batch-open';
import { CATALOG_PAGE_SIZE, type ChestOpens, chestOpenCostUnits } from '@/lib/chest-grid';
import { highestRarity, type ReelChestItem } from '@/lib/chest-reel';
import { effectiveKeyCostUnits } from '@/lib/settings-store';
import { soundFX } from '@/lib/sound';
import { shouldElementBeInert } from '@/lib/stage-inert';

export default function RewardsPage() {
  const { t, fmtXp } = useI18n();
  const [rewards, setRewards] = useState<Reward[]>([]);
  const { state, refresh, dataVersion } = useAppState();
  const xpBalance = state?.xpBalance ?? 0;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Sube al empezar o cancelar una edicion: remonta el formulario con sus valores iniciales.
  const [formKey, setFormKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [editingReward, setEditingReward] = useState<Reward | null>(null);
  const [deletingReward, setDeletingReward] = useState<Reward | null>(null);

  // Una sola apertura en curso, con todo lo que el escenario necesita. Antes esto vivía
  // en tres estados sueltos (`chestWinner`, `revealedItem`, `openingChestId`) que se
  // apagaban en momentos distintos, y el premio terminaba renderizado fuera del overlay.
  const [opening, setOpening] = useState<Opening | null>(null);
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
  const openerRef = React.useRef<HTMLElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const [chestOpens, setChestOpens] = useState<ChestOpens[]>([]);
  // Por id y no el objeto: tras un canje loadRewards trae filas nuevas y el detalle sigue
  // mostrando la caja actualizada (o se cierra si se borró).
  const [detailChestId, setDetailChestId] = useState<string | null>(null);
  const [showCollections, setShowCollections] = useState(false);
  const [catalogPage, setCatalogPage] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState(0);
  // Se pide recien al abrir la pestaña. Guarda su pagina para no mostrar filas de otra.
  const [catalog, setCatalog] = useState<{ page: number; items: Reward[] } | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [battle, setBattle] = useState<{ chest: Reward; pool: ReelChestItem[] } | null>(null);
  const [battleLoading, setBattleLoading] = useState(false);
  const [keyCost, setKeyCost] = useState<number>(0);

  const { toasts, showToast, dismissToast } = useToast();

  // Solo la carga mas reciente escribe.
  const loadReqRef = React.useRef(0);
  const loadRewards = useCallback(async () => {
    const req = ++loadReqRef.current;
    setError('');
    refresh();
    try {
      const res = await fetch('/api/rewards');
      if (!res.ok) throw new Error('rewards request failed');
      const data = await res.json();
      if (req !== loadReqRef.current) return;
      setKeyCost(data.keyCostXpUnits);
      setRewards(data.rewards ?? []);
      setCatalogTotal(data.catalogTotal ?? 0);
      setCatalogVersion((v) => v + 1);
      setChestOpens(data.chestOpens ?? []);
    } catch {
      if (req === loadReqRef.current) setError(t('rw.loadFail'));
    } finally {
      setLoading(false);
    }
  }, [t, refresh]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `dataVersion` repite la carga cuando Ajustes o el Pomodoro cambian los datos.
  useEffect(() => {
    loadRewards();
  }, [loadRewards, dataVersion]);

  const catalogTotalPages = Math.max(1, Math.ceil(catalogTotal / CATALOG_PAGE_SIZE));
  const catalogPageClamped = Math.min(catalogPage, catalogTotalPages - 1);
  const catalogItems = catalog?.page === catalogPageClamped ? catalog.items : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `catalogVersion` repite el pedido tras editar o borrar una skin.
  useEffect(() => {
    if (activeTab !== 'catalog') return;
    const ctrl = new AbortController();
    setCatalogError('');
    fetch(`/api/rewards/items?page=${catalogPageClamped}`, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('catalog request failed');
        const data = await res.json();
        if (ctrl.signal.aborted) return;
        setCatalog({ page: catalogPageClamped, items: data.items });
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        // Sin esto quedaba en pantalla la pagina anterior, con la skin recien borrada.
        setCatalog(null);
        setCatalogError(t('rw.loadFail'));
      });
    return () => ctrl.abort();
  }, [activeTab, catalogPageClamped, catalogVersion, t]);

  async function openBattle(chest: Reward) {
    if (chestBusy) return;
    setBattleLoading(true);
    try {
      const res = await fetch(`/api/rewards/${encodeURIComponent(chest.id)}/pool`);
      if (!res.ok) throw new Error('pool request failed');
      const { pool } = await res.json();
      // Pudo abrirse el detalle de otra caja mientras cargaba: no se apilan dos dialogos.
      setDetailChestId(null);
      setBattle({ chest, pool });
    } catch {
      showToast(t('rw.loadFail'), 'error');
    } finally {
      setBattleLoading(false);
    }
  }

  // Duracion del giro, configurable desde Ajustes. Si la peticion falla, ChestReel se queda
  // con su default en vez de dejar el carrete sin girar.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `dataVersion` avisa que Ajustes guardo.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.openingSound) setSpinDurationMs(data.openingSound.spinDurationMs);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dataVersion]);

  // Escape hace lo mismo que el click en el fondo: si todavia gira, saltea; si ya revelo,
  // cierra. El premio no depende de esto, se decidio en el servidor antes de animar nada.
  useEffect(() => {
    if (!opening) return;
    const onKey = (e: KeyboardEvent) => {
      // Un dialogo por encima (fin de un Pomodoro) se queda con su Escape.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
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
    // Del escenario hasta el shell: en cada nivel, todo menos el camino hacia el escenario.
    const path: HTMLElement[] = [stage];
    while (path[0].parentElement && !path[0].classList.contains('app-shell')) {
      path.unshift(path[0].parentElement);
    }

    const inertElements = new Set<HTMLElement>();

    const applyInert = () => {
      for (const [i, parent] of path.slice(0, -1).entries()) {
        for (const el of Array.from(parent.children)) {
          if (el instanceof HTMLElement && shouldElementBeInert(el, path[i + 1])) {
            if (!el.hasAttribute('inert')) {
              el.toggleAttribute('inert', true);
              inertElements.add(el);
            }
          }
        }
      }
    };

    applyInert();
    stage.focus();

    const observer = new MutationObserver(() => {
      applyInert();
    });
    for (const parent of path.slice(0, -1)) observer.observe(parent, { childList: true });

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
    if (submitting) return;
    soundFX.ui('select');
    editTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditingReward(r);
    setFormKey((k) => k + 1);
  }

  function cancelEdit() {
    soundFX.ui('select');
    setEditingReward(null);
    setFormKey((k) => k + 1);
    const trigger = editTriggerRef.current;
    editTriggerRef.current = null;
    // Tras el render que oculta el formulario. Si el disparador ya no está (el detalle de la
    // caja se cerró), va a la pestaña activa.
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus();
      else document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    });
  }

  function askDelete(r: Reward) {
    soundFX.ui('select');
    setDeletingReward(r);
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
          pool: data.pool ?? [],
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
      const pool: ReelChestItem[] = data.pool ?? [];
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

  const shopRewards = rewards.filter((r) => r.type === 'shop');
  const chestRewards = useMemo(
    () => rewards.filter((r): r is ChestReward => r.type === 'chest'),
    [rewards]
  );

  const chestById = useMemo(() => new Map(chestRewards.map((c) => [c.id, c])), [chestRewards]);
  const detailChest = detailChestId ? chestById.get(detailChestId) : undefined;
  const chestBusy = !!opening || !!redeemingId || !!batchOpeningId || battleLoading;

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
        {(error || (activeTab === 'catalog' && catalogError)) && (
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
            {error || catalogError}
          </div>
        )}

        <div style={{ marginBottom: '1.25rem' }}>
          <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.25rem' }}>
            {t('nav.rewards')}
          </h1>
          <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 'var(--text-md)' }}>
            {t('rw.intro')}
          </p>
        </div>

        {opening && (
          <OpeningStage
            stageRef={stageRef}
            opening={opening}
            revealed={revealed}
            skip={skipSpin}
            spinDurationMs={spinDurationMs}
            onSkip={() => setSkipSpin(true)}
            onDone={finishOpening}
            onClose={closeOpening}
          />
        )}

        {/* El formulario es de la Tienda; Editar desde Cofres o Coleccion lo muestra mientras dura la edicion. */}
        <div
          className="grid"
          style={activeTab === 'shop' || editingReward ? undefined : { gridTemplateColumns: '1fr' }}
        >
          {/* Form Sidebar */}
          <aside hidden={activeTab !== 'shop' && !editingReward}>
            <RewardForm
              key={formKey}
              editing={editingReward}
              submitting={submitting}
              setSubmitting={setSubmitting}
              showToast={showToast}
              onSaved={loadRewards}
              onCancelEdit={cancelEdit}
            />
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
                {t('rw.tabCatalog', { n: catalogTotal })}
              </button>
            </div>

            {activeTab === 'shop' && (
              <ShopTab
                loading={loading}
                rewards={shopRewards}
                xpBalance={xpBalance}
                onRedeem={(r) => {
                  soundFX.ui('select');
                  openerRef.current = document.activeElement as HTMLElement | null;
                  setConfirmRedeemReward(r);
                }}
                onEdit={startEditReward}
                onDelete={askDelete}
              />
            )}

            {/* Montada siempre: sus filtros sobreviven al cambio de pestaña. */}
            <ChestsTab
              active={activeTab === 'chests'}
              loading={loading}
              chests={chestRewards}
              opens={chestOpens}
              keyCost={keyCost}
              xpBalance={xpBalance}
              fastOpen={fastOpen}
              onFastOpen={setFastOpen}
              onAlbum={() => {
                soundFX.ui('nav');
                setShowCollections(true);
              }}
              onBattle={() => {
                soundFX.ui('nav');
                if (chestRewards.length > 0) openBattle(chestRewards[0]);
              }}
              onDetail={(r) => {
                soundFX.ui('nav');
                openerRef.current = document.activeElement as HTMLElement | null;
                setDetailChestId(r.id);
              }}
            />

            {activeTab === 'catalog' && (
              <CatalogTab
                loading={loading || (catalogTotal > 0 && !catalogItems && !catalogError)}
                items={catalogItems ?? []}
                total={catalogTotal}
                page={catalogPageClamped}
                totalPages={catalogTotalPages}
                onPage={setCatalogPage}
                onEdit={startEditReward}
                onDelete={askDelete}
              />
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
          odds={detailChest.odds ?? []}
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
            openBattle(detailChest);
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

      {battle && (
        <CaseBattleModal
          chest={battle.chest}
          pool={battle.pool}
          keyCost={effectiveKeyCostUnits(battle.chest, keyCost)}
          userBalance={xpBalance}
          onClose={() => setBattle(null)}
          onBattleComplete={() => loadRewards()}
        />
      )}
    </div>
  );
}
