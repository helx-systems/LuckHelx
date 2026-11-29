# Seguimiento de la fase 05: unidades del upgrade, cifras de la ruleta, toasts e ícono

Fecha: 2026-11-29. Complementa `2026-11-28-calidad-ruleta-upgrade-design.md`.

## Por qué

El dueño delegó estas decisiones: "sobre las decisiones, hazlo basado en tu opinion y investigacion de agentes".
La revisión de oído de la fase 05 queda para después. Cubre los issues #28, #30 y #31 y un 500 en `/icon.svg` medido en vivo.

## Lo medido (copia de la base, `next dev` sobre la copia, 2026-11-29)

- El flujo de fracaso del upgrade se probó en vivo a 1440 y a 360 px:
  - el panel `role=status` persiste y el foco cae en "Volver a empezar";
  - el botón queda deshabilitado y no hay scroll horizontal;
  - el saldo y `/api/state` coinciden.
- `GET /icon.svg` devuelve 500 con el error "conflicting public file and page". `app/icon.svg` y `public/icon.svg` son idénticos (`cmp`).
- Los precios: 144 de 11.392 filas de `rewards` tienen precio real; el resto usa el de respaldo, así que `~` es el caso normal. Solo 2 skins pasan de 1000 XP. El máximo, 175.000 unidades, se muestra como "1.750 XP".
- La paridad es 1:1: `formatXp(c)` y `formatUsdCents(c)` dan el mismo número, así que #28 es un cambio de rótulo, no de valor.
- Contraste del borde sobre `--bg-card` (calculado):
  - `--text-dim`: 3,20:1 en oscuro y 3,07:1 en claro.
  - `--border-hover`: 2,04 y 1,77.
  - `--border`: 1,28.

## Decisiones

1. **#28: el upgrade muestra XP como única unidad.** Todos los `~US$ {formatUsdCents(x)}` de `app/upgrade/page.tsx` pasan a `{formatXp(x)} XP`. Lleva `~` solo donde el valor sale del precio de respaldo, con el mismo criterio que `app/inventory/page.tsx`. El badge MERCADO queda. Los tres roles coincidieron.
2. **#28, historial:** la fila de `upgrades` no se toca, porque ya guarda unidades. Solo cambia cómo se muestra.
3. **#28, lector de pantalla:** el `~` va con `aria-hidden` y al lado un `sr-only` "aprox.", si el proyecto ya tiene la clase `sr-only`. Si no la tiene, se usa `title`/`aria-label` en el contenedor, sin agregar una utilidad nueva.
4. **#31: cada cifra de la ruleta se contrarrota.** Rota `-(mid + R)`, con la misma transición que la rueda, así que la suma da 0 en cada frame y la cifra queda derecha en reposo, durante el giro y con reduced motion. Se elimina la rama de texto radial: "15" mide ~26 px y la cuerda del jackpot, 35,7 px. La regla se aísla en una función pura con test, que verifica `(mid + R + label) mod 360 == 0`. Los tres roles coincidieron.
5. **#30: el borde del toast info pasa a `var(--text-dim)`.** Éxito conserva `--accent-primary` y error `--error`. [Arbitraje: mercado proponía `--accent-secondary`, sin medir; simplicidad, `--border`, que da 1,28:1 y no llega al 3:1 de WCAG 1.4.11. Gana `--text-dim` porque es el único con contraste medido ≥ 3:1 en los dos temas.]
6. **Ícono:** se borra `app/icon.svg` y queda `public/icon.svg`, que referencian `layout.tsx:11`, el README y el manifest. Pasa con `GET /icon.svg` en 200 después de reiniciar `next dev`.

## Fuera

- **Después:**
  - #29, el `onReveal` en `useChestReelSequence`. [Arbitraje: técnica y simplicidad lo difieren, y mercado lo admitía.] Pasar solo `onReveal` no alcanza: el hook nunca resetea `spinning` ni `landed`, y el upgrade gira muchas veces. Además el revelado se adelantaría ~16-33 ms [sin medir]. Va en un PR propio, con test de `reelTimeline`.
  - El valor en US$ como tooltip.
- **Nunca:**
  - US$ como segunda unidad visible.
  - Reescribir filas del historial.
  - Volver a la pestaña lateral de color en los toasts.
  - El near-miss forzado.

## Al criterio del constructor

El texto exacto del `sr-only`, y si la función de #31 vive en `lib/daily-spin-wheel.ts` (donde ya está la tabla de premios) o junto al componente.
