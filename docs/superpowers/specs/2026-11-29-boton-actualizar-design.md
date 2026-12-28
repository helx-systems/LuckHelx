# Botón de actualizar desde los releases de GitHub (#33, opción B)

> 2026-12-27: el release pasa de portable a instalador NSIS (`LuckHelx-<v>-setup.exe`), porque el portable se extrae en cada apertura (~31 s). Donde esta spec dice portable, vale el instalador.

Fecha: 2026-11-29.

## Por qué

En palabras del dueño:

> "meter un boton como el de orca para actualizar basado en los realeases, donde haga el update"
>
> "la B, dale con el consejo, pues esa era mi idea, con github"

La opción B es sin dependencias: la app compara su versión con el último release y lleva al `.exe` portable.

## Lo medido

- **API de GitHub.** `GET api.github.com/repos/helx-systems/LuckHelx/releases/latest` responde 200:
  - `tag_name: "v0.3.0"`, `draft` y `prerelease` en false;
  - `assets: []` y `html_url` del release;
  - sin token, el límite es de 60 consultas por hora por IP, con `Cache-Control: max-age=60` y ETag.
- **Releases.** Ni v0.2.0 ni v0.3.0 tienen assets.
- **Electron.** `electron/main.js` no tiene preload, IPC ni `setWindowOpenHandler`. Un `target="_blank"` (hoy ya hay uno en `components/SkinDetailModal.tsx:240`) abre una ventana de Electron dentro de la app, no el navegador.
- **Versión visible.** `components/SettingsModal.tsx:492` tiene la versión escrita a mano.
- **Configuración.** `tsconfig.json` tiene `resolveJsonModule`. electron-builder portable emite `LuckHelx 0.3.0.exe`, con espacio [sin medir en esta sesión: no hay `dist/`].
- **Orca** (leído de su `app.asar` instalado):
  - usa `electron-updater` con NSIS;
  - estados idle, checking, available, downloading, downloaded y error, con reintento;
  - consulta cada 24 h y muestra un aviso visible.
  - LuckHelx es portable, así que de Orca se toman los estados y el aviso, no el mecanismo de instalación.

## Decisiones

1. **Ruta `GET /api/update`** (`app/api/update/route.ts`):
   - consulta server-side `releases/latest` con timeout de 5 s y `User-Agent` genérico;
   - no toca la base;
   - funciona igual en Electron, `npm run dev` y el celular.
2. **Versión actual.** Se importa de `package.json` en la ruta. [Arbitraje: técnica proponía `env` en `next.config` y mercado, `app.getVersion()` por variable de entorno. Gana el import porque es una sola fuente, sin tocar config ni Electron, y webpack lo empaqueta en el standalone. En dev queda verificado; en el standalone queda [sin medir] hasta el próximo `electron:build`.] El pie de `SettingsModal` deja de estar escrito a mano y muestra la versión que devuelve la ruta.
3. **Función pura `compareVersions`** en `lib/update-check.ts`, con test:
   - acepta tags `vX.Y.Z` y compara numéricamente (0.9.0 < 0.10.0);
   - devuelve `'newer' | 'same' | 'older' | 'invalid'`;
   - una versión local más nueva que la remota cuenta como "al día".
4. **Respuesta de la ruta:** `{ current, latest, status, releaseUrl, assetUrl | null }`. El `.exe` se elige como el primer asset que termina en `.exe`.
   - Sin red, con 403 o 429, o con una respuesta ilegible: 502 y `{ error }`, nunca "al día".
   - Un release sin `.exe` es un estado válido: se ofrece la página del release.
5. **Dónde y cuándo.** [Arbitraje: técnica y simplicidad pedían solo un botón manual en Ajustes, y mercado una insignia en el encabezado con chequeo al abrir. Gana el aviso visible porque el dueño pidió "como el de Orca" y Orca avisa sin que lo busques. Se toma el corte chico:]
   - **Chequeo:** una sola vez por sesión al cargar la app, con caché en memoria del servidor de 6 h, que no se escribe en la base. Sin polling.
   - **Insignia:** "Actualizar a vX.Y.Z" en el encabezado (`components/Header.tsx`), solo cuando hay versión nueva. Es un enlace directo a la descarga (el `.exe`, o la página del release si no hay `.exe`), como el botón de Orca. No abre Ajustes, porque `SettingsModal` solo se monta en `app/page.tsx` y el encabezado está en todas las páginas.
   - **Ajustes:** la fila "Versión" tiene "Buscar actualizaciones" (manual, saltea la caché) y, si hay versión nueva, "Descargar vX.Y.Z" (o "Ver release", si no hay `.exe`).
6. **Abrir afuera.** Los enlaces son `<a href target="_blank" rel="noopener noreferrer">`. `electron/main.js` suma un `setWindowOpenHandler` que manda a `shell.openExternal` solo las URLs `https:` y devuelve `{ action: 'deny' }`. Arregla de paso el enlace de `SkinDetailModal`. En el navegador o el celular el mismo enlace funciona sin código extra. [Arbitraje: no se detecta el user agent para ocultar el `.exe` en el celular (YAGNI).]
7. **Accesibilidad.**
   - Hay una región `role="status" aria-live="polite"` montada desde el primer render, con textos para "Buscando…", "Estás al día (vX)", "Hay una versión nueva: vX" y "No se pudo consultar GitHub", este último con "Reintentar".
   - Mientras busca, el botón usa `aria-disabled` en vez de `disabled`, para no perder el foco dentro del `<dialog>`.
   - Los objetivos miden 44 px o más y a 360 px van a ancho completo.
8. **Publicar el asset.**
   - En `package.json`, `build.win.artifactName` pasa a `LuckHelx-${version}-portable.exe`.
   - Un script nuevo, `scripts/release-upload.js` (`npm run release:upload`), sube `dist/LuckHelx-<v>-portable.exe` y un `SHA256SUMS.txt` (con `crypto` de Node) al tag `v<version>` usando `gh release upload --clobber`.
   - El script no construye: el build queda aparte, porque toca la base de desarrollo.

## Fuera

- **Después:**
  - las notas del release dentro de la app;
  - "no avisar de esta versión";
  - verificar el hash dentro de la app;
  - publicar desde CI;
  - firmar el `.exe` (SmartScreen avisa) [sin medir].
- **Nunca:**
  - `electron-updater` sobre un portable;
  - reemplazar el `.exe` de forma automática;
  - descarga silenciosa;
  - un token de GitHub dentro de la app.

## Al criterio del constructor

El estilo de la insignia, siempre dentro de los tokens existentes, y el texto exacto de los estados.
