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
import { BOTS, type CaseBattleBot, type CaseBattleResult } from '@/lib/case-battle';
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
import {
  prepareReelMedia,
  REEL_PREPARE_CAP_MS,
  REEL_UNLOCK_LEAD_MS,
} from '@/lib/chest-reel-sequence';
import { getCs2Color } from '@/lib/cs2-grade';
import { soundFX } from '@/lib/sound';
import { formatXp } from '@/lib/xp';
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

  // keyCost llega ya resuelto por caja (effectiveKeyCostUnits): 0 en las que no usan llave.
  const costPerRound = chest.xp_cost + keyCost;
  const totalCost = costPerRound * selectedRounds;
  const canAfford = userBalance >= totalCost;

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
    soundFX.playClick();
    titleRef.current?.focus();

    try {
      const operationId = crypto.randomUUID();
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
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Error al iniciar la batalla');
      }

      const result: CaseBattleResult = await res.json();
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
      if (!aliveRef.current) return;

      let unlockPlayed = false;

      const runRound = (roundIdx: number) => {
        if (!aliveRef.current || endedRef.current) return;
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
            if (!aliveRef.current || endedRef.current) return;
            if (roundIdx === 0 && !unlockPlayed) soundFX.playCaseUnlock();
            cancelTicksRef.current = soundFX.scheduleReelTicks(reelTickTimes(dur, curPReel));
            setResetting(false);
            setPlayerOffset(curPReel.targetOffset);
            setBotOffset(curBReel.targetOffset);
          });
        });

        timersRef.current.push(
          setTimeout(() => {
            if (!aliveRef.current || endedRef.current) return;
            cancelTicksRef.current?.();
            cancelTicksRef.current = null;

            // Al frenar el carrete: sube el marcador y suena playReveal
            const rarities: string[] = [];
            if (curRound.playerItem.rarity) rarities.push(curRound.playerItem.rarity);
            if (curRound.botItem.rarity) rarities.push(curRound.botItem.rarity);
            if (rarities.length > 0) {
              soundFX.playReveal(highestRarity(rarities));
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
              timersRef.current.push(
                setTimeout(() => {
                  runRound(roundIdx + 1);
                }, 1000)
              );
            } else {
              setPhase('finished');
              endBattleAudio(result);
            }
          }, dur + 100)
        );
      };

      // Desbloqueo solo en la ronda 1
      stopUnlockRef.current = soundFX.playCaseUnlockClip();
      unlockPlayed = stopUnlockRef.current !== null;
      if (unlockPlayed) {
        timersRef.current.push(setTimeout(() => runRound(0), REEL_UNLOCK_LEAD_MS));
      } else {
        runRound(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado');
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
        if (result.winner === 'player') soundFX.playBattleVictory();
        else if (result.winner === 'bot') soundFX.playBattleDefeat();
        else soundFX.playClick();
      }, JINGLE_DELAY_MS)
    );
  }

  function handleSkip() {
    setSkip(true);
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
                Batalla de cajas {selectedRounds > 1 ? `${selectedRounds} rondas` : '1v1'}
                <span className="battle-tag">El ganador se lo lleva todo</span>
              </h2>
              <p className="battle-subtitle">Duelo en tiempo real contra contrincante simulado</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => (phase === 'spinning' ? handleSkip() : onClose())}
            className="btn"
            style={{
              padding: '0.4rem',
              borderRadius: '4px',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label={phase === 'spinning' ? 'Saltar animación' : 'Cerrar modal'}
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
                Ronda {currentRoundIndex + 1} de {battleResult?.rounds.length ?? selectedRounds}
              </div>
              <div className="battle-running-totals">
                <div className="battle-total-col">
                  <span className="battle-total-label">Tú (valor estimado):</span>
                  <span className="battle-total-value">${playerRunningTotal.toFixed(2)} USD</span>
                </div>
                <div className="battle-total-col">
                  <span className="battle-total-label">{selectedBot.name} (valor estimado):</span>
                  <span className="battle-total-value">${botRunningTotal.toFixed(2)} USD</span>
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
                  <span className="battle-combatant-name">Tú</span>
                </div>
                {phase === 'finished' && battleResult && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span className="battle-combatant-value">
                      ${battleResult.playerTotalUsd.toFixed(2)} USD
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
                          {isLegendary ? 'Objeto especial' : item.name}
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
                  <span className="battle-combatant-title">({selectedBot.title})</span>
                </div>
                {phase === 'finished' && battleResult && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span className="battle-combatant-value">
                      ${battleResult.botTotalUsd.toFixed(2)} USD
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
                          {isLegendary ? 'Objeto especial' : item.name}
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
                          ? 'Victoria en Muerte Súbita (Desempate 50/50)'
                          : `Victoria: Obtienes las ${battleResult.rounds.length * 2} piezas`}
                      </h4>
                    </>
                  ) : battleResult.winner === 'bot' ? (
                    <>
                      <IconClose size={18} color="var(--error)" />
                      <h4>
                        {battleResult.isTiebreaker
                          ? 'Derrota en Muerte Súbita (Desempate 50/50)'
                          : `Derrota: El contrincante se lleva las ${battleResult.rounds.length * 2} piezas`}
                      </h4>
                    </>
                  ) : (
                    <>
                      <IconScale size={18} color="var(--text-muted)" />
                      <h4>Empate: Cada participante conserva sus drops</h4>
                    </>
                  )}
                </div>
                <p className="battle-verdict-desc">
                  {battleResult.winner === 'player'
                    ? battleResult.isTiebreaker
                      ? `Desempate 50/50 a tu favor: ambos acumularon valor estimado equivalente ($${battleResult.playerTotalUsd.toFixed(
                          2
                        )} USD), pero la tirada te otorgó las ${battleResult.rounds.length * 2} piezas en tu inventario.`
                      : `Tu total superó al de ${selectedBot.name} en valor estimado ($${battleResult.playerTotalUsd.toFixed(
                          2
                        )} vs $${battleResult.botTotalUsd.toFixed(2)} USD). Las ${battleResult.rounds.length * 2} piezas han sido acreditadas en tu inventario.`
                    : battleResult.winner === 'bot'
                      ? battleResult.isTiebreaker
                        ? `Desempate Coinflip a favor de ${selectedBot.name}. Ambos acumularon valor estimado equivalente ($${battleResult.playerTotalUsd.toFixed(
                            2
                          )} USD), y el bot se llevó el pozo.`
                        : `${selectedBot.name} acumuló mayor valor estimado ($${battleResult.botTotalUsd.toFixed(
                            2
                          )} vs $${battleResult.playerTotalUsd.toFixed(2)} USD). Costo debitado sin premio.`
                      : `Ambos acumularon valor estimado equivalente ($${battleResult.playerTotalUsd.toFixed(
                          2
                        )} USD). Conservas tus recompensas en el inventario.`}
                </p>
              </div>
            )}
          </div>

          {/* Grilla de 2N piezas en juego (resultado final) */}
          {phase === 'finished' && battleResult && (
            <div className="battle-results-loot">
              <div className="battle-results-title">
                Piezas en Juego ({battleResult.rounds.length * 2} piezas - valor estimado):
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
                          gap: '0.3rem',
                        }}
                      >
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                          R{rnd.round} Tú:
                        </span>
                        <SkinGradeBadge item={rnd.playerItem} size="xs" />
                      </div>
                      <span className="battle-result-item-name" title={rnd.playerItem.name}>
                        {rnd.playerItem.rarity === 'legendary'
                          ? '★ Objeto especial'
                          : rnd.playerItem.name}
                      </span>
                      <span className="battle-result-item-val">
                        ${rnd.playerItem.valueUsd.toFixed(2)} USD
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
                          gap: '0.3rem',
                        }}
                      >
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                          R{rnd.round} {selectedBot.name}:
                        </span>
                        <SkinGradeBadge item={rnd.botItem} size="xs" />
                      </div>
                      <span className="battle-result-item-name" title={rnd.botItem.name}>
                        {rnd.botItem.rarity === 'legendary'
                          ? '★ Objeto especial'
                          : rnd.botItem.name}
                      </span>
                      <span className="battle-result-item-val">
                        ${rnd.botItem.valueUsd.toFixed(2)} USD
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
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    marginBottom: '0.4rem',
                  }}
                >
                  Número de rondas:
                </h4>
                <div className="rounds-btn-row">
                  {([1, 3, 5] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        soundFX.playClick();
                        setSelectedRounds(r);
                      }}
                      aria-pressed={selectedRounds === r}
                      className={`rounds-btn${selectedRounds === r ? ' is-active' : ''}`}
                    >
                      {r} {r === 1 ? 'ronda' : 'rondas'}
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
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    marginBottom: '0.4rem',
                  }}
                >
                  Elige a tu contendiente:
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
                        soundFX.playClick();
                        setSelectedBot(bot);
                      }}
                      aria-pressed={selectedBot.id === bot.id}
                      className={`bot-card${selectedBot.id === bot.id ? ' selected' : ''}`}
                    >
                      <span className="bot-card-icon">{renderBotIcon(bot.avatar, 18)}</span>
                      <div className="bot-card-info">
                        <div className="bot-card-name">{bot.name}</div>
                        <div className="bot-card-title">{bot.title}</div>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="bot-quote">&ldquo;{selectedBot.personality}&rdquo;</div>
              </div>

              {/* Battle Price Info */}
              <div className="battle-cost-summary">
                <div>
                  <span className="battle-cost-label">
                    Costo de inscripción ({selectedRounds}{' '}
                    {selectedRounds === 1 ? 'ronda' : 'rondas'}
                    {keyCost > 0 ? ', cofre + llave' : ''}):
                  </span>
                  <span className="battle-cost-val">{formatXp(totalCost)} XP</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span className="battle-cost-label">Tu saldo actual:</span>
                  <span className={`battle-cost-val ${canAfford ? 'affordable' : 'unaffordable'}`}>
                    {formatXp(userBalance)} XP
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
                  gap: '0.4rem',
                }}
              >
                <IconFastForward size={16} /> Saltar giro
              </button>
            )}

            {phase === 'finished' && (
              <>
                <button type="button" onClick={onClose} className="btn btn-secondary">
                  Cerrar
                </button>
                <button
                  ref={rematchButtonRef}
                  type="button"
                  onClick={resetForRematch}
                  className="btn btn-primary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <IconSwords size={16} /> Revancha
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
                  Cancelar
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
                    ? 'Preparando duelo...'
                    : canAfford
                      ? `Iniciar duelo (${formatXp(totalCost)} XP)`
                      : 'XP insuficiente'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
