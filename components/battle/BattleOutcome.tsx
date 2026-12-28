'use client';

import { useI18n } from '@/components/I18nProvider';
import { IconCheck, IconClose, IconScale } from '@/components/Icons';
import SkinGradeBadge from '@/components/SkinGradeBadge';
import type { CaseBattleResult } from '@/lib/case-battle';
import { toXpUnits } from '@/lib/xp';

type Round = CaseBattleResult['rounds'][number];

export function BattleVerdict({ result, botName }: { result: CaseBattleResult; botName: string }) {
  const { t, fmtXp } = useI18n();
  const pieces = result.rounds.length * 2;
  const playerXp = fmtXp(toXpUnits(result.playerTotalUsd));
  const botXp = fmtXp(toXpUnits(result.botTotalUsd));

  return (
    <div className={`battle-verdict-card ${result.winner}`}>
      <div className="battle-verdict-head">
        {result.winner === 'player' ? (
          <>
            <IconCheck size={18} color="var(--accent-primary)" />
            <h4>{result.isTiebreaker ? t('battle.vWinTie') : t('battle.vWin', { n: pieces })}</h4>
          </>
        ) : result.winner === 'bot' ? (
          <>
            <IconClose size={18} color="var(--error)" />
            <h4>{result.isTiebreaker ? t('battle.vLoseTie') : t('battle.vLose', { n: pieces })}</h4>
          </>
        ) : (
          <>
            <IconScale size={18} color="var(--text-muted)" />
            <h4>{t('battle.vDraw')}</h4>
          </>
        )}
      </div>
      <p className="battle-verdict-desc">
        {result.winner === 'player'
          ? result.isTiebreaker
            ? t('battle.dWinTie', { player: playerXp, n: pieces })
            : t('battle.dWin', {
                bot: botName,
                player: playerXp,
                botTotal: botXp,
                n: pieces,
              })
          : result.winner === 'bot'
            ? result.isTiebreaker
              ? t('battle.dLoseTie', { bot: botName, player: playerXp })
              : t('battle.dLose', {
                  bot: botName,
                  player: playerXp,
                  botTotal: botXp,
                })
            : t('battle.dDraw', { player: playerXp })}
      </p>
    </div>
  );
}

/** Las 2N piezas en juego, par por ronda. */
export function BattleLoot({ rounds, botName }: { rounds: Round[]; botName: string }) {
  const { t } = useI18n();
  return (
    <div className="battle-results-loot">
      <div className="battle-results-title">{t('battle.lootTitle', { n: rounds.length * 2 })}</div>
      <div className="battle-items-grid">
        {rounds.flatMap((rnd) => [
          <LootCard
            key={`r-${rnd.round}-player`}
            item={rnd.playerItem}
            label={t('battle.roundYou', { n: rnd.round })}
          />,
          <LootCard
            key={`r-${rnd.round}-bot`}
            item={rnd.botItem}
            label={t('battle.roundBot', { n: rnd.round, name: botName })}
          />,
        ])}
      </div>
    </div>
  );
}

function LootCard({ item, label }: { item: Round['playerItem']; label: string }) {
  const { fmtXp } = useI18n();
  return (
    <div className="battle-result-item-card">
      {item.image ? (
        <img src={item.image} alt={item.name} className="battle-result-item-img" />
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
          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{label}</span>
          <SkinGradeBadge item={item} size="xs" />
        </div>
        <span className="battle-result-item-name" title={item.name}>
          {item.name}
        </span>
        <span className="battle-result-item-val">{fmtXp(toXpUnits(item.valueUsd))} XP</span>
      </div>
    </div>
  );
}
