import type { CSSProperties, ReactNode } from 'react';

/** `won` y `lost` solo despues de frenar: durante el giro el marco no adelanta el resultado. */
export type WheelState = 'idle' | 'ready' | 'spin' | 'won' | 'lost';

/** Maquina comun de las dos ruletas: halo, marco de laton y esfera. La luz es `light`. */
export default function WheelFrame({
  state,
  light,
  children,
}: {
  state: WheelState;
  light: string;
  children: ReactNode;
}) {
  return (
    <div className={`wheel stage-dark is-${state}`} style={{ '--light': light } as CSSProperties}>
      <div className="wheel-halo" />
      <div className="wheel-rays" />
      <div className="wheel-burst" />
      <div className="wheel-bezel" />
      <div className="wheel-face" />
      {children}
    </div>
  );
}
