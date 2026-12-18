import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  Menu,
  screen,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';
import { buildServer, type CandleTrackerServerInstance } from '../../backend/src/server.js';

const IS_SMOKE_TEST = process.env.CANDLETRACKER_DESKTOP_SMOKE === '1';

let mainWindow: BrowserWindow | null = null;
let backendServer: CandleTrackerServerInstance | null = null;
let isQuitting = false;

function resolveFrontendDistDir(): string {
  // Packaged build places `frontend` next to `main.cjs` inside `dist/`.
  const adjacentDist = path.resolve(__dirname, 'frontend');
  if (fs.existsSync(path.join(adjacentDist, 'index.html'))) {
    return adjacentDist;
  }
  // Unpacked local dev fallback (`electron .` from `desktop/`).
  const repoDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(path.join(repoDist, 'index.html'))) {
    return repoDist;
  }
  throw new Error(
    `CandleTracker frontend dist not found at "${adjacentDist}" or "${repoDist}". Run pnpm run build first.`
  );
}

function resolveWindowIcon(): string | undefined {
  const adjacentIcon = path.resolve(__dirname, 'icon.png');
  if (fs.existsSync(adjacentIcon)) return adjacentIcon;
  const resourceIcon = path.resolve(__dirname, '../resources/icon.png');
  if (fs.existsSync(resourceIcon)) return resourceIcon;
  return undefined;
}

function resolvePreloadScript(): string | undefined {
  const adjacentPreload = path.resolve(__dirname, 'preload.cjs');
  if (fs.existsSync(adjacentPreload)) return adjacentPreload;
  return undefined;
}

function sendMenuAction(action: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  mainWindow.webContents.send('candletracker:menu-action', action);
}

function resolveDevPersonalScriptsFallback(): string | undefined {
  if (app.isPackaged) return undefined;
  const localDevPersonal = path.resolve(__dirname, '../../personal/scripts.json');
  return fs.existsSync(localDevPersonal) ? localDevPersonal : undefined;
}

function resolveDevPersonalBotsFallback(): string | undefined {
  if (app.isPackaged) return undefined;
  const localDevPersonal = path.resolve(__dirname, '../../personal/bots.json');
  return fs.existsSync(localDevPersonal) ? localDevPersonal : undefined;
}

async function startEmbeddedBackend(): Promise<string> {
  const userDataDir = app.getPath('userData');
  const dbDir = path.join(userDataDir, 'data');
  fs.mkdirSync(dbDir, { recursive: true });
  const dbPath =
    process.env.CANDLETRACKER_DB_PATH ?? path.join(dbDir, 'candletracker.sqlite');

  const userPersonalScripts = path.join(userDataDir, 'personal-scripts.json');
  const dataPersonalScripts = path.join(dbDir, 'personal-scripts.json');
  const devPersonalFallback = resolveDevPersonalScriptsFallback();

  let personalScriptsPath: string | undefined;
  if (fs.existsSync(userPersonalScripts)) {
    personalScriptsPath = userPersonalScripts;
  } else if (fs.existsSync(dataPersonalScripts)) {
    personalScriptsPath = dataPersonalScripts;
  } else if (devPersonalFallback) {
    personalScriptsPath = devPersonalFallback;
  }

  const userPersonalBots = path.join(userDataDir, 'personal-bots.json');
  const dataPersonalBots = path.join(dbDir, 'personal-bots.json');
  const devPersonalBotsFallback = resolveDevPersonalBotsFallback();

  let personalBotsPath: string | undefined;
  if (fs.existsSync(userPersonalBots)) {
    personalBotsPath = userPersonalBots;
  } else if (fs.existsSync(dataPersonalBots)) {
    personalBotsPath = dataPersonalBots;
  } else if (devPersonalBotsFallback) {
    personalBotsPath = devPersonalBotsFallback;
  }

  backendServer = await buildServer({
    dbPath,
    personalScriptsPath,
    personalBotsPath,
    frontendDistDir: resolveFrontendDistDir(),
    logger: false,
    seedDefaults: true,
    startAlertEngine: !IS_SMOKE_TEST,
    startBotEngine: !IS_SMOKE_TEST,
  });

  const addressUrl = await backendServer.listen({
    port: 0,
    host: '127.0.0.1',
  });
  return addressUrl;
}

function buildAppMenu(): void {
  const userDataDir = app.getPath('userData');
  const isMac = process.platform === 'darwin';

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'CandleTracker',
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Export Workspace JSON…',
          click: () => sendMenuAction('export-json'),
        },
        {
          label: 'Import Workspace JSON…',
          click: () => sendMenuAction('import-json'),
        },
        { type: 'separator' },
        {
          label: 'Open User Data Folder',
          click: () => {
            void shell.openPath(userDataDir);
          },
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      // Intentionally omit CmdOrCtrl+Z / CmdOrCtrl+Y accelerators so canvas Undo/Redo receives them cleanly.
      label: 'Edit',
      submenu: [
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Command Palette',
          click: () => sendMenuAction('open-command-palette'),
        },
        {
          label: 'Bots & Backtester',
          click: () => sendMenuAction('toggle-bots'),
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'User Manual (EN / ES)',
          click: () => sendMenuAction('open-manual'),
        },
        {
          label: 'Keyboard Shortcuts',
          click: () => sendMenuAction('open-shortcuts'),
        },
        { type: 'separator' },
        {
          label: 'CandleTracker on GitHub',
          click: () => {
            void shell.openExternal('https://github.com/cl4sic/CandleTracker-trading-app');
          },
        },
        {
          label: 'Report an Issue',
          click: () => {
            void shell.openExternal(
              'https://github.com/cl4sic/CandleTracker-trading-app/issues'
            );
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow(serverUrl: string): Promise<void> {
  const iconPath = resolveWindowIcon();
  const preloadPath = resolvePreloadScript();
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const initialWidth = Math.max(920, Math.min(1440, workArea.width));
  const initialHeight = Math.max(620, Math.min(900, workArea.height));

  mainWindow = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    minWidth: 920,
    minHeight: 620,
    title: 'CandleTracker — Market & Quant Terminal',
    backgroundColor: '#0B0E14',
    show: false,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(preloadPath ? { preload: preloadPath } : {}),
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!IS_SMOKE_TEST) {
      mainWindow?.show();
    }
  });

  let crashReloadAttempts = 0;
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (isQuitting || IS_SMOKE_TEST) return;
    console.error('[CandleTracker] Renderer process gone:', details.reason);
    if (crashReloadAttempts < 2 && mainWindow && !mainWindow.isDestroyed()) {
      crashReloadAttempts += 1;
      void mainWindow.loadURL(serverUrl);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(serverUrl);
}

const singleLock = IS_SMOKE_TEST ? true : app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  void app.whenReady().then(async () => {
    app.setName('CandleTracker');
    buildAppMenu();

    try {
      const serverUrl = await startEmbeddedBackend();
      if (IS_SMOKE_TEST) {
        const healthRes = await fetch(`${serverUrl}/api/health`);
        const healthJson = (await healthRes.json()) as { status?: string; service?: string };
        const htmlRes = await fetch(serverUrl);
        const htmlText = await htmlRes.text();
        if (
          healthRes.status !== 200 ||
          healthJson.status !== 'ok' ||
          !htmlText.includes('CandleTracker')
        ) {
          throw new Error(`Desktop smoke check failed (${healthRes.status})`);
        }
        console.log('SMOKE_OK', JSON.stringify({ serverUrl, healthJson }));
        await backendServer?.close();
        app.exit(0);
        return;
      }

      await createMainWindow(serverUrl);
    } catch (err) {
      console.error('CandleTracker startup failed:', err);
      await backendServer?.close().catch(() => undefined);
      app.exit(1);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && backendServer) {
      const addr = backendServer.server.address();
      if (addr && typeof addr === 'object') {
        void createMainWindow(`http://127.0.0.1:${addr.port}`);
      }
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', async (event) => {
    if (isQuitting || !backendServer) return;
    isQuitting = true;
    event.preventDefault();
    try {
      await backendServer.close();
    } finally {
      backendServer = null;
      app.exit(0);
    }
  });
}
