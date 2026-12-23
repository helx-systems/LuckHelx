import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// El script corre sobre una copia en una carpeta temporal con un standalone ficticio.
function run(marker: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'luckhelx-pack-'));
  try {
    const script = path.join(root, 'scripts', 'rebuild-standalone.js');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'rebuild-standalone.js'), script);
    const file = path.join(root, '.next', 'standalone', marker);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'MARCADOR');
    return spawnSync(process.execPath, [script], { encoding: 'utf-8' }).stderr;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

describe('empaquetado', () => {
  it.each([
    '.local/nota.txt',
    'data.db',
    'lib/data.db-wal',
    'lib/data.db-shm',
    'data.db.bak-20260101',
    '.env.production',
  ])('aborta con %s en el standalone', (marker) => {
    expect(run(marker)).toContain('Empaquetado abortado');
  });

  it('no aborta con archivos normales', () => {
    expect(run('lib/server.js')).not.toContain('Empaquetado abortado');
  });

  // Mismo trazador que usa `next build`, sobre lib/db.ts transpilado.
  it('el trazado de Next no arrastra .local', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'luckhelx-trace-'));
    try {
      const source = fs.readFileSync(path.join(__dirname, '..', 'lib', 'db.ts'), 'utf-8');
      const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
      });
      fs.writeFileSync(path.join(root, 'db.js'), outputText);
      fs.mkdirSync(path.join(root, '.local'));
      fs.writeFileSync(path.join(root, '.local', 'data.db'), 'MARCADOR');

      const { nodeFileTrace } = createRequire(__filename)('next/dist/compiled/@vercel/nft');
      const { fileList } = await nodeFileTrace([path.join(root, 'db.js')], {
        base: root,
        processCwd: root,
      });
      const traced = [...fileList].map((file) => String(file).replace(/\\/g, '/'));
      expect(traced).toContain('db.js');
      expect(traced.filter((file) => file.startsWith('.local'))).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
