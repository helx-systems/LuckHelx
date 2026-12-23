# Calidad de la ruleta diaria y el upgrade

Fecha: 2026-11-28. Fase 05 del roadmap. Consejo: `docs/roadmap/05_calidad-juegos/investigacion/` (r1 y r2 de mercado, técnica y simplicidad; 57 capturas).

## Por qué

El dueño, el 2026-11-20: "que la calidad de todo se mantenga como lo de las cajas, la ruleta, el upgrade estan muy por detras de la competencia, ojo con eso".

La vara es la apertura de cajas: el sonido y el resultado salen de la geometría del movimiento. De la competencia no hay cifras publicadas (r2-mercado), así que lo único que se puede verificar es la distancia a la vara propia, que sí está medida.

## Lo medido (r1/r2-técnica, Chrome real sobre una copia de la base)

- **Vara** (`lib/chest-reel-sequence.ts`): clip de desbloqueo 1000 ms antes del giro (`REEL_UNLOCK_LEAD_MS`, :9). Giro de 6500 ms con `SPIN_BEZIER` (.12,.8,.18,1), que recorre el 52% en el primer 10% del tiempo. Unos 33 ticks agendados en el reloj de audio, uno por cada borde que cruza el marcador. `playReveal` sale a giro + 120 ms (`landTimer`, :143).
- **Ruleta** (`components/DailySpinModal.tsx`): 8 sectores iguales de 45° para premios con probabilidades 50/30/15/5 (`lib/daily-spin.ts`), así que el dibujo muestra el jackpot al 12,5%. Tiene 14 ticks con `setTimeout` fijo que no coinciden con los bordes, y la CSS usa .2 contra el .18 de los ticks (desfase de hasta 37 ms). El sonido y el giro salen en el mismo instante. El cierre usa `playLevelUp`. "Caja CS2" y "Llave CS2" acreditan XP. Los sublabels miden 7,8 px a 360.
- **Upgrade** (`components/upgrade/UpgradeWheel.tsx`): cúbica `1-(1-p)^3` en 3200 ms, que recorre el 27% en el primer 10% (la mitad de rápido que la vara al arrancar). Dispara un tick por frame (94 a 108, una ráfaga) contra marcas dibujadas cada 15°. El dial usa hex gris-azulados (#141820, #2b3442…) fuera de la paleta. El fracaso se muestra solo con un toast y borra la selección. "Girar Derecha/Izquierda" no gira nada: solo mueve el sector (`page.tsx:594-612`). En 360 el CTA queda a 1029 px.
- **Inventario**: los precios de fallback se muestran sin `~` (`app/inventory/page.tsx:494`).

## Decisiones

### Compartido (`lib/chest-reel.ts`)
1. `reelTickTimes` acepta `marks?: number[]`: posiciones de borde (en las mismas unidades que `targetOffset` y `markerStartPx`) que reemplazan la grilla uniforme `j * pitchPx`. Sin `marks`, el carrete se comporta igual que hoy.
2. Nuevo `spinProgressAt(t: number): number`, el avance de `SPIN_BEZIER` al tiempo normalizado `t ∈ [0,1]`, con la misma bisección. Lo usan los lectores por frame (el canvas del upgrade) para seguir la curva de la vara. `reelTickTimes` sigue resolviendo los ticks de antemano.

### Ruleta diaria
3. **Cuatro sectores proporcionales** de 180°, 108°, 54° y 18°: la rueda es su propia tabla de probabilidades. La economía no cambia. Cada premio tiene un sector y desaparece el `Math.random` entre sectores iguales. [Arbitraje: forma B. Mercado y técnica la defienden, y simplicidad la recomienda en r2 §5. La leyenda sola deja la forma mintiendo.]
4. **Jitter acotado** a ±(mitad del sector − 3°), o sea ±6° para el jackpot. Si el jitter saca el puntero del sector, la rueda muestra un premio y el texto dice otro. Es obligatorio.
5. **Etiquetas:** solo la cifra, sin sublabels en el SVG. La del sector de 18° va radial, porque tangencial no cabe (51 px de texto contra 30 px de cuerda a 360). Al lado de la rueda va una leyenda con un swatch por premio, "50% · 30% · 15% · 5%" y "1 de 20" para el jackpot. Es lo que lee el lector de pantalla, porque la rueda es `aria-hidden`.
6. **Giro:** 5000 ms con `transition: transform 5000ms ${SPIN_EASING}`. [Arbitraje: técnica propone 5000 con un cálculo de cola, una rueda a 6500 ms se arrastra unos 2 sectores al final. Nadie lo refutó con evidencia, y la duración se calibra con el oído.]
7. **Anticipación:** `prepareCaseClips()` al abrir el modal y `playCaseUnlockClip()` al clic. El giro arranca a `REEL_UNLOCK_LEAD_MS`, y la llamada a `/api/daily-spin` se solapa con esa espera. [Arbitraje: 1000 ms, la constante medida de la vara, contra los 600 que técnica propuso sin medir.]
8. **Ticks:** `reelTickTimes(5000, { targetOffset: grados totales, markerStartPx: ángulo inicial bajo el puntero, pitchPx: 1, marks })`, con los bordes 0/180/288/342 repetidos por vuelta, y `scheduleReelTicks`. Reemplaza los 14 `setTimeout`.
9. **Cierre:** a giro + 120 ms suena `playReveal(rareza del premio)` (común, rara, épica y legendaria para el jackpot) y el sector ganador queda resaltado: los otros bajan a `opacity` .35. Después aparece el resultado. [Arbitraje: 120 ms, medido en la vara (`chest-reel-sequence.ts:143`), contra 600 ms propuestos sin medición. Queda como una sola constante.]
10. **Rótulos honestos:** el premio se nombra en XP ("1,50 XP", "15,00 XP"), sin "Caja CS2" ni "Llave CS2". Un solo formato con `formatXp`.
11. **Ya giraste hoy:** muestra la hora del próximo giro. El foco va a "Aceptar" al aparecer el resultado.
12. **Movimiento reducido:** el giro resuelve en 0 ms, sin anticipación ni pausa, y suena solo el revelado.

### Upgrade
13. **Curva de la vara:** el canvas usa `spinProgressAt(elapsed / 4500)` en lugar de la cúbica. [Arbitraje: técnica pide la bézier compartida y simplicidad la cúbica en forma cerrada. El pedido es "como las cajas" y la diferencia medida está en el arranque (27% contra 52%). Exportar una función reusa la bisección que ya existe.]
14. **Ticks:** `reelTickTimes(4500, { targetOffset: grados totales, markerStartPx: ángulo inicial, pitchPx: 15 })` (unos 62 ticks, último intervalo de unos 1085 ms, cerca de los 1109 de la vara) más `scheduleReelTicks`. Se quita el tick por frame.
15. **Anticipación:** el mismo clip y el mismo `REEL_UNLOCK_LEAD_MS` que la ruleta, solapados con `/api/upgrade`.
16. **Cierre:** a giro + 120 ms, `playReveal` con la rareza del objetivo si gana, o el sonido de fracaso que ya existe si pierde. La aguja queda quieta y el sector sigue visible.
17. **Fracaso con momento propio:** un panel de resultado persistente con `role="status"` en la misma tarjeta del dial: "No salió. Se perdió {nombre} (~{valor})". La selección y el sector se mantienen hasta que el usuario pulse "Volver a empezar". No lleva "casi", ni reintento con bonus, ni confeti. El ángulo de la tirada queda en el detalle de provably fair, no en el titular. El éxito usa el mismo panel.
18. **Dial en la paleta:** escenario oscuro en los dos temas, como el carrete. Lee `--reel-bg`, `--reel-cell`, `--reel-text` y `--reel-marker` con `getComputedStyle`, como ya hace con `--accent-primary`. No quedan hex fijos.
19. **Modo de sector:** "Girar Derecha / Izquierda" pasa a "Gana por debajo" / "Gana por encima", con el sector dibujado en el lado que corresponde. No se agregan textos de ayuda.
20. **360:** al iniciar, `scrollIntoView({ block: 'center' })` sobre el dial (con `behavior: 'auto'` si hay movimiento reducido).

### Transversal
21. **Toasts arriba en móvil** (≤640 px), para no tapar la barra inferior.
22. **Sin pestaña lateral de color** en `.toast-item` ni en `.battle-verdict-card`: un borde de 1px teñido en todo el contorno. El estado ya se nombra con texto. El contraste se mantiene AA.
23. **Inventario:** `~` y "estimado" en cada precio de fallback (`isFallback`), y un solo formato con `formatXp`.

## Fuera de esta tanda

- **Después:** escalar duraciones por el ajuste `spinDurationMs`, confeti, historial gráfico del upgrade, formulario de recompensas colapsado en móvil, explicación de XP 0 en el libro, evaluar logros, ajustes, duelo y trade-up.
- **Nunca:** near-miss forzado, feed de otros usuarios, urgencia o cuenta regresiva, premio de consolación, pausas "de competencia" sin medición.

## Al criterio del constructor

La forma exacta de la leyenda, el radio de la etiqueta radial, el copy del panel de éxito y el nombre de la constante de 120 ms. Con una condición: que quede en un solo lugar.

## Cómo se verifica

- Tests puros: `marks` en `reelTickTimes` (bordes no uniformes, dedupe de 25 ms, sin `marks` igual que hoy), `spinProgressAt` (0 → 0, 1 → 1, monótono, 0,1 → 0,524 ± 0,005), y el jitter que nunca sale del sector (barrido de los 4 premios).
- La skill `luckhelx-qa`: vitest con el conteo esperado, `tsc`, `oxlint`, y la app en vivo sobre una copia hecha con `VACUUM INTO`, con capturas a 1440 y 360 de la ruleta (inicial, girando, resultado, ya giraste) y del upgrade (selección, girando, éxito, fracaso).
- El oído lo pone el dueño.
