import { describe, expect, it } from 'vitest';
import { compareVersions, parseLatestRelease } from './update-check';

describe('compareVersions', () => {
  it('compara numericamente, no como texto', () => {
    expect(compareVersions('0.9.0', 'v0.10.0')).toBe('newer');
    expect(compareVersions('0.10.0', 'v0.9.0')).toBe('older');
  });
  it('iguales, con o sin v', () => {
    expect(compareVersions('0.3.0', 'v0.3.0')).toBe('same');
    expect(compareVersions('0.3.0', '0.3.0')).toBe('same');
  });
  it('local mas nueva no avisa', () => {
    expect(compareVersions('0.4.0', 'v0.3.9')).toBe('older');
  });
  it('tags que no son X.Y.Z son invalidos', () => {
    for (const tag of ['latest', 'v0.3', 'v0.3.0-rc.1', '', 'v1.2.3.4']) {
      expect(compareVersions('0.3.0', tag)).toBe('invalid');
    }
    expect(compareVersions('dev', 'v0.3.0')).toBe('invalid');
  });
});

describe('parseLatestRelease', () => {
  const base = { tag_name: 'v0.4.0', html_url: 'https://github.com/o/r/releases/tag/v0.4.0' };
  const asset = (name: string) => ({
    name,
    browser_download_url: `https://github.com/o/r/releases/download/v0.4.0/${name}`,
  });

  it('release sin .exe deja assetUrl en null', () => {
    const r = parseLatestRelease({ ...base, assets: [asset('SHA256SUMS.txt')] });
    expect(r).toEqual({ latest: '0.4.0', releaseUrl: base.html_url, assetUrl: null });
    expect(parseLatestRelease({ ...base, assets: [] }).assetUrl).toBeNull();
  });
  it('con dos assets elige el .exe, no el primero', () => {
    const r = parseLatestRelease({
      ...base,
      assets: [asset('SHA256SUMS.txt'), asset('LuckHelx-0.4.0-portable.exe')],
    });
    expect(r.assetUrl).toBe(
      'https://github.com/o/r/releases/download/v0.4.0/LuckHelx-0.4.0-portable.exe',
    );
  });
  it('un JSON ilegible lanza', () => {
    expect(() => parseLatestRelease(null)).toThrow();
    expect(() => parseLatestRelease([])).toThrow();
    expect(() => parseLatestRelease({ ...base, assets: 'x' })).toThrow();
    expect(() => parseLatestRelease({ tag_name: 3, html_url: base.html_url, assets: [] })).toThrow();
    expect(() => parseLatestRelease({ ...base, html_url: 'http://x', assets: [] })).toThrow();
    expect(() => parseLatestRelease({ ...base, assets: [{ name: 'a.exe' }] })).toThrow();
  });
});
