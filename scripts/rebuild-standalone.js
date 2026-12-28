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
  const root = path.resolve(__dirname, '..');
  const standalone = path.join(root, '.next', 'standalone');
  assertNoPrivateFiles(standalone);
  const { rebuild } = require('@electron/rebuild');

  // Next copia el .node sin binding.gyp, asi que ese no se puede recompilar: se compila el de la
  // raiz, se copia al standalone y la raiz vuelve al ABI de Node, que es el que usa Vitest.
  const binary = 'node_modules/better-sqlite3/build/Release/better_sqlite3.node';
  const rootBinary = path.join(root, binary);
  const nodeBinary = fs.readFileSync(rootBinary);
  try {
    await rebuild({
      buildPath: root,
      electronVersion: require('electron/package.json').version,
      onlyModules: ['better-sqlite3'],
      force: true,
    });
    fs.copyFileSync(rootBinary, path.join(standalone, binary));
  } finally {
    fs.writeFileSync(rootBinary, nodeBinary);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});