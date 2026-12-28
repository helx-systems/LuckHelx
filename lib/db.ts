// better-sqlite3 is pinned to ^12.x, not the ^11.3.0 the brief specified.
// Reason: 11.3.0 has no prebuilt binary for Node 26's ABI (modules version 147,
// target=26.4.0) and falls back to a source build via node-gyp, which fails on
// this machine's VS2026/MSVC toolchain (unrecognized `-flto=thin` flag -> LNK1117).
// 12.11.1 ships a prebuilt binary for this ABI and installs cleanly. Verified by
// installing both versions in isolation; see task-1-report.md "Fix pass" section.
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
// Con extension: csgo/seed-to-db.js importa este archivo con el ESM nativo de Node, que no
// resuelve imports sin extension. Sin ella el seed no arrancaba.
import { seedDefaultSkinPrices } from './skin-prices.ts';

export type Db = InstanceType<typeof Database>;

// Declarado una sola vez porque la migración de más abajo tiene que reconstruir la tabla
// con exactamente esta forma. Dos copias de este DDL se desincronizan a la primera.
const REWARDS_COLUMNS = `
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('shop', 'chest', 'chest_item')),
      name TEXT NOT NULL,
      xp_cost INTEGER NOT NULL CHECK (xp_cost > 0),
      rarity TEXT CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),
      image TEXT,
      rarity_color TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      requires_key INTEGER NOT NULL DEFAULT 1 CHECK (requires_key IN (0, 1))
`;

// Derivados del DDL de arriba en vez de repetirlos: la reconstrucción tiene que copiar
// exactamente estas columnas y en este orden, y dos listas escritas a mano se
// desincronizan a la primera.
const REWARDS_COLUMN_NAMES = REWARDS_COLUMNS.trim()
  .split('\n')
  .map((line) => line.trim().split(' ')[0]);

export function configurePragmas(db: Db): void {
  try {
    db.pragma('journal_mode = WAL');
  } catch {
    // Para in-memory ':memory:' el journal_mode WAL devuelve 'memory'
  }
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  db.pragma('cache_size = -64000');
  db.pragma('temp_store = MEMORY');
  db.pragma('foreign_keys = ON');
}

export function initSchema(db: Db, options?: { seedPrices?: boolean }): void {
  configurePragmas(db);

  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      description_normalized TEXT NOT NULL DEFAULT '',
      xp_value INTEGER,
      xp_reasoning TEXT,
      status TEXT NOT NULL DEFAULT 'evaluated' CHECK (status IN ('evaluated', 'credited')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS rewards (${REWARDS_COLUMNS});

    CREATE TABLE IF NOT EXISTS chest_contents (
      chest_id TEXT NOT NULL REFERENCES rewards(id),
      chest_item_id TEXT NOT NULL REFERENCES rewards(id),
      PRIMARY KEY (chest_id, chest_item_id)
    );

    CREATE TABLE IF NOT EXISTS redemptions (
      id TEXT PRIMARY KEY,
      reward_id TEXT NOT NULL REFERENCES rewards(id),
      xp_spent INTEGER NOT NULL,
      redeemed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Precio de referencia por skin, cacheado. Es dato de mercado, no del canje: no dice
    -- cuanto valia el dia que te toco, dice cuanto cotiza ahora. Por eso vive aparte de
    -- la tabla redemptions, que si es historica e inmutable.
    CREATE TABLE IF NOT EXISTS skin_prices (
      name TEXT PRIMARY KEY,
      usd REAL,
      wear TEXT,
      fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Vender no borra el canje: el pasado no se reescribe. La venta es un hecho nuevo, y
    -- el inventario sale de restar las ventas a los canjes. Se copia el objeto igual que
    -- en redemptions, para que borrar la recompensa no cambie lo que dice la venta.
    CREATE TABLE IF NOT EXISTS item_sales (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      item_rarity TEXT,
      item_image TEXT,
      unit_usd REAL,
      xp_credited INTEGER NOT NULL,
      sold_at TEXT NOT NULL DEFAULT (datetime('now')),
      redemption_id TEXT REFERENCES redemptions(id)
    );

    CREATE TABLE IF NOT EXISTS trade_ups (
      id TEXT PRIMARY KEY,
      target_rarity TEXT NOT NULL,
      result_reward_id TEXT NOT NULL REFERENCES rewards(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quest_claims (
      id TEXT PRIMARY KEY,
      quest_id TEXT NOT NULL,
      claimed_date TEXT NOT NULL,
      xp_awarded INTEGER NOT NULL,
      claimed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS daily_spins (
      id TEXT PRIMARY KEY,
      spin_date TEXT NOT NULL UNIQUE,
      reward_type TEXT NOT NULL,
      xp_awarded INTEGER NOT NULL,
      spun_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Unico indice que alguna consulta usa de verdad. deleteReward busca por
    -- \`chest_id = ? OR chest_item_id = ?\`: la PRIMARY KEY (chest_id, chest_item_id) ya
    -- cubre la primera mitad por prefijo, pero la segunda escaneaba las 16.425 filas
    -- enteras (verificado con EXPLAIN QUERY PLAN).
    --
    -- No hay indice sobre rewards(type): listRewards no filtra, trae todo y el filtrado
    -- por tipo pasa en el cliente. Ponerlo ahora seria adorno.
    CREATE INDEX IF NOT EXISTS idx_chest_contents_item ON chest_contents(chest_item_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_quest_claims_unique ON quest_claims(quest_id, claimed_date);
    CREATE INDEX IF NOT EXISTS idx_item_sales_item_id ON item_sales(item_id);
    CREATE INDEX IF NOT EXISTS idx_item_sales_sold_at ON item_sales(sold_at DESC);
    CREATE INDEX IF NOT EXISTS idx_skin_prices_fetched_at ON skin_prices(fetched_at);

    CREATE TABLE IF NOT EXISTS case_battles (
      id TEXT PRIMARY KEY,
      chest_id TEXT NOT NULL REFERENCES rewards(id),
      chest_name TEXT NOT NULL,
      bot_id TEXT NOT NULL,
      bot_name TEXT NOT NULL,
      player_item_id TEXT NOT NULL,
      player_item_name TEXT NOT NULL,
      player_item_rarity TEXT,
      player_item_image TEXT,
      player_item_value REAL NOT NULL,
      bot_item_id TEXT NOT NULL,
      bot_item_name TEXT NOT NULL,
      bot_item_rarity TEXT,
      bot_item_image TEXT,
      bot_item_value REAL NOT NULL,
      winner TEXT NOT NULL CHECK (winner IN ('player', 'bot', 'tie')),
      xp_spent INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      rounds_json TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_case_battles_created_at ON case_battles(created_at DESC);

    CREATE TABLE IF NOT EXISTS premier_ratings (
      id TEXT PRIMARY KEY,
      rating INTEGER NOT NULL,
      raw_rating INTEGER NOT NULL,
      tier TEXT NOT NULL,
      streak_multiplier REAL NOT NULL,
      decay_amount INTEGER NOT NULL DEFAULT 0,
      days_inactive INTEGER NOT NULL DEFAULT 0,
      recorded_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_premier_ratings_recorded_date ON premier_ratings(recorded_date DESC);

    -- Historial de tareas acreditadas. \`tasks\` guarda el estado de hoy (una recurrente
    -- vuelve a pendiente); esto es el hecho, con nombre y monto copiados y sin FK.
    CREATE TABLE IF NOT EXISTS task_completions (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      rationale TEXT,
      xp_awarded INTEGER NOT NULL,
      completed_at TEXT NOT NULL,
      UNIQUE (task_id, completed_at)
    );

    -- Sistema de UPGRADE (CS2 style)
    CREATE TABLE IF NOT EXISTS upgrades (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'local_user',
      input_items_json TEXT NOT NULL,
      input_value_cents INTEGER NOT NULL CHECK (input_value_cents >= 0),
      xp_spent_cents INTEGER NOT NULL DEFAULT 0 CHECK (xp_spent_cents >= 0),
      total_in_cents INTEGER NOT NULL CHECK (total_in_cents > 0),
      target_item_id TEXT NOT NULL REFERENCES rewards(id),
      target_item_name TEXT NOT NULL,
      target_item_rarity TEXT,
      target_item_image TEXT,
      target_value_cents INTEGER NOT NULL CHECK (target_value_cents > 0),
      edge_rate REAL NOT NULL CHECK (edge_rate >= 0 AND edge_rate <= 0.20),
      win_probability REAL NOT NULL CHECK (win_probability > 0 AND win_probability <= 0.95),
      sector_mode TEXT NOT NULL DEFAULT 'under' CHECK (sector_mode IN ('under', 'over')),
      sector_start_angle REAL NOT NULL,
      sector_end_angle REAL NOT NULL,
      server_seed TEXT NOT NULL,
      server_seed_hash TEXT NOT NULL,
      client_seed TEXT NOT NULL,
      nonce INTEGER NOT NULL CHECK (nonce >= 1),
      hmac_hash TEXT NOT NULL,
      roll_float REAL NOT NULL,
      roll_angle REAL NOT NULL,
      outcome TEXT NOT NULL CHECK (outcome IN ('won', 'lost')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_upgrades_created_at ON upgrades(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_upgrades_target_item ON upgrades(target_item_id);

    CREATE TABLE IF NOT EXISTS provably_fair_seeds (
      id TEXT PRIMARY KEY,
      server_seed TEXT NOT NULL,
      server_seed_hash TEXT NOT NULL UNIQUE,
      client_seed TEXT NOT NULL,
      current_nonce INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revealed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      revealed_at TEXT
    );
  `);

  migrateRewardsRarityCheck(db);
  migrateRewardsRequiresKey(db);
  migrateRedemptionSnapshots(db);
  migrateItemSalesRedemptionId(db);
  migrateXpToUnits(db);
  migrateTaskColumns(db);
  migrateCaseBattlesRoundsJson(db);
  backfillTaskCompletions(db);

  const existing = db.prepare('SELECT value FROM meta WHERE key = ?').get('xp_balance');
  if (!existing) {
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('xp_balance', '0');
  }

  const peakRating = db.prepare('SELECT value FROM meta WHERE key = ?').get('premier_peak_rating');
  if (!peakRating) {
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('premier_peak_rating', '1000');
  }

  const season = db.prepare('SELECT value FROM meta WHERE key = ?').get('premier_season');
  if (!season) {
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('premier_season', '1');
  }

  // Sembrado de precios de referencia para CS2 si la tabla está vacía y se solicita explícitamente
  if (options?.seedPrices) seedPricesIfEmpty(db);
}

function seedPricesIfEmpty(db: Db): void {
  const { c } = db.prepare('SELECT COUNT(*) as c FROM skin_prices').get() as { c: number };
  if (c === 0) seedDefaultSkinPrices(db);
}

// El .exe trae las cajas de CS2 en un archivo aparte (scripts/build-catalog.js). Se copian solo
// a una base sin ninguna y una sola vez (marca en meta), asi que no resucita cajas borradas ni
// pisa costos ya guardados.
// shortcut: no actualiza un catalogo existente, hacerlo cuando un release cambie las cajas.
export function importCatalog(db: Db, catalogPath: string): void {
  if (db.prepare("SELECT 1 FROM meta WHERE key = 'catalog_imported'").get()) return;
  const mark = db.prepare("INSERT INTO meta (key, value) VALUES ('catalog_imported', '1')");
  const hasCases = db
    .prepare("SELECT 1 FROM rewards WHERE type = 'chest' AND id LIKE 'csgo-%' LIMIT 1")
    .get();
  if (hasCases) {
    mark.run();
    return;
  }
  // ATTACH crea un archivo vacio si la ruta no existe.
  if (!fs.existsSync(catalogPath)) throw new Error(`Falta el catalogo de cajas: ${catalogPath}`);

  const columns = REWARDS_COLUMN_NAMES.join(', ');
  db.prepare('ATTACH DATABASE ? AS catalog').run(catalogPath);
  try {
    db.transaction(() => {
      db.exec(`
        INSERT OR IGNORE INTO rewards (${columns}) SELECT ${columns} FROM catalog.rewards;
        INSERT OR IGNORE INTO chest_contents (chest_id, chest_item_id)
          SELECT chest_id, chest_item_id FROM catalog.chest_contents;
        INSERT OR IGNORE INTO skin_prices (name, usd, wear, fetched_at)
          SELECT name, usd, wear, fetched_at FROM catalog.skin_prices;
      `);
      mark.run();
    })();
  } finally {
    db.exec('DETACH DATABASE catalog');
  }
}

// Idempotente y solo con lo demostrable: `completed_at` lo escribe unicamente completeTask y el
// reset no lo borra, asi que tambien vale en una recurrente que ya volvio a pendiente.
export function backfillTaskCompletions(db: Db): void {
  db.exec(`
    INSERT OR IGNORE INTO task_completions
      (id, task_id, title, category, rationale, xp_awarded, completed_at)
    SELECT id || '@' || completed_at, id, title, category,
           COALESCE(ai_rationale, xp_reasoning), COALESCE(xp_value, 0), completed_at
    FROM tasks WHERE completed_at IS NOT NULL
  `);
}

// Una fila del historial tiene que seguir diciendo lo que pasó ese día aunque hoy
// renombres la recompensa, así que el nombre y el premio se copian al canjear en vez
// de leerse por JOIN. `CREATE TABLE IF NOT EXISTS` no toca una tabla que ya existe:
// las columnas se agregan siempre por ALTER, y ese es el único lugar donde están
// declaradas (una sola fuente de verdad, ejercitada también en bases nuevas).
//
// `won_item_id` va sin `REFERENCES rewards(id)` a propósito: es para agrupar y navegar,
// no para renderizar. Con la FK puesta, borrar un objeto ya ganado fallaría con un
// error opaco, y el nombre que el historial necesita ya está copiado en la fila.
const REDEMPTION_SNAPSHOT_COLUMNS: [string, string][] = [
  ['reward_name_snapshot', 'TEXT'],
  ['won_item_id', 'TEXT'],
  ['won_item_name', 'TEXT'],
  ['won_item_rarity', 'TEXT'],
  ['won_item_image', 'TEXT'],
  ['float_value', 'REAL CHECK (float_value IS NULL OR (float_value >= 0.0 AND float_value <= 1.0))'],
];

// Las bases creadas antes de que existiera la rareza `legendary` llevan el CHECK viejo
// grabado en la tabla, y `CREATE TABLE IF NOT EXISTS` no lo toca. El síntoma es que
// sembrar un cuchillo o un guante falla con SQLITE_CONSTRAINT_CHECK, así que el catálogo
// entero termina sin un solo objeto legendary y la ruleta nunca puede entregar uno.
//
// SQLite no permite alterar un CHECK: la única vía es reconstruir la tabla y copiar.
function migrateRewardsRarityCheck(db: Db): void {
  const table = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'rewards'")
    .get() as { sql: string } | undefined;

  if (!table || table.sql.includes("'legendary'")) return;

  // Las FK quedan apagadas durante el intercambio: `chest_contents` y `redemptions`
  // apuntan a `rewards` por nombre y quedarían colgando entre el DROP y el RENAME.
  // Los ids se copian tal cual, así que ninguna referencia se rompe de verdad.
  // La tabla vieja es más angosta que la nueva: `image` y `rarity_color` llegaron en el
  // mismo commit que `legendary`, así que toda base que necesite esta migración les falta
  // justamente esas dos columnas. Copiarlas por nombre fijo hacía fallar el SELECT con
  // "no such column: image" y con eso initSchema entero, o sea que la app no arrancaba en
  // exactamente la base que la migración existe para arreglar.
  const present = new Set(
    (db.prepare("PRAGMA table_info('rewards')").all() as { name: string }[]).map((c) => c.name)
  );
  // requires_key no admite NULL: una base vieja cobraba llave en todo cofre, y ese es el 1.
  const source = REWARDS_COLUMN_NAMES.map((name) =>
    present.has(name) ? name : name === 'requires_key' ? '1' : 'NULL'
  ).join(', ');

  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE rewards_rebuilt (${REWARDS_COLUMNS});
        INSERT INTO rewards_rebuilt SELECT ${source} FROM rewards;
        DROP TABLE rewards;
        ALTER TABLE rewards_rebuilt RENAME TO rewards;
      `);
    })();

    const orphans = db.pragma('foreign_key_check') as unknown[];
    if (orphans.length > 0) {
      throw new Error(`la reconstruccion de rewards dejo ${orphans.length} referencias huerfanas`);
    }
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

// El XP pasó de entero a centésimas enteras (ver lib/xp.ts). Todo lo guardado quedó cien
// veces chico y hay que multiplicarlo una vez.
//
// UNA. Correrla dos veces multiplica el saldo por diez mil, y no hay forma de distinguir
// después un saldo migrado dos veces de uno legítimamente grande. Por eso la marca va en
// `meta` y adentro de la misma transacción que las multiplicaciones: si algo falla, no
// queda ni la marca ni media migración aplicada.
//
// La marca guarda la escala y no un booleano a propósito: si alguna vez hay que ir a
// milésimas, este mismo lugar sabe de dónde viene.
export const XP_SCALE_KEY = 'xp_scale';

function migrateXpToUnits(db: Db): void {
  const marked = db.prepare('SELECT value FROM meta WHERE key = ?').get(XP_SCALE_KEY);
  if (marked) return;

  db.transaction(() => {
    // `xp_balance` y `key_cost_xp` son montos de XP guardados como texto en meta. El resto
    // de las claves de meta (la API key, la calibración del sonido, la tasa de venta) no
    // son XP y no se tocan.
    db.exec(`
      UPDATE meta SET value = CAST(CAST(value AS INTEGER) * 100 AS TEXT)
        WHERE key IN ('xp_balance', 'key_cost_xp');
      UPDATE tasks SET xp_value = xp_value * 100 WHERE xp_value IS NOT NULL;
      UPDATE rewards SET xp_cost = xp_cost * 100;
      UPDATE redemptions SET xp_spent = xp_spent * 100;
      UPDATE item_sales SET xp_credited = xp_credited * 100;
    `);
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run(XP_SCALE_KEY, '100');
  })();
}

function migrateCaseBattlesRoundsJson(db: Db): void {
  const present = (db.prepare("PRAGMA table_info('case_battles')").all() as { name: string }[]).some(
    (c) => c.name === 'rounds_json'
  );
  if (!present) {
    db.exec('ALTER TABLE case_battles ADD COLUMN rounds_json TEXT');
  }
}

// Solo los Case de CS2 llevan llave. Las bases viejas cobraban llave en todo cofre, así que
// el 1 por defecto conserva lo que ya hacían; el catálogo reclasifica después, en el seed.
function migrateRewardsRequiresKey(db: Db): void {
  const present = (db.prepare("PRAGMA table_info('rewards')").all() as { name: string }[]).some(
    (c) => c.name === 'requires_key'
  );
  if (!present) {
    db.exec(
      'ALTER TABLE rewards ADD COLUMN requires_key INTEGER NOT NULL DEFAULT 1 CHECK (requires_key IN (0, 1))'
    );
  }
}

function migrateItemSalesRedemptionId(db: Db): void {
  const present = (db.prepare("PRAGMA table_info('item_sales')").all() as { name: string }[]).some(
    (c) => c.name === 'redemption_id'
  );
  if (!present) {
    db.exec('ALTER TABLE item_sales ADD COLUMN redemption_id TEXT REFERENCES redemptions(id)');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_item_sales_redemption_id ON item_sales(redemption_id)');
}

function migrateRedemptionSnapshots(db: Db): void {
  const present = new Set(
    (db.prepare("PRAGMA table_info('redemptions')").all() as { name: string }[]).map((c) => c.name)
  );

  for (const [name, type] of REDEMPTION_SNAPSHOT_COLUMNS) {
    if (!present.has(name)) db.exec(`ALTER TABLE redemptions ADD COLUMN ${name} ${type}`);
  }

  // Canjes anteriores a esta migración: el mejor nombre disponible es el actual de la
  // recompensa. El objeto que salió de esos cofres no se guardó nunca y queda en NULL.
  db.exec(
    `UPDATE redemptions
     SET reward_name_snapshot = (SELECT name FROM rewards WHERE rewards.id = redemptions.reward_id)
     WHERE reward_name_snapshot IS NULL`
  );

  db.exec('CREATE INDEX IF NOT EXISTS idx_redemptions_won_item_id ON redemptions(won_item_id);');
}

const TASK_NEW_COLUMNS: [string, string][] = [
  ['category', "TEXT NOT NULL DEFAULT 'general'"],
  ['recurrence', "TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'daily', 'weekly'))"],
  ['due_date', 'TEXT'],
  ['ai_rationale', 'TEXT'],
  [
    'priority',
    "TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent'))",
  ],
  ['estimated_minutes', 'INTEGER'],
];

function migrateTaskColumns(db: Db): void {
  const present = new Set(
    (db.prepare("PRAGMA table_info('tasks')").all() as { name: string }[]).map((c) => c.name)
  );

  for (const [name, type] of TASK_NEW_COLUMNS) {
    if (!present.has(name)) {
      db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
    }
  }
}

// Never `require('electron')` here — see Global Constraints in the plan this file
// came from. The path is always handed in via DB_PATH by electron/main.js; this
// fallback only exists so `next dev`/`npm test`, run outside Electron, still work.
function resolveDbPath(): string {
  if (process.env.DB_PATH) return process.env.DB_PATH;
  // Relativa al cwd a proposito: con path.join(process.cwd(), ...) el trazado de Next toma la
  // carpeta como asset y la copia entera (base y respaldos) al standalone y de ahi al .exe.
  // outputFileTracingExcludes no sirve aqui: en Windows su glob nunca coincide.
  const dir = '.local';
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'data.db');
}

let singleton: Db | null = null;

export function getDb(): Db {
  if (singleton) return singleton;
  const db = new Database(resolveDbPath());
  try {
    initSchema(db);
    // Antes que los precios de respaldo, para que valgan los de mercado del catalogo.
    if (process.env.CATALOG_PATH) importCatalog(db, process.env.CATALOG_PATH);
    seedPricesIfEmpty(db);
  } catch (error) {
    db.close();
    throw error;
  }
  singleton = db;
  return singleton;
}

export function createTestDb(): Db {
  const db = new Database(':memory:');
  initSchema(db);
  return db;
}
