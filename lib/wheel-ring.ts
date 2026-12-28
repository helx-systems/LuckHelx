// Geometria comun del aro de las dos ruletas (Upgrade y giro diario), en un lienzo de 360 x 360.
export const RING = {
  size: 360,
  center: 180,
  outer: 152,
  inner: 118,
  /** Una marca cada 3 grados, desfasada media marca: los bordes de sector caen entre dos. */
  stepDeg: 3,
  barWidth: 4,
} as const;

export const RING_BARS: readonly number[] = Array.from(
  { length: 360 / RING.stepDeg },
  (_, i) => (i + 0.5) * RING.stepDeg
);

/** Si `angle` cae en el sector [start, end). El sector puede cruzar las 12 en punto. */
export function inSector(angle: number, start: number, end: number): boolean {
  const mod = (n: number) => ((n % 360) + 360) % 360;
  return mod(angle - start) < end - start;
}

/** Trazo SVG con las marcas del sector [start, end): sirve al canvas (Path2D) y al SVG. */
export function barsPath(start = 0, end = 360): string {
  const at = (deg: number, r: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(r * Math.sin(rad)).toFixed(2)} ${(-r * Math.cos(rad)).toFixed(2)}`;
  };
  return RING_BARS.filter((deg) => inSector(deg, start, end))
    .map((deg) => `M${at(deg, RING.inner)}L${at(deg, RING.outer)}`)
    .join('');
}

/** Un tubo encendido: resplandor ancho y tenue, cuerpo y nucleo claro. Sin shadowBlur, que es caro. */
export const TUBE_LAYERS = [
  { width: 13, alpha: 0.1, core: false },
  { width: 8, alpha: 0.22, core: false },
  { width: RING.barWidth, alpha: 1, core: false },
  { width: 1.4, alpha: 0.6, core: true },
] as const;
