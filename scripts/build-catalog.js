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

clean(work);
clean(out);
try {
  for (const script of ['seed-to-db.js', 'seed-market-prices.js']) {
    execFileSync(process.execPath, [path.join(root, 'csgo', script)], {
      env: { ...process.env, DB_PATH: work },
      stdio: 'inherit',
    });
  }

  const db = new Database(work);
  const count = (sql) => db.prepare(sql).pluck().get();
  const cases = count("SELECT COUNT(*) FROM rewards WHERE type = 'chest'");
  const expected = require('../csgo/cs2-cases-preset.json').length;
  if (cases !== expected) throw new Error(`El catalogo tiene ${cases} cajas, no ${expected}`);
  // VACUUM INTO deja un solo archivo, sin WAL.
  db.prepare('VACUUM INTO ?').run(out);
  console.log(`${out}: ${cases} cajas, ${count('SELECT COUNT(*) FROM skin_prices')} precios`);
  db.close();
} finally {
  clean(work);
}
