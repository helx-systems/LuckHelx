import { describe, expect, it } from 'vitest';
import pkg from '../package.json';

describe('empaquetado', () => {
  it('public/sounds no entra al .exe: son grabaciones que no se redistribuyen', () => {
    const fromPublic = pkg.build.extraResources.filter((r) => r.from === 'public');
    expect(fromPublic).toEqual([
      { from: 'public', to: 'standalone/public', filter: ['**/*', '!sounds/**'] },
    ]);
  });
});
