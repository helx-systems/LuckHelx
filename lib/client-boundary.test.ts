import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const SERVER_ONLY = new Set(['crypto', 'fs', 'path', 'better-sqlite3']);

// Specifiers that survive compilation: TypeScript drops `import type` and type-only usage.
function valueImports(file: string): string[] {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      isolatedModules: true,
    },
  });
  return ts.preProcessFile(outputText, true, true).importedFiles.map((f) => f.fileName);
}

function resolveLocal(from: string, spec: string): string | null {
  if (!spec.startsWith('.') && !spec.startsWith('@/')) return null;
  const base = spec.startsWith('@/')
    ? path.join(ROOT, spec.slice(2))
    : path.resolve(path.dirname(from), spec);
  const found = ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx']
    .map((ext) => base + ext)
    .find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  if (!found) throw new Error(`cannot resolve '${spec}' from ${from}`);
  return found;
}

function clientEntries(): string[] {
  return ['app', 'components', 'lib'].flatMap((dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => path.join(ROOT, dir, name))
      .filter((file) => /^\s*(\/\/.*\s*)*['"]use client['"]/.test(readFileSync(file, 'utf8')))
  );
}

describe('client bundle boundary', () => {
  it("never reaches server-only modules from a 'use client' file", () => {
    const rel = (file: string) => path.relative(ROOT, file).replaceAll('\\', '/');
    const entries = clientEntries();
    expect(entries.length).toBeGreaterThan(10);

    const queue = entries.map((file) => ({ file, chain: [rel(file)] }));
    const seen = new Set(entries);
    const leaks: string[] = [];
    for (const { file, chain } of queue) {
      for (const spec of valueImports(file)) {
        const name = spec.replace(/^node:/, '').split('/')[0];
        if (SERVER_ONLY.has(name)) {
          leaks.push([...chain, spec].join(' -> '));
          continue;
        }
        if (/\.(css|json)$/.test(spec)) continue;
        const next = resolveLocal(file, spec);
        if (next && !seen.has(next)) {
          seen.add(next);
          queue.push({ file: next, chain: [...chain, rel(next)] });
        }
      }
    }
    expect(leaks, `server-only imports reach the client:\n${leaks.join('\n')}`).toEqual([]);
  });
});
