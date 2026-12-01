// Landing y biblioteca de artistas (proceso principal): una vista local, con una
// página para cada cosa, encima de YouTube Music.
// Se abre al instante mientras YouTube Music carga debajo.
const { WebContentsView, ipcMain } = require('electron');
const path = require('path');
const ytm = require('../ytm');
const { createArtists } = require('../artists/main');

const PARTITION = 'persist:k0ver-home';
const PLAYER_HEIGHT = 72; // barra de reproducción de YTM (px CSS)
const MAX_QUERY = 200;

const PAGES = {
  home: path.join(__dirname, 'index.html'),
  artists: path.join(__dirname, '..', 'artists', 'index.html')
};

const ACTIONS = {
  random: (host) => ytm.playRandom(host),
  search: (host, query) => ytm.search(host, query)
};

// musicUrl: dirección de YouTube Music. onReady: el landing ya se puede enseñar.
function createHome(win, visualizer, { musicUrl, onReady }) {
  const host = win.webContents;
  let view = null;
  let page = 'home';
  let playerVisible = false; // hay una canción en la barra de reproducción
  let playing = false;       // está sonando
  let played = false;        // ya ha sonado algo: al abrir, YTM recupera la última en pausa
  let displaced = false;     // se ha quitado para enseñar el login o el consentimiento

  const isAlive = () => Boolean(view) && !view.webContents.isDestroyed();
  const fromView = (e) => isAlive() && e.senderFrame === view.webContents.mainFrame;
  const fromHost = (e) => !host.isDestroyed() && e.senderFrame === host.mainFrame;
  const send = (channel, data) => {
    if (isAlive()) view.webContents.send(channel, data);
  };
  const tellHost = () => {
    if (!host.isDestroyed()) host.send('home:open', isAlive());
  };

  // La biblioteca deja a la vista la barra de reproducción cuando ya ha sonado algo.
  // El landing la tapa siempre.
  function layout() {
    if (win.isDestroyed() || !isAlive()) return;
    const { width, height } = win.getContentBounds();
    const showPlayer = page !== 'home' && playerVisible && played;
    const bottom = showPlayer ? Math.round(PLAYER_HEIGHT * host.getZoomFactor()) : 0;
    view.setBounds({ x: 0, y: 0, width, height: Math.max(0, height - bottom) });
  }

  function showPage(name) {
    page = name;
    layout();
    view.setBackgroundColor('#07050c');
    view.webContents.loadFile(PAGES[name]).catch((err) => {
      if (err.code !== 'ERR_ABORTED') console.error('Landing:', err.message); // cerrada al cargar
    });
  }

  function open(name = 'home') {
    if (isAlive() || win.isDestroyed()) return;
    visualizer.close(); // quedaría tapado, pero gastando GPU
    const opened = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    view = opened;
    const wc = view.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('did-finish-load', () => {
      if (view !== opened) return;
      send('home:playing', playing);
      view.setBackgroundColor('#00000000'); // al salir se ve YouTube Music debajo
      onReady();
    });
    wc.on('render-process-gone', () => {
      if (view === opened) close();
    });
    win.contentView.addChildView(view);
    showPage(name);
    wc.focus();
    tellHost();
  }

  function close() {
    if (!view) return;
    const old = view;
    view = null;
    if (win.isDestroyed()) return;
    win.contentView.removeChildView(old);
    if (!old.webContents.isDestroyed()) old.webContents.close();
    tellHost();
    if (!host.isDestroyed() && !visualizer.getView()) host.focus();
  }

  function toggle() {
    displaced = false;
    if (isAlive()) close();
    else open();
  }

  const handlers = {
    'home:toggle': (e) => { if (fromHost(e)) toggle(); },
    'home:close': (e) => { if (fromView(e) || fromHost(e)) close(); },
    'home:player': (e, visible) => {
      if (!fromHost(e)) return;
      playerVisible = visible === true;
      layout();
    },
    'home:playing': (e, on) => {
      if (!fromHost(e)) return;
      playing = on === true;
      send('home:playing', playing);
      if (playing && !played) {
        played = true;
        layout();
      }
    },
    'home:page': (e, name) => {
      if (fromView(e) && Object.hasOwn(PAGES, name)) showPage(name);
    },
    // Se ha pulsado la lista que suena, en la barra de reproducción.
    'home:source': (e) => {
      if (!fromHost(e) || !artists.wantSource()) return;
      if (!isAlive()) open('artists');
      else if (page !== 'artists') showPage('artists');
      else send('artists:wanted');
    },
    'home:play-pause': (e) => { if (fromView(e)) ytm.togglePlay(host); },
    'home:visualizer': (e) => { if (fromView(e)) visualizer.toggle(); },
    // La página de YTM pregunta al cargar si el landing está abierto.
    'home:hello': (e) => { if (fromHost(e)) tellHost(); }
  };
  for (const [channel, handler] of Object.entries(handlers)) ipcMain.on(channel, handler);

  const artists = createArtists(win, { musicUrl, fromView, send });

  ipcMain.handle('home:go', async (e, action, query) => {
    if (!fromView(e) || host.isDestroyed() || !Object.hasOwn(ACTIONS, action)) return false;
    const text = typeof query === 'string' ? query.trim().slice(0, MAX_QUERY) : '';
    if (action === 'search' && !text) return false;
    try {
      await ACTIONS[action](host, text);
      return true;
    } catch (err) {
      console.error('Landing:', err.message);
      return false;
    }
  });

  for (const ev of ['resize', 'enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) {
    win.on(ev, layout);
  }

  // El login y el consentimiento de cookies no pueden quedar tapados.
  host.on('did-navigate', (e, url) => {
    playerVisible = false; // la página nueva avisará
    playing = played = false;
    send('home:playing', false);
    layout();
    if (!url.startsWith(musicUrl)) {
      displaced ||= isAlive();
      close();
    } else if (displaced) {
      displaced = false;
      open(page);
    }
  });

  win.on('closed', () => {
    const old = view;
    view = null;
    if (old && old.webContents && !old.webContents.isDestroyed()) old.webContents.close();
    for (const [channel, handler] of Object.entries(handlers)) ipcMain.off(channel, handler);
    ipcMain.removeHandler('home:go');
  });

  return { open, close, toggle, layout, getView: () => view };
}

module.exports = { createHome };
