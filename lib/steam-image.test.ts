import { describe, expect, it } from 'vitest';
import { steamThumb } from './steam-image';

const original = 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18my';

describe('steamThumb', () => {
  it('asks the Steam economy CDN for the square thumbnail', () => {
    expect(steamThumb(original)).toBe(`${original}/256fx256f`);
  });

  it('is idempotent', () => {
    expect(steamThumb(steamThumb(original))).toBe(steamThumb(original));
  });

  it.each([
    `${original}/330x192`,
    `${original}?v=2`,
    'https://community.akamai.steamstatic.com/public/images/x.png',
    'https://cdn.steamstatic.com/apps/730/icons/econ/x.png',
    'https://raw.githubusercontent.com/ByMykel/counter-strike-image-tracker/main/x.png',
    'https://example.com/?u=https://community.akamai.steamstatic.com/economy/image/x',
    '/uploads/mine.png',
    '',
  ])('leaves %s untouched', (url) => {
    expect(steamThumb(url)).toBe(url);
  });
});
