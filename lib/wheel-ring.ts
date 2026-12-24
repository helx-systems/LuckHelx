// Geometria comun del aro de las dos ruletas (Upgrade y giro diario), en un lienzo de 360 x 360.
export const RING = {
  size: 360,
  center: 180,
  outer: 158,
  inner: 122,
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
