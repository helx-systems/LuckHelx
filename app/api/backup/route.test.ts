import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '@/lib/db';
import { setDeepseekKey } from '@/lib/settings-store';
import { GET } from './route';

const db = createTestDb();
setDeepseekKey(db, 'sk-secreta');
vi.mock('@/lib/db', async (original) => ({
  ...(await original<typeof import('@/lib/db')>()),
  getDb: () => db,
}));

const get = (host: string) => GET(new Request('http://x/api/backup', { headers: { host } }));

describe('GET /api/backup', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('rechaza un Host ajeno (DNS rebinding)', async () => {
    expect((await get('evil.example:3000')).status).toBe(403);
    expect((await get('pc.tailnet.ts.net')).status).toBe(403);
  });

  it('acepta loopback y el host remoto configurado, sin la clave', async () => {
    vi.stubEnv('LUCKHELX_REMOTE_HOST', 'pc.tailnet.ts.net');
    for (const host of ['127.0.0.1:48123', 'localhost:3000', 'pc.tailnet.ts.net']) {
      const res = await get(host);
      expect(res.status).toBe(200);
      expect(await res.text()).not.toContain('sk-secreta');
    }
  });
});
