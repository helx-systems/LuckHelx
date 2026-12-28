// Arma .next/catalog.db, las cajas de CS2 que el .exe importa en su primer arranque. Sale del
// preset y de Skinport sobre una base nueva, nunca de .local/data.db: esa tiene datos personales.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '..');
const work = path.join(root, '.next', 'catalog-work.db');
const out = path.join(root, '.next', 'catalog.db');
const clean = (file) => {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
};

const seed = (script) =>
  execFileSync(process.execPath, [path.join(root, 'csgo', script)], {
    env: { ...process.env, DB_PATH: work },
    stdio: 'inherit',
  });

clean(work);
clean(out);
let db;
try {
  seed('seed-to-db.js');
  db = new Database(work);
  // El seed deja precios escritos a mano con fecha de hoy y el de mercado no pisa uno fresco:
  // vencidos, Skinport los reemplaza y los que no cotice se vuelven a consultar en la app.
  db.exec("UPDATE skin_prices SET fetched_at = '1970-01-01 00:00:00'");
  seed('seed-market-prices.js');

  const count = (sql) => db.prepare(sql).pluck().get();
  const cases = count("SELECT COUNT(*) FROM rewards WHERE type = 'chest'");
  const expected = require('../csgo/cs2-cases-preset.json').length;
  if (cases !== expected) throw new Error(`El catalogo tiene ${cases} cajas, no ${expected}`);
  // VACUUM INTO deja un solo archivo, sin WAL.
  db.prepare('VACUUM INTO ?').run(out);
  console.log(`${out}: ${cases} cajas, ${count('SELECT COUNT(*) FROM skin_prices')} precios`);
} finally {
  db?.close();
  clean(work);
}
