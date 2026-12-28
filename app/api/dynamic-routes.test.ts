import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const routes = (fs.readdirSync(__dirname, { recursive: true }) as string[])
  .filter((f) => path.basename(f) === 'route.ts')
  .map((f) => ({ file: f, source: fs.readFileSync(path.join(__dirname, f), 'utf8') }));

// Next 14 prerenderiza en el build una ruta que solo tiene GET: sirve para siempre los datos
// de ese dia. `next dev` no lo hace, asi que sin este test no se nota hasta el .exe.
describe('rutas GET', () => {
  const getOnly = routes.filter(
    ({ file, source }) =>
      /export (async )?function GET/.test(source) &&
      !/export (async )?function (POST|PUT|PATCH|DELETE)/.test(source) &&
      !file.includes('[')
  );

  it.each(getOnly)('$file no queda congelada en el build', ({ source }) => {
    expect(source).toMatch(/^export const dynamic = 'force-dynamic'/m);
  });

  it('encuentra las rutas', () => {
    expect(getOnly.length).toBeGreaterThanOrEqual(7);
  });
});
