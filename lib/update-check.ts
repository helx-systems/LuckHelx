export type UpdateStatus = 'newer' | 'same' | 'older' | 'invalid';

export interface LatestRelease {
  latest: string;
  releaseUrl: string;
  assetUrl: string | null;
}

/** Cuerpo 200 de GET /api/update. */
export interface UpdateResponse extends LatestRelease {
  current: string;
  status: Exclude<UpdateStatus, 'invalid'>;
}

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** 'newer' = el remoto es mas nuevo que el local. Solo acepta X.Y.Z con "v" opcional. */
export function compareVersions(current: string, latestTag: string): UpdateStatus {
  const a = VERSION_RE.exec(current);
  const b = VERSION_RE.exec(latestTag);
  if (!a || !b) return 'invalid';
  for (let i = 1; i <= 3; i++) {
    const diff = Number(b[i]) - Number(a[i]);
    if (diff !== 0) return diff > 0 ? 'newer' : 'older';
  }
  return 'same';
}

function isHttps(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('https://');
}

/** Valida a mano el JSON de `releases/latest`; si no tiene la forma esperada lanza. */
export function parseLatestRelease(json: unknown): LatestRelease {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('respuesta de GitHub ilegible');
  }
  const { tag_name, html_url, assets } = json as Record<string, unknown>;
  if (typeof tag_name !== 'string' || !isHttps(html_url) || !Array.isArray(assets)) {
    throw new Error('respuesta de GitHub ilegible');
  }
  let assetUrl: string | null = null;
  for (const asset of assets) {
    if (asset === null || typeof asset !== 'object') throw new Error('respuesta de GitHub ilegible');
    const { name, browser_download_url } = asset as Record<string, unknown>;
    if (typeof name !== 'string' || !isHttps(browser_download_url)) {
      throw new Error('respuesta de GitHub ilegible');
    }
    if (assetUrl === null && name.toLowerCase().endsWith('.exe')) assetUrl = browser_download_url;
  }
  return { latest: tag_name.replace(/^v/, ''), releaseUrl: html_url, assetUrl };
}
