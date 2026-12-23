import { describe, expect, it } from 'vitest';
import { formatMultiplier, formatPercent, formatUsdCents } from './upgrade-math';

describe('formato del Upgrade', () => {
  it('formatUsdCents: es usa coma decimal y punto de miles; en al reves', () => {
    expect(formatUsdCents(0, 'es')).toBe('0,00');
    expect(formatUsdCents(5, 'es')).toBe('0,05');
    expect(formatUsdCents(1432, 'es')).toBe('14,32');
    expect(formatUsdCents(1432)).toBe('14.32');
    expect(formatUsdCents(175000, 'es')).toBe('1.750,00');
    expect(formatUsdCents(175000)).toBe('1,750.00');
    expect(formatUsdCents(123456789, 'es')).toBe('1.234.567,89');
    expect(formatUsdCents(123456789, 'en')).toBe('1,234,567.89');
  });

  it('formatMultiplier redondea a un decimal; es usa coma', () => {
    expect(formatMultiplier(2)).toBe('2');
    expect(formatMultiplier(1.5, 'es')).toBe('1,5');
    expect(formatMultiplier(1.5)).toBe('1.5');
    expect(formatMultiplier(4.0999, 'es')).toBe('4,1');
    expect(formatMultiplier(4.0999, 'en')).toBe('4.1');
  });

  it('formatPercent da un decimal; es usa coma', () => {
    expect(formatPercent(47.62, 'es')).toBe('47,6');
    expect(formatPercent(47.62)).toBe('47.6');
    expect(formatPercent(95, 'es')).toBe('95,0');
    expect(formatPercent(95, 'en')).toBe('95.0');
  });
});
