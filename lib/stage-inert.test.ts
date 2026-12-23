import { describe, expect, it } from 'vitest';
import { type ElementLike, shouldElementBeInert } from './stage-inert';

describe('shouldElementBeInert', () => {
  const stage: ElementLike = { classList: { contains: (c) => c === 'reel-stage' } };
  const main: ElementLike = { classList: { contains: (c) => c === 'container' } };

  it('no marca inert el propio escenario', () => {
    expect(shouldElementBeInert(stage, stage, main)).toBe(false);
  });

  it('no marca inert el elemento main', () => {
    expect(shouldElementBeInert(main, stage, main)).toBe(false);
  });

  it('no marca inert el contenedor de toasts', () => {
    const toast: ElementLike = {
      classList: { contains: (c) => c === 'toast-container' },
    };
    expect(shouldElementBeInert(toast, stage, main)).toBe(false);
  });

  it('no marca inert un nodo con role="alert"', () => {
    const alertEl: ElementLike = {
      classList: { contains: () => false },
      getAttribute: (attr) => (attr === 'role' ? 'alert' : null),
    };
    expect(shouldElementBeInert(alertEl, stage, main)).toBe(false);
  });

  it('no marca inert un nodo que contiene un descendiente con role="alert"', () => {
    const containerWithAlert: ElementLike = {
      classList: { contains: () => false },
      getAttribute: () => null,
      querySelector: (sel) => (sel === '[role="alert"]' ? {} : null),
    };
    expect(shouldElementBeInert(containerWithAlert, stage, main)).toBe(false);
  });

  it('marca inert elementos normales hermanos (header, grid, títulos)', () => {
    const normalHeader: ElementLike = {
      classList: { contains: (c) => c === 'app-header' },
      getAttribute: () => null,
      querySelector: () => null,
    };
    const normalGrid: ElementLike = {
      classList: { contains: (c) => c === 'grid' },
      getAttribute: () => null,
      querySelector: () => null,
    };
    expect(shouldElementBeInert(normalHeader, stage, main)).toBe(true);
    expect(shouldElementBeInert(normalGrid, stage, main)).toBe(true);
  });
});
