import { NextResponse } from 'next/server';
import { compareVersions, type LatestRelease, parseLatestRelease } from '@/lib/update-check';
import pkg from '@/package.json';

// Sin esto `next build` prerenderiza la ruta y congela la respuesta del dia del build.
export const dynamic = 'force-dynamic';

const RELEASE_URL = 'https://api.github.com/repos/helx-systems/LuckHelx/releases/latest';
const CACHE_MS = 6 * 60 * 60 * 1000;

// Cache en memoria del servidor: 60 consultas/hora por IP sin token se agotan rapido.
let cached: { at: number; release: LatestRelease } | null = null;

export async function GET(request: Request) {
  const force = new URL(request.url).searchParams.get('force') === '1';
  const current = pkg.version;

  try {
    if (force || !cached || Date.now() - cached.at > CACHE_MS) {
      const res = await fetch(RELEASE_URL, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'LuckHelx-update-check' },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`GitHub respondio ${res.status}`);
      cached = { at: Date.now(), release: parseLatestRelease(await res.json()) };
    }
    const { latest, releaseUrl, assetUrl } = cached.release;
    const status = compareVersions(current, latest);
    if (status === 'invalid') throw new Error(`version ilegible: ${latest}`);
    return NextResponse.json({ current, latest, status, releaseUrl, assetUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'no se pudo consultar GitHub';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
