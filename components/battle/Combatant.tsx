'use client';

import type { ReactNode, RefObject } from 'react';
import { useI18n } from '@/components/I18nProvider';
import type { CaseBattleResult } from '@/lib/case-battle';
import { CELL_GAP, type ReelChestItem, SPIN_EASING, WINNER_INDEX } from '@/lib/chest-reel';
import { getCs2Color } from '@/lib/cs2-grade';
import { toXpUnits } from '@/lib/xp';

/** Un lado del duelo: quien juega, cuanto junto y su carrete. */
export default function Combatant({
  side,
  identity,
  result,
  viewportRef,
  items,
  offset,
  cellWidth,
  transitionMs,
}: {
  side: 'player' | 'bot';
  identity: ReactNode;
  /** Null hasta que la batalla termina. */
  result: CaseBattleResult | null;
  viewportRef: RefObject<HTMLDivElement>;
  items: ReelChestItem[];
  offset: number;
  cellWidth: number;
  /** Null: la tira salta a `offset` sin animar. */
  transitionMs: number | null;
}) {
  const { t, fmtXp } = useI18n();
  const outcome =
    !result || result.winner === 'tie' ? '' : result.winner === side ? ' is-winner' : ' is-loser';
  return (
    <div className={`battle-combatant-card${outcome}`}>
      <div className="battle-combatant-header">
        <div className="battle-combatant-identity">{identity}</div>
        {result && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
            <span className="battle-combatant-value">
              {fmtXp(toXpUnits(side === 'player' ? result.playerTotalUsd : result.botTotalUsd))} XP
            </span>
          </div>
        )}
      </div>

      {/* Reel */}
      <div
        className="reel-viewport battle-reel-viewport"
        ref={viewportRef}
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
            transform: `translateX(-${offset}px)`,
            transition:
              transitionMs !== null ? `transform ${transitionMs}ms ${SPIN_EASING}` : 'none',
          }}
        >
          {items.map((item, idx) => {
            const isLegendary = item.rarity === 'legendary';
            const isWinner = result !== null && idx === WINNER_INDEX;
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
  );
}
