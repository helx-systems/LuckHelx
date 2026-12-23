# Batallas de varias rondas (#11)

## Por qué

Pedido del dueño (issue #11): "Hoy el duelo es 1v1 de una sola caja. Extenderlo a batallas de varias
rondas (varias cajas en secuencia, total acumulado por jugador), con el carrete y el sonido nuevos que
ya usa la apertura."

Consejo del 2026-11-20: mercado (Sonnet), técnica (Sonnet) y simplicidad, móvil y accesibilidad (Haiku),
en dos rondas. Las posiciones quedan en `docs/roadmap/` junto a esta fase.

## Lo medido (copia de la base, `VACUUM INTO`)

- 477 cajas, todas con ítems; 1 caja tiene un pool de un solo ítem. 42 llevan llave.
- Solo 386 de 16.425 pares caja × ítem (2,4%) tienen precio de mercado real. 363 cajas no tienen
  ninguno: el valor de casi toda batalla sale de `getDeterministicSkinPrice`.
- Costo por ronda (`xp_cost` + llave efectiva): p50 3,50 XP, p90 90,93 XP, máximo 2.016 XP.
- Simulación con `pickChestItem` real, jugador contra bot, una caja repetida N veces:

| N | empate exacto | un drop vale más que los otros 2N-1 juntos | ganador de la ronda 1 = ganador final |
|---|---|---|---|
| 1 | 12,2% | n/a | n/a |
| 3 | 1,85% | 21,4% | 62,6% |
| 5 | 0,92% | 20,1% | 56,4% |
| 10 | 0,49% | 17,8% | 52,0% |

  Simplicidad la reprodujo con el mismo script. Pasar de 5 a 10 rondas duplica tiempo y costo y casi
  no cambia que un drop legendary decida 1 de cada 5 batallas.
- Bug actual, independiente de las rondas: `CaseBattleModal.tsx:152-155` no manda `operationId`,
  aunque la ruta lo acepta (`app/api/case-battle/route.ts:34-37`). Un reintento de red cobra dos veces.
- Ninguna pantalla llama a `GET /api/case-battle`: hoy el historial de duelos no se ve.

## Decisiones

1. **Una batalla** es una caja (la del modal) repetida N veces contra un bot de `BOTS`. N ∈ {1, 3, 5};
   la UI ofrece esas tres, default 3. El servidor valida entero 1..5 y responde 400 si no; sin `rounds`
   asume 1 (el cliente viejo sigue funcionando).
2. **Victoria:** gana el mayor total acumulado, comparado en centavos enteros (`Math.round(usd*100)`
   sumado ronda a ronda), nunca con `===` sobre flotantes. El empate exacto usa el desempate 50/50
   que ya existe (`isTiebreaker`). El ganador se lleva las 2N piezas; el perdedor, ninguna.
3. **Cobro:** uno solo, `N × (xp_cost + effectiveKeyCostUnits)`, dentro de la transacción y antes de
   sortear, con la guarda de saldo actual. Sin cobros por ronda ni estado parcial.
4. **Historial:** una fila de `redemptions` por apertura, como `batch-open`: el ganador recibe N filas
   propias con `xp_spent` = costo por ronda y N filas de botín con `xp_spent = 0`; el perdedor, N filas
   con `won_item_id NULL` y `xp_spent` = costo por ronda. Así `listChestOpens` cuenta N aperturas.
5. **Rondas guardadas en `case_battles.rounds_json TEXT`** (NULL = duelo viejo de 1 ronda), agregada
   con `ALTER TABLE` detrás de `PRAGMA table_info` en `initSchema`, como `migrateRewardsRequiresKey`.
   Cada elemento guarda la copia del ítem del jugador y del bot (id, nombre, rareza, imagen, valor):
   el historial no se resuelve por JOIN. Las columnas `player_item_*` y `bot_item_*` se siguen llenando
   con la ronda 1 (son NOT NULL). `lib/backup.ts` suma `rounds_json` a la lista de columnas de
   `case_battles`; un respaldo viejo sin la columna restaura con NULL.
   [Arbitraje: técnica proponía una tabla hija `case_battle_rounds` y 3 columnas de totales; simplicidad,
   una columna JSON. Gana la columna: las rondas se leen siempre enteras por batalla, nadie consulta
   por ronda, los totales se derivan de las rondas y el cambio en backup es un nombre en una lista en
   vez de una tabla nueva en export, DELETE y restore. Si algún día se filtra por ronda, se migra.]
6. **Idempotencia:** el modal genera `crypto.randomUUID()` por intento y lo manda como `operationId`.
   La rama de repetición del servidor devuelve las rondas guardadas. Va como primer commit, porque el
   doble cobro ya existe con N = 1.
7. **Contrato:** `POST /api/case-battle` acepta `rounds?: number`. La respuesta agrega
   `rounds: BattleRound[]`, `playerTotalUsd` y `botTotalUsd`, y conserva `playerItem`/`botItem`
   como ronda 1.
8. **Presentación:** secuencial, con el mismo par de carretes (jugador arriba, bot abajo) reutilizado
   por ronda, `buildReel`, `reelTickTimes` y `prepareCaseClips`. `MultiChestReel` no se usa: tiene un
   solo pool y filas apiladas. Encima, un marcador "Ronda k de N" con el total de cada lado, que sube
   cuando frena cada carrete: nunca muestra un drop ni un total antes de que se vea. El desbloqueo
   suena en la ronda 1; `playReveal` con la rareza de cada ronda; la fanfarria de victoria o derrota
   solo al final.
9. **Valor estimado:** el marcador y el veredicto dicen "valor estimado" cuando el total usa precios
   de fallback, que es casi siempre (lo medido arriba).
10. **Cerrar a mitad:** el servidor ya decidió y guardó todo antes de animar; cerrar solo pierde la
    animación. La X y Escape se comportan igual: mientras gira, saltan al resultado final; después,
    cierran.
    [Arbitraje: simplicidad pedía deshabilitar la X durante el giro; técnica, que salte como Escape.
    Gana saltar: un cierre deshabilitado es una trampa para teclado y lector, y Escape ya salta
    (`handleSkip`), así que dos controles con el mismo sentido no se contradicen.]
11. **Accesibilidad:**
    - Un solo anuncio en la región live existente, con el veredicto y los dos totales al final. Por
      ronda, solo texto visible.
    - Las tiras del carrete quedan `aria-hidden` siempre (hoy se exponen al terminar: 40 nombres por
      tira, `CaseBattleModal.tsx:395` y `:486`).
    - Al iniciar, el botón "Iniciar" se desmonta; el foco pasa al título del escenario de la batalla.
      Al terminar, a "Revancha".
    - Selector de rondas: tres botones con `aria-pressed` (mismo patrón que los chips). Sin navegación
      por flechas, por el arbitraje de pestañas de la spec de a11y.
    - Con `prefers-reduced-motion`, todas las rondas resueltas de golpe, sin confeti, un anuncio.
12. **360 px:** una sola columna, como hoy. Las 2N piezas del resultado van en una grilla de 2 columnas
    con scroll interno del modal. El botón de iniciar muestra el costo total y queda deshabilitado si el
    saldo no alcanza.

## Fuera de alcance

- **Después:** tope de 10 rondas; cajas distintas por ronda (necesita el selector B-09); modo "menor
  gana" (invierte el botín y el marcador, necesita diseño propio); pantalla de historial de batallas;
  excluir o avisar la caja con pool de un ítem (siempre empata y se decide por moneda).
- **Nunca:** multijugador, equipos, 2v2, modos de compartir, bots con ventaja o con otra caja.

## Al criterio del constructor

- La pausa entre rondas y si las rondas 2..N acortan el giro. Medir y reportar el tiempo total con N = 5.
- La forma exacta de `BattleRound` y los nombres de los textos, respetando la gramática de libro
  mayor de la UI.

## Verificación

- Tests de `executeCaseBattle` con `rand` inyectado: N filas de `redemptions`, cobro único, empate en
  centavos, saldo insuficiente sin filas ni cobro, idempotencia con `operationId` devolviendo las
  mismas rondas, N fuera de rango con 400.
- `db.test.ts`: la migración de `rounds_json` corre dos veces sin error y no toca filas viejas.
- Round-trip de backup con una batalla de 3 rondas y restauración de un respaldo sin la columna.
- En vivo, sobre una copia de la base: N = 1, 3 y 5 en escritorio y 360 × 780; foco tras iniciar y
  al terminar; X y Escape durante el giro; movimiento reducido.
