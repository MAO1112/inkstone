'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { startInkStoreServer } = require('../server/server');

const APP_NAME = 'inkstore';
const APP_ID = 'com.inkstore.desktop';

app.setName(APP_NAME);
app.setAppUserModelId(APP_ID);

function readCliOption(name) {
  const prefix = `${name}=`;
  for (let index = 0; index < process.argv.length; index += 1) {
    const arg = process.argv[index];
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
    if (arg === name) return process.argv[index + 1] || '';
  }
  return '';
}

// Optional overrides make the packaged app usable with an isolated profile
// and workspace (the smoke test and portable setups use these).
const dataDirOverride = process.env.INKSTORE_DATA_DIR || readCliOption('--data-dir');
if (dataDirOverride) {
  const resolved = path.resolve(dataDirOverride);
  fs.mkdirSync(resolved, { recursive: true });
  app.setPath('userData', resolved);
}
const workspaceOverride =
  process.env.INKSTORE_WORKSPACE || readCliOption('--workspace');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow = null;
let serverHandle = null;
let isDirty = false;
let allowClose = false;
let pendingClose = false;
let resolveSaveAndClose = null;

function isExternalUrl(value) {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function isAppUrl(value) {
  if (!serverHandle) return false;
  try {
    return new URL(value).origin === new URL(serverHandle.url).origin;
  } catch {
    return false;
  }
}

function registerIpc() {
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  ipcMain.handle('window:is-maximized', () => Boolean(mainWindow?.isMaximized()));
  ipcMain.on('window:dirty', (_event, value) => {
    isDirty = Boolean(value);
  });
  ipcMain.on('window:theme', (_event, color) => {
    if (!mainWindow || typeof color !== 'string') return;
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) return;
    try {
      mainWindow.setBackgroundColor(color);
    } catch {
      // A transparent or destroyed window may reject the background colour.
    }
  });
  ipcMain.handle('open-external', async (_event, url) => {
    if (typeof url !== 'string' || !isExternalUrl(url)) return;
    await shell.openExternal(url);
  });
  ipcMain.handle('open-in-browser', async () => {
    if (serverHandle) await shell.openExternal(serverHandle.url);
  });
  ipcMain.on('app:save-complete', (_event, success) => {
    if (!resolveSaveAndClose) return;
    const resolve = resolveSaveAndClose;
    resolveSaveAndClose = null;
    resolve(Boolean(success));
  });
}

function showContextMenu(win, params) {
  const template = [];
  if (params.isEditable) {
    template.push(
      { label: '撤销', role: 'undo' },
      { label: '重做', role: 'redo' },
      { type: 'separator' },
      { label: '剪切', role: 'cut' },
      { label: '复制', role: 'copy' },
      { label: '粘贴', role: 'paste' },
      { type: 'separator' },
      { label: '全选', role: 'selectAll' }
    );
  } else if (params.selectionText) {
    template.push({ label: '复制', role: 'copy' });
  }
  if (params.linkURL && isExternalUrl(params.linkURL)) {
    if (template.length) template.push({ type: 'separator' });
    template.push({
      label: '在浏览器中打开链接',
      click: () => {
        if (isExternalUrl(params.linkURL)) shell.openExternal(params.linkURL);
      },
    });
  }
  if (!template.length) return;
  Menu.buildFromTemplate(template).popup({ window: win });
}

function createWindow() {
  if (!serverHandle) return null;
  const windowSettings = serverHandle.state.settings.window || { width: 1280, height: 860 };
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: windowSettings.width,
    height: windowSettings.height,
    minWidth: 900,
    minHeight: 600,
    title: APP_NAME,
    show: false,
    frame: false,
    backgroundColor: serverHandle.state.settings.appearance.colors.bg,
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  allowClose = false;
  pendingClose = false;
  resolveSaveAndClose = null;

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    if (isExternalUrl(url)) void shell.openExternal(url);
  });

  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (mainWindow) showContextMenu(mainWindow, params);
  });

  mainWindow.on('close', (event) => {
    if (allowClose) return;
    if (!isDirty) return;
    event.preventDefault();
    if (pendingClose) return;
    pendingClose = true;
    void (async () => {
      try {
        const { response } = await dialog.showMessageBox(mainWindow, {
          type: 'question',
          title: APP_NAME,
          message: '有未保存的更改',
          detail: '是否保存当前文档后退出？',
          buttons: ['保存并退出', '不保存', '取消'],
          defaultId: 0,
          cancelId: 2,
          noLink: true,
        });
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (response === 0) {
          const saved = await new Promise((resolve) => {
            resolveSaveAndClose = resolve;
            try {
              mainWindow.webContents.send('app:save-and-close');
            } catch {
              resolve(false);
            }
          });
          if (saved) {
            allowClose = true;
            mainWindow.close();
          } else {
            pendingClose = false;
          }
        } else if (response === 1) {
          allowClose = true;
          mainWindow.close();
        } else {
          pendingClose = false;
        }
      } catch {
        pendingClose = false;
      }
    })();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    resolveSaveAndClose = null;
    pendingClose = false;
  });

  void mainWindow.loadURL(serverHandle.url);
  return mainWindow;
}

const fileFilters = [
  { name: 'Markdown 与文本', extensions: ['md', 'markdown', 'mdown', 'mkd', 'mdx', 'txt'] },
  { name: '所有文件', extensions: ['*'] },
];

function createDialogs() {
  return {
    async openFile({ title, defaultPath }) {
      const options = {
        title: title || '打开文件',
        defaultPath: defaultPath || undefined,
        properties: ['openFile'],
        filters: fileFilters,
      };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled) return null;
      return result.filePaths[0] || null;
    },
    async saveFile({ title, defaultPath }) {
      const options = {
        title: title || '保存文件',
        defaultPath: defaultPath || undefined,
        filters: fileFilters,
      };
      const result = mainWindow
        ? await dialog.showSaveDialog(mainWindow, options)
        : await dialog.showSaveDialog(options);
      if (result.canceled) return null;
      return result.filePath || null;
    },
    async openFolder({ defaultPath }) {
      const options = {
        title: '打开文件夹',
        defaultPath: defaultPath || undefined,
        properties: ['openDirectory', 'createDirectory'],
      };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled) return null;
      return result.filePaths[0] || null;
    },
  };
}

async function bootstrap() {
  const appRoot = path.join(__dirname, '..');
  const dataDir = app.getPath('userData');
  const defaultWorkspace = workspaceOverride
    ? path.resolve(workspaceOverride)
    : path.join(app.getPath('documents'), 'inkstore');

  serverHandle = await startInkStoreServer({
    appRoot,
    dataDir,
    defaultWorkspace,
    port: 17580,
    host: '127.0.0.1',
    isDesktop: true,
    dialogs: createDialogs(),
  });

  registerIpc();
  Menu.setApplicationMenu(null);
  createWindow();
}

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) {
    app.quit();
    return;
  }
  try {
    await bootstrap();
  } catch (error) {
    dialog.showErrorBox(
      'inkstore 无法启动',
      error instanceof Error ? error.message : String(error)
    );
    app.quit();
  }
});

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && serverHandle) {
    createWindow();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (!serverHandle) return;
  const handle = serverHandle;
  serverHandle = null;
  void handle.close().catch(() => {});
});
