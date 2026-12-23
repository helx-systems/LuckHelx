import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStoredLanguage, LABELS, trayMenuTemplate, trayTooltip } from './tray-menu';

let server: http.Server | null = null;

afterEach(async () => {
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

async function serve(status: number, body: string, seen: string[] = []): Promise<number> {
  server = http.createServer((req, res) => {
    seen.push(req.url ?? '');
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(body);
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return (server!.address() as AddressInfo).port;
}

describe('fetchStoredLanguage', () => {
  it('reads the language the server reports from /api/settings', async () => {
    const seen: string[] = [];
    const port = await serve(200, JSON.stringify({ language: 'es', hasDeepseekKey: false }), seen);
    expect(await fetchStoredLanguage(port)).toBe('es');
    expect(seen).toEqual(['/api/settings']);
  });

  it('follows a change made in Settings on the next read', async () => {
    const port = await serve(200, JSON.stringify({ language: 'en' }));
    expect(await fetchStoredLanguage(port)).toBe('en');
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    const port2 = await serve(200, JSON.stringify({ language: 'es' }));
    expect(await fetchStoredLanguage(port2)).toBe('es');
  });

  it('is English for an unknown or missing language value', async () => {
    const port = await serve(200, JSON.stringify({ language: 'klingon' }));
    expect(await fetchStoredLanguage(port)).toBe('en');
  });

  it('is English, and says why, on an error status, a bad body or no server', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await fetchStoredLanguage(await serve(500, '{}'))).toBe('en');
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    expect(await fetchStoredLanguage(await serve(200, 'not json'))).toBe('en');
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    const dead = await serve(200, '{}');
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    expect(await fetchStoredLanguage(dead)).toBe('en');
    expect(log).toHaveBeenCalledTimes(3);
  });
});

describe('tray menu text', () => {
  const handlers = { onOpen: () => {}, onQuit: () => {} };

  it('both languages define the same labels', () => {
    expect(Object.keys(LABELS.es).sort()).toEqual(Object.keys(LABELS.en).sort());
  });

  it('builds Open/Quit in each language and wires the handlers', () => {
    const en = trayMenuTemplate('en', handlers);
    expect(en.map((i: { label: string }) => i.label)).toEqual(['Open', 'Quit']);
    const es = trayMenuTemplate('es', handlers);
    expect(es.map((i: { label: string }) => i.label)).toEqual(['Abrir', 'Salir']);
    expect(es[0].click).toBe(handlers.onOpen);
    expect(es[1].click).toBe(handlers.onQuit);
  });

  it('translates the tooltip', () => {
    expect(trayTooltip('en', 3127)).toBe('LuckHelx (port 3127)');
    expect(trayTooltip('es', 3127)).toBe('LuckHelx (puerto 3127)');
  });
});
