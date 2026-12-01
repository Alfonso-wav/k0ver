// Visualizador (proceso principal): una vista local encima de YouTube Music.
// Vive en su propia sesión, aislada de la cuenta y de la CSP de YouTube.
const { WebContentsView, app, ipcMain, net, screen, session } = require('electron');
const fs = require('fs');
const path = require('path');
const ytm = require('../ytm');
const { LyricsFinder } = require('./lyrics');
const { Translator, LANGUAGES } = require('./translate');

const PARTITION = 'persist:k0ver-visualizer';
const NAV_HEIGHT = 64;    // barra superior de YTM (px CSS)
const PLAYER_HEIGHT = 72; // barra del reproductor de YTM (px CSS)

// Ventana independiente de Sync y espectrograma. La abre app.js con este nombre.
const ANALYSIS_WINDOW = 'k0ver-analysis';
const ANALYSIS_STATE = path.join(app.getPath('userData'), 'analysis-window.json');
const ANALYSIS_SIZE = { width: 640, height: 600 };

// Al cambiar de canción, el título y la duración no se actualizan a la vez: la
// búsqueda espera a que se estabilicen.
const LYRICS_WAIT = 1000;

// Los datos vienen de una página web: se comprueban antes de usarlos.
function readPlayback(data) {
  if (!data || typeof data !== 'object') return null;
  const { title, artist, album, duration, position, rate, playing, at } = data;
  if (![duration, position, rate, at].every(Number.isFinite) || duration <= 0) return null;
  if (typeof title !== 'string' || typeof artist !== 'string') return null;
  const text = (value) => (typeof value === 'string' ? value.trim().slice(0, 300) : '');
  const track = { title: text(title), artist: text(artist), album: text(album), duration };
  if (!track.title || !track.artist) return null;
  return { track, time: { position, rate, playing: playing === true, at } };
}

const sameTrack = (a, b) => Boolean(a && b) && a.title === b.title &&
  a.artist === b.artist && a.album === b.album && Math.abs(a.duration - b.duration) < 1;

function loadAnalysisBounds() {
  try {
    const { x, y, width, height } = JSON.parse(fs.readFileSync(ANALYSIS_STATE, 'utf8'));
    if (![x, y, width, height].every(Number.isInteger)) return ANALYSIS_SIZE;
    // La barra debe quedar a la vista: puede que ese monitor ya no esté conectado.
    const visible = screen.getAllDisplays().some(({ workArea: area }) =>
      x + width > area.x + 100 && x < area.x + area.width - 100 &&
      y >= area.y - 10 && y < area.y + area.height - 40);
    return visible ? { x, y, width, height } : { width, height };
  } catch {
    return ANALYSIS_SIZE;
  }
}

function createVisualizer(win) {
  const host = win.webContents;
  let view = null;
  let analysis = null;
  let advancing = false; // la canción avanza: ni en pausa ni cargando
  let subtitles = false; // activados en la página del visualizador
  let track = null;
  let lyricsTimer = null;
  let lyrics = null;      // frases de la canción actual
  let language = '';      // idioma de la traducción; vacío = desactivada
  const translator = new Translator((url, options) => net.fetch(url, options));
  const finder = new LyricsFinder((url, options) => net.fetch(url, options));
  let wasFullScreen = false; // estado de la ventana antes de abrir

  const isAlive = () => Boolean(view) && !view.webContents.isDestroyed();
  const fromView = (e) => isAlive() && e.sender === view.webContents;

  const ses = session.fromPartition(PARTITION);
  // Entrega solo el audio de YTM (no el del sistema) y lo sigue reproduciendo por
  // los altavoces. Chromium obliga a pedir también vídeo;
  // la página detiene esa pista en cuanto la recibe.
  ses.setDisplayMediaRequestHandler((request, callback) => {
    if (!isAlive() || host.isDestroyed()) {
      callback({});
      return;
    }
    callback({ video: host.mainFrame, audio: host.mainFrame, enableLocalEcho: true });
  });

  function layout() {
    if (win.isDestroyed() || !isAlive()) return;
    const { width, height } = win.getContentBounds();
    if (win.isFullScreen()) {
      view.setBounds({ x: 0, y: 0, width, height });
      return;
    }
    // Deja a la vista la barra superior y los controles de reproducción.
    const zoom = host.getZoomFactor();
    const top = Math.round(NAV_HEIGHT * zoom);
    const bottom = Math.round(PLAYER_HEIGHT * zoom);
    view.setBounds({ x: 0, y: top, width, height: Math.max(0, height - top - bottom) });
  }

  // La página oculta todos sus controles en pantalla completa. Los eventos pasan
  // el estado porque, mientras se emiten, isFullScreen() aún da el anterior.
  function syncFullScreen(on) {
    if (!isAlive()) return;
    view.webContents
      .executeJavaScript(`window.k0verSetFullScreen && window.k0verSetFullScreen(${on})`)
      .catch(() => {});
  }

  function sendToView(channel, data) {
    if (isAlive()) view.webContents.send(channel, data);
  }

  function resetLyrics(status) {
    clearTimeout(lyricsTimer);
    track = null;
    lyrics = null;
    sendToView('visualizer:lyrics', { status, lines: [] });
    translate();
  }

  // Los textos solo se envían si la traducción está activada y hay letra.
  async function translate() {
    const lines = lyrics;
    const wanted = language;
    const send = (result) => sendToView('visualizer:translation', result);
    if (!lines || !wanted) {
      send({ status: 'off', lines: [] });
      return;
    }
    const isCurrent = () => subtitles && lyrics === lines && language === wanted;
    send({ status: 'translating', lines: [] });
    let result;
    try {
      result = await translator.translate(lines.map((line) => line.text), wanted, isCurrent);
    } catch (err) {
      console.error('Traducción:', err.message);
      result = { status: 'error', lines: [] };
    }
    if (result && isCurrent()) send(result);
  }

  // Empieza o deja de seguir la reproducción. Sin subtítulos no se busca nada.
  function watchPlayback(on) {
    subtitles = on;
    resetLyrics(on ? 'waiting' : 'off');
    if (!host.isDestroyed()) host.send('visualizer:watch', on);
  }

  function onPlayback(data) {
    const playback = readPlayback(data);
    if (!playback) { // anuncio, carga o nada en reproducción
      if (track) resetLyrics('waiting');
      return;
    }
    sendToView('visualizer:playback', playback.time);
    if (sameTrack(track, playback.track)) return;

    resetLyrics('searching');
    const wanted = playback.track;
    track = wanted;
    lyricsTimer = setTimeout(async () => {
      let result;
      try {
        result = await finder.find(wanted);
      } catch (err) {
        console.error('Letra:', err.message);
        result = { status: 'error', lines: [] };
      }
      // Puede que ya suene otra canción o que se hayan desactivado.
      if (!subtitles || track !== wanted) return;
      lyrics = result.status === 'found' ? result.lines : null;
      sendToView('visualizer:lyrics', result);
      translate();
    }, LYRICS_WAIT);
  }

  // Sin botones a la vista, Esc debe funcionar tenga el foco quien lo tenga. Al
  // anular la tecla, la página no la recibe y no cierra también el visualizador.
  function exitOnEscape(e, input) {
    if (input.type !== 'keyDown' || input.key !== 'Escape') return;
    if (!isAlive() || !win.isFullScreen()) return;
    e.preventDefault();
    win.setFullScreen(false);
  }

  // getDisplayMedia exige un gesto del usuario: el "true" lo simula.
  // No se comprueba isLoading(): en did-finish-load aún es true y la captura no
  // se pediría nunca. executeJavaScript ya espera a que la página termine de cargar.
  function capture() {
    if (!isAlive()) return;
    view.webContents
      .executeJavaScript('window.k0verStartCapture && window.k0verStartCapture()', true)
      .catch(() => {});
  }

  function trackAnalysis(child, owner, minimized) {
    analysis = child;
    child.setMenuBarVisibility(false); // oculta el menú, pero conserva sus atajos
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    child.webContents.on('will-navigate', (e) => e.preventDefault());
    child.webContents.on('before-input-event', exitOnEscape);

    let timer = null;
    const saveBounds = () => {
      clearTimeout(timer);
      timer = null;
      if (child.isDestroyed()) return;
      try {
        fs.writeFileSync(ANALYSIS_STATE, JSON.stringify(child.getNormalBounds()));
      } catch {}
    };
    const saveSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(saveBounds, 300);
    };
    child.on('move', saveSoon);
    child.on('resize', saveSoon);
    child.on('close', saveBounds);
    child.on('closed', () => {
      clearTimeout(timer);
      if (analysis !== child) return; // la ha cerrado closeAnalysis()
      analysis = null;
      if (!isAlive() || view.webContents !== owner) return;
      owner
        .executeJavaScript('window.k0verAnalysisClosed && window.k0verAnalysisClosed()')
        .catch(() => {});
    });

    // Al abrir el visualizador queda en la barra de tareas, para no taparlo.
    // Sin showInactive() antes, minimizarla le quitaría el foco a k0ver.
    if (minimized) {
      child.showInactive();
      child.minimize();
    } else {
      child.show();
    }
  }

  // Se cierra con el visualizador. destroy() no emite "close": se guarda aquí
  // su posición.
  function closeAnalysis() {
    const old = analysis;
    analysis = null;
    if (!old || old.isDestroyed()) return;
    try {
      fs.writeFileSync(ANALYSIS_STATE, JSON.stringify(old.getNormalBounds()));
    } catch {}
    old.destroy();
  }

  function open() {
    if (isAlive()) return;
    wasFullScreen = win.isFullScreen();
    view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        autoplayPolicy: 'no-user-gesture-required'
      }
    });
    view.setBackgroundColor('#07050c');
    const wc = view.webContents;
    let loaded = false;
    wc.setWindowOpenHandler(({ url, frameName }) => {
      if (url !== 'about:blank' || frameName !== ANALYSIS_WINDOW) return { action: 'deny' };
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          ...loadAnalysisBounds(),
          minWidth: 420,
          minHeight: 420,
          show: false,
          backgroundColor: '#0e0a18',
          icon: path.join(__dirname, '..', 'brand', 'icons', 'app.ico'),
          titleBarStyle: 'hidden',
          titleBarOverlay: { color: '#191228', symbolColor: '#ffd60a', height: 36 }
        }
      };
    });
    wc.on('did-create-window', (child) => trackAnalysis(child, wc, !loaded));
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('before-input-event', exitOnEscape);
    wc.on('did-finish-load', () => {
      loaded = true;
      syncFullScreen(win.isFullScreen());
      sendToView('visualizer:advancing', advancing);
      capture();
    });
    wc.on('render-process-gone', () => {
      if (view && view.webContents === wc) close();
    });
    win.contentView.addChildView(view);
    layout();
    wc.loadFile(path.join(__dirname, 'index.html'));
    wc.focus();
  }

  // Se destruye al cerrar: sin visualizador no hay consumo de GPU ni captura.
  function close() {
    if (!view) return;
    const old = view;
    view = null;
    closeAnalysis();
    watchPlayback(false);
    language = '';
    if (win.isDestroyed()) return;
    win.contentView.removeChildView(old);
    if (!old.webContents.isDestroyed()) old.webContents.close();
    if (win.isFullScreen() && !wasFullScreen) win.setFullScreen(false);
    if (!host.isDestroyed()) host.focus();
  }

  function toggle() {
    if (isAlive()) close();
    else open();
  }

  const handlers = {
    'visualizer:toggle': (e) => {
      if (!host.isDestroyed() && e.sender === host) toggle();
    },
    'visualizer:close': (e) => {
      if (fromView(e)) close();
    },
    'visualizer:fullscreen': (e) => {
      if (fromView(e)) win.setFullScreen(!win.isFullScreen());
    },
    'visualizer:play-pause': (e) => {
      if (fromView(e)) ytm.togglePlay(host);
    },
    'visualizer:advancing': (e, on) => {
      if (host.isDestroyed() || e.senderFrame !== host.mainFrame) return;
      advancing = on === true;
      sendToView('visualizer:advancing', advancing);
    },
    'visualizer:subtitles': (e, on) => {
      if (fromView(e)) watchPlayback(on === true);
    },
    'visualizer:translate': (e, wanted) => {
      if (!fromView(e)) return;
      language = LANGUAGES.includes(wanted) ? wanted : '';
      translate();
    },
    'visualizer:playback': (e, data) => {
      if (!subtitles || host.isDestroyed()) return;
      if (e.senderFrame === host.mainFrame) onPlayback(data);
    },
    'visualizer:escape': (e) => {
      if (!fromView(e)) return;
      if (win.isFullScreen()) win.setFullScreen(false);
      else close();
    }
  };
  for (const [channel, handler] of Object.entries(handlers)) ipcMain.on(channel, handler);

  ipcMain.handle('visualizer:restore-analysis', (e) => {
    if (!fromView(e) || !analysis || analysis.isDestroyed() || !analysis.isMinimized()) return false;
    analysis.restore();
    analysis.focus();
    return true;
  });

  for (const ev of ['resize', 'enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) {
    win.on(ev, layout);
  }
  win.on('enter-full-screen', () => syncFullScreen(true));
  win.on('leave-full-screen', () => syncFullScreen(false));
  host.on('before-input-event', exitOnEscape);

  host.on('did-navigate', () => { // la página nueva avisará
    advancing = false;
    sendToView('visualizer:advancing', false);
  });

  // Al recargar YTM, la captura anterior puede terminar: se pide otra.
  host.on('did-finish-load', () => {
    layout();
    capture();
    if (subtitles) watchPlayback(true); // la página nueva no sabe que debe informar
  });

  win.on('closed', () => {
    const old = view;
    view = null;
    closeAnalysis(); // si quedara abierta, k0ver no terminaría
    clearTimeout(lyricsTimer);
    if (old && old.webContents && !old.webContents.isDestroyed()) old.webContents.close();
    for (const [channel, handler] of Object.entries(handlers)) ipcMain.off(channel, handler);
    ipcMain.removeHandler('visualizer:restore-analysis');
    ses.setDisplayMediaRequestHandler(null);
  });

  return {
    open, close, toggle, layout,
    getView: () => view,
    getAnalysis: () => analysis
  };
}

module.exports = { createVisualizer };
