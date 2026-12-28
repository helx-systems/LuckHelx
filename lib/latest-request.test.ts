import { describe, expect, it } from 'vitest';
import { latestRequest } from './latest-request';

function harness() {
  const pending: { resolve: (v: number) => void; reject: (e: Error) => void }[] = [];
  const seen = { value: null as number | null, failed: false };
  const refresh = latestRequest(
    () => new Promise<number>((resolve, reject) => pending.push({ resolve, reject })),
    {
      value: (v) => {
        seen.value = v;
      },
      failed: (f) => {
        seen.failed = f;
      },
    }
  );
  return { pending, seen, refresh };
}

describe('latestRequest', () => {
  it('un fallo avisa y conserva el ultimo valor bueno', async () => {
    const { pending, seen, refresh } = harness();
    const first = refresh();
    pending[0].resolve(13556);
    await first;
    const second = refresh();
    pending[1].reject(new Error('500'));
    await second;
    expect(seen).toEqual({ value: 13556, failed: true });
  });

  it('sin ninguna respuesta buena el valor sigue vacio, no en cero', async () => {
    const { pending, seen, refresh } = harness();
    const only = refresh();
    pending[0].reject(new Error('500'));
    await only;
    expect(seen).toEqual({ value: null, failed: true });
  });

  it('una respuesta o un fallo viejos no pisan a la mas nueva', async () => {
    const { pending, seen, refresh } = harness();
    const runs = [refresh(), refresh(), refresh()];
    pending[2].resolve(3);
    pending[0].resolve(1);
    pending[1].reject(new Error('tarde'));
    await Promise.all(runs);
    expect(seen).toEqual({ value: 3, failed: false });
  });

  it('un reintento bueno borra el aviso', async () => {
    const { pending, seen, refresh } = harness();
    const bad = refresh();
    pending[0].reject(new Error('500'));
    await bad;
    const good = refresh();
    pending[1].resolve(7);
    await good;
    expect(seen).toEqual({ value: 7, failed: false });
  });
});
