const fs = require('fs');
const path = require('path');

const PRIVATE_FILE = /^\.local$|^\.env|\.db(-wal|-shm)?$|\.bak/i;

// Todo lo que haya en standalone termina dentro del .exe publicado.
function assertNoPrivateFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (PRIVATE_FILE.test(entry.name)) {
      throw new Error(`Empaquetado abortado: archivo privado en el standalone: ${full}`);
    }
    if (entry.isDirectory() && entry.name !== 'node_modules') assertNoPrivateFiles(full);
  }
}

async function main() {
  const buildPath = path.resolve(__dirname, '..', '.next', 'standalone');
  assertNoPrivateFiles(buildPath);
  const { rebuild } = require('@electron/rebuild');

  await rebuild({
    buildPath,
    electronVersion: require('electron/package.json').version,
    onlyModules: ['better-sqlite3'],
    force: true,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});