// Añade a YouTube Music el logotipo y el botón del visualizador.
// Se ejecuta en un mundo aislado: la página no recibe ninguna API de k0ver.
const { ipcRenderer, webFrame } = require('electron');

const SVG_NS = 'http://www.w3.org/2000/svg';
// Un calderón y el nombre. El mismo logotipo está en src/artists/index.html.
const LOGO = [
  ['M0 40V20L20 0h28l20 20v20H58V25L44 13H24L10 25v15zM84 40V6l6-6h4v15.5h4L110 0h12l-15 20 15 20h-12L98 24.5h-4V40zM176 0h11l8 26 8-26h11l-12 40h-14z'],
  ['M222 0h30l-4 9h-26zM222 31h26l4 9h-30z'],
  ['M30 22h8l5 5v8l-5 5h-8l-5-5v-8zM222 15.5h24l-4 9h-20z', 'accent'],
  ['M136 0h26l6 6v28l-6 6h-26l-6-6V6zM143 9v22l17-11zM260 40V0h30l6 6v14l-6 6h-3l9 14h-11l-9-14h-6v14zM270 9v8h16V9z']
];

// Nodos creados a mano: YTM usa Trusted Types y bloquea innerHTML.
function createSvg(width, height, paths) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.setAttribute('aria-hidden', 'true');
  for (const [d, className] of paths) {
    const shape = document.createElementNS(SVG_NS, 'path');
    shape.setAttribute('d', d);
    shape.setAttribute('fill-rule', 'evenodd');
    if (className) shape.setAttribute('class', className);
    svg.append(shape);
  }
  return svg;
}

function createButton({ id, title, label, content, action }) {
  const button = document.createElement('button');
  button.id = id;
  button.type = 'button';
  button.title = title;
  button.setAttribute('aria-label', label ?? title);
  button.append(content);
  button.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    action();
  });
  return button;
}

function createBar() {
  const bar = document.createElement('div');
  bar.id = 'k0ver-bar';
  bar.append(
    createButton({
      id: 'k0ver-visualizer-button',
      title: 'Visualizador (Ctrl+Shift+M)',
      label: 'Abrir o cerrar el visualizador',
      content: document.createElement('i'),
      action: () => ipcRenderer.send('visualizer:toggle')
    })
  );
  return bar;
}

// El logotipo y el botón del visualizador van arriba a la izquierda.
function ensureButtons() {
  const logo = document.querySelector('ytmusic-nav-bar ytmusic-logo');
  if (!logo) return;
  if (!document.getElementById('k0ver-home-button')) {
    logo.before(createButton({
      id: 'k0ver-home-button',
      title: 'Inicio de k0ver (Ctrl+Shift+H)',
      content: createSvg(296, 40, LOGO),
      action: () => ipcRenderer.send('home:toggle')
    }));
  }
  if (!document.getElementById('k0ver-bar')) {
    document.getElementById('k0ver-home-button').after(createBar());
  }
}

// En la barra de reproducción, junto a la canción: la lista que está sonando. Se ve
// también con la biblioteca y el visualizador abiertos. Al pulsarla, se abre.
let source = '';

function showSource() {
  let button = document.getElementById('k0ver-source');
  const place = document.querySelector('ytmusic-player-bar .middle-controls .content-info-wrapper');
  if (!source || !place) {
    button?.remove();
    return;
  }
  if (!button) {
    const bars = document.createElement('i');
    const label = document.createElement('span');
    button = createButton({ id: 'k0ver-source', title: '', content: bars, action: () => ipcRenderer.send('home:source') });
    button.append(label);
  }
  if (button.lastChild.textContent !== source) {
    button.lastChild.textContent = source;
    button.title = `Lista: ${source}. Pulsa para verla`;
    button.setAttribute('aria-label', `Suena la lista ${source}. Abrirla en la biblioteca`);
  }
  if (button.parentNode !== place) place.append(button);
}

// Avisa de si YTM tiene la barra de reproducción, para no taparla en la biblioteca.
function watchPlayer() {
  let homeOpen = false;
  let layout = null;
  const update = () => {
    ipcRenderer.send('home:player', Boolean(layout?.hasAttribute('player-visible')));
  };
  const observer = new MutationObserver(update);
  ipcRenderer.on('home:open', (e, open) => {
    homeOpen = open;
    document.documentElement.classList.toggle('k0ver-covered', open); // host.css
  });
  ipcRenderer.on('home:source', (e, title) => {
    source = title;
    showSource();
  });
  ipcRenderer.send('home:hello');

  // Los menús y la página "Reproduciendo" se abrirían debajo del landing: se cierra.
  document.addEventListener('click', (e) => {
    if (!homeOpen || !(e.target instanceof Element)) return;
    if (!e.target.closest('ytmusic-player-bar') || e.target.closest('#k0ver-source')) return;
    const menu = e.target.closest('ytmusic-menu-renderer, .expand-button, .toggle-player-page-button');
    if (!menu && e.target.closest('button, tp-yt-paper-slider, tp-yt-paper-icon-button')) return;
    ipcRenderer.send('home:close');
    const toggles = !e.target.closest('ytmusic-menu-renderer');
    if (toggles && layout?.hasAttribute('player-page-open')) {
      e.preventDefault();
      e.stopPropagation(); // ya estaba abierta: este clic la cerraría
    }
  }, true);

  return () => {
    const found = document.querySelector('ytmusic-app-layout');
    if (!found || found === layout) return;
    layout = found;
    observer.disconnect();
    observer.observe(layout, { attributes: true, attributeFilter: ['player-visible'] });
    update();
  };
}

// Subtítulos: envía qué suena y por dónde va, solo mientras están activados.
const PLAYBACK_INTERVAL = 250; // los eventos del vídeo pueden faltar
let watching = false;
let playbackTimer = null;

// Para pasar de una canción a otra sin pausa, YTM puede poner la siguiente en el mismo
// vídeo, detrás de la anterior. Entonces el tiempo y la duración del vídeo no son los de
// la canción: solo los sabe su reproductor, que no se ve desde este mundo aislado.
const READ_PLAYER = `(() => {
  const player = document.querySelector('#movie_player');
  return [player.getCurrentTime(), player.getDuration(), Date.now()];
})()`;

async function readPlayer(video) {
  try {
    let values;
    if (webFrame) values = await webFrame.executeJavaScript(READ_PLAYER);
    else { // en Android (Firefox)
      const player = document.querySelector('#movie_player').wrappedJSObject;
      values = [player.getCurrentTime(), player.getDuration(), Date.now()];
    }
    if (values.every(Number.isFinite) && values[1] > 0) return values;
  } catch {} // si YouTube cambia su reproductor
  return [video.currentTime, video.duration, Date.now()];
}

async function sendPlayback() {
  if (!watching) return;
  const video = document.querySelector('video.html5-main-video') ?? document.querySelector('video');
  const [position, duration, at] = video ? await readPlayer(video) : [];
  if (!watching) return;
  const info = navigator.mediaSession.metadata;
  const ad = document.querySelector('.ad-showing');
  const ready = info?.title && !ad && Number.isFinite(duration);
  ipcRenderer.send('visualizer:playback', ready ? {
    title: info.title,
    artist: info.artist,
    album: info.album,
    duration,
    position,
    rate: video.playbackRate,
    // Si se queda cargando, el tiempo no avanza.
    playing: !video.paused && !video.seeking && video.readyState > 2,
    at
  } : null);
}

function watchPlayback() {
  // Estos eventos no burbujean, pero sí se pueden capturar desde el documento.
  for (const type of [
    'timeupdate', 'play', 'playing', 'pause', 'waiting', 'seeking', 'seeked',
    'ratechange', 'durationchange', 'emptied'
  ]) {
    document.addEventListener(type, sendPlayback, true);
  }
  ipcRenderer.on('visualizer:watch', (e, on) => {
    watching = on;
    clearInterval(playbackTimer);
    if (on) playbackTimer = setInterval(sendPlayback, PLAYBACK_INTERVAL);
    sendPlayback();
  });
}

// Las barras del botón del visualizador se mueven solo mientras suena la música.
function showPlaying() {
  const video = document.querySelector('video.html5-main-video') ?? document.querySelector('video');
  const playing = Boolean(video && !video.paused);
  document.documentElement.classList.toggle('k0ver-playing', playing);
  ipcRenderer.send('home:playing', playing); // el landing tiene el mismo botón
}

// El espectrograma se detiene en las pausas, las cargas y los saltos.
function sendAdvancing() {
  const video = document.querySelector('video.html5-main-video') ?? document.querySelector('video');
  ipcRenderer.send('visualizer:advancing',
    Boolean(video && !video.paused && !video.seeking && video.readyState > 2));
}

if (location.hostname === 'music.youtube.com') {
  watchPlayback();
  for (const type of ['play', 'playing', 'pause', 'waiting', 'seeking', 'seeked', 'canplay', 'emptied']) {
    document.addEventListener(type, sendAdvancing, true);
  }
  for (const type of ['play', 'playing', 'pause', 'emptied']) {
    document.addEventListener(type, showPlaying, true);
  }
  window.addEventListener('DOMContentLoaded', () => {
    const checks = [ensureButtons, watchPlayer(), showSource];
    const check = () => checks.forEach((run) => run());
    check();
    // YTM reconstruye partes de la página a veces; comprobarlo cada segundo apenas cuesta.
    setInterval(check, 1000);
  });
}
