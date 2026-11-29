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
    const fail = (reason) => {
      console.error(`tray: no se pudo leer el idioma (${reason}); se usa ingles`);
      resolve('en');
    };
    const request = get({ hostname: '127.0.0.1', port, path: '/api/settings', timeout: 3000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        fail(`HTTP ${res.statusCode}`);
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body).language === 'es' ? 'es' : 'en');
        } catch (error) {
          fail(error.message);
        }
      });
    });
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
