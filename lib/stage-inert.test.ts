import { describe, expect, it } from 'vitest';
import { type ElementLike, shouldElementBeInert } from './stage-inert';

describe('shouldElementBeInert', () => {
  const stage: ElementLike = { classList: { contains: (c) => c === 'reel-stage' } };
  const main: ElementLike = { classList: { contains: (c) => c === 'container' } };

  it('no marca inert el propio escenario', () => {
    expect(shouldElementBeInert(stage, stage)).toBe(false);
  });

  it('no marca inert la rama que contiene al escenario', () => {
    expect(shouldElementBeInert(main, main)).toBe(false);
    expect(shouldElementBeInert(main, stage)).toBe(true);
  });

  it('no marca inert el contenedor de toasts', () => {
    const toast: ElementLike = {
      classList: { contains: (c) => c === 'toast-container' },
    };
    expect(shouldElementBeInert(toast, stage)).toBe(false);
  });

  it('no marca inert un nodo con role="alert"', () => {
    const alertEl: ElementLike = {
      classList: { contains: () => false },
      getAttribute: (attr) => (attr === 'role' ? 'alert' : null),
    };
    expect(shouldElementBeInert(alertEl, stage)).toBe(false);
  });

  it('no marca inert un nodo que contiene un descendiente con role="alert"', () => {
    const containerWithAlert: ElementLike = {
      classList: { contains: () => false },
      getAttribute: () => null,
      querySelector: (sel) => (sel === '[role="alert"]' ? {} : null),
    };
    expect(shouldElementBeInert(containerWithAlert, stage)).toBe(false);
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
    expect(shouldElementBeInert(normalHeader, stage)).toBe(true);
    expect(shouldElementBeInert(normalGrid, stage)).toBe(true);
  });
});
