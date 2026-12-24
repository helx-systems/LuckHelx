import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import { isStale, priceQueryNames } from '../lib/skin-prices.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = process.env.DB_PATH || path.join(__dirname, '..', '.local', 'data.db');

// Skinport publica el mercado CS2 entero en una sola respuesta, sin cuenta ni clave. Steam
// cotiza de a una skin con un techo de ~20 por minuto: sembrar 11 mil nombres por ahí son
// horas. La API exige pedir brotli y permite 8 llamadas cada 5 minutos; esto hace una.
const SKINPORT_URL = 'https://api.skinport.com/v1/items?app_id=730&currency=USD';

/**
 * Mismo orden de desgaste que la ruta de Steam, más el nombre pelado al final: los music
 * kits y los stickers llevan `|` pero no tienen desgaste, y sin ese intento quedaban todos
 * sin precio.
 */
// El catálogo guarda stickers, parches y grafitis sin la categoría que lleva el
// market_hash_name ("Lucky 13" es "Sticker | Lucky 13" en el mercado): sin estos intentos
// los 9.407 stickers del catálogo quedaban todos sin precio.
const CATEGORY_PREFIXES = ['Sticker | ', 'Patch | ', 'Sealed Graffiti | '];

export function pickMarketPrice(name, market) {
  const wearQueries = priceQueryNames(name);
  const queries = new Set([...wearQueries, name, ...CATEGORY_PREFIXES.map((p) => p + name)]);
  for (const query of queries) {
    const item = market.get(query);
    const usd = item && quoteOf(item);
    if (Number.isFinite(usd) && usd > 0) {
      const wear =
        wearQueries.includes(query) && query !== name ? query.slice(name.length + 2, -1) : null;
      return { usd, wear };
    }
  }
  return null;
}

const quoteOf = (item) => item.median_price ?? item.suggested_price;

/**
 * Skinport repite el market_hash_name por fase de Doppler/Gamma Doppler (Bayonet FN: de
 * 359 a 2502 USD) y el catálogo no distingue fases. Se queda la cotización más baja: la fase
 * común, no la que viniera última en la respuesta (Ruby, Sapphire).
 */
export function buildMarket(marketItems) {
  const market = new Map();
  for (const item of marketItems) {
    const usd = quoteOf(item);
    const prev = market.get(item.market_hash_name);
    const prevUsd = prev && quoteOf(prev);
    const priced = Number.isFinite(usd) && usd > 0;
    const prevPriced = Number.isFinite(prevUsd) && prevUsd > 0;
    if (!prev || (priced && (!prevPriced || usd < prevUsd)))
      market.set(item.market_hash_name, item);
  }
  return market;
}

/**
 * Escribe solo filas ausentes u obsoletas (7 días): un precio que la ruta de Steam trajo
 * esta semana es más fresco que este y no se pisa. Devuelve cuántas filas escribió.
 */
export function seedMarketPrices(db, marketItems) {
  const market = buildMarket(marketItems);
  const names = db
    .prepare(
      `SELECT DISTINCT r.name FROM rewards r JOIN chest_contents c ON c.chest_item_id = r.id`
    )
    .all()
    .map((r) => r.name);
  const current = db.prepare('SELECT name, usd, wear, fetched_at FROM skin_prices WHERE name = ?');
  const upsert = db.prepare(
    `INSERT INTO skin_prices (name, usd, wear, fetched_at) VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(name) DO UPDATE SET usd = excluded.usd, wear = excluded.wear, fetched_at = excluded.fetched_at`
  );
  let written = 0;
  db.transaction(() => {
    for (const name of names) {
      const price = pickMarketPrice(name, market);
      if (!price || !isStale(current.get(name))) continue;
      upsert.run(name, price.usd, price.wear);
      written++;
    }
  })();
  return { names: names.length, written };
}

export async function fetchMarket() {
  const res = await fetch(SKINPORT_URL, {
    headers: { 'Accept-Encoding': 'br' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`skinport respondio ${res.status}`);
  const items = await res.json();
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('skinport devolvio una lista vacia');
  }
  return items;
}

if (process.argv[1]?.endsWith('seed-market-prices.js')) {
  const items = await fetchMarket();
  console.log(`Sembrando precios de mercado (${items.length} articulos de Skinport) en: ${dbPath}`);
  const { names, written } = seedMarketPrices(new Database(dbPath), items);
  console.log(`Listo: ${written} de ${names} skins del catalogo con precio de mercado nuevo.`);
}
