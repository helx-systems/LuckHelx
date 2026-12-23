import { backfillTaskCompletions, type Db, XP_SCALE_KEY } from './db';
import { getDeepseekKey, setDeepseekKey } from './settings-store';
import { XP_SCALE } from './xp';

export interface BackupData {
  // 2 agregó item_sales y skin_prices, y las columnas de snapshot de redemptions.
  // 3 cambió la unidad del XP: de entero a centésimas enteras (ver lib/xp.ts).
  //
  // Los respaldos viejos se siguen restaurando. La versión es la única forma de saber en
  // qué escala vienen los montos, y sin ella restaurar un archivo de ayer dejaría el
  // saldo cien veces chico sin que nada avise.
  version: 1 | 2 | 3;
  exportedAt: string;
  meta: { key: string; value: string }[];
  tasks: Record<string, unknown>[];
  rewards: Record<string, unknown>[];
  // Opcional: los backups exportados antes de las cajas de CS2 no traen esta tabla.
  chestContents?: Record<string, unknown>[];
  redemptions: Record<string, unknown>[];
  // Opcionales por lo mismo: no existían en los respaldos version 1.
  itemSales?: Record<string, unknown>[];
  skinPrices?: Record<string, unknown>[];
  tradeUps?: Record<string, unknown>[];
  questClaims?: Record<string, unknown>[];
  dailySpins?: Record<string, unknown>[];
  // Opcionales sin subir la version: llegaron despues del cambio de escala y ya nacieron en
  // unidades, asi que un respaldo version 3 sin ellas se restaura igual.
  caseBattles?: Record<string, unknown>[];
  upgrades?: Record<string, unknown>[];
  provablyFairSeeds?: Record<string, unknown>[];
  premierRatings?: Record<string, unknown>[];
  taskCompletions?: Record<string, unknown>[];
}

export function exportBackup(db: Db): BackupData {
  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    // La clave de API es un secreto: no viaja en el archivo.
    meta: db.prepare("SELECT * FROM meta WHERE key <> 'deepseek_api_key'").all() as {
      key: string;
      value: string;
    }[],
    tasks: db.prepare('SELECT * FROM tasks').all() as Record<string, unknown>[],
    rewards: db.prepare('SELECT * FROM rewards').all() as Record<string, unknown>[],
    chestContents: db.prepare('SELECT * FROM chest_contents').all() as Record<string, unknown>[],
    redemptions: db.prepare('SELECT * FROM redemptions').all() as Record<string, unknown>[],
    itemSales: db.prepare('SELECT * FROM item_sales').all() as Record<string, unknown>[],
    skinPrices: db.prepare('SELECT * FROM skin_prices').all() as Record<string, unknown>[],
    tradeUps: db.prepare('SELECT * FROM trade_ups').all() as Record<string, unknown>[],
    questClaims: db.prepare('SELECT * FROM quest_claims').all() as Record<string, unknown>[],
    dailySpins: db.prepare('SELECT * FROM daily_spins').all() as Record<string, unknown>[],
    caseBattles: db.prepare('SELECT * FROM case_battles').all() as Record<string, unknown>[],
    upgrades: db.prepare('SELECT * FROM upgrades').all() as Record<string, unknown>[],
    // Incluye la semilla activa en claro. El respaldo es un archivo del usuario sobre su
    // propia base; sin ella, las tiradas firmadas con esa semilla no se podrian verificar.
    provablyFairSeeds: db.prepare('SELECT * FROM provably_fair_seeds').all() as Record<
      string,
      unknown
    >[],
    premierRatings: db.prepare('SELECT * FROM premier_ratings').all() as Record<string, unknown>[],
    taskCompletions: db.prepare('SELECT * FROM task_completions').all() as Record<
      string,
      unknown
    >[],
  };
}

function isPlainObjectArray(value: unknown): value is Record<string, unknown>[] {
  return (
    Array.isArray(value) &&
    value.every((v) => typeof v === 'object' && v !== null && !Array.isArray(v))
  );
}

// Only accepts the exact shape exportBackup produces — this is a full-replace
// restore for a single-user local app, not a general-purpose import format.
export function isValidBackup(value: unknown): value is BackupData {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    (v.version === 1 || v.version === 2 || v.version === 3) &&
    typeof v.exportedAt === 'string' &&
    isPlainObjectArray(v.meta) &&
    isPlainObjectArray(v.tasks) &&
    isPlainObjectArray(v.rewards) &&
    (v.chestContents === undefined || isPlainObjectArray(v.chestContents)) &&
    isPlainObjectArray(v.redemptions) &&
    (v.itemSales === undefined || isPlainObjectArray(v.itemSales)) &&
    (v.skinPrices === undefined || isPlainObjectArray(v.skinPrices)) &&
    (v.tradeUps === undefined || isPlainObjectArray(v.tradeUps)) &&
    (v.questClaims === undefined || isPlainObjectArray(v.questClaims)) &&
    (v.dailySpins === undefined || isPlainObjectArray(v.dailySpins)) &&
    (v.caseBattles === undefined || isPlainObjectArray(v.caseBattles)) &&
    (v.upgrades === undefined || isPlainObjectArray(v.upgrades)) &&
    (v.provablyFairSeeds === undefined || isPlainObjectArray(v.provablyFairSeeds)) &&
    (v.premierRatings === undefined || isPlainObjectArray(v.premierRatings)) &&
    (v.taskCompletions === undefined || isPlainObjectArray(v.taskCompletions))
  );
}

// Los montos de XP de un respaldo anterior a la version 3 vienen en XP entero. Se
// escalan al insertar, una sola vez, y la restauracion deja marcada la escala nueva: sin
// eso la migracion de arranque los volveria a multiplicar.
const XP_COLUMNS: Record<string, readonly string[]> = {
  tasks: ['xp_value'],
  rewards: ['xp_cost'],
  redemptions: ['xp_spent'],
  item_sales: ['xp_credited'],
};

const XP_META_KEYS = ['xp_balance', 'key_cost_xp'];

function scaleRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const scaled = { ...row };

  for (const column of XP_COLUMNS[table] ?? []) {
    const value = scaled[column];
    if (typeof value === 'number') scaled[column] = Math.round(value * XP_SCALE);
  }

  if (table === 'meta' && XP_META_KEYS.includes(String(scaled.key))) {
    scaled.value = String(Math.round(Number(scaled.value) * XP_SCALE));
  }

  return scaled;
}

function insertRow(db: Db, table: string, row: Record<string, unknown>): void {
  const columnsByTable: Record<string, readonly string[]> = {
    meta: ['key', 'value'],
    tasks: [
      'id',
      'title',
      'description',
      'description_normalized',
      'category',
      'recurrence',
      'due_date',
      'ai_rationale',
      'xp_value',
      'xp_reasoning',
      'status',
      'created_at',
      'completed_at',
    ],
    rewards: [
      'id',
      'type',
      'name',
      'xp_cost',
      'rarity',
      'image',
      'rarity_color',
      'created_at',
      'requires_key',
    ],
    chest_contents: ['chest_id', 'chest_item_id'],
    redemptions: [
      'id',
      'reward_id',
      'xp_spent',
      'redeemed_at',
      // El historial guarda copia del nombre y del objeto ganado. Sin estas columnas acá,
      // restaurar un respaldo devolvía cada canje de cofre sin el arma que salió.
      'reward_name_snapshot',
      'won_item_id',
      'won_item_name',
      'won_item_rarity',
      'won_item_image',
      'float_value',
    ],
    item_sales: [
      'id',
      'item_id',
      'item_name',
      'item_rarity',
      'item_image',
      'unit_usd',
      'xp_credited',
      'sold_at',
      'redemption_id',
    ],
    skin_prices: ['name', 'usd', 'wear', 'fetched_at'],
    trade_ups: ['id', 'target_rarity', 'result_reward_id', 'created_at'],
    quest_claims: ['id', 'quest_id', 'claimed_date', 'xp_awarded', 'claimed_at'],
    daily_spins: ['id', 'spin_date', 'reward_type', 'xp_awarded', 'spun_at'],
    case_battles: [
      'id',
      'chest_id',
      'chest_name',
      'bot_id',
      'bot_name',
      'player_item_id',
      'player_item_name',
      'player_item_rarity',
      'player_item_image',
      'player_item_value',
      'bot_item_id',
      'bot_item_name',
      'bot_item_rarity',
      'bot_item_image',
      'bot_item_value',
      'winner',
      'xp_spent',
      'created_at',
      'rounds_json',
    ],
    upgrades: [
      'id',
      'user_id',
      'input_items_json',
      'input_value_cents',
      'xp_spent_cents',
      'total_in_cents',
      'target_item_id',
      'target_item_name',
      'target_item_rarity',
      'target_item_image',
      'target_value_cents',
      'edge_rate',
      'win_probability',
      'sector_mode',
      'sector_start_angle',
      'sector_end_angle',
      'server_seed',
      'server_seed_hash',
      'client_seed',
      'nonce',
      'hmac_hash',
      'roll_float',
      'roll_angle',
      'outcome',
      'created_at',
    ],
    provably_fair_seeds: [
      'id',
      'server_seed',
      'server_seed_hash',
      'client_seed',
      'current_nonce',
      'status',
      'created_at',
      'revealed_at',
    ],
    premier_ratings: [
      'id',
      'rating',
      'raw_rating',
      'tier',
      'streak_multiplier',
      'decay_amount',
      'days_inactive',
      'recorded_date',
      'created_at',
    ],
    task_completions: [
      'id',
      'task_id',
      'title',
      'category',
      'rationale',
      'xp_awarded',
      'completed_at',
    ],
  };
  const allowedColumns = columnsByTable[table];
  if (!allowedColumns) {
    throw new Error(`tabla desconocida: ${table}`);
  }

  const columns = allowedColumns.filter((column) => Object.hasOwn(row, column));
  const placeholders = columns.map(() => '?').join(', ');
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`).run(
    ...columns.map((c) => row[c])
  );
}

// Wipes every table and reinserts the backup's rows, all inside one transaction —
// either the whole restore lands, or (on any bad row) none of it does.
export function restoreBackup(db: Db, backup: BackupData): void {
  const inOldXpScale = backup.version < 3;
  const put = (table: string, row: Record<string, unknown>) =>
    insertRow(db, table, inOldXpScale ? scaleRow(table, row) : row);

  const tx = db.transaction(() => {
    const currentKey = getDeepseekKey(db);
    // chest_contents, redemptions, trade_ups, case_battles y upgrades referencian
    // rewards(id): con foreign_keys = ON hay que borrarlas antes que rewards, e
    // insertarlas después. Una tabla nueva con FK a rewards que falte aca hace fallar
    // la restauracion entera en cuanto tenga una fila.
    // item_sales y skin_prices no referencian rewards (a propósito: el pasado no se
    // reescribe), pero se vacían igual porque esto es un reemplazo total, no una fusión.
    db.prepare('DELETE FROM case_battles').run();
    db.prepare('DELETE FROM upgrades').run();
    db.prepare('DELETE FROM provably_fair_seeds').run();
    db.prepare('DELETE FROM premier_ratings').run();
    db.prepare('DELETE FROM daily_spins').run();
    db.prepare('DELETE FROM quest_claims').run();
    db.prepare('DELETE FROM trade_ups').run();
    db.prepare('DELETE FROM item_sales').run();
    db.prepare('DELETE FROM skin_prices').run();
    db.prepare('DELETE FROM redemptions').run();
    db.prepare('DELETE FROM chest_contents').run();
    db.prepare('DELETE FROM rewards').run();
    db.prepare('DELETE FROM tasks').run();
    db.prepare('DELETE FROM task_completions').run();
    db.prepare('DELETE FROM meta').run();

    for (const row of backup.meta) put('meta', row as unknown as Record<string, unknown>);
    for (const row of backup.tasks) put('tasks', row);
    for (const row of backup.rewards) put('rewards', row);
    for (const row of backup.chestContents ?? []) put('chest_contents', row);
    for (const row of backup.redemptions) put('redemptions', row);
    for (const row of backup.itemSales ?? []) put('item_sales', row);
    for (const row of backup.skinPrices ?? []) put('skin_prices', row);
    for (const row of backup.tradeUps ?? []) put('trade_ups', row);
    for (const row of backup.questClaims ?? []) put('quest_claims', row);
    for (const row of backup.dailySpins ?? []) put('daily_spins', row);
    for (const row of backup.caseBattles ?? []) put('case_battles', row);
    for (const row of backup.upgrades ?? []) put('upgrades', row);
    for (const row of backup.provablyFairSeeds ?? []) put('provably_fair_seeds', row);
    for (const row of backup.premierRatings ?? []) put('premier_ratings', row);
    for (const row of backup.taskCompletions ?? []) put('task_completions', row);

    // La clave que ya tenia esta base gana sobre la de un respaldo viejo.
    if (currentKey !== null) setDeepseekKey(db, currentKey);
    backfillTaskCompletions(db);

    // La marca de escala se repone siempre. Un respaldo viejo no la trae y sus filas ya
    // quedaron escaladas arriba; uno nuevo la trae en su propio meta y esto no cambia
    // nada. En los dos casos la base queda diciendo la verdad sobre su escala, que es lo
    // que impide que el proximo arranque multiplique de nuevo.
    db.prepare(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(XP_SCALE_KEY, String(XP_SCALE));
  });
  tx();
}
