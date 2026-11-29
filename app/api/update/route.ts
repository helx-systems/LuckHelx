import { NextResponse } from 'next/server';
import { compareVersions, type LatestRelease, parseLatestRelease } from '@/lib/update-check';
import pkg from '@/package.json';

// Sin esto `next build` prerenderiza la ruta y congela la respuesta del dia del build.
export const dynamic = 'force-dynamic';

const RELEASE_URL = 'https://api.github.com/repos/helx-systems/LuckHelx/releases/latest';
const CACHE_MS = 6 * 60 * 60 * 1000;

// Cache en memoria del servidor: 60 consultas/hora por IP sin token se agotan rapido.
let cached: { at: number; release: LatestRelease } | null = null;
// Tras un fallo no se reintenta solo durante 5 min: cada carga de pagina gastaria cupo.
const RETRY_MS = 5 * 60 * 1000;
let failedAt = 0;
// Dos consultas en vuelo (carga normal + force): una vieja puede llenar la cache vacia, pero
// nunca pisa una generacion mas nueva que ya quedo guardada.
let refreshGen = 0;
let cachedGen = 0;

export async function GET(request: Request) {
  const force = new URL(request.url).searchParams.get('force') === '1';
  const current = pkg.version;

  try {
    const stale = !cached || Date.now() - cached.at > CACHE_MS;
    if (!force && stale && Date.now() - failedAt < RETRY_MS) {
      throw new Error('GitHub fallo hace menos de 5 min');
    }
    let release = cached?.release;
    if (force || stale) {
      const gen = ++refreshGen;
      try {
        const res = await fetch(RELEASE_URL, {
          headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'LuckHelx-update-check' },
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error(`GitHub respondio ${res.status}`);
        release = parseLatestRelease(await res.json());
        // Un tag ilegible no entra a la cache: quedaria 6 h dando 502 sin volver a consultar
        if (compareVersions(current, release.latest) === 'invalid') {
          throw new Error(`version ilegible: ${release.latest}`);
        }
        if (gen > cachedGen) {
          cached = { at: Date.now(), release };
          cachedGen = gen;
        }
      } catch (err) {
        if (gen === refreshGen) failedAt = Date.now();
        throw err;
      }
    }
    if (!release) throw new Error('sin datos de GitHub');
    const { latest, releaseUrl, assetUrl } = release;
    // Las releases solo entran a la cache con un tag legible: aca no puede salir 'invalid'.
    const status = compareVersions(current, latest);
    return NextResponse.json({ current, latest, status, releaseUrl, assetUrl });
  } catch (err) {
    // GitHub caido con una cache vencida: el encabezado muestra el ultimo dato conocido en vez
    // de borrar el aviso. Con force (Buscar actualizaciones en Ajustes) el error se informa.
    if (cached && !force) {
      const { latest, releaseUrl, assetUrl } = cached.release;
      const status = compareVersions(current, latest);
      return NextResponse.json({ current, latest, status, releaseUrl, assetUrl, stale: true });
    }
    const message = err instanceof Error ? err.message : 'no se pudo consultar GitHub';
    return NextResponse.json({ error: message, current }, { status: 502 });
  }
}
