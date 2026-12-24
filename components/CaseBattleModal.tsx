'use client';

import { useEffect, useRef, useState } from 'react';
import Confetti from '@/components/Confetti';
import {
  IconBot,
  IconCheck,
  IconClose,
  IconCpu,
  IconCrosshair,
  IconCrown,
  IconFastForward,
  IconScale,
  IconShield,
  IconSwords,
  IconTarget,
  IconUser,
} from '@/components/Icons';
import type { CaseBattleResult } from '@/lib/case-battle';
import { BOTS, type CaseBattleBot } from '@/lib/case-battle-bots';
import {
  BATTLE_CELL_WIDTH,
  buildReel,
  CELL_GAP,
  COMPACT_CELL_WIDTH,
  COMPACT_VIEWPORT_PX,
  highestRarity,
  type ReelChestItem,
  type ReelResult,
  reelTickTimes,
  SPIN_EASING,
  WINNER_INDEX,
} from '@/lib/chest-reel';
import { prepareReelMedia, REEL_PREPARE_CAP_MS } from '@/lib/chest-reel-sequence';
import { getCs2Color } from '@/lib/cs2-grade';
import type { MessageKey } from '@/lib/i18n';
import { soundFX } from '@/lib/sound';
import { battleEnd } from '@/lib/sound-value';
import { VOICES } from '@/lib/sound-voices';
import { XP_SCALE } from '@/lib/xp';
import { useI18n } from './I18nProvider';
import Modal from './Modal';
import SkinGradeBadge from './SkinGradeBadge';

interface ChestInfo {
  id: string;
  name: string;
  xp_cost: number;
  image?: string | null;
}

interface CaseBattleModalProps {
  chest: ChestInfo;
  pool: ReelChestItem[];
  keyCost: number;
  userBalance: number;
  onClose: () => void;
  onBattleComplete?: () => void;
}

// Retardo de la fanfarria de victoria o derrota respecto del revelado (ver endBattleAudio).
const JINGLE_DELAY_MS = 500;

function renderBotIcon(avatar: string, size = 16, color = 'currentColor') {
  switch (avatar) {
    case 'crown':
      return <IconCrown size={size} color={color} />;
    case 'target':
      return <IconTarget size={size} color={color} />;
    case 'crosshair':
      return <IconCrosshair size={size} color={color} />;
    case 'cpu':
      return <IconCpu size={size} color={color} />;
    case 'shield':
      return <IconShield size={size} color={color} />;
    default:
      return <IconBot size={size} color={color} />;
  }
}

export default function CaseBattleModal({
  chest,
  pool,
  keyCost,
  userBalance,
  onClose,
  onBattleComplete,
}: CaseBattleModalProps) {
  const { t, fmtXp } = useI18n();
  const [selectedBot, setSelectedBot] = useState<CaseBattleBot>(BOTS[0]);
  const [selectedRounds, setSelectedRounds] = useState<1 | 3 | 5>(3);
  const [currentRoundIndex, setCurrentRoundIndex] = useState(0);
  const [playerRunningTotal, setPlayerRunningTotal] = useState(0);
  const [botRunningTotal, setBotRunningTotal] = useState(0);
  const [spinDurationMs, setSpinDurationMs] = useState(3800);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'finished'>('idle');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [battleResult, setBattleResult] = useState<CaseBattleResult | null>(null);

  // Reel states
  const [playerReel, setPlayerReel] = useState<ReelChestItem[]>([]);
  const [playerOffset, setPlayerOffset] = useState(0);
  const [botReel, setBotReel] = useState<ReelChestItem[]>([]);
  const [botOffset, setBotOffset] = useState(0);

  const [skip, setSkip] = useState(false);
  // Entre rondas las tiras vuelven a 0 sin transición: con ella, la ronda 2 arrancaba
  // deslizándose hacia atrás desde donde frenó la 1.
  const [resetting, setResetting] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  const playerViewportRef = useRef<HTMLDivElement>(null);
  const botViewportRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const rematchPendingRef = useRef(false);
  const rematchButtonRef = useRef<HTMLButtonElement>(null);
  const [cellWidth, setCellWidth] = useState(BATTLE_CELL_WIDTH);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const cancelTicksRef = useRef<(() => void) | null>(null);
  const stopUnlockRef = useRef<(() => void) | null>(null);
  const reelsRef = useRef<{ player: ReelResult; bot: ReelResult } | null>(null);
  // Cierre idempotente: el temporizador de frenado, saltear y el modo sin animación
  // convergen en el mismo final y solo el primero suena y lanza el confeti.
  const endedRef = useRef(false);
  // Falso tras desmontar: un fetch o una preparación en vuelo no arranca sonidos ni giros.
  const aliveRef = useRef(true);
  // Cada presentación tiene su número; saltear, revancha y desmontar lo invalidan, así que un
  // rAF o timer de una presentación anterior no puede frenar ni avanzar la actual.
  const presentationRef = useRef(0);
  // Si el pedido falla sin respuesta clara, el reintento con los mismos parámetros reusa el id:
  // el servidor es idempotente por operationId y no cobra dos veces una batalla que sí corrió.
  const pendingOpRef = useRef<{ id: string; key: string } | null>(null);

  // keyCost llega ya resuelto por caja (effectiveKeyCostUnits): 0 en las que no usan llave.
  const costPerRound = chest.xp_cost + keyCost;
  const totalCost = costPerRound * selectedRounds;
  const canAfford = userBalance >= totalCost;
  const pieces = battleResult ? battleResult.rounds.length * 2 : 0;
  const usdAsXp = (usd: number) => fmtXp(Math.round(usd * XP_SCALE));
  const playerXp = usdAsXp(battleResult?.playerTotalUsd ?? 0);
  const botXp = usdAsXp(battleResult?.botTotalUsd ?? 0);

  function stopAll() {
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
    cancelTicksRef.current?.();
    cancelTicksRef.current = null;
    stopUnlockRef.current?.();
    stopUnlockRef.current = null;
  }

  // aliveRef se reafirma en el montaje: StrictMode monta, limpia y vuelve a montar.
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      presentationRef.current++;
      stopAll();
    };
    // stopAll solo toca refs, no hace falta como dependencia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === 'finished') {
      rematchButtonRef.current?.focus();
    } else if (phase === 'idle' && rematchPendingRef.current) {
      // Revancha desmonta su propio boton: el foco pasa a "Iniciar duelo".
      rematchPendingRef.current = false;
      startButtonRef.current?.focus();
    }
  }, [phase]);

  async function startBattle() {
    if (!canAfford || loading || phase === 'spinning') return;
    setError('');
    setLoading(true);
    soundFX.ui('confirm');
    titleRef.current?.focus();
    const gen = ++presentationRef.current;
    const stale = () => !aliveRef.current || endedRef.current || gen !== presentationRef.current;

    try {
      const opKey = `${chest.id}|${selectedBot.id}|${selectedRounds}`;
      if (pendingOpRef.current?.key !== opKey) {
        pendingOpRef.current = { id: crypto.randomUUID(), key: opKey };
      }
      const operationId = pendingOpRef.current.id;
      const res = await fetch('/api/case-battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chestId: chest.id,
          botId: selectedBot.id,
          operationId,
          rounds: selectedRounds,
        }),
      });

      if (!res.ok) {
        // Un 4xx es un rechazo confirmado (no se cobró); un 5xx deja el resultado en duda.
        if (res.status < 500) pendingOpRef.current = null;
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('battle.errStart'));
      }

      const result: CaseBattleResult = await res.json();
      pendingOpRef.current = null;
      setBattleResult(result);
      onBattleComplete?.();

      if (!aliveRef.current) return;

      // Mismo corte que la media query de .reel-item (max-width: 480px).
      const cw = window.matchMedia(`(max-width: ${COMPACT_VIEWPORT_PX}px)`).matches
        ? COMPACT_CELL_WIDTH
        : BATTLE_CELL_WIDTH;
      const pWidth = playerViewportRef.current?.clientWidth ?? 700;
      const bWidth = botViewportRef.current?.clientWidth ?? 700;
      setCellWidth(cw);

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (skip || prefersReduced) {
        const lastRound = result.rounds[result.rounds.length - 1];
        const pReel = buildReel(pool, lastRound.playerItem.id, cw, pWidth);
        const bReel = buildReel(pool, lastRound.botItem.id, cw, bWidth);
        reelsRef.current = { player: pReel, bot: bReel };
        setPlayerReel(pReel.items);
        setBotReel(bReel.items);
        setPlayerOffset(pReel.targetOffset);
        setBotOffset(bReel.targetOffset);
        setCurrentRoundIndex(result.rounds.length - 1);
        setPlayerRunningTotal(result.playerTotalUsd);
        setBotRunningTotal(result.botTotalUsd);
        setPhase('finished');
        setLoading(false);
        // Diferido un tick: en dev, StrictMode monta, limpia y vuelve a montar, y en línea
        // sonaría dos veces. El cleanup cancela el primero.
        timersRef.current.push(
          setTimeout(() => endBattleAudio(result, { noConfetti: prefersReduced }), 0)
        );
        return;
      }

      // Preparación (el botón sigue en "Preparando duelo..."): imágenes de todas las rondas y clips
      const allItemIds = new Set<string>();
      for (const r of result.rounds) {
        allItemIds.add(r.playerItem.id);
        allItemIds.add(r.botItem.id);
      }
      const initialPReel = buildReel(pool, result.rounds[0].playerItem.id, cw, pWidth);
      const initialBReel = buildReel(pool, result.rounds[0].botItem.id, cw, bWidth);
      reelsRef.current = { player: initialPReel, bot: initialBReel };
      setPlayerReel(initialPReel.items);
      setBotReel(initialBReel.items);

      const urls = Array.from(
        new Set(
          [
            ...pool.filter((i) => allItemIds.has(i.id)),
            ...initialPReel.items,
            ...initialBReel.items,
          ]
            .map((i) => i.image)
            .filter((u): u is string => !!u)
        )
      );
      await prepareReelMedia(urls, REEL_PREPARE_CAP_MS);
      if (stale()) return;

      const runRound = (roundIdx: number) => {
        if (stale()) return;
        setCurrentRoundIndex(roundIdx);
        const curRound = result.rounds[roundIdx];

        const curPReel = buildReel(pool, curRound.playerItem.id, cw, pWidth);
        const curBReel = buildReel(pool, curRound.botItem.id, cw, bWidth);
        reelsRef.current = { player: curPReel, bot: curBReel };

        const dur = roundIdx === 0 ? 3800 : 2400;
        setSpinDurationMs(dur);
        setResetting(true);
        setPlayerReel(curPReel.items);
        setBotReel(curBReel.items);
        setPlayerOffset(0);
        setBotOffset(0);
        setPhase('spinning');
        setLoading(false);

        // Doble frame: el primero pinta las tiras en offset 0; la transición arranca en el segundo
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (stale()) return;
            soundFX.playBattleRound(roundIdx);
            cancelTicksRef.current = soundFX.scheduleReelTicks(
              reelTickTimes(dur, curPReel),
              'battle'
            );
            setResetting(false);
            setPlayerOffset(curPReel.targetOffset);
            setBotOffset(curBReel.targetOffset);
            // El frenado se agenda recién cuando arrancó la transición: con la pestaña de
            // fondo los rAF se pausan y un timer previo pasaba de ronda sin animar.
            timersRef.current.push(setTimeout(() => landRound(), dur + 100));
          });
        });

        const landRound = () => {
          if (stale()) return;
          cancelTicksRef.current?.();
          cancelTicksRef.current = null;

          // Al frenar el carrete: sube el marcador y suena el cierre de ronda
          const rarities: string[] = [];
          if (curRound.playerItem.rarity) rarities.push(curRound.playerItem.rarity);
          if (curRound.botItem.rarity) rarities.push(curRound.botItem.rarity);
          if (rarities.length > 0) {
            const lead = curRound.playerItem.valueUsd - curRound.botItem.valueUsd;
            soundFX.playBattleRoundEnd(highestRarity(rarities), lead > 0 ? -1 : lead < 0 ? 1 : 0);
          }

          const roundsSoFar = result.rounds.slice(0, roundIdx + 1);
          const pTotalCents = roundsSoFar.reduce(
            (sum, r) => sum + Math.round(r.playerItem.valueUsd * 100),
            0
          );
          const bTotalCents = roundsSoFar.reduce(
            (sum, r) => sum + Math.round(r.botItem.valueUsd * 100),
            0
          );
          setPlayerRunningTotal(pTotalCents / 100);
          setBotRunningTotal(bTotalCents / 100);

          if (roundIdx < result.rounds.length - 1) {
            timersRef.current.push(setTimeout(() => soundFX.playBattleGap(), 650));
            timersRef.current.push(
              setTimeout(() => {
                runRound(roundIdx + 1);
              }, 1000)
            );
          } else {
            setPhase('finished');
            endBattleAudio(result);
          }
        };
      };

      // Armado solo antes de la ronda 1
      stopUnlockRef.current = soundFX.arm('battle');
      const lead = soundFX.isEnabled() ? VOICES.battle.leadMs : 0;
      timersRef.current.push(setTimeout(() => runRound(0), lead));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('battle.errUnexpected'));
      setLoading(false);
      setPhase('idle');
    }
  }

  function endBattleAudio(result: CaseBattleResult, opts?: { noConfetti?: boolean }) {
    if (endedRef.current) return;
    endedRef.current = true;
    if (result.winner === 'player' && !opts?.noConfetti) setShowConfetti(true);
    // La fanfarria entra después del golpe del revelado (sus primeros ~0,5 s): juntos se
    // tapaban, y la derrota sonaba disonante contra él. stopAll y el cleanup limpian timersRef.
    timersRef.current.push(
      setTimeout(() => {
        soundFX.playBattleEnd(battleEnd(result));
      }, JINGLE_DELAY_MS)
    );
  }

  function handleSkip() {
    setSkip(true);
    presentationRef.current++;
    stopAll();
    if (battleResult) {
      // Los carretes de la ronda en curso no son los de la última: el marcador y los totales
      // pasan a la final, así que las tiras también.
      const lastRound = battleResult.rounds[battleResult.rounds.length - 1];
      const pReel = buildReel(
        pool,
        lastRound.playerItem.id,
        cellWidth,
        playerViewportRef.current?.clientWidth ?? 700
      );
      const bReel = buildReel(
        pool,
        lastRound.botItem.id,
        cellWidth,
        botViewportRef.current?.clientWidth ?? 700
      );
      reelsRef.current = { player: pReel, bot: bReel };
      setPlayerReel(pReel.items);
      setBotReel(bReel.items);
      setPlayerOffset(pReel.targetOffset);
      setBotOffset(bReel.targetOffset);
      setCurrentRoundIndex(battleResult.rounds.length - 1);
      setPlayerRunningTotal(battleResult.playerTotalUsd);
      setBotRunningTotal(battleResult.botTotalUsd);
      setPhase('finished');
      endBattleAudio(battleResult);
    }
  }

  function resetForRematch() {
    rematchPendingRef.current = true;
    presentationRef.current++;
    pendingOpRef.current = null;
    setPhase('idle');
    setBattleResult(null);
    setPlayerOffset(0);
    setBotOffset(0);
    setSkip(false);
    setResetting(false);
    setShowConfetti(false);
    endedRef.current = false;
    setError('');
    setCurrentRoundIndex(0);
    setPlayerRunningTotal(0);
    setBotRunningTotal(0);
    setSpinDurationMs(3800);
  }

  return (
    <Modal
      onClose={onClose}
      // Escape durante el giro lo saltea; despues, cierra.
      onEscape={() => (phase === 'spinning' ? handleSkip() : onClose())}
      closeOnBackdrop={false}
      labelledBy="case-battle-modal-title"
      style={{
        backgroundColor: 'rgba(0, 0, 0, 0.85)',
        backdropFilter: 'blur(8px)',
        padding: '1rem',
      }}
    >
      {showConfetti && <Confetti />}

      <div className="modal-dialog case-battle-dialog">
        {/* Header */}
        <div className="battle-header">
          <div className="battle-title-area">
            <span className="battle-title-icon">
              <IconSwords size={20} />
            </span>
            <div>
              <h2
                id="case-battle-modal-title"
                ref={titleRef}
                tabIndex={-1}
                className="battle-title"
                style={{ outline: 'none' }}
              >
                {selectedRounds > 1
                  ? t('battle.titleN', { n: selectedRounds })
                  : t('battle.title1')}
                <span className="battle-tag">{t('battle.tag')}</span>
              </h2>
              <p className="battle-subtitle">{t('battle.subtitle')}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => (phase === 'spinning' ? handleSkip() : onClose())}
            className="btn"
            style={{
              padding: '0.375rem',
              borderRadius: 'var(--radius)',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label={phase === 'spinning' ? t('battle.skipAria') : t('battle.closeAria')}
          >
            <IconClose size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="battle-body">
          {error && <div className="battle-error-banner">{error}</div>}

          {/* Marcador de Ronda y Totales Acumulados */}
          {phase !== 'idle' && (
            <div className="battle-round-marker">
              <div className="battle-round-badge">
                <IconSwords size={14} />
                {t('battle.roundOf', {
                  n: currentRoundIndex + 1,
                  total: battleResult?.rounds.length ?? selectedRounds,
                })}
              </div>
              <div className="battle-running-totals">
                <div className="battle-total-col">
                  <span className="battle-total-label">{t('battle.youEst')}</span>
                  <span className="battle-total-value">{usdAsXp(playerRunningTotal)} XP</span>
                </div>
                <div className="battle-total-col">
                  <span className="battle-total-label">
                    {t('battle.botEst', { name: selectedBot.name })}
                  </span>
                  <span className="battle-total-value">{usdAsXp(botRunningTotal)} XP</span>
                </div>
              </div>
            </div>
          )}

          {/* Arena Visuals (Dual Vertical Stacked Reels) */}
          <div className="battle-arena">
            {/* Player Combatant Box */}
            <div
              className={`battle-combatant-card${
                phase === 'finished' && battleResult
                  ? battleResult.winner === 'player'
                    ? ' is-winner'
                    : battleResult.winner === 'bot'
                      ? ' is-loser'
                      : ''
                  : ''
              }`}
            >
              <div className="battle-combatant-header">
                <div className="battle-combatant-identity">
                  <span className="battle-combatant-badge player">
                    <IconUser size={14} />
                  </span>
                  <span className="battle-combatant-name">{t('battle.you')}</span>
                </div>
                {phase === 'finished' && battleResult && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                    <span className="battle-combatant-value">
                      {usdAsXp(battleResult.playerTotalUsd)} XP
                    </span>
                  </div>
                )}
              </div>

              {/* Player Reel Viewport */}
              <div
                className="reel-viewport battle-reel-viewport"
                ref={playerViewportRef}
                style={{
                  ['--reel-cell-w' as string]: `${cellWidth}px`,
                  ['--reel-cell-gap' as string]: `${CELL_GAP}px`,
                }}
              >
                {/* Needle center line with pointers */}
                <div className="reel-marker" />

                {/* Track */}
                <div
                  className="reel-track"
                  aria-hidden="true"
                  style={{
                    transform: `translateX(-${playerOffset}px)`,
                    transition:
                      phase === 'spinning' && !skip && !resetting
                        ? `transform ${spinDurationMs}ms ${SPIN_EASING}`
                        : 'none',
                  }}
                >
                  {(playerReel.length > 0 ? playerReel : pool.slice(0, 15)).map((item, idx) => {
                    const isLegendary = item.rarity === 'legendary';
                    const isWinner = phase === 'finished' && idx === WINNER_INDEX;
                    return (
                      <div
                        key={`${item.id}-${idx}`}
                        className={`reel-item battle-reel-item${isWinner ? ' is-winner' : ''}${
                          isWinner && isLegendary ? ' is-legendary-winner' : ''
                        }`}
                        style={{ ['--cell-rarity' as string]: getCs2Color(item) }}
                      >
                        {isLegendary ? (
                          <span className="reel-item-star">★</span>
                        ) : item.image ? (
                          <img src={item.image} alt={item.name} className="reel-item-img" />
                        ) : (
                          <div className="reel-item-blank" />
                        )}
                        <span title={item.name} className="battle-item-name">
                          {isLegendary ? t('reel.special') : item.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Middle Divider */}
            <div className="battle-vs-divider">
              <div className="battle-vs-line" />
              <span className="battle-vs-badge">
                <IconSwords size={12} /> VS
              </span>
              <div className="battle-vs-line" />
            </div>

            {/* Bot Combatant Box */}
            <div
              className={`battle-combatant-card${
                phase === 'finished' && battleResult
                  ? battleResult.winner === 'bot'
                    ? ' is-winner'
                    : battleResult.winner === 'player'
                      ? ' is-loser'
                      : ''
                  : ''
              }`}
            >
              <div className="battle-combatant-header">
                <div className="battle-combatant-identity">
                  <span className="battle-combatant-badge bot">
                    {renderBotIcon(selectedBot.avatar, 14)}
                  </span>
                  <span className="battle-combatant-name">{selectedBot.name}</span>
                  <span className="battle-combatant-title">
                    ({t(`bot.${selectedBot.id}.title` as MessageKey)})
                  </span>
                </div>
                {phase === 'finished' && battleResult && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
                    <span className="battle-combatant-value">
                      {usdAsXp(battleResult.botTotalUsd)} XP
                    </span>
                  </div>
                )}
              </div>

              {/* Bot Reel Viewport */}
              <div
                className="reel-viewport battle-reel-viewport"
                ref={botViewportRef}
                style={{
                  ['--reel-cell-w' as string]: `${cellWidth}px`,
                  ['--reel-cell-gap' as string]: `${CELL_GAP}px`,
                }}
              >
                {/* Needle center line with pointers */}
                <div className="reel-marker" />

                {/* Track */}
                <div
                  className="reel-track"
                  aria-hidden="true"
                  style={{
                    transform: `translateX(-${botOffset}px)`,
                    transition:
                      phase === 'spinning' && !skip && !resetting
                        ? `transform ${spinDurationMs}ms ${SPIN_EASING}`
                        : 'none',
                  }}
                >
                  {(botReel.length > 0 ? botReel : pool.slice(0, 15)).map((item, idx) => {
                    const isLegendary = item.rarity === 'legendary';
                    const isWinner = phase === 'finished' && idx === WINNER_INDEX;
                    return (
                      <div
                        key={`${item.id}-${idx}`}
                        className={`reel-item battle-reel-item${isWinner ? ' is-winner' : ''}${
                          isWinner && isLegendary ? ' is-legendary-winner' : ''
                        }`}
                        style={{ ['--cell-rarity' as string]: getCs2Color(item) }}
                      >
                        {isLegendary ? (
                          <span className="reel-item-star">★</span>
                        ) : item.image ? (
                          <img src={item.image} alt={item.name} className="reel-item-img" />
                        ) : (
                          <div className="reel-item-blank" />
                        )}
                        <span title={item.name} className="battle-item-name">
                          {isLegendary ? t('reel.special') : item.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Verdict Banner (when finished). La region live existe siempre: una que aparece ya llena no se anuncia. */}
          <div aria-live="polite">
            {phase === 'finished' && battleResult && (
              <div className={`battle-verdict-card ${battleResult.winner}`}>
                <div className="battle-verdict-head">
                  {battleResult.winner === 'player' ? (
                    <>
                      <IconCheck size={18} color="var(--accent-primary)" />
                      <h4>
                        {battleResult.isTiebreaker
                          ? t('battle.vWinTie')
                          : t('battle.vWin', { n: pieces })}
                      </h4>
                    </>
                  ) : battleResult.winner === 'bot' ? (
                    <>
                      <IconClose size={18} color="var(--error)" />
                      <h4>
                        {battleResult.isTiebreaker
                          ? t('battle.vLoseTie')
                          : t('battle.vLose', { n: pieces })}
                      </h4>
                    </>
                  ) : (
                    <>
                      <IconScale size={18} color="var(--text-muted)" />
                      <h4>{t('battle.vDraw')}</h4>
                    </>
                  )}
                </div>
                <p className="battle-verdict-desc">
                  {battleResult.winner === 'player'
                    ? battleResult.isTiebreaker
                      ? t('battle.dWinTie', { player: playerXp, n: pieces })
                      : t('battle.dWin', {
                          bot: selectedBot.name,
                          player: playerXp,
                          botTotal: botXp,
                          n: pieces,
                        })
                    : battleResult.winner === 'bot'
                      ? battleResult.isTiebreaker
                        ? t('battle.dLoseTie', { bot: selectedBot.name, player: playerXp })
                        : t('battle.dLose', {
                            bot: selectedBot.name,
                            player: playerXp,
                            botTotal: botXp,
                          })
                      : t('battle.dDraw', { player: playerXp })}
                </p>
              </div>
            )}
          </div>

          {/* Grilla de 2N piezas en juego (resultado final) */}
          {phase === 'finished' && battleResult && (
            <div className="battle-results-loot">
              <div className="battle-results-title">
                {t('battle.lootTitle', { n: battleResult.rounds.length * 2 })}
              </div>
              <div className="battle-items-grid">
                {battleResult.rounds.flatMap((rnd) => [
                  <div key={`r-${rnd.round}-player`} className="battle-result-item-card">
                    {rnd.playerItem.image ? (
                      <img
                        src={rnd.playerItem.image}
                        alt={rnd.playerItem.name}
                        className="battle-result-item-img"
                      />
                    ) : (
                      <div className="reel-item-blank" style={{ width: 40, height: 30 }} />
                    )}
                    <div className="battle-result-item-info">
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '0.25rem',
                        }}
                      >
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                          {t('battle.roundYou', { n: rnd.round })}
                        </span>
                        <SkinGradeBadge item={rnd.playerItem} size="xs" />
                      </div>
                      <span className="battle-result-item-name" title={rnd.playerItem.name}>
                        {rnd.playerItem.name}
                      </span>
                      <span className="battle-result-item-val">
                        {usdAsXp(rnd.playerItem.valueUsd)} XP
                      </span>
                    </div>
                  </div>,
                  <div key={`r-${rnd.round}-bot`} className="battle-result-item-card">
                    {rnd.botItem.image ? (
                      <img
                        src={rnd.botItem.image}
                        alt={rnd.botItem.name}
                        className="battle-result-item-img"
                      />
                    ) : (
                      <div className="reel-item-blank" style={{ width: 40, height: 30 }} />
                    )}
                    <div className="battle-result-item-info">
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '0.25rem',
                        }}
                      >
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                          {t('battle.roundBot', { n: rnd.round, name: selectedBot.name })}
                        </span>
                        <SkinGradeBadge item={rnd.botItem} size="xs" />
                      </div>
                      <span className="battle-result-item-name" title={rnd.botItem.name}>
                        {rnd.botItem.name}
                      </span>
                      <span className="battle-result-item-val">
                        {usdAsXp(rnd.botItem.valueUsd)} XP
                      </span>
                    </div>
                  </div>,
                ])}
              </div>
            </div>
          )}

          {/* Controls and Selectors (when idle) */}
          {phase === 'idle' && (
            <div>
              {/* Selector de Rondas */}
              <div className="rounds-selector-group">
                <h4
                  style={{
                    display: 'block',
                    fontSize: 'var(--text-sm)',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    marginBottom: '0.375rem',
                  }}
                >
                  {t('battle.roundsLabel')}
                </h4>
                <div className="rounds-btn-row">
                  {([1, 3, 5] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        soundFX.ui('select');
                        setSelectedRounds(r);
                      }}
                      aria-pressed={selectedRounds === r}
                      className={`rounds-btn${selectedRounds === r ? ' is-active' : ''}`}
                    >
                      {r} {t(r === 1 ? 'battle.roundOne' : 'battle.roundOther')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bot Selector */}
              <div style={{ marginBottom: '1.25rem' }}>
                <div
                  role="heading"
                  aria-level={4}
                  style={{
                    display: 'block',
                    fontSize: 'var(--text-sm)',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    marginBottom: '0.375rem',
                  }}
                >
                  {t('battle.pickOpponent')}
                </div>
                <div className="bot-selector-grid">
                  {BOTS.map((bot) => (
                    <button
                      key={bot.id}
                      type="button"
                      // Mientras se prepara el giro el servidor ya resolvió contra este bot:
                      // cambiarlo ahora haría que el veredicto nombrara a otro.
                      disabled={loading}
                      onClick={() => {
                        soundFX.ui('select');
                        setSelectedBot(bot);
                      }}
                      aria-pressed={selectedBot.id === bot.id}
                      className={`bot-card${selectedBot.id === bot.id ? ' selected' : ''}`}
                    >
                      <span className="bot-card-icon">{renderBotIcon(bot.avatar, 18)}</span>
                      <div className="bot-card-info">
                        <div className="bot-card-name">{bot.name}</div>
                        <div className="bot-card-title">
                          {t(`bot.${bot.id}.title` as MessageKey)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="bot-quote">
                  &ldquo;{t(`bot.${selectedBot.id}.quote` as MessageKey)}&rdquo;
                </div>
              </div>

              {/* Battle Price Info */}
              <div className="battle-cost-summary">
                <div>
                  <span className="battle-cost-label">
                    {t('battle.costLabel', {
                      n: selectedRounds,
                      unit: t(selectedRounds === 1 ? 'battle.roundOne' : 'battle.roundOther'),
                      extra: keyCost > 0 ? t('battle.extraKey') : '',
                    })}
                  </span>
                  <span className="battle-cost-val">{fmtXp(totalCost)} XP</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span className="battle-cost-label">{t('battle.balance')}</span>
                  <span className={`battle-cost-val ${canAfford ? 'affordable' : 'unaffordable'}`}>
                    {fmtXp(userBalance)} XP
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="battle-actions">
            {phase === 'spinning' && (
              <button
                type="button"
                onClick={handleSkip}
                className="btn btn-secondary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.375rem',
                }}
              >
                <IconFastForward size={16} /> {t('battle.skip')}
              </button>
            )}

            {phase === 'finished' && (
              <>
                <button type="button" onClick={onClose} className="btn btn-secondary">
                  {t('battle.close')}
                </button>
                <button
                  ref={rematchButtonRef}
                  type="button"
                  onClick={resetForRematch}
                  className="btn btn-primary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.375rem',
                  }}
                >
                  <IconSwords size={16} /> {t('battle.rematch')}
                </button>
              </>
            )}

            {phase === 'idle' && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="btn btn-secondary"
                >
                  {t('common.cancel')}
                </button>

                <button
                  type="button"
                  ref={startButtonRef}
                  onClick={startBattle}
                  disabled={!canAfford || loading}
                  className="btn btn-primary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <IconSwords size={16} />
                  {loading
                    ? t('battle.preparing')
                    : canAfford
                      ? t('battle.start', { xp: fmtXp(totalCost) })
                      : t('rw.notEnoughXp')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
