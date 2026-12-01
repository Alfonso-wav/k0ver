const { app, BrowserWindow, shell, session, globalShortcut, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const { createVisualizer } = require('./visualizer/main');
const { createHome } = require('./home/main');

const YTM_URL = 'https://music.youtube.com';
const THEME_PATH = path.join(__dirname, 'theme', 'theme.css');
const BRAND_DIR = path.join(__dirname, 'brand');
const STATE_PATH = path.join(app.getPath('userData'), 'window-state.json');

// User agent de Chrome normal: Google bloquea el login desde "navegadores embebidos"
// si detecta "Electron" en el UA.
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  `Chrome/${process.versions.chrome} Safari/537.36`;

// Para las páginas de login de Google usamos identidad de Firefox: Google no puede
// aplicarle las comprobaciones de "navegador embebido" que hace a Chromium.
const FIREFOX_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

function isLoginHost(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'accounts.google.com' || host === 'accounts.youtube.com';
  } catch {
    return false;
  }
}

let win;
let visualizer = null;
let home = null;
let themeKey = null;

// Una sola instancia: si se abre otra, se enfoca la existente.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return { width: 1300, height: 820 };
  }
}

function saveState() {
  if (!win) return;
  const bounds = win.getNormalBounds();
  const state = { ...bounds, maximized: win.isMaximized() };
  try {
    fs.writeFileSync(STATE_PATH, JSON.stringify(state));
  } catch {}
}

// Estilos de lo que k0ver añade a YouTube Music. Van aparte del tema: siguen aunque se
// quite. La página no puede leer archivos locales, así que las imágenes y las
// fuentes se incluyen en el propio CSS.
const MIME = { '.webp': 'image/webp', '.woff2': 'font/woff2' };
function readBrandCss() {
  return ['brand.css', 'bar.css', 'host.css']
    .map((file) => fs.readFileSync(path.join(BRAND_DIR, file), 'utf8'))
    .join('\n')
    .replace(/url\("([^"]+)"\)/g, (match, file) => {
      const data = fs.readFileSync(path.join(BRAND_DIR, file)).toString('base64');
      return `url("data:${MIME[path.extname(file)]};base64,${data}")`;
    });
}

async function applyTheme() {
  if (!win) return;
  const css = fs.readFileSync(THEME_PATH, 'utf8');
  const wc = win.webContents;
  if (themeKey) {
    try { await wc.removeInsertedCSS(themeKey); } catch {}
  }
  themeKey = await wc.insertCSS(css, { cssOrigin: 'user' });
}

function isInternalUrl(url) {
  try {
    const host = new URL(url).hostname;
    return (
      host === 'music.youtube.com' ||
      host.endsWith('.google.com') ||
      host === 'google.com' ||
      host.endsWith('.youtube.com') ||
      host.endsWith('.gstatic.com')
    );
  } catch {
    return false;
  }
}

function createWindow() {
  const state = loadState();

  win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 900,
    minHeight: 600,
    title: 'k0ver',
    backgroundColor: '#07050c',
    icon: path.join(BRAND_DIR, 'icons', 'app.ico'),
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#07050c',
      symbolColor: '#ffd60a',
      height: 40
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), // botones de k0ver
      partition: 'persist:ytm', // mantiene la sesión iniciada entre reinicios
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false // que la música no se corte en segundo plano
    }
  });

  const show = () => {
    if (!win || win.isVisible()) return;
    if (state.maximized) win.maximize();
    win.show();
  };

  const wc = win.webContents;
  wc.setUserAgent(CHROME_UA);
  visualizer = createVisualizer(win);
  home = createHome(win, visualizer, { musicUrl: YTM_URL, onReady: show });
  const brandCss = readBrandCss();

  // Reinyectar el tema en cada navegación completa.
  wc.on('dom-ready', () => {
    if (!wc.getURL().startsWith(YTM_URL)) return;
    wc.insertCSS(brandCss).catch(() => {});
    applyTheme();
  });

  // Con música en cola, YTM pide confirmar antes de salir. Electron no muestra esa
  // pregunta: sin esto, la ventana no se cerraría ni se recargaría.
  wc.on('will-prevent-unload', (e) => e.preventDefault());

  // Enlaces externos -> navegador predeterminado.
  wc.setWindowOpenHandler(({ url }) => {
    if (isInternalUrl(url)) {
      currentUA = isLoginHost(url) ? FIREFOX_UA : CHROME_UA;
      wc.setUserAgent(currentUA);
      wc.loadURL(url, { userAgent: currentUA });
    } else {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  // Cambia la identidad del navegador según entremos o salgamos del login.
  // Hay que reiniciar la navegación para que navigator.userAgent coincida.
  let currentUA = CHROME_UA;
  const switchUAIfNeeded = (e, url, isMainFrame = true) => {
    if (!isMainFrame) return false;
    const wanted = isLoginHost(url) ? FIREFOX_UA : CHROME_UA;
    if (wanted === currentUA) return false;
    e.preventDefault();
    currentUA = wanted;
    wc.setUserAgent(wanted);
    wc.loadURL(url, { userAgent: wanted });
    return true;
  };

  wc.on('will-navigate', (e, url) => {
    if (!isInternalUrl(url)) {
      e.preventDefault();
      shell.openExternal(url);
      return;
    }
    switchUAIfNeeded(e, url);
  });
  wc.on('will-redirect', (e, url, isInPlace, isMainFrame) => {
    switchUAIfNeeded(e, url, isMainFrame);
  });

  // Mantener el título de la ventana con la canción actual.
  wc.on('page-title-updated', (e, title) => {
    e.preventDefault();
    const clean = title.replace(/\s*-\s*YouTube Music\s*$/i, '').trim();
    win.setTitle(clean && clean !== 'YouTube Music' ? `${clean} · k0ver` : 'k0ver');
  });

  win.once('ready-to-show', show);
  win.on('close', saveState);
  win.on('closed', () => { win = null; visualizer = null; home = null; });

  home.open();
  win.loadURL(YTM_URL);
}

// Zoom de YouTube Music; el visualizador se recoloca para no tapar los controles.
function setZoom(change) {
  if (!win) return;
  const wc = win.webContents;
  wc.setZoomLevel(change === 0 ? 0 : wc.getZoomLevel() + change);
  if (visualizer) visualizer.layout();
  if (home) home.layout();
}

function registerShortcuts() {
  // Atajos locales (solo con la ventana enfocada) vía menú oculto.
  const menu = Menu.buildFromTemplate([
    {
      label: 'App',
      submenu: [
        { label: 'Inicio de k0ver', accelerator: 'CmdOrCtrl+Shift+H', click: () => home && home.toggle() },
        { label: 'Visualizador', accelerator: 'CmdOrCtrl+Shift+M', click: () => visualizer && visualizer.toggle() },
        { label: 'Recargar tema', accelerator: 'CmdOrCtrl+Shift+T', click: () => applyTheme() },
        { label: 'Quitar tema', accelerator: 'CmdOrCtrl+Shift+Y', click: async () => {
            if (themeKey) { await win.webContents.removeInsertedCSS(themeKey); themeKey = null; }
          } },
        { label: 'Recargar', accelerator: 'CmdOrCtrl+R', click: () => win && win.webContents.reload() },
        { label: 'Atrás', accelerator: 'Alt+Left', click: () => win && win.webContents.navigationHistory.goBack() },
        { label: 'Adelante', accelerator: 'Alt+Right', click: () => win && win.webContents.navigationHistory.goForward() },
        { label: 'Herramientas de desarrollo', accelerator: 'CmdOrCtrl+Shift+I', click: () => win && win.webContents.toggleDevTools() },
        { label: 'Acercar', accelerator: 'CmdOrCtrl+Plus', click: () => setZoom(0.5) },
        { label: 'Alejar', accelerator: 'CmdOrCtrl+-', click: () => setZoom(-0.5) },
        { label: 'Zoom normal', accelerator: 'CmdOrCtrl+0', click: () => setZoom(0) }
      ]
    },
    { role: 'editMenu' }
  ]);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(() => {
  app.userAgentFallback = CHROME_UA;
  const ses = session.fromPartition('persist:ytm');
  ses.setUserAgent(CHROME_UA);

  // En las peticiones al login de Google: UA de Firefox y sin client hints de Chromium.
  ses.webRequest.onBeforeSendHeaders(
    { urls: ['https://accounts.google.com/*', 'https://accounts.youtube.com/*'] },
    (details, callback) => {
      const headers = details.requestHeaders;
      headers['User-Agent'] = FIREFOX_UA;
      for (const name of Object.keys(headers)) {
        if (name.toLowerCase().startsWith('sec-ch-ua')) delete headers[name];
      }
      callback({ requestHeaders: headers });
    }
  );

  registerShortcuts();
  createWindow();

  // En desarrollo: recargar el CSS automáticamente al guardarlo.
  if (!app.isPackaged) {
    fs.watch(THEME_PATH, { persistent: false }, () => applyTheme().catch(() => {}));
  }
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());
