const { app, BrowserWindow, Menu, Tray, nativeImage, shell } = require('electron');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const { resolveStartupPort } = require('./port');
const { fetchStoredLanguage, trayMenuTemplate, trayTooltip } = require('./tray-menu');

const isDev = !app.isPackaged;
const READINESS_TIMEOUT_MS = 30_000;

// Con puerto fijo el celular entra por tailscale serve, asi que cerrar la ventana no puede
// cortar el servidor: la app sigue en la bandeja hasta "Salir". Sin la variable, nada cambia.
const fixedPortEnv = process.env.LUCKHELX_PORT;
const remoteMode = fixedPortEnv !== undefined && fixedPortEnv !== '';

let activePort = null;
let tray = null;

// Dos aperturas serian dos servidores sobre la misma base. En dev no: comparte userData con la
// app instalada y no podria abrirse a la vez.
if (!isDev) {
  if (!app.requestSingleInstanceLock()) app.exit();
  app.on('second-instance', showWindow);
}

function waitForServer(port, childProcess) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutId;

    const cleanup = () => {
      clearTimeout(timeoutId);
      childProcess?.off('error', onChildFailure);
      childProcess?.off('exit', onChildExit);
    };

    const settle = (handler, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      handler(value);
    };

    const onChildFailure = (error) => {
      settle(reject, error);
    };

    const onChildExit = (code, signal) => {
      settle(
        reject,
        new Error(
          `Startup server exited before becoming ready (code: ${code}, signal: ${signal || 'none'})`
        )
      );
    };

    const attempt = () => {
      if (settled) return;

      const request = http.get(
        {
          hostname: '127.0.0.1',
          port,
          path: '/api/state',
        },
        (response) => {
          response.resume();
          if (response.statusCode >= 200 && response.statusCode < 300) {
            settle(resolve);
            return;
          }

          setTimeout(attempt, 300);
        }
      );

      request.on('error', () => {
        if (!settled) setTimeout(attempt, 300);
      });
    };

    timeoutId = setTimeout(() => {
      settle(
        reject,
        new Error(`Timed out waiting for 127.0.0.1:${port}/api/state to become ready`)
      );
    }, READINESS_TIMEOUT_MS);

    childProcess?.once('error', onChildFailure);
    childProcess?.once('exit', onChildExit);
    attempt();
  });
}

function killProcessTree(childProcess) {
  if (!childProcess || childProcess.killed) return;

  if (process.platform === 'win32') {
    // Síncrono a propósito: Electron mata al salir a sus hijos no detached, y un taskkill
    // lanzado con spawn moría antes de bajar el árbol, dejando `next dev` escuchando el puerto.
    spawnSync('taskkill', ['/pid', String(childProcess.pid), '/t', '/f'], { stdio: 'ignore' });
    return;
  }

  childProcess.kill('SIGTERM');
}

function createWindow() {
  if (activePort === null) return;

  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true },
  });
  // Los enlaces target="_blank" abren el navegador, no otra ventana de Electron.
  win.webContents.setWindowOpenHandler(({ url }) => {
    // openExternal rechaza si Windows no tiene navegador asociado: sin catch es un
    // unhandledRejection en el proceso principal.
    if (url.startsWith('https:')) {
      shell
        .openExternal(url)
        .catch((error) => console.error('no se pudo abrir el enlace', url, error));
    }
    return { action: 'deny' };
  });
  win.loadURL(`http://127.0.0.1:${activePort}`);
}

function showWindow() {
  const [existing] = BrowserWindow.getAllWindows();
  if (!existing) {
    createWindow();
    return;
  }
  if (existing.isMinimized()) existing.restore();
  existing.focus();
}

function createTray() {
  // Electron toma tray@2x.png solo en pantallas con escala 2x.
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png')));
  let shownLang = null;
  // Dos refrescos solapados: solo el ultimo iniciado aplica su respuesta.
  let refreshSeq = 0;
  // El idioma se cambia en Ajustes, con la app andando: se relee al pasar el mouse por el icono,
  // antes de que se pueda abrir el menu, y solo se reconstruye si cambio.
  const refresh = async () => {
    const seq = ++refreshSeq;
    const lang = await fetchStoredLanguage(activePort);
    if (seq !== refreshSeq || lang === shownLang) return;
    shownLang = lang;
    tray.setToolTip(trayTooltip(lang, activePort));
    tray.setContextMenu(
      Menu.buildFromTemplate(
        trayMenuTemplate(lang, { onOpen: showWindow, onQuit: () => app.quit() })
      )
    );
  };
  tray.on('mouse-enter', refresh);
  tray.on('click', showWindow);
  return refresh();
}

async function startLaunch() {
  activePort = await resolveStartupPort(fixedPortEnv);

  if (isDev) {
    // `next dev` ignora HOSTNAME y escucha en 0.0.0.0; -H lo deja en loopback, que es lo
    // que necesita tailscale serve.
    const child = spawn('npm', ['run', 'dev', '--', '-H', '127.0.0.1'], {
      env: {
        ...process.env,
        DB_PATH: process.env.DB_PATH,
        ELECTRON_RUN_AS_NODE: '1',
        HOSTNAME: '127.0.0.1',
        PORT: String(activePort),
      },
      stdio: 'inherit',
      shell: true,
    });

    app.on('before-quit', () => killProcessTree(child));

    await waitForServer(activePort, child);
    if (remoteMode) await createTray();
    createWindow();
    return;
  }

  const serverPath = path.join(process.resourcesPath, 'standalone', 'server.js');
  const child = spawn(process.execPath, [serverPath], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      HOSTNAME: '127.0.0.1',
      PORT: String(activePort),
      NODE_ENV: 'production',
    },
    stdio: 'inherit',
  });

  app.on('before-quit', () => killProcessTree(child));

  await waitForServer(activePort, child);
  if (remoteMode) await createTray();
  createWindow();
}

app.whenReady().then(() => {
  // En dev se respeta DB_PATH y, sin él, lib/db.ts cae a .local/data.db: la misma base
  // que `npm run dev`, la única con el catálogo. Solo el .exe usa la de userData.
  if (!isDev) {
    process.env.DB_PATH = path.join(app.getPath('userData'), 'data.db');
    process.env.CATALOG_PATH = path.join(process.resourcesPath, 'catalog.db');
  }
  startLaunch().catch((error) => {
    console.error('Failed to start Electron app:', error);
    app.quit();
  });
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && activePort !== null) {
    createWindow();
  }
});

app.on('window-all-closed', () => {
  if (remoteMode) return;
  if (process.platform !== 'darwin') app.quit();
});
