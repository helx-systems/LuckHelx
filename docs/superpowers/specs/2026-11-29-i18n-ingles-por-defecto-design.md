# Interfaz en ingles por defecto, espanol como opcion

Estado: en implementacion en `feat/i18n-en` (parte de `develop` dce6c84).

## Alcance

Entra: todo texto que el usuario lee en la UI. Inventario por superficie (lineas con texto en
espanol, aprox.): `app/upgrade/page.tsx`, `app/rewards/page.tsx`, `app/page.tsx` (dashboard),
`app/inventory/page.tsx`, `app/ledger/page.tsx`, `Header`, `MobileNav`, `SettingsModal`,
`CaseBattleModal`, `TradeUpModal`, `HelpModal`, `ChestDetailModal`, `SkinDetailModal`,
`DailySpinModal`, `CollectionsModal`, `AchievementsModal`, `BatchOpeningModal`,
`DailyQuestsWidget`, `PomodoroWidget`, `PremierRatingBadge`, `ActivityHeatmap`, `StreakBadge`,
`Toast`, `ConfirmModal`, `KeyboardShortcuts`, `not-found`, metadatos de `layout.tsx`.

Fuera de alcance (no se traduce):
- Nombres de skins, cajas, armas y grados de Valve: ya son los oficiales en ingles.
- Historial: `redemptions.reward_name`, `item_name` y los labels copiados al estado de cuenta
  se muestran tal cual se guardaron. No se traducen retroactivamente.
- `app/privacy` y `app/terms`: se traducen (decision del dueno: app local de un solo usuario, sin revision
  legal). Ingles por defecto, espanol con el idioma guardado; mismas claves `privacy.*` / `terms.*` / `legal.*`.
- Comentarios y mensajes de commit.

## Arquitectura del diccionario

- `lib/i18n.ts`: tipo `Lang = 'en' | 'es'`, `DEFAULT_LANG = 'en'`, `isLang`, `translate(lang, key, params)`,
  `LOCALE[lang]`. Sin dependencias.
- `lib/i18n-en.ts`: fuente de verdad. `const en = {...} as const`; `MessageKey = keyof typeof en`.
- `lib/i18n-es.ts`: `export const es: Record<MessageKey, string>`. Una clave que falte en `es`
  (o una sobrante) es error de `tsc`. Un test lo comprueba tambien en tiempo de ejecucion,
  junto con que cada clave tenga los mismos marcadores `{param}` en los dos idiomas.
- Interpolacion `{nombre}`. Plurales: dos claves (`...One` / `...Other`) elegidas por quien llama.
- `components/I18nProvider.tsx`: contexto con `lang`, `t`, `fmtXp`, `setLang`. El layout (servidor)
  lee el idioma guardado y se lo pasa como `initialLang`: sin parpadeo ni error de hidratacion.
  `<html lang>` sigue al idioma. El layout pasa a `force-dynamic` porque lee la base.

## Persistencia

Clave `language` en `meta`, junto a los demas ajustes (`lib/settings-store.ts`:
`getLanguage` / `setLanguage`, valor invalido o ausente = `en`). `GET /api/settings` devuelve
`language`; `POST /api/settings` acepta `{ language }` dentro de la misma transaccion que el resto.
Se elige en `SettingsModal`. No hay migracion de esquema: `meta` es clave-valor.
Quien ya usaba la app (espanol) la vera en ingles tras actualizar y la cambia en Ajustes.

## Numeros y fechas

`formatXp(units, lang)` sigue entrando por unidades enteras (centavos). Formato por idioma, a mano
(no `Intl`, por la regla de hidratacion de `lib/xp.ts`):
- `en`: `1,234.56`, `0.39`, entero sin decimales.
- `es`: `1.234,56`, `0,39` (el formato anterior).
`parseXpInput(raw, lang)`: en `en` el punto es el decimal y la coma se descarta como separador de miles
(`1,234.5` vale 1234,5 XP); en `es` coma o punto son decimal, como antes (por eso `16.937` leido en `es` vale
16,937 XP: el formato de salida con punto de miles no se vuelve a leer en `es`, solo en `en`).
Porcentajes, multiplicadores y dolares (`formatPercent`, `formatMultiplier`, `formatUsdCents`) siguen la misma
regla, con `lang` como ultimo argumento y `en` por defecto.
Fechas: `localeOf(lang)` (`en-US` / `es`) para `toLocaleDateString` y `toLocaleTimeString`.
Los puntos de Premier (`1,234`) ya usaban `en-US`; no cambian en ningun idioma (convencion de CS2).

## Mensajes de error de la API

Decision: viajan como texto, no como clave. Los errores de validacion (cuerpo malformado, id
invalido) no los produce la UI en uso normal; pasan a un ingles estable. Los que un usuario puede
provocar (saldo insuficiente, sin clave de DeepSeek, respaldo invalido, no tenes ese objeto) los
localiza el servidor con el idioma guardado (`getLanguage`) via `translate`. La UI muestra
`data.error` tal cual y, si falta, su propio texto traducido.

## Textos armados en el servidor

- Errores de lib que ve el usuario (`XP insuficiente` en apertura multiple y batallas), titulos de misiones y
  etiquetas del estado de cuenta / CSV armadas al leer (`Venta: ...`, `Upgrade: ... (Exito)`, cabeceras, tipos):
  usan `getLanguage(db)` y `translate`, porque la funcion ya recibe `db`. Sin cambiar firmas.
- Lo guardado no se traduce: `redemptions.reward_name`, `won_item_name`, titulos de tareas, `xp_reasoning`.
- Los errores de validacion de las rutas (cuerpo malformado, id invalido) siguen como texto en espanol sin
  traducir: la UI en uso normal no los produce. Pendiente pasarlos a ingles estable (tanda 9).

## Plan por tandas

1. Infraestructura (diccionario, formato, persistencia, provider, layout) + Ajustes + tests.
2. Header, MobileNav y componentes chicos (Toast, ConfirmModal, Streak, atajos, not-found).
3. Dashboard.
4. Recompensas.
5. Inventario.
6. Upgrade.
7. Estado de cuenta.
8. Modales (Case Battle, Trade-up, detalle de cofre y skin, ruleta, colecciones, logros, ayuda, apertura).
9. Errores de la API y verificacion en vivo (1440 y 360 px, en y es).

## Estado (feat/i18n-en)

Hecho: tandas 1 a 8 (infraestructura, Ajustes, Header/MobileNav, Dashboard, Recompensas, Inventario, Upgrade,
Estado de cuenta, modales de batalla, trade-up, ayuda, logros, album, ruleta, lote, Premier).
Hecho en `feat/i18n-resto`: `app/privacy` y `app/terms`; menu de la bandeja de Electron (`electron/tray-menu.js`:
pide el idioma a `GET /api/settings` del servidor local, no a la base, porque en `electron:dev` better-sqlite3 esta
compilado para Node y el proceso principal no lo carga; se relee al pasar el mouse por el icono y se reconstruye solo
si cambio); errores de `lib/upgrade.ts`, `lib/trade-up.ts` y `lib/daily-spin.ts` que la UI puede provocar y el nombre
`Coleccion General`.
Pendiente: errores de validacion de las rutas API y los de `lib/trade-up.ts` / `lib/upgrade.ts` que la UI no puede
provocar (cuerpo malformado, ids invalidos, `inputGrade`/`inputRarity` ajenos a la UI) siguen en espanol; las constantes
en espanol de `lib/achievements.ts` y de los bots (`lib/case-battle.ts`) quedan como datos de respaldo sin uso en la UI
(la UI usa las claves `ach.*` y `bot.*`).
