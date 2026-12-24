'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Confetti from '@/components/Confetti';
import Header from '@/components/Header';
import { useI18n } from '@/components/I18nProvider';
import {
  IconCheck,
  IconChest,
  IconDashboard,
  IconGift,
  IconLedger,
  IconLightning,
  IconShield,
  IconUpgrade,
} from '@/components/Icons';
import MobileNav from '@/components/MobileNav';
import Modal from '@/components/Modal';
import SkinGradeBadge from '@/components/SkinGradeBadge';
import Toast, { useToast } from '@/components/Toast';
import UpgradeWheel from '@/components/upgrade/UpgradeWheel';
import { getCs2Grade } from '@/lib/cs2-grade';
import type { MessageKey } from '@/lib/i18n';
import { soundFX } from '@/lib/sound';
import type { RevealedSeed, UpgradeResult, UpgradeRow } from '@/lib/upgrade';
import {
  calculateUpgradeOdds,
  formatMultiplier,
  formatPercent,
  type SectorMode,
  UPGRADE_DEFAULT_EDGE,
  UPGRADE_MAX_LIST_MULT,
  UPGRADE_MAX_PROBABILITY,
  UPGRADE_MIN_MULT,
  UPGRADE_MIN_PROBABILITY,
  UPGRADE_MULTIPLIERS,
  type UpgradeCalculation,
  type UpgradeOutcome,
  type UpgradeTargetCatalogItem,
  valueCentsOf,
} from '@/lib/upgrade-math';
import { summarizeUpgradeEntry } from '@/lib/upgrade-wheel';

interface InventoryItem {
  id: string;
  name: string;
  rarity: string | null;
  image: string | null;
  count: number;
  priceUsd: number | null;
  priceIsFallback: boolean;
}

interface TargetList {
  items: UpgradeTargetCatalogItem[];
  total: number;
  maxValueCents: number;
  byMultiplier: Record<string, UpgradeTargetCatalogItem | null>;
}

interface Pick {
  item: UpgradeTargetCatalogItem | null;
  /** Multiplicador con el que se eligio; null si se eligio a mano o al azar. */
  mult: number | null;
}

const MULTIPLIERS = UPGRADE_MULTIPLIERS;
const MOBILE_COLLAPSED = 8;
const DEFAULT_MULT = 2;
const SEARCH_DEBOUNCE_MS = 250;
const NOTICE_UNAVAILABLE_KEY: MessageKey = 'upg.noticeUnavailable';
const LOADING_REASON_KEY: MessageKey = 'upg.loadingTargets';
/** "~" visible; el lector de pantalla lo anuncia como "aprox." */
const Approx = () => {
  const { t } = useI18n();
  return (
    <>
      <span aria-hidden="true">~</span>
      <span className="sr-only">{t('upg.approx')} </span>
    </>
  );
};

const EMPTY_TARGETS: TargetList = { items: [], total: 0, maxValueCents: 0, byMultiplier: {} };

// Misma regla que executeUpgrade: precio de la API de inventario (real o por rareza) con piso de 1.
const inventoryValueCents = (item: InventoryItem) =>
  valueCentsOf(item.priceUsd, item.name, item.rarity);

const inRange = (valueCents: number, entryCents: number) =>
  valueCents > entryCents * UPGRADE_MIN_MULT && valueCents <= entryCents * UPGRADE_MAX_LIST_MULT;

const WIN_BEAT_MS = 1100;

export default function UpgradePage() {
  const { t, lang, fmtXp } = useI18n();
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [xpBalance, setXpBalance] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  // Selecciones
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [xpInputCents, setXpInputCents] = useState<number>(0);
  const [sectorMode, setSectorMode] = useState<SectorMode>('under');

  // Objetivos: lista del servidor para la entrada y la busqueda actuales
  const [targets, setTargets] = useState<TargetList>(EMPTY_TARGETS);
  const [loadedKey, setLoadedKey] = useState<string>('0|');
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick>({ item: null, mult: DEFAULT_MULT });
  const pickRef = useRef(pick);
  const targetGridRef = useRef<HTMLDivElement | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [invExpanded, setInvExpanded] = useState(false);
  const [targetsExpanded, setTargetsExpanded] = useState(false);

  // Estado de la tirada
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [targetRollAngle, setTargetRollAngle] = useState<number | null>(null);
  const [lastOutcome, setLastOutcome] = useState<UpgradeOutcome | null>(null);
  const [lastResult, setLastResult] = useState<UpgradeResult | null>(null);
  const [showConfetti, setShowConfetti] = useState<boolean>(false);
  const [showVictoryModal, setShowVictoryModal] = useState<boolean>(false);
  const [winFlash, setWinFlash] = useState(false);
  // Fracaso congelado: calculo y entrada tal como se jugaron. Mientras exista, no se recarga
  // nada ni se permite otra tirada; "Volver a empezar" lo cierra.
  const [failure, setFailure] = useState<{
    summary: string;
    totalInCents: number;
    calculation: UpgradeCalculation;
  } | null>(null);
  const restartRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (failure) restartRef.current?.focus();
  }, [failure]);
  const entrySummaryRef = useRef('');
  const targetApproxRef = useRef(false);
  const dialRef = useRef<HTMLDivElement | null>(null);
  // Tras una tirada el inventario en pantalla todavía lista lo que se gastó: la selección queda
  // trabada hasta que llegue el inventario nuevo, y si la recarga falla se ofrece reintentar.
  const [invStale, setInvStale] = useState<false | 'loading' | 'failed'>(false);
  const locked = isSpinning || winFlash || failure !== null || invStale !== false;

  // Historial y Provably Fair
  const [history, setHistory] = useState<UpgradeRow[]>([]);
  const [activeSeed, setActiveSeed] = useState<{
    serverSeedHash: string;
    clientSeed: string;
    currentNonce: number;
  } | null>(null);
  const [lastRevealed, setLastRevealed] = useState<RevealedSeed | null>(null);
  const [rotatingSeed, setRotatingSeed] = useState(false);
  const [showFairModal, setShowFairModal] = useState<boolean>(false);
  const pendingOpIdRef = useRef<string | null>(null);

  const { toasts, showToast, dismissToast } = useToast();

  // En <= 640 px las listas arrancan con 8 tarjetas para no obligar a recorrer 50 antes de llegar al otro panel.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const choose = useCallback((next: Pick) => {
    pickRef.current = next;
    setPick(next);
  }, []);

  // Solo la carga mas reciente escribe: un refresco demorado no pisa saldo, historial ni semilla.
  const loadReqRef = useRef(0);

  // keepInventory: tras un fracaso la entrada queda congelada, pero el saldo y el historial no
  const loadData = useCallback(
    async (keepInventory = false) => {
      const req = ++loadReqRef.current;
      const current = () => req === loadReqRef.current;
      try {
        const [invRes, stateRes, upgRes] = await Promise.all([
          keepInventory ? null : fetch('/api/inventory'),
          fetch('/api/state'),
          fetch('/api/upgrade'),
        ]);
        if (!current()) return;

        if (invRes?.ok) {
          const invData = await invRes.json();
          if (!current()) return;
          setInventoryItems(invData.items ?? []);
          setInvStale(false);
        } else if (invRes) {
          setInvStale((s) => (s ? 'failed' : s));
          showToast(t('upg.loadFail'), 'error');
        }

        if (stateRes.ok) {
          const sData = await stateRes.json();
          if (current()) setXpBalance(sData.xpBalance ?? 0);
        }

        if (upgRes.ok) {
          const uData = await upgRes.json();
          if (current()) {
            setHistory(uData.history ?? []);
            setActiveSeed(uData.activeSeed ?? null);
            setLastRevealed(uData.lastRevealedSeed ?? null);
          }
        }
      } catch {
        if (!current()) return;
        if (!keepInventory) setInvStale((s) => (s ? 'failed' : s));
        showToast(t('upg.loadFail'), 'error');
      } finally {
        if (current()) setLoading(false);
      }
    },
    [showToast, t]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Valor de la entrada: misma funcion de valoracion que el servidor
  const inputValueCents = useMemo(() => {
    let total = xpInputCents;
    for (const item of inventoryItems) {
      total += inventoryValueCents(item) * (selectedQty[item.id] ?? 0);
    }
    return total;
  }, [selectedQty, inventoryItems, xpInputCents]);

  // "~" solo si algun item sumado va con precio de respaldo (mismo criterio que el inventario)
  const inputHasFallback = inventoryItems.some(
    (i) => i.priceIsFallback && (selectedQty[i.id] ?? 0) > 0
  );

  const selection = useMemo(() => {
    let count = 0;
    let cents = 0;
    let approx = false;
    for (const item of inventoryItems) {
      count += item.count;
      cents += inventoryValueCents(item) * item.count;
      if (item.priceIsFallback) approx = true;
    }
    return { count, cents, approx };
  }, [inventoryItems]);

  const searchText = query.trim();
  const targetsKey = `${inputValueCents}|${searchText}`;
  const targetsFresh = loadedKey === targetsKey;

  // Pide los objetivos al servidor cuando cambia la entrada o la busqueda. El debounce evita un
  // fetch por pulsacion y `cancelled` descarta respuestas que llegan fuera de orden.
  useEffect(() => {
    void retryTick;
    const key = `${inputValueCents}|${searchText}`;
    const cur = pickRef.current;

    if (inputValueCents <= 0) {
      if (cur.item) setNotice(t('upg.noticeNoEntry'));
      choose({ item: null, mult: DEFAULT_MULT });
      setTargets(EMPTY_TARGETS);
      setTargetsError(null);
      setLoadedKey(key);
      return;
    }

    // Decision 9: un objetivo elegido a mano que queda fuera de rango se deselecciona y se avisa.
    if (cur.mult === null && cur.item && !inRange(cur.item.valueCents, inputValueCents)) {
      choose({ item: null, mult: null });
      setNotice(t('upg.noticeOutOfRange'));
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ entryCents: String(inputValueCents) });
        if (searchText) params.set('q', searchText);
        const res = await fetch(`/api/upgrade?${params}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) throw new Error(data?.error ?? t('upg.serverStatus', { status: res.status }));
        const list = data?.targets as TargetList | undefined;
        if (!list || !Array.isArray(list.items)) throw new Error(t('upg.badTargets'));
        setTargets(list);
        setTargetsError(null);
        setLoadedKey(key);
        // Decision 9: si se eligio por multiplicador, se recalcula con el multiplicador vigente.
        const now = pickRef.current;
        if (now.mult !== null) {
          const near = list.byMultiplier?.[String(now.mult)] ?? null;
          // Mismo id: no se reemplaza el objeto, para no reiniciar la rueda ni recalcular.
          if (near?.id !== now.item?.id) choose({ item: near, mult: now.mult });
          if (near) setNotice(null);
          else if (now.item) setNotice(t(NOTICE_UNAVAILABLE_KEY));
        }
      } catch (error) {
        if (cancelled) return;
        setTargets(EMPTY_TARGETS);
        setTargetsError((error as Error).message || t('upg.targetsFail'));
        setLoadedKey(key);
        if (pickRef.current.mult !== null) choose({ item: null, mult: pickRef.current.mult });
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [inputValueCents, searchText, retryTick, choose, t]);

  // Lleva la grilla de objetivos hasta el elegido sin mover la pagina
  const pickedId = pick.item?.id ?? null;
  useEffect(() => {
    const grid = targetGridRef.current;
    if (!grid || !pickedId) return;
    const card = grid.querySelector<HTMLElement>(`[data-target-id="${pickedId}"]`);
    if (!card) return;
    grid.scrollTo({ top: card.offsetTop - grid.clientHeight / 2 + card.clientHeight / 2 });
  }, [pickedId, targets]);

  const targetItem = pick.item;

  const collapseInv = isMobile && !invExpanded && inventoryItems.length > MOBILE_COLLAPSED;
  const shownInventory = collapseInv ? inventoryItems.slice(0, MOBILE_COLLAPSED) : inventoryItems;
  const collapseTargets = isMobile && !targetsExpanded && targets.items.length > MOBILE_COLLAPSED;
  const baseTargets = collapseTargets ? targets.items.slice(0, MOBILE_COLLAPSED) : targets.items;
  // El objetivo elegido se ve siempre, primero, aunque no este en la muestra o en las 8 primeras.
  const shownTargets =
    targetItem && !baseTargets.some((t) => t.id === targetItem.id)
      ? [targetItem, ...baseTargets]
      : baseTargets;

  // Probabilidad real: la misma funcion y los mismos valores que usa el servidor al girar
  const calculation = useMemo<UpgradeCalculation | null>(() => {
    if (inputValueCents <= 0 || !targetItem || targetItem.valueCents <= inputValueCents) {
      return null;
    }
    return calculateUpgradeOdds(
      inputValueCents,
      targetItem.valueCents,
      UPGRADE_DEFAULT_EDGE,
      sectorMode
    );
  }, [inputValueCents, targetItem, sectorMode]);

  const multOptions = useMemo(
    () =>
      MULTIPLIERS.map((m) => {
        const goal = inputValueCents * m;
        let reason: 'entry' | 'max' | 'empty' | 'loading' | null = null;
        let near: UpgradeTargetCatalogItem | null = null;
        if (inputValueCents <= 0) reason = 'entry';
        else if (goal > targets.maxValueCents && targetsFresh) reason = 'max';
        else if (!targetsFresh) reason = 'loading';
        else {
          near = targets.byMultiplier[String(m)] ?? null;
          if (!near) reason = 'empty';
        }
        return { m, reason, near };
      }),
    [inputValueCents, targets, targetsFresh]
  );

  const multNotes = useMemo(() => {
    const notes: string[] = [];
    const byMax = multOptions
      .filter((o) => o.reason === 'max')
      .map((o) => `x${formatMultiplier(o.m, lang)}`);
    if (byMax.length > 0) {
      notes.push(
        t('upg.multUnavailable', {
          list: byMax.join(', '),
          xp: fmtXp(targets.maxValueCents),
        })
      );
    }
    if (multOptions.some((o) => o.reason === 'empty')) {
      notes.push(t('upg.noSkinsInRange'));
    }
    if (searchText && targetsFresh && targets.total === 0 && inputValueCents > 0) {
      notes.push(t('upg.noResultsRange', { q: searchText }));
    }
    if (inputValueCents <= 0) notes.push(t('upg.multsNeedEntry'));
    return notes;
  }, [
    multOptions,
    targets.maxValueCents,
    targets.total,
    targetsFresh,
    searchText,
    inputValueCents,
    lang,
    t,
    fmtXp,
  ]);

  const spinBlock = isSpinning
    ? null
    : failure
      ? t('upg.blockRestart')
      : inputValueCents <= 0
        ? t('upg.blockPickEntry')
        : !targetsFresh
          ? t(LOADING_REASON_KEY)
          : targetsError
            ? t('upg.blockTargetsFail')
            : !targetItem
              ? t('upg.blockPickTarget')
              : !calculation
                ? t('upg.blockTargetValue')
                : null;

  const toggleInputItem = (item: InventoryItem) => {
    if (locked) return;
    soundFX.ui('select');
    // Cada toque suma una copia; al llegar a todas, la siguiente las quita.
    setSelectedQty((prev) => {
      const qty = prev[item.id] ?? 0;
      return { ...prev, [item.id]: qty >= item.count ? 0 : qty + 1 };
    });
  };

  const selectAll = () => {
    if (locked) return;
    soundFX.ui('select');
    setSelectedQty(Object.fromEntries(inventoryItems.map((i) => [i.id, i.count])));
  };

  const selectNone = () => {
    if (locked) return;
    soundFX.ui('select');
    setSelectedQty({});
  };

  const pickTarget = (item: UpgradeTargetCatalogItem) => {
    if (locked) return;
    soundFX.ui('select');
    setNotice(null);
    choose({ item, mult: null });
  };

  const pickMultiplier = (m: number, near: UpgradeTargetCatalogItem | null) => {
    if (locked || !near) return;
    soundFX.ui('select');
    setNotice(null);
    choose({ item: near, mult: m });
  };

  const pickRandom = () => {
    if (locked || targets.items.length === 0) return;
    soundFX.ui('select');
    setNotice(null);
    // El azar solo decide que objetivo mostrar; la tirada la resuelve el servidor.
    choose({ item: targets.items[Math.floor(Math.random() * targets.items.length)], mult: null });
  };

  // Revelar la semilla activa la cierra: la siguiente tirada ya firma con otra, cuyo hash
  // es el que queda a la vista.
  const rotateSeed = async () => {
    setRotatingSeed(true);
    try {
      const res = await fetch('/api/upgrade/seed', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || t('upg.seedFail'));
      setLastRevealed(data.revealed);
      setActiveSeed({
        serverSeedHash: data.nextSeedHash,
        clientSeed: data.revealed.clientSeed,
        currentNonce: 0,
      });
    } catch (error) {
      showToast((error as Error).message, 'error');
    } finally {
      setRotatingSeed(false);
    }
  };

  const handleExecuteUpgrade = async () => {
    if (locked) return;
    if (spinBlock || !targetItem) {
      showToast(spinBlock ?? t('upg.pickTargetToast'), 'error');
      return;
    }

    soundFX.ui('confirm');
    // Resumen de la entrada antes de que onSpinEnd la vacie: lo necesita el panel de fracaso
    targetApproxRef.current = targetItem.priceIsFallback;
    entrySummaryRef.current = summarizeUpgradeEntry(
      inventoryItems.map((i) => ({ name: i.name, qty: selectedQty[i.id] ?? 0 })),
      xpInputCents,
      lang
    );
    dialRef.current?.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    setIsSpinning(true);
    setLastOutcome(null);
    setTargetRollAngle(null);

    try {
      if (!pendingOpIdRef.current) {
        pendingOpIdRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `upg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      }
      const operationId = pendingOpIdRef.current;

      const res = await fetch('/api/upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operationId,
          // Un id por copia seleccionada
          inputItemIds: inventoryItems.flatMap((i) =>
            Array.from({ length: selectedQty[i.id] ?? 0 }, () => i.id)
          ),
          xpSpentCents: xpInputCents > 0 ? xpInputCents : undefined,
          targetItemId: targetItem.id,
          sectorMode,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        setIsSpinning(false);
        showToast(data.error || t('upg.runFail'), 'error');
        return;
      }

      // Operacion exitosa: liberar id pendiente para el proximo intento
      pendingOpIdRef.current = null;
      setLastResult(data as UpgradeResult);
      setLastOutcome(data.outcome);
      setTargetRollAngle(data.provablyFair.rollAngle);
    } catch {
      setIsSpinning(false);
      showToast(t('upg.connFail'), 'error');
    }
  };

  // Entrada gastada: sin objetivo ni aviso, y datos frescos
  const resetAfterSpin = () => {
    choose({ item: null, mult: DEFAULT_MULT });
    setNotice(null);
    setSelectedQty({});
    setXpInputCents(0);
    setInvStale('loading');
    loadData();
  };

  const onSpinEnd = () => {
    setIsSpinning(false);
    if (lastOutcome === 'won') {
      // Un instante para ver estallar la rueda antes de tapar la pantalla con el premio.
      const beat = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : WIN_BEAT_MS;
      setWinFlash(true);
      setTimeout(() => {
        setWinFlash(false);
        setShowConfetti(true);
        setShowVictoryModal(true);
      }, beat);
      setTimeout(() => setShowConfetti(false), beat + 5000);
      resetAfterSpin();
    } else if (lastResult) {
      // Sin loadData ni limpieza: el dial y la entrada quedan como se jugaron
      setFailure({
        summary: entrySummaryRef.current,
        totalInCents: lastResult.totalInCents,
        calculation: lastResult.calculation,
      });
      loadData(true);
    } else {
      resetAfterSpin();
    }
  };

  const restart = () => {
    soundFX.ui('select');
    setFailure(null);
    resetAfterSpin();
  };

  const clampNote = calculation
    ? calculation.rawProbability > UPGRADE_MAX_PROBABILITY
      ? t('upg.clamp95')
      : calculation.rawProbability < UPGRADE_MIN_PROBABILITY
        ? t('upg.clampMin', { pct: lang === 'es' ? '0,01' : '0.01' })
        : null
    : null;

  // Escenario. El resultado solo se refleja cuando la aguja ya freno: `lastOutcome` llega antes.
  const entryPicks = inventoryItems
    .filter((item) => (selectedQty[item.id] ?? 0) > 0)
    .sort((a, b) => inventoryValueCents(b) - inventoryValueCents(a));
  const entryCopies = entryPicks.reduce((sum, item) => sum + selectedQty[item.id], 0);
  const stageTarget = winFlash && lastResult ? lastResult.targetItem : targetItem;
  const stageState = isSpinning
    ? 'spin'
    : failure
      ? 'lost'
      : winFlash
        ? 'won'
        : calculation
          ? 'ready'
          : 'idle';
  const stageLight = stageTarget ? getCs2Grade(stageTarget).hex : 'var(--accent-xp)';
  const entryLight = entryPicks[0] ? getCs2Grade(entryPicks[0]).hex : 'var(--accent-xp)';

  return (
    <div className="fade-in">
      <Toast toasts={toasts} onDismiss={dismissToast} />
      <Confetti active={showConfetti} />

      <main className="container">
        <Header xpBalance={xpBalance}>
          <a href="/" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconDashboard size={16} /> Dashboard
          </a>
          <a href="/rewards" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconGift size={16} /> {t('nav.rewards')}
          </a>
          <a href="/inventory" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconChest size={16} /> {t('nav.inventory')}
          </a>
          <button className="nav-link nav-page active" aria-label={t('nav.upgrade')}>
            <IconUpgrade size={16} /> Upgrade
          </button>
          <a href="/ledger" className="nav-link nav-page" onClick={() => soundFX.ui('nav')}>
            <IconLedger size={16} /> {t('nav.ledgerLong')}
          </a>
        </Header>

        {/* Encabezado */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          <div>
            <h1 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.25rem' }}>
              {t('upg.title')}
            </h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 'var(--text-md)' }}>
              {t('upg.intro')}
            </p>
          </div>
          <div>
            <button
              className="btn-action upg-tap"
              onClick={() => {
                soundFX.ui('nav');
                setShowFairModal(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.375rem',
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
              }}
            >
              <IconShield size={14} />
              <span>{t('upg.fair')}</span>
            </button>
          </div>
        </div>

        {/* Escenario: lo que arriesgas, la rueda y lo que persigues */}
        <div
          className={`upg-stage stage-dark is-${stageState}`}
          style={{ '--light': stageLight, '--light-entry': entryLight } as React.CSSProperties}
        >
          <div className="upg-side upg-side-entry">
            <span className="upg-label">{t('upg.yourEntry')}</span>
            <div className="upg-art">
              {entryPicks.length > 0 ? (
                entryPicks
                  .slice(0, 3)
                  .map((item) => item.image && <img key={item.id} src={item.image} alt="" />)
              ) : xpInputCents > 0 ? (
                <IconLightning size={88} color="var(--accent-xp)" />
              ) : (
                inventoryItems[0]?.image && (
                  <img src={inventoryItems[0].image} alt="" className="upg-ghost" />
                )
              )}
            </div>
            <p className="upg-side-name">
              {entryPicks.length > 0
                ? `${entryPicks[0].name}${entryCopies > 1 ? ` +${entryCopies - 1}` : ''}`
                : xpInputCents > 0
                  ? t('upg.addXp')
                  : t('upg.pickEntry')}
            </p>
            <p className="upg-side-value">
              {inputHasFallback && <Approx />}
              {fmtXp(inputValueCents)} XP
              {xpInputCents > 0 && entryPicks.length > 0 && (
                <small>{t('upg.includesBalance', { xp: fmtXp(xpInputCents) })}</small>
              )}
            </p>
          </div>

          <div ref={dialRef} className="upg-center">
            <UpgradeWheel
              state={stageState}
              light={stageLight}
              calculation={
                failure?.calculation ??
                (winFlash && lastResult ? lastResult.calculation : calculation)
              }
              isSpinning={isSpinning}
              targetRollAngle={targetRollAngle}
              outcome={lastOutcome}
              targetRarity={lastResult?.targetItem.rarity ?? null}
              onSpinEnd={onSpinEnd}
            />

            {/* Fracaso: persistente hasta "Volver a empezar". Sin "casi" ni reintento con bonus. */}
            <div role="status">
              {failure && (
                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.75rem 1rem',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-lg)',
                  }}
                >
                  <p style={{ margin: '0 0 0.75rem', fontWeight: 600, fontSize: 'var(--text-md)' }}>
                    {t('upg.lost', { summary: failure.summary })}
                    {inputHasFallback && <Approx />}
                    {fmtXp(failure.totalInCents)} XP)
                  </p>
                  <button
                    ref={restartRef}
                    type="button"
                    className="btn upg-tap"
                    onClick={restart}
                    style={{ width: '100%', fontWeight: 600 }}
                  >
                    {t('upg.restart')}
                  </button>
                </div>
              )}
              {invStale === 'failed' && !failure && (
                <p className="upg-note upg-warn" style={{ marginTop: '1rem' }}>
                  {t('upg.loadFail')}{' '}
                  <button
                    type="button"
                    className="btn-action upg-tap"
                    onClick={() => {
                      setInvStale('loading');
                      loadData();
                    }}
                  >
                    {t('common.retry')}
                  </button>
                </p>
              )}
            </div>

            {/* La probabilidad ya se ve en la rueda: aca solo la anuncia el lector.
                El limite y el motivo del boton si quedan a la vista. */}
            <p className="upg-live" aria-live="polite">
              {calculation && (
                <span className="sr-only">
                  {`${t('upg.srChance', { pct: formatPercent(calculation.winPercentage, lang) })}${clampNote ? `, ${clampNote}` : ''}.`}
                </span>
              )}
              {clampNote && <span aria-hidden="true">{t('upg.srClamp', { note: clampNote })}</span>}
              {spinBlock && spinBlock !== t(LOADING_REASON_KEY) ? ` ${spinBlock}` : ''}
            </p>

            {!failure && (
              <button
                className="btn"
                disabled={locked || spinBlock !== null}
                onClick={handleExecuteUpgrade}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  fontSize: 'var(--text-md)',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                }}
              >
                <IconUpgrade size={20} />
                <span>{isSpinning ? t('upg.spinning') : t('upg.go')}</span>
              </button>
            )}
          </div>

          <div className="upg-side upg-side-target">
            <span className="upg-label">{t('upg.targetSkin')}</span>
            <div className="upg-art">
              {stageTarget?.image ? (
                <img src={stageTarget.image} alt="" />
              ) : (
                inventoryItems[1]?.image && (
                  <img src={inventoryItems[1].image} alt="" className="upg-ghost" />
                )
              )}
            </div>
            <p className="upg-side-name">{stageTarget?.name ?? t('upg.pickTargetTitle')}</p>
            <p className="upg-side-value">
              {stageTarget ? (
                <>
                  {targetItem?.priceIsFallback && <Approx />}
                  {fmtXp(stageTarget.valueCents)} XP
                  {targetItem && !targetItem.priceIsFallback && (
                    <span className="upg-chip">{t('upg.market')}</span>
                  )}
                </>
              ) : (
                '—'
              )}
            </p>
          </div>

          <div className="upg-stage-foot">
            {/* Selector de Dirección (Simple y sin tecnicismos) */}
            <div
              style={{
                display: 'inline-flex',
                gap: '0.375rem',
                marginTop: '0.5rem',
                background: 'var(--bg)',
                padding: '0.25rem',
                borderRadius: 'var(--radius-lg)',
                border: '1px solid var(--border)',
              }}
            >
              <button
                className={`btn-action upg-tap ${sectorMode === 'under' ? 'active' : ''}`}
                disabled={locked}
                aria-pressed={sectorMode === 'under'}
                onClick={() => {
                  soundFX.ui('toggle');
                  setSectorMode('under');
                }}
                style={{
                  fontSize: 'var(--text-xs)',
                  padding: '0.375rem 0.75rem',
                  fontWeight: 600,
                  background: sectorMode === 'under' ? 'var(--accent-primary)' : 'transparent',
                  color: sectorMode === 'under' ? 'var(--on-accent)' : 'var(--text-muted)',
                }}
              >
                {t('upg.under')}
              </button>
              <button
                className={`btn-action upg-tap ${sectorMode === 'over' ? 'active' : ''}`}
                disabled={locked}
                aria-pressed={sectorMode === 'over'}
                onClick={() => {
                  soundFX.ui('toggle');
                  setSectorMode('over');
                }}
                style={{
                  fontSize: 'var(--text-xs)',
                  padding: '0.375rem 0.75rem',
                  fontWeight: 600,
                  background: sectorMode === 'over' ? 'var(--accent-primary)' : 'transparent',
                  color: sectorMode === 'over' ? 'var(--on-accent)' : 'var(--text-muted)',
                }}
              >
                {t('upg.over')}
              </button>
            </div>
            <p className="upg-note">{t('upg.estimateNote')}</p>
          </div>
        </div>

        {/* Sección de Selección: Inventario vs Objetivos */}
        <div className="upg-columns">
          {/* Tu Inventario */}
          <div style={{ minWidth: 0 }}>
            <h2 className="upg-h2">
              <IconChest size={17} /> {t('upg.yourInventory')}
            </h2>

            {/* Aporte de XP directo o complementario */}
            <div className="upg-xp-box">
              <div className="upg-xp-header">
                <span className="upg-xp-title">
                  <IconLightning size={16} color="var(--accent-xp)" /> {t('upg.addXp')}
                </span>
                <span className="upg-xp-bal">
                  {t('upg.balance')} <strong>{fmtXp(xpBalance)}</strong>
                </span>
              </div>
              <div className="upg-xp-body">
                <div className="upg-xp-input-wrapper">
                  <input
                    type="number"
                    min={0}
                    max={Number((xpBalance / 100).toFixed(2))}
                    step={0.5}
                    value={xpInputCents > 0 ? (xpInputCents / 100).toString() : ''}
                    placeholder="0.00"
                    disabled={locked || xpBalance <= 0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isNaN(val) || val <= 0) {
                        setXpInputCents(0);
                      } else {
                        const cents = Math.min(Math.round(val * 100), xpBalance);
                        setXpInputCents(cents);
                      }
                    }}
                    className="upg-xp-input"
                    aria-label={t('upg.xpAria')}
                  />
                  <span className="upg-xp-unit">XP</span>
                </div>
                <div className="upg-xp-actions">
                  <button
                    type="button"
                    className="btn-action upg-quick-btn"
                    disabled={locked || xpBalance < 100}
                    onClick={() => {
                      soundFX.ui('select');
                      setXpInputCents((prev) => Math.min(prev + 100, xpBalance));
                    }}
                  >
                    +1 XP
                  </button>
                  <button
                    type="button"
                    className="btn-action upg-quick-btn"
                    disabled={locked || xpBalance < 250}
                    onClick={() => {
                      soundFX.ui('select');
                      setXpInputCents((prev) => Math.min(prev + 250, xpBalance));
                    }}
                  >
                    +2.50 XP
                  </button>
                  <button
                    type="button"
                    className="btn-action upg-quick-btn"
                    disabled={locked || xpBalance < 500}
                    onClick={() => {
                      soundFX.ui('select');
                      setXpInputCents((prev) => Math.min(prev + 500, xpBalance));
                    }}
                  >
                    +5 XP
                  </button>
                  <button
                    type="button"
                    className="btn-action upg-quick-btn"
                    disabled={locked || xpBalance <= 0 || xpInputCents === xpBalance}
                    onClick={() => {
                      soundFX.ui('select');
                      setXpInputCents(xpBalance);
                    }}
                  >
                    {t('upg.max')}
                  </button>
                  {xpInputCents > 0 && (
                    <button
                      type="button"
                      className="btn-action upg-quick-btn"
                      disabled={locked}
                      onClick={() => {
                        soundFX.ui('select');
                        setXpInputCents(0);
                      }}
                      title={t('upg.removeXp')}
                    >
                      &times;
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="upg-tools">
              <button
                type="button"
                className="btn-action"
                onClick={selectAll}
                disabled={locked || selection.count === 0}
              >
                {t('upg.selectAll', { n: selection.count })} {selection.approx && <Approx />}
                {fmtXp(selection.cents)} XP
              </button>
              <button
                type="button"
                className="btn-action"
                onClick={selectNone}
                disabled={locked || inputValueCents === 0}
              >
                {t('upg.none')}
              </button>
            </div>
            <div className="upg-grid">
              {inventoryItems.length === 0 ? (
                <div className="upg-empty">{t('upg.invEmpty')}</div>
              ) : (
                shownInventory.map((item) => {
                  const qty = selectedQty[item.id] ?? 0;
                  const valCents = inventoryValueCents(item);
                  const grade = getCs2Grade(item);
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className="upg-card"
                      aria-pressed={qty > 0}
                      disabled={locked}
                      title={`${item.name}: ${item.priceIsFallback ? `${t('upg.approx')} ` : ''}${fmtXp(valCents)} XP`}
                      style={{ borderBottom: `3px solid ${grade.hex}` }}
                      onClick={() => toggleInputItem(item)}
                    >
                      {item.image && (
                        <img src={item.image} alt="" className="upg-img" loading="lazy" />
                      )}
                      <span className="upg-name">{item.name}</span>
                      <SkinGradeBadge grade={grade} size="xs" variant="text" />
                      <span className="upg-price">
                        {item.priceIsFallback && <Approx />}
                        {fmtXp(valCents)} XP
                        {!item.priceIsFallback && (
                          <span className="upg-chip">{t('upg.market')}</span>
                        )}
                      </span>
                      {item.count > 1 && (
                        <span className="upg-qty">
                          {t('upg.qtyOf', { qty, count: item.count })}
                        </span>
                      )}
                      {qty > 0 && (
                        <span className="upg-check" aria-hidden="true">
                          <IconCheck size={11} color="var(--on-accent)" />
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            {isMobile && inventoryItems.length > MOBILE_COLLAPSED && (
              <button
                type="button"
                className="btn-action upg-more"
                aria-expanded={invExpanded}
                onClick={() => setInvExpanded((v) => !v)}
              >
                {invExpanded ? t('upg.showLess') : t('upg.showAll', { n: inventoryItems.length })}
              </button>
            )}
          </div>

          {/* Catálogo de Skins Objetivo */}
          <div style={{ minWidth: 0 }}>
            <h2 className="upg-h2">
              <IconGift size={17} /> {t('upg.pickTargetTitle')}
            </h2>

            <div className="upg-tools" role="group" aria-label={t('upg.multiplier')}>
              {multOptions.map(({ m, reason, near }) => {
                const real = near && inputValueCents > 0 ? near.valueCents / inputValueCents : m;
                const differs = formatMultiplier(real, lang) !== formatMultiplier(m, lang);
                return (
                  <button
                    type="button"
                    key={m}
                    className="btn-action upg-mult"
                    aria-pressed={pick.mult === m && targetItem !== null}
                    disabled={locked || reason !== null}
                    onClick={() => pickMultiplier(m, near)}
                  >
                    x{formatMultiplier(m, lang)}
                    {differs && <small> (x{formatMultiplier(real, lang)})</small>}
                  </button>
                );
              })}
              <button
                type="button"
                className="btn-action"
                disabled={locked || !targetsFresh || targets.items.length === 0}
                onClick={pickRandom}
              >
                {t('upg.random')}
              </button>
            </div>
            <p className="upg-note">{multNotes.join(' ')}</p>

            <label className="upg-search">
              <span className="upg-label">{t('upg.searchByName')}</span>
              <input
                type="search"
                value={query}
                maxLength={60}
                disabled={locked}
                placeholder="AK-47, Karambit, Redline…"
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>

            {notice && (
              <p className="upg-note upg-warn" role="status">
                {notice}
              </p>
            )}
            {targetsError && (
              <p className="upg-note upg-warn" role="alert">
                {t('upg.targetsError', { error: targetsError })}{' '}
                <button
                  type="button"
                  className="btn-action upg-tap"
                  disabled={locked}
                  onClick={() => setRetryTick((n) => n + 1)}
                >
                  {t('common.retry')}
                </button>
              </p>
            )}
            {inputValueCents > 0 && !targetsError && (
              <p className="upg-note">
                {targetsFresh
                  ? t('upg.showing', {
                      n: targets.items.length,
                      total: targets.total,
                      min: formatMultiplier(UPGRADE_MIN_MULT, lang),
                      max: UPGRADE_MAX_LIST_MULT,
                    })
                  : t(LOADING_REASON_KEY)}
              </p>
            )}

            <div
              ref={targetGridRef}
              className="upg-grid"
              aria-busy={!targetsFresh}
              style={{ opacity: targetsFresh ? 1 : 0.55 }}
            >
              {shownTargets.length === 0 && (
                <div className="upg-empty">
                  {inputValueCents <= 0
                    ? t('upg.hintPickEntry')
                    : targetsError
                      ? t('upg.noTargetList')
                      : targetsFresh
                        ? searchText
                          ? t('upg.noResults', { q: searchText })
                          : t('upg.noSkinsRange')
                        : t('upg.loading')}
                </div>
              )}
              {shownTargets.map((target) => {
                const targetGrade = getCs2Grade(target);
                return (
                  <button
                    type="button"
                    key={target.id}
                    data-target-id={target.id}
                    className="upg-card upg-card-target"
                    aria-pressed={targetItem?.id === target.id}
                    disabled={locked}
                    title={`${target.name}: ${target.priceIsFallback ? `${t('upg.approx')} ` : ''}${fmtXp(target.valueCents)} XP`}
                    style={{ borderBottom: `3px solid ${targetGrade.hex}` }}
                    onClick={() => pickTarget(target)}
                  >
                    {target.image && (
                      <img src={target.image} alt="" className="upg-img" loading="lazy" />
                    )}
                    <span className="upg-name">{target.name}</span>
                    <SkinGradeBadge grade={targetGrade} size="xs" variant="text" />
                    <span className="upg-price" style={{ color: 'var(--accent-xp)' }}>
                      {target.priceIsFallback && <Approx />}
                      {fmtXp(target.valueCents)} XP
                      {!target.priceIsFallback && (
                        <span className="upg-chip">{t('upg.market')}</span>
                      )}
                    </span>
                    {targetItem?.id === target.id && (
                      <span className="upg-check upg-check-target" aria-hidden="true">
                        <IconCheck size={11} color="var(--on-accent)" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {isMobile && targets.items.length > MOBILE_COLLAPSED && (
              <button
                type="button"
                className="btn-action upg-more"
                aria-expanded={targetsExpanded}
                onClick={() => setTargetsExpanded((v) => !v)}
              >
                {targetsExpanded
                  ? t('upg.showLess')
                  : t('upg.showAll', { n: targets.items.length })}
              </button>
            )}
          </div>
        </div>

        {/* Modal de Victoria al Ganar Skin */}
        {showVictoryModal && lastResult && lastOutcome === 'won' && (
          <Modal
            onClose={() => setShowVictoryModal(false)}
            closeOnBackdrop={false}
            style={{ background: 'rgba(0,0,0,0.82)', padding: '1rem' }}
          >
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-lg)',
                padding: '2rem 1.5rem',
                maxWidth: '420px',
                width: '100%',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  fontSize: 'var(--text-sm)',
                  fontWeight: 600,
                  color: 'var(--accent-primary)',
                  marginBottom: '0.5rem',
                }}
              >
                {t('upg.victory')}
              </div>

              <h2 style={{ fontSize: 'var(--text-lg)', margin: '0 0 0.5rem' }}>
                {lastResult.targetItem.name}
              </h2>

              <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center' }}>
                <SkinGradeBadge item={lastResult.targetItem} size="md" showDot />
              </div>

              {lastResult.targetItem.image && (
                <div
                  className="prize-stage stage-dark"
                  style={
                    { '--light': getCs2Grade(lastResult.targetItem).hex } as React.CSSProperties
                  }
                >
                  <div className="wheel-rays" />
                  <img src={lastResult.targetItem.image} alt={lastResult.targetItem.name} />
                </div>
              )}

              <div
                style={{
                  fontSize: 'var(--text-md)',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--accent-xp)',
                  fontWeight: 600,
                  marginBottom: '1.25rem',
                }}
              >
                {targetApproxRef.current && <Approx />}
                {fmtXp(lastResult.targetItem.valueCents)} XP
              </div>

              <p
                style={{
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-muted)',
                  marginBottom: '1.5rem',
                }}
              >
                {t('upg.inInventory')}
              </p>

              <button
                className="btn"
                onClick={() => setShowVictoryModal(false)}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  fontSize: 'var(--text-md)',
                  fontWeight: 600,
                }}
              >
                {t('upg.continue')}
              </button>
            </div>
          </Modal>
        )}

        {/* Modal de Provably Fair */}
        {showFairModal && (
          <Modal
            onClose={() => setShowFairModal(false)}
            style={{ background: 'rgba(0,0,0,0.75)', padding: '1rem' }}
          >
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-lg)',
                padding: '1.5rem',
                maxWidth: '500px',
                width: '100%',
              }}
            >
              <h3
                style={{
                  fontSize: 'var(--text-lg)',
                  marginBottom: '0.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.375rem',
                }}
              >
                <IconShield size={18} /> {t('upg.fairTitle')}
              </h3>
              <p
                style={{
                  fontSize: 'var(--text-sm)',
                  color: 'var(--text-muted)',
                  marginBottom: '1rem',
                }}
              >
                {t('upg.fairIntro')}
              </p>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                  fontSize: 'var(--text-sm)',
                }}
              >
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>{t('upg.serverSeed')}</span>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      wordBreak: 'break-all',
                      background: 'var(--bg)',
                      padding: '0.375rem',
                      borderRadius: 'var(--radius)',
                    }}
                  >
                    {activeSeed?.serverSeedHash || t('settings.loading')}
                  </div>
                </div>

                <div>
                  <span style={{ color: 'var(--text-muted)' }}>{t('upg.clientSeed')}</span>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      background: 'var(--bg)',
                      padding: '0.375rem',
                      borderRadius: 'var(--radius)',
                    }}
                  >
                    {activeSeed?.clientSeed || 'luckhelx_client'}
                  </div>
                </div>

                <div>
                  <span style={{ color: 'var(--text-muted)' }}>{t('upg.nonce')}</span>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      background: 'var(--bg)',
                      padding: '0.375rem',
                      borderRadius: 'var(--radius)',
                    }}
                  >
                    {activeSeed?.currentNonce ?? 0}
                  </div>
                </div>
              </div>

              {lastRevealed && (
                <div style={{ marginTop: '1rem', fontSize: 'var(--text-sm)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {t('upg.lastRevealed', { n: lastRevealed.finalNonce })}
                  </span>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      wordBreak: 'break-all',
                      background: 'var(--bg)',
                      padding: '0.375rem',
                      borderRadius: 'var(--radius)',
                    }}
                  >
                    {lastRevealed.serverSeed}
                  </div>
                  <p style={{ color: 'var(--text-muted)', marginTop: '0.375rem' }}>
                    {t('upg.revealedHash', { hash: lastRevealed.serverSeedHash.slice(0, 16) })}
                  </p>
                </div>
              )}

              <div
                style={{
                  marginTop: '1.5rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  className="btn-action"
                  onClick={rotateSeed}
                  disabled={rotatingSeed || isSpinning}
                  style={{ padding: '0.375rem 1rem' }}
                >
                  {rotatingSeed ? t('upg.revealing') : t('upg.reveal')}
                </button>
                <button
                  className="btn-action"
                  onClick={() => setShowFairModal(false)}
                  style={{ padding: '0.375rem 1rem' }}
                >
                  {t('upg.close')}
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* Historial Reciente de Upgrades (Limpio y sin tecnicismos) */}
        <div style={{ marginTop: '2rem', marginBottom: '3rem' }}>
          <h2
            style={{
              fontSize: 'var(--text-lg)',
              marginBottom: '0.75rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.375rem',
            }}
          >
            <IconUpgrade size={17} /> {t('upg.history')}
          </h2>
          {loading ? (
            <div
              style={{
                padding: '1rem',
                color: 'var(--text-muted)',
                textAlign: 'center',
                fontSize: 'var(--text-sm)',
              }}
            >
              {t('upg.historyLoading')}
            </div>
          ) : history.length === 0 ? (
            <div
              style={{
                padding: '1.25rem',
                textAlign: 'center',
                color: 'var(--text-muted)',
                background: 'var(--bg-card)',
                borderRadius: 'var(--radius-lg)',
                border: '1px solid var(--border)',
                fontSize: 'var(--text-sm)',
              }}
            >
              {t('upg.historyEmpty')}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {history.slice(0, 8).map((row) => (
                <div
                  key={row.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem 1rem',
                    background: 'var(--bg-card)',
                    border: `1px solid ${row.outcome === 'won' ? 'color-mix(in srgb, var(--accent-primary) 40%, transparent)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-lg)',
                    fontSize: 'var(--text-sm)',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span
                      style={{
                        padding: '0.125rem 0.5rem',
                        borderRadius: 'var(--radius)',
                        fontSize: 'var(--text-xs)',
                        fontWeight: 600,
                        background:
                          row.outcome === 'won'
                            ? 'color-mix(in srgb, var(--accent-primary) 20%, transparent)'
                            : 'color-mix(in srgb, var(--error) 15%, transparent)',
                        color: 'var(--text-main)',
                      }}
                    >
                      {row.outcome === 'won' ? t('upg.won') : t('upg.lostShort')}
                    </span>
                    <span style={{ fontWeight: 600 }}>{row.target_item_name}</span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      color: 'var(--text-muted)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    <span>
                      {t('upg.probability', {
                        pct: formatPercent((row.win_probability ?? 0) * 100, lang),
                      })}
                    </span>
                    <span
                      style={{
                        color:
                          row.outcome === 'won' ? 'var(--accent-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {fmtXp(row.target_value_cents)} XP
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <MobileNav activeTab="upgrade" />
      </main>
    </div>
  );
}
