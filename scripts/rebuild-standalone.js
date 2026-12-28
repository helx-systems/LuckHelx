const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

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

const root = path.resolve(__dirname, '..');
const standalone = path.join(root, '.next', 'standalone');
assertNoPrivateFiles(standalone);
assertNoPrivateFiles(path.join(root, 'public'));

// Next deja en el standalone el .node de la raiz, compilado para Node. Se baja encima el binario
// oficial para Electron; el de la raiz no se toca, porque es el que usan Vitest y `next dev`.
execFileSync(
  process.execPath,
  [
    require.resolve('prebuild-install/bin.js'),
    '--runtime=electron',
    `--target=${require('electron/package.json').version}`,
    '--force',
  ],
  { cwd: path.join(standalone, 'node_modules', 'better-sqlite3'), stdio: 'inherit' }
);
