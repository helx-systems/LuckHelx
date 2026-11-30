import { randomUUID } from 'crypto';
import { rollFloatForSkin } from './cs2-float';
import type { Db } from './db';
import { translate } from './i18n';
import { type ChestItem, pickChestItem } from './rewards';
import { getChestPool, getRewardById } from './rewards-store';
import {
  effectiveKeyCostUnits,
  getLanguage,
  getSaleEconomy,
  getXpBalance,
  incrementXpBalance,
} from './settings-store';
import { formatXp } from './xp';

export interface CaseBattleBot {
  id: string;
  name: string;
  title: string;
  avatar: string;
  personality: string;
}

export const BOTS: CaseBattleBot[] = [
  {
    id: 'bot-gaben',
    name: 'Lord Gaben',
    title: 'El Patriarca del Drop',
    avatar: 'crown',
    personality: 'Estos cuchillos toman tiempo, pero la paciencia siempre rinde.',
  },
  {
    id: 'bot-clucky',
    name: 'Clucky',
    title: 'Táctico de Banana',
    avatar: 'target',
    personality: 'Entrada agresiva en Mirage y reflejos calibrados.',
  },
  {
    id: 'bot-neo',
    name: 'Neo-Sniper',
    title: 'El Francotirador Silencioso',
    avatar: 'crosshair',
    personality: 'Un disparo, un objetivo. La matemática del drop es exacta.',
  },
  {
    id: 'bot-jarvis',
    name: 'Jarvis AI',
    title: 'Algoritmo Cuántico',
    avatar: 'cpu',
    personality: 'Cálculo probabilístico optimizado sobre 14 millones de variantes.',
  },
  {
    id: 'bot-boris',
    name: 'Boris Rush-B',
    title: 'Defensa Firme',
    avatar: 'shield',
    personality: 'Control de ángulo y presión constante.',
  },
];

export { TIER_FALLBACK_USD } from './skin-prices';

import { getDeterministicSkinPrice } from './skin-prices';

export function getBattleItemValue(db: Db, name: string, rarity: string | null): number {
  const row = db.prepare('SELECT usd FROM skin_prices WHERE name = ?').get(name) as
    | { usd: number | null }
    | undefined;
  if (row && typeof row.usd === 'number' && Number.isFinite(row.usd) && row.usd > 0) {
    return row.usd;
  }
  return getDeterministicSkinPrice(name, rarity);
}

export type BattleWinner = 'player' | 'bot' | 'tie';

export interface BattleItemResult {
  id: string;
  name: string;
  rarity: string | null;
  image: string | null;
  rarityColor: string | null;
  valueUsd: number;
}

export interface BattleRound {
  round: number;
  playerItem: BattleItemResult;
  botItem: BattleItemResult;
}

export interface CaseBattleResult {
  battleId: string;
  chestId: string;
  chestName: string;
  chestImage: string | null;
  bot: CaseBattleBot;
  playerItem: BattleItemResult;
  botItem: BattleItemResult;
  rounds: BattleRound[];
  playerTotalUsd: number;
  botTotalUsd: number;
  winner: BattleWinner;
  isTiebreaker?: boolean;
  xpSpent: number;
  createdAt: string;
}

export interface ExecuteCaseBattleInput {
  chestId: string;
  botId?: string;
  operationId?: string;
  rounds?: number;
  rand?: () => number;
  overridePlayerItem?: ChestItem;
  overrideBotItem?: ChestItem;
  overridePlayerItems?: ChestItem[];
  overrideBotItems?: ChestItem[];
  allowTie?: boolean;
}

export interface CaseBattleRow {
  id: string;
  chest_id: string;
  chest_name: string;
  bot_id: string;
  bot_name: string;
  player_item_id: string;
  player_item_name: string;
  player_item_rarity: string | null;
  player_item_image: string | null;
  player_item_value: number;
  bot_item_id: string;
  bot_item_name: string;
  bot_item_rarity: string | null;
  bot_item_image: string | null;
  bot_item_value: number;
  winner: BattleWinner;
  xp_spent: number;
  created_at: string;
  rounds_json?: string | null;
}

export function listCaseBattles(db: Db, limit = 20): CaseBattleRow[] {
  return db
    .prepare('SELECT * FROM case_battles ORDER BY created_at DESC, rowid DESC LIMIT ?')
    .all(limit) as CaseBattleRow[];
}

export function executeCaseBattle(db: Db, input: ExecuteCaseBattleInput): CaseBattleResult {
  if (input.rounds !== undefined) {
    if (
      typeof input.rounds !== 'number' ||
      !Number.isInteger(input.rounds) ||
      input.rounds < 1 ||
      input.rounds > 5
    ) {
      throw new Error('cantidad de rondas invalida (debe ser un entero entre 1 y 5)');
    }
  }
  const roundsCount = input.rounds ?? 1;

  if (input.operationId) {
    const existing = db.prepare('SELECT * FROM case_battles WHERE id = ?').get(input.operationId) as
      | CaseBattleRow
      | undefined;

    if (existing) {
      const bot = BOTS.find((b) => b.id === existing.bot_id) ?? {
        id: existing.bot_id,
        name: existing.bot_name,
        title: 'Contrincante',
        avatar: 'bot',
        personality: 'Desafiante en la arena.',
      };
      const chest = getRewardById(db, existing.chest_id);

      let rounds: BattleRound[];
      if (existing.rounds_json) {
        // Sin catch: un rounds_json corrupto es un error de datos y tiene que verse.
        rounds = JSON.parse(existing.rounds_json) as BattleRound[];
      } else {
        rounds = [
          {
            round: 1,
            playerItem: {
              id: existing.player_item_id,
              name: existing.player_item_name,
              rarity: existing.player_item_rarity,
              image: existing.player_item_image,
              rarityColor: null,
              valueUsd: existing.player_item_value,
            },
            botItem: {
              id: existing.bot_item_id,
              name: existing.bot_item_name,
              rarity: existing.bot_item_rarity,
              image: existing.bot_item_image,
              rarityColor: null,
              valueUsd: existing.bot_item_value,
            },
          },
        ];
      }

      const playerTotalCents = rounds.reduce(
        (sum, r) => sum + Math.round(r.playerItem.valueUsd * 100),
        0
      );
      const botTotalCents = rounds.reduce(
        (sum, r) => sum + Math.round(r.botItem.valueUsd * 100),
        0
      );

      const firstRound = rounds[0];
      const playerItem = firstRound?.playerItem ?? {
        id: existing.player_item_id,
        name: existing.player_item_name,
        rarity: existing.player_item_rarity,
        image: existing.player_item_image,
        rarityColor: null,
        valueUsd: existing.player_item_value,
      };
      const botItem = firstRound?.botItem ?? {
        id: existing.bot_item_id,
        name: existing.bot_item_name,
        rarity: existing.bot_item_rarity,
        image: existing.bot_item_image,
        rarityColor: null,
        valueUsd: existing.bot_item_value,
      };

      return {
        battleId: existing.id,
        chestId: existing.chest_id,
        chestName: existing.chest_name,
        chestImage: chest?.image ?? null,
        bot,
        playerItem,
        botItem,
        rounds,
        playerTotalUsd: playerTotalCents / 100,
        botTotalUsd: botTotalCents / 100,
        winner: existing.winner,
        isTiebreaker: existing.winner !== 'tie' && playerTotalCents === botTotalCents,
        xpSpent: existing.xp_spent,
        createdAt: existing.created_at,
      };
    }
  }

  const chest = getRewardById(db, input.chestId);
  if (chest?.type !== 'chest') {
    throw new Error('cofre no encontrado');
  }

  const pool = getChestPool(db, chest.id);
  if (pool.length === 0) {
    throw new Error('no hay objetos definidos para este cofre');
  }

  let selectedBot: CaseBattleBot;
  if (input.botId) {
    const found = BOTS.find((b) => b.id === input.botId);
    if (!found) {
      throw new Error(`bot desconocido: ${input.botId}`);
    }
    selectedBot = found;
  } else {
    const randBotIndex = Math.floor((input.rand ? input.rand() : Math.random()) * BOTS.length);
    selectedBot = BOTS[randBotIndex] ?? BOTS[0];
  }

  const keyCost = effectiveKeyCostUnits(chest, getSaleEconomy(db).keyCostXpUnits);
  const costPerRound = chest.xp_cost + keyCost;
  const totalCost = costPerRound * roundsCount;

  const poolItems: ChestItem[] = pool.map((r) => ({
    id: r.id,
    name: r.name,
    rarity: r.rarity as 'common' | 'rare' | 'epic' | 'legendary',
  }));

  const battleId = input.operationId || randomUUID();
  const now = new Date().toISOString();

  let battleResult: CaseBattleResult | null = null;

  db.transaction(() => {
    const balance = getXpBalance(db);
    if (balance < totalCost) {
      throw new Error(
        translate(getLanguage(db), 'err.insufficientXp', {
          need: formatXp(totalCost, getLanguage(db)),
          have: formatXp(balance, getLanguage(db)),
        })
      );
    }

    incrementXpBalance(db, -totalCost);

    const rounds: BattleRound[] = [];
    let playerTotalCents = 0;
    let botTotalCents = 0;

    for (let r = 0; r < roundsCount; r++) {
      const playerPicked =
        input.overridePlayerItems?.[r] ??
        input.overridePlayerItem ??
        pickChestItem(poolItems, input.rand);
      const botPicked =
        input.overrideBotItems?.[r] ??
        input.overrideBotItem ??
        pickChestItem(poolItems, input.rand);

      const playerRow = pool.find((item) => item.id === playerPicked.id) ?? pool[0];
      const botRow = pool.find((item) => item.id === botPicked.id) ?? pool[0];

      const playerValue = getBattleItemValue(db, playerRow.name, playerRow.rarity);
      const botValue = getBattleItemValue(db, botRow.name, botRow.rarity);

      playerTotalCents += Math.round(playerValue * 100);
      botTotalCents += Math.round(botValue * 100);

      rounds.push({
        round: r + 1,
        playerItem: {
          id: playerRow.id,
          name: playerRow.name,
          rarity: playerRow.rarity,
          image: playerRow.image,
          rarityColor: playerRow.rarity_color,
          valueUsd: playerValue,
        },
        botItem: {
          id: botRow.id,
          name: botRow.name,
          rarity: botRow.rarity,
          image: botRow.image,
          rarityColor: botRow.rarity_color,
          valueUsd: botValue,
        },
      });
    }

    let winner: BattleWinner;
    let isTiebreaker = false;
    if (playerTotalCents > botTotalCents) {
      winner = 'player';
    } else if (botTotalCents > playerTotalCents) {
      winner = 'bot';
    } else if (input.allowTie) {
      winner = 'tie';
    } else {
      const tieRoll = input.rand ? input.rand() : Math.random();
      winner = tieRoll < 0.5 ? 'player' : 'bot';
      isTiebreaker = true;
    }

    // Ledger Impact in `redemptions`
    if (winner === 'player') {
      const victorySnapshot = isTiebreaker
        ? `${chest.name} (Case Battle - Victoria por Desempate)`
        : `${chest.name} (Case Battle)`;
      const botSnapshot = `Bot Loot: ${selectedBot.name} (Case Battle${isTiebreaker ? ' - Desempate' : ''})`;

      for (const round of rounds) {
        const playerFloat = rollFloatForSkin(round.playerItem.name);
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity, won_item_image, float_value)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          randomUUID(),
          chest.id,
          costPerRound,
          now,
          victorySnapshot,
          round.playerItem.id,
          round.playerItem.name,
          round.playerItem.rarity,
          round.playerItem.image,
          playerFloat
        );
      }

      for (const round of rounds) {
        const botFloat = rollFloatForSkin(round.botItem.name);
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity, won_item_image, float_value)
           VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          randomUUID(),
          chest.id,
          now,
          botSnapshot,
          round.botItem.id,
          round.botItem.name,
          round.botItem.rarity,
          round.botItem.image,
          botFloat
        );
      }
    } else if (winner === 'bot') {
      const defeatSnapshot = isTiebreaker
        ? `${chest.name} (Case Battle - Derrota por Desempate vs ${selectedBot.name})`
        : `${chest.name} (Case Battle - Derrota vs ${selectedBot.name})`;

      for (let r = 0; r < roundsCount; r++) {
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity, won_item_image, float_value)
           VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL)`
        ).run(randomUUID(), chest.id, costPerRound, now, defeatSnapshot);
      }
    } else {
      for (const round of rounds) {
        const tieFloat = rollFloatForSkin(round.playerItem.name);
        db.prepare(
          `INSERT INTO redemptions (id, reward_id, xp_spent, redeemed_at, reward_name_snapshot, won_item_id, won_item_name, won_item_rarity, won_item_image, float_value)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          randomUUID(),
          chest.id,
          costPerRound,
          now,
          `${chest.name} (Case Battle - Empate)`,
          round.playerItem.id,
          round.playerItem.name,
          round.playerItem.rarity,
          round.playerItem.image,
          tieFloat
        );
      }
    }

    const firstRound = rounds[0];
    const roundsJson = JSON.stringify(rounds);

    db.prepare(
      `INSERT INTO case_battles (
        id, chest_id, chest_name, bot_id, bot_name,
        player_item_id, player_item_name, player_item_rarity, player_item_image, player_item_value,
        bot_item_id, bot_item_name, bot_item_rarity, bot_item_image, bot_item_value,
        winner, xp_spent, created_at, rounds_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      battleId,
      chest.id,
      chest.name,
      selectedBot.id,
      selectedBot.name,
      firstRound.playerItem.id,
      firstRound.playerItem.name,
      firstRound.playerItem.rarity,
      firstRound.playerItem.image,
      firstRound.playerItem.valueUsd,
      firstRound.botItem.id,
      firstRound.botItem.name,
      firstRound.botItem.rarity,
      firstRound.botItem.image,
      firstRound.botItem.valueUsd,
      winner,
      totalCost,
      now,
      roundsJson
    );

    battleResult = {
      battleId,
      chestId: chest.id,
      chestName: chest.name,
      chestImage: chest.image ?? null,
      bot: selectedBot,
      playerItem: firstRound.playerItem,
      botItem: firstRound.botItem,
      rounds,
      playerTotalUsd: playerTotalCents / 100,
      botTotalUsd: botTotalCents / 100,
      winner,
      isTiebreaker,
      xpSpent: totalCost,
      createdAt: now,
    };
  })();

  if (!battleResult) {
    throw new Error('fallo en la transaccion de batalla');
  }

  return battleResult;
}
