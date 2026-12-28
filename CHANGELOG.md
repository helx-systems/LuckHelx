# Changelog: LuckHelx

Historial de cambios notables de LuckHelx. Formato basado en Keep a Changelog y Semantic Versioning.

## [0.4.0] - Unreleased

### Added
* The 477 CS2 cases now ship with the app and are imported on first open, only into a database that has no CS2 case. An existing catalog and its prices are left as they are.
* Tasks no longer need a DeepSeek key: pick a difficulty (Trivial 5, Easy 10, Medium 25, Hard 50, Epic 100 XP) or type the XP yourself, up to 100.
* English interface, now the default, with Spanish selectable in Settings.
* Case battles can run several rounds, up to 5.
* Update notice in the header and version row in Settings, based on GitHub releases.

### Changed
* LuckHelx now ships as a Windows installer instead of a portable .exe. Your existing data is kept: the database stays in the same place.
* The installed app starts much faster, and opening it twice focuses the window already open.
* New sounds made from CC0 recordings replace the synthesized ones, with feedback for battles, trade-ups, sales and tasks.
* Redrawn upgrade dial and daily wheel, Barlow across the interface, and official Valve grade names.
* A catalog case never costs less than its contents resell for on average, so many cases cost more than before.
* Trade-up contracts charge their expected gain in XP.
* Selling an item worth 10 XP or more asks for confirmation. Inventory and statement load in pages with "Show more".
* Upgrade and case battle values are shown in XP.

### Fixed
* The balance stays in sync across pages, moving between them no longer resets a running Pomodoro, and a failed load offers a retry instead of showing 0 XP.
* The reward shop and case collection load far less data.
* The statement and its CSV add up to the balance, and every completion of a recurring task stays in the history.
* Backups now include the task history and leave out the DeepSeek API key.
* Achievements, help and Settings are reachable from every page.
* Accessibility and mobile layout fixes in the inventory, opening stage, battles and navigation.

## [0.3.0] - 2026-11-10

### Agregado
* Sistema canónico de float y desgaste de CS2 (HU-07 / #22):
  - Generación de float IEEE-754 con interpolación `[min, max]` precisa para cada arma según `cs2-float-ranges.json`.
  - Clasificación en los cinco rangos canónicos oficiales: Recién Fabricado (FN < 0.07), Casi Nuevo (MW < 0.15), Algo Desgastado (FT < 0.38), Bastante Desgastado (WW < 0.45) y Con Alto Desgaste (BS <= 1.00).
  - Componente accesible `FloatBar` con marcadores de grado y aguja indicadora de posición.
  - Indicador de float en tarjetas de inventario y desglose detallado en el modal de inspección.
  - Preservación y consumo FIFO de float por unidad en inventario, ventas y contratos de Trade-Up (#19).
* Unificación de carretes y escalado responsive (#15):
  - Hook centralizado `useChestReelSequence` para sincronizar animación, precarga y sonido mono-tira.
  - Escalado fluido mediante `clamp(150px, 14vw, 220px)` en monitores 1440p+ y compactación táctil bajo 480 px.
  - Skeletons animados con efecto `pulse` en tarjetas de cofres para transiciones sin salto de layout.
* Normalización canónica de catálogo de cofres (#17):
  - Fechas de lanzamiento formateadas con padding estricto `YYYY-MM-DD` en scripts de siembra y preset.
  - Purgado de fechas de inserción espurias mediante fallback a época Unix (`1970-01-01 00:00:00`) en cajas sin fecha de mercado oficial.
* Auditoría y QA integral:
  - Verificación matemática y de cadencia acústica en `reelTickTimes` (#13) certificando la fidelidad con la ráfaga densa de CS2.
  - Sesión de QA interactiva en vivo con Orca Browser validando aperturas individuales, apertura 5x en lote y venta de items.
  - 382 pruebas unitarias en verde con Vitest y 0 errores en TypeScript y oxlint.

## [0.2.0] - 2026-10-11

### Agregado
* Rebranding completo a LuckHelx en layout, header, SEO, términos, privacidad y contratos de arquitectura.
* Paridad 1:1 con el mercado de CS2. Un dólar equivale a un punto de XP (100 unidades enteras en SQLite).
* Venta de skins a valor real de mercado en dólares y centavos.
* Costo oficial de llaves CS2 fijado en 2.49 XP (2.49 USD).
* Rebalanceo de 477 cajas de CS2 según cotización real de Steam. Snakebite y Fracture cuestan 0.25 XP, Kilowatt 0.65 XP, cápsulas 0.90 XP, paquetes souvenir 3.50 XP y el fallback general queda en 1.50 XP.
* Resiliencia de precios con fallback por categoría de rareza (común $0.50, rara $2.00, épica $15.00, legendaria $80.00, especial con estrella $120.00). El endpoint de venta ya no bloquea transacciones si Steam no cotiza una skin.
* Precios de referencia iniciales para 112 skins y cuchillos populares sembrados en SQLite.
* Ventana semanal Stale-While-Revalidate (7 días) para refrescar cotizaciones sin congelar la interfaz.
* HU-05: Case Battles 1v1 contra bot simulado. Apertura simultánea contra cinco bots, ruleta dual sincronizada, audio procedimental y reglas de ganador se lleva todo (o conservan sus drops en empate).
* HU-06: CS2 Premier Rating entre 1.000 y 35.000+ puntos. Calcula constancia semanal, racha activa y misiones diarias en siete bandas de color oficiales. Aplica decay progresivo tras más de dos días sin registrar actividad.
* Insignia PremierRatingBadge en el encabezado con barra de progreso accesible hacia el siguiente nivel.

### Limpieza y rendimiento
* Eliminados todos los emojis de la interfaz y los scripts. Se reemplazaron por vectores SVG.
* Aguja de la ruleta alineada con el centro exacto del ítem ganador y rebote elástico idéntico a CS2.
* Salto inmediato a 0ms en la animación de apertura cuando el sistema detecta prefers-reduced-motion.
* Integración del toolchain de Rust con oxlint y biome para análisis estático e imports ordenados.
* 237 pruebas unitarias en verde con Vitest y 31 rutas estáticas/dinámicas compiladas en Next.js.
