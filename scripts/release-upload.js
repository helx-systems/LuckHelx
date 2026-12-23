// Sube el .exe portable y su SHA256SUMS.txt al release v<version>. No construye: el build
// toca la base de desarrollo y se corre aparte (npm run electron:build).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));
const exeName = `LuckHelx-${version}-portable.exe`;
const exe = path.join(root, 'dist', exeName);
const sums = path.join(root, 'dist', 'SHA256SUMS.txt');

if (!fs.existsSync(exe)) {
  console.error(`Falta ${exe}. Corre antes: npm run electron:build`);
  process.exit(1);
}

const hash = crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
fs.writeFileSync(sums, `${hash}  ${exeName}\n`);
// Reemplazar assets ya publicados es explicito: `npm run release:upload -- --replace`.
const replace = process.argv.includes('--replace');
execFileSync(
  'gh',
  [
    'release',
    'upload',
    `v${version}`,
    exe,
    sums,
    '-R',
    'helx-systems/LuckHelx',
    ...(replace ? ['--clobber'] : []),
  ],
  { stdio: 'inherit' }
);
