import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const release = {
  tag_name: 'v9.9.9',
  html_url: 'https://github.com/helx-systems/LuckHelx/releases/tag/v9.9.9',
  draft: false,
  prerelease: false,
  assets: [],
};

const call = async (force = false) => {
  // Mismo modulo dentro de un test; beforeEach lo resetea entre tests (cache y failedAt)
  const { GET } = await import('./route');
  return GET(new Request(`http://x/api/update${force ? '?force=1' : ''}`));
};

describe('GET /api/update', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('tras un fallo no vuelve a consultar GitHub durante 5 min, salvo force', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('sin red'));
    vi.stubGlobal('fetch', fetchMock);
    const { GET } = await import('./route');
    const req = (q = '') => new Request(`http://x/api/update${q}`);

    const first = await GET(req());
    expect(first.status).toBe(502);
    expect((await first.json()).current).toMatch(/^\d+\.\d+\.\d+$/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect((await GET(req())).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await GET(req('?force=1'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('un 403 de GitHub es error y activa la espera de 5 min', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await call()).status).toBe(502);
    expect((await call()).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un tag ilegible da 502 y no queda en cache', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...release, tag_name: 'latest' })))
      .mockResolvedValueOnce(new Response(JSON.stringify(release)));
    vi.stubGlobal('fetch', fetchMock);
    expect((await call()).status).toBe(502);
    const res = await call(true);
    expect(res.status).toBe(200);
    expect((await res.json()).latest).toBe('9.9.9');
  });

  it('cachea un release valido y solo force vuelve a consultar', async () => {
    // Un Response nuevo por llamada: el cuerpo se lee una sola vez.
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify(release)));
    vi.stubGlobal('fetch', fetchMock);

    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ latest: '9.9.9', status: 'newer', assetUrl: null });
    await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const forced = await call(true);
    expect(forced.status).toBe(200);
    expect((await forced.json()).latest).toBe('9.9.9');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('con la cache vencida y GitHub caido sirve el ultimo dato, salvo force', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi
        .fn()
        .mockImplementationOnce(async () => new Response(JSON.stringify(release)))
        .mockRejectedValue(new Error('sin red'));
      vi.stubGlobal('fetch', fetchMock);
      const { GET } = await import('./route');
      const req = (q = '') => new Request(`http://x/api/update${q}`);

      expect((await GET(req())).status).toBe(200);
      vi.advanceTimersByTime(7 * 60 * 60 * 1000);
      const stale = await GET(req());
      expect(stale.status).toBe(200);
      expect(await stale.json()).toMatchObject({ latest: '9.9.9', status: 'newer', stale: true });
      expect((await GET(req('?force=1'))).status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });

  it('una consulta lenta que termina después no pisa la cache de una más nueva', async () => {
    let releaseSlow!: (r: Response) => void;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => new Promise<Response>((r) => (releaseSlow = r)))
      .mockImplementationOnce(
        async () => new Response(JSON.stringify({ ...release, tag_name: 'v9.9.10' }))
      );
    vi.stubGlobal('fetch', fetchMock);
    const { GET } = await import('./route');
    const req = (q = '') => new Request(`http://x/api/update${q}`);

    const slow = GET(req());
    expect((await (await GET(req('?force=1'))).json()).latest).toBe('9.9.10');
    releaseSlow(new Response(JSON.stringify(release)));
    expect((await (await slow).json()).latest).toBe('9.9.9');
    expect((await (await GET(req())).json()).latest).toBe('9.9.10');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
