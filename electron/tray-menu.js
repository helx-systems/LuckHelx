const http = require('http');

// Electron (CommonJS) no puede importar lib/i18n-*.ts, asi que los tres textos de la bandeja
// viven aca. electron/tray-menu.test.ts comprueba que los dos idiomas tengan las mismas claves.
const LABELS = {
  en: { open: 'Open', quit: 'Quit', tooltip: (port) => `LuckHelx (port ${port})` },
  es: { open: 'Abrir', quit: 'Salir', tooltip: (port) => `LuckHelx (puerto ${port})` },
};

// El idioma se pide al servidor local ya levantado (`GET /api/settings`, campo `language`) en vez de
// abrir la base desde el proceso principal: en `electron:dev` better-sqlite3 esta compilado para
// Node y Electron no lo carga (NODE_MODULE_VERSION distinto), y el servidor es el unico dueno de la
// ruta de la base. Sin respuesta valida el menu sale en ingles, el mismo default que `getLanguage`.
function fetchStoredLanguage(port, get = http.get) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (lang) => {
      if (settled) return false;
      settled = true;
      resolve(lang);
      return true;
    };
    const fail = (reason) => {
      if (done('en')) console.error(`tray: no se pudo leer el idioma (${reason}); se usa ingles`);
    };
    const request = get(
      { hostname: '127.0.0.1', port, path: '/api/settings', timeout: 3000 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          fail(`HTTP ${res.statusCode}`);
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        // Respuesta cortada a mitad: 'end' no llega y la promesa quedaba colgada.
        res.on('error', (error) => fail(error.message));
        res.on('close', () => fail('respuesta incompleta'));
        res.on('end', () => {
          try {
            done(JSON.parse(body).language === 'es' ? 'es' : 'en');
          } catch (error) {
            fail(error.message);
          }
        });
      }
    );
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', (error) => fail(error.message));
  });
}

function trayMenuTemplate(lang, { onOpen, onQuit }) {
  const labels = LABELS[lang] ?? LABELS.en;
  return [
    { label: labels.open, click: onOpen },
    { label: labels.quit, click: onQuit },
  ];
}

function trayTooltip(lang, port) {
  return (LABELS[lang] ?? LABELS.en).tooltip(port);
}

module.exports = { LABELS, fetchStoredLanguage, trayMenuTemplate, trayTooltip };
