import { createBubbleMap } from './bubble-map.js';
import { createCascade } from './cascade.js';
import { onSpace } from '../space.js';

const SEARCH_DELAY = 350;
const TOAST_TIME = 7000;
const KINDS = { album: 'Álbum', ep: 'EP', single: 'Sencillo' };
const RELEASES = { album: 'Álbumes', ep: 'EP', single: 'Sencillos' };
const SECTIONS = [
  ['mix', 'Mezclas para ti'],
  ['mood', 'Por sentimiento'],
  ['style', 'Por estilo'],
  ['decade', 'Por época']
];
const TABS = ['lists', 'genres', 'artists', 'albums'];

const home = window.k0verHome;
const $ = (id) => document.getElementById(id);
const scroller = document.querySelector('main');

// Lanza un error si falla: run() avisa.
async function call(name, ...args) {
  const result = await window.k0verArtists.call(name, ...args);
  if (!result.ok) throw new Error(name);
  return result.data;
}

let data = null;        // lo que devuelve "get"
let route = { name: 'lists' };
let history = [];       // pantallas anteriores
let filter = '';        // en las pestañas de artistas y álbumes
let shown = '';         // lo que hay pintado, para no repetirlo sin cambios

// Las listas se ven como tarjetas o como burbujas. Se recuerda.
let bubbles = false;
try { bubbles = localStorage.getItem('lists') === 'bubbles'; } catch {}

const picker = {
  query: '', results: null, failed: false, loading: false,
  suggestions: null, related: [], chosen: new Map()
};

/* ---------- Utilidades ---------- */

// el('button.primary', { onclick }, 'texto', otroElemento)
function el(selector, props = {}, ...children) {
  const [tag, ...classes] = selector.split('.');
  const node = document.createElement(tag);
  if (classes.length) node.className = classes.join(' ');
  const { data: dataset, aria, ...rest } = props;
  Object.assign(node, rest);
  Object.assign(node.dataset, dataset);
  for (const [key, value] of Object.entries(aria ?? {})) node.setAttribute(`aria-${key}`, value);
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

const fold = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const time = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const findArtist = (id) => data.artists.find((artist) => artist.id === id);
const albumsOn = (artist) => artist.albums.filter((album) => album.on);

// "10 álbumes · 2 EP · 148 sencillos"
function countReleases(artist) {
  const names = { album: ['álbum', 'álbumes'], ep: ['EP', 'EP'], single: ['sencillo', 'sencillos'] };
  const albums = albumsOn(artist);
  return Object.entries(names)
    .map(([kind, [one, many]]) => [albums.filter((album) => album.kind === kind).length, one, many])
    .filter(([count]) => count)
    .map(([count, one, many]) => plural(count, one, many).replace(' ', '\u00a0')) // sin partirlo
    .join(' · ');
}

function picture(url, className = '') {
  const image = el('img', { alt: '', loading: 'lazy', draggable: false });
  if (className) image.className = className;
  let attempts = 0;
  image.onerror = () => {
    image.removeAttribute('src'); // sin el icono de imagen rota
    if (++attempts <= 3) setTimeout(() => { image.src = url; }, attempts * 2000);
  };
  if (url) image.src = url;
  return image;
}

let toastTimer;
function toast(text, undo = false) {
  $('toast').firstElementChild.textContent = text;
  $('toast').lastElementChild.hidden = !undo;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, TOAST_TIME);
}

// Ejecuta una acción y avisa si falla. Devuelve si ha ido bien.
async function run(action, message) {
  try {
    await action();
    return true;
  } catch (err) {
    console.error(err);
    toast(message);
    return false;
  }
}

/* ---------- Acciones ---------- */

async function refresh() {
  data = await call('get');
  render();
}

// Hace un cambio en la biblioteca y lo muestra enseguida.
const change = (action, message, done, undo = true) => run(async () => {
  await action();
  await refresh();
  if (done) toast(done, undo);
}, message);

const FAILED = 'No se ha podido guardar el cambio. Vuelve a probar.';

const removeArtist = (artist) =>
  change(() => call('remove', artist.id), FAILED, `${artist.name} ya no está en tu biblioteca`);

const setAlbum = (artist, album, on) =>
  change(() => call('setAlbum', artist.id, album.id, on), FAILED,
    on ? `«${album.title}» añadido` : `«${album.title}» quitado`);

// Devuelve si ha empezado a sonar.
let starting = false;
async function play(...args) {
  if (starting) return false;
  starting = true;
  document.body.classList.add('starting');
  const ok = await run(async () => {
    if (!await call(...args)) throw new Error('Sin canciones');
  }, 'No se ha podido reproducir. Si lo acabas de añadir, espera un momento y vuelve a probar.');
  document.body.classList.remove('starting');
  starting = false;
  return ok;
}

// from: { id, title } de la lista o el disco, para mostrar que es lo que suena.
const playSongs = (songs, { id, title }) => play('play', songs.map((song) => song.id), { id, title });
const shuffle = ({ id }) => play('shuffle', id);
const albumSource = (artist, album) => ({ id: `album:${artist.id}:${album.id}`, title: album.title });
const isPlaying = (id) => data.source?.id === id;

// Abre lo que suena: una lista, una rama de la cascada, un disco o un artista.
async function showSource({ id }) {
  const [kind, first, second] = id.split(':');
  const list = data.playlists.find((item) => item.id === id);
  if (list) open({ name: 'list', list });
  else if (kind === 'genre') await openGenre({ id });
  else if (kind === 'artist' && findArtist(first)) open({ name: 'artist', id: first });
  else if (kind === 'album' && findArtist(first)?.albums.some((album) => album.id === second)) {
    open({ name: 'album', artist: first, id: second });
  } else toast('Esta lista ha cambiado y ya no está en tu biblioteca');
}

const openGenre = ({ id }) => run(async () => {
  const list = await call('genre', id);
  if (!list) throw new Error('Ya no existe');
  open({ name: 'list', list });
}, 'No se han podido abrir las canciones. Vuelve a probar.');

async function playAlbum(artist, album) {
  let tracks = [];
  const ok = await run(async () => { tracks = await call('tracks', artist.id, album.id); },
    'No se ha podido abrir el disco. Vuelve a probar.');
  if (ok) playSongs(tracks, albumSource(artist, album));
}

/* ---------- Navegación ---------- */

function show(next) {
  route = next;
  filter = '';
  shown = '';
  $('top').replaceChildren();
  render();
  scroller.scrollTop = 0;
}

function open(next) {
  history.push({ route, filter, scroll: scroller.scrollTop });
  show(next);
}

function openTab(name) {
  history = [];
  show({ name });
}

function back() {
  const previous = history.pop();
  if (!previous) {
    home.showPage('home');
    return;
  }
  show(previous.route);
  filter = previous.filter;
  const input = $('filter');
  if (input) input.value = filter;
  shown = '';
  render();
  scroller.scrollTop = previous.scroll;
}

/* ---------- Piezas ---------- */

// Una tarjeta con su botón principal y, encima, los de acción.
function card({ id, className = '', cover, title, about, onOpen, actions = [] }) {
  return el(`div.card${className}`, {},
    el('button.open', { onclick: onOpen, data: { key: `open ${id}` } },
      cover, el('strong', {}, title), el('small', {}, about)),
    el('div.actions', {}, ...actions.map(({ icon, label, onclick }) =>
      el('button', { onclick, title: label, aria: { label }, data: { key: `${label} ${id}` } }, icon))));
}

const grid = (items, className = '') => el(`div.grid${className}`, {}, ...items);
const section = (title, ...children) => el('section', {}, el('h2', {}, title), ...children);
const empty = (title, text) => el('div.empty', {}, el('h2', {}, title), el('p', {}, text));

function artistCard(artist) {
  return card({
    id: artist.id,
    className: `.artist${isPlaying(`artist:${artist.id}`) ? '.playing' : ''}`,
    cover: picture(artist.image),
    title: artist.name,
    about: artist.ready ? countReleases(artist) : 'Buscando su discografía…',
    onOpen: () => open({ name: 'artist', id: artist.id }),
    actions: [
      { icon: '▶', label: `Reproducir a ${artist.name}`, onclick: () => play('playArtist', artist.id) },
      { icon: '✕', label: `Quitar a ${artist.name}`, onclick: () => removeArtist(artist) }
    ]
  });
}

function albumCard(artist, album, withArtist) {
  const about = [withArtist ? artist.name : KINDS[album.kind], album.year];
  const toggle = album.on
    ? { icon: '✕', label: `Quitar ${album.title}`, onclick: () => setAlbum(artist, album, false) }
    : { icon: '+', label: `Añadir ${album.title}`, onclick: () => setAlbum(artist, album, true) };
  return card({
    id: album.id,
    className: `${album.on ? '' : '.off'}${isPlaying(albumSource(artist, album).id) ? '.playing' : ''}`,
    cover: picture(album.image),
    title: album.title,
    about: [...about, !album.on && 'quitado'].filter(Boolean).join(' · '),
    onOpen: () => open({ name: 'album', artist: artist.id, id: album.id }),
    actions: [
      { icon: '▶', label: `Reproducir ${album.title}`, onclick: () => playAlbum(artist, album) },
      toggle
    ]
  });
}

function mosaic(songs) {
  const images = [...new Set(songs.map((song) => song.image).filter(Boolean))].slice(0, 4);
  return el(`div.mosaic${images.length < 4 ? '.single' : ''}`, {},
    ...(images.length < 4 ? images.slice(0, 1) : images).map((url) => picture(url)));
}

function listCard(list) {
  return card({
    id: list.id,
    className: `.list.${list.kind}${isPlaying(list.id) ? '.playing' : ''}`,
    cover: mosaic(list.songs),
    title: list.title,
    about: list.artists.slice(0, 4).join(', '),
    onOpen: () => open({ name: 'list', list }), // no cambia mientras está abierta
    actions: [
      { icon: '▶', label: `Reproducir ${list.title}`, onclick: () => playSongs(list.songs, list) }
    ]
  });
}

function detail({ className = '', cover, title, about, buttons }) {
  return el(`div.detail${className}`, {},
    cover,
    el('div', {},
      el('h1', {}, title),
      el('p', {}, about),
      el('div.buttons', {}, ...buttons.filter(Boolean).map(([label, onclick, className2 = '']) =>
        el(`button${className2}`, { onclick, data: { key: label } }, label)))));
}

const backButton = () => el('button.back', { onclick: back, data: { key: 'back' } }, '← Volver');

// Al pulsar una canción suenan también las siguientes.
function songRows(songs, withAlbum, from) {
  return el('ol.songs', {}, ...songs.map((song, i) =>
    el('li', {},
      el('button', { onclick: () => playSongs(songs.slice(i), from), data: { key: `song ${i}` } },
        el('span.number', {}, String(i + 1)),
        withAlbum && picture(song.image),
        el('span.name', {}, el('strong', {}, song.title), withAlbum && el('small', {}, song.artist)),
        withAlbum && el('span.album', {}, [song.album, song.year].filter(Boolean).join(' · ')),
        el('span.time', {}, time(song.seconds))))));
}

/* ---------- Burbujas ---------- */

let bubbleMap = null; // se crea la primera vez
let cascade = null;   // también

function toggleBubbles() {
  bubbles = !bubbles;
  try { localStorage.setItem('lists', bubbles ? 'bubbles' : 'cards'); } catch {}
  render();
  scroller.scrollTop = 0;
}

function listsBar(playlists) {
  const kinds = SECTIONS.filter(([kind]) => playlists.some((list) => list.kind === kind));
  return el('div.lists-bar', {},
    el('div.buttons', {},
      el('button', { onclick: toggleBubbles, data: { key: 'view' } },
        bubbles ? 'Ver como tarjetas' : 'Ver como burbujas')),
    bubbles && el('div.legend', {},
      ...kinds.map(([kind, title]) => el(`span.${kind}`, {}, el('i'), title)),
      el('small', {}, 'Tamaño: canciones en tu biblioteca')));
}

/* ---------- Pantallas ---------- */

// Cada una devuelve lo que se pinta en #content.
const SCREENS = {
  lists() {
    const { playlists, progress } = data;
    if (!playlists.length) {
      return progress.working
        ? [empty('Estamos conociendo tu música',
          'k0ver está analizando los estilos, las épocas y los sentimientos de tus discos. ' +
          'Tus listas irán apareciendo aquí; mientras tanto, puedes escuchar lo que quieras.')]
        : [empty('Aún no hay suficiente música para crear listas',
          'Añade más artistas o discos: cada lista necesita al menos 10 canciones.')];
    }
    if (bubbles) {
      bubbleMap ??= createBubbleMap({
        el,
        plural,
        onPlay: shuffle,
        onOpen: (list) => open({ name: 'list', list })
      });
      bubbleMap.update(playlists, data.source?.id ?? '');
      return [listsBar(playlists), bubbleMap.root];
    }
    return [listsBar(playlists), ...SECTIONS.map(([kind, title]) => {
      const lists = playlists.filter((list) => list.kind === kind);
      return lists.length ? section(title, grid(lists.map(listCard))) : null;
    })];
  },

  genres() {
    const { roots, unknown } = data.genres;
    if (!roots.some(({ total }) => total)) {
      return [data.progress.working
        ? empty('Estamos conociendo tu música', 'Los estilos irán apareciendo aquí a medida que k0ver analiza tus discos.')
        : empty('Aún no hay estilos', 'Añade más artistas o discos.')];
    }
    cascade ??= createCascade({ el, plural, onPlay: shuffle, onOpen: openGenre });
    cascade.update(roots, data.source?.id ?? '');
    return [el('p.note.cascade-note', {},
      'Pulsa un estilo y mira cómo cae en sus subestilos. El ancho de cada caudal es su número de canciones, ' +
      'y cada nivel tiene su escala.',
      unknown > 0 && ` ${plural(unknown, 'canción no aparece: no se sabe su estilo', 'canciones no aparecen: no se sabe su estilo')}.`),
    cascade.root];
  },

  artists() {
    const found = data.artists.filter((artist) => fold(artist.name).includes(fold(filter)))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [found.length ? grid(found.map(artistCard)) : empty('Sin resultados', 'Prueba con otro nombre.')];
  },

  albums() {
    const query = fold(filter);
    const found = data.artists
      .flatMap((artist) => albumsOn(artist).map((album) => ({ artist, album })))
      .filter(({ artist, album }) => fold(`${album.title} ${artist.name}`).includes(query))
      .sort((a, b) => a.artist.name.localeCompare(b.artist.name));
    const sections = Object.entries(RELEASES).map(([kind, title]) => {
      const items = found.filter(({ album }) => album.kind === kind);
      return items.length
        ? section(`${title} (${items.length})`,
          grid(items.map(({ artist, album }) => albumCard(artist, album, true))))
        : null;
    }).filter(Boolean);
    return sections.length ? sections : [empty('Sin resultados', 'Prueba con otro nombre.')];
  },

  artist({ id }) {
    const artist = findArtist(id);
    const count = albumsOn(artist).length;
    const missing = artist.albums.length - count;
    return [
      backButton(),
      detail({
        className: '.artist',
        cover: picture(artist.image),
        title: artist.name,
        about: [
          artist.ready
            ? `En tu biblioteca: ${countReleases(artist)}`
            : 'Buscando su discografía…',
          ...artist.genres
        ].join(' · '),
        buttons: [
          ['▶ Reproducir', () => play('playArtist', id), '.primary'],
          (missing > 0 || artist.partial) && ['+ Toda su discografía', () =>
            change(() => call('add', [artist]), FAILED,
              `Toda la discografía de ${artist.name} está en tu biblioteca`, false)],
          ['✕ Quitar artista', () => removeArtist(artist)]
        ]
      }),
      ...Object.entries(RELEASES).map(([kind, title]) => {
        const albums = artist.albums.filter((album) => album.kind === kind);
        return albums.length
          ? section(title, grid(albums.map((album) => albumCard(artist, album, false))))
          : null;
      })
    ];
  },

  album(current) {
    const artist = findArtist(current.artist);
    const album = artist.albums.find((item) => item.id === current.id);
    if (!current.tracks && !current.loading) {
      current.loading = true;
      call('tracks', artist.id, album.id)
        .then((tracks) => { current.tracks = tracks; })
        .catch(() => { current.failed = true; })
        .finally(() => { if (route === current) render(); });
    }
    const { tracks, failed } = current;
    let songs = el('p.note', {}, 'Cargando…');
    if (tracks) songs = songRows(tracks, false, albumSource(artist, album));
    else if (failed) songs = el('p.note', {}, 'No se ha podido cargar. Vuelve a abrirlo para probar otra vez.');
    return [
      backButton(),
      detail({
        cover: picture(album.image),
        title: album.title,
        about: [artist.name, KINDS[album.kind], album.year].filter(Boolean).join(' · '),
        buttons: [
          ['▶ Reproducir', () => playAlbum(artist, album), '.primary'],
          album.on
            ? ['✕ Quitar disco', () => setAlbum(artist, album, false)]
            : ['+ Añadir disco', () => setAlbum(artist, album, true)]
        ]
      }),
      songs
    ];
  },

  list({ list }) {
    const minutes = Math.round(list.songs.reduce((sum, song) => sum + song.seconds, 0) / 60);
    return [
      backButton(),
      detail({
        className: `.${list.kind}`,
        cover: mosaic(list.songs),
        title: list.title,
        about: `${plural(list.songs.length, 'canción', 'canciones')} · ${minutes} min · ${list.artists.join(', ')}`,
        buttons: [
          ['▶ Reproducir', () => playSongs(list.songs, list), '.primary'],
          ['Aleatorio', () => shuffle(list)]
        ]
      }),
      songRows(list.songs, true, list)
    ];
  },

  add: pickerScreen
};

/* ---------- Elegir artistas: la primera vez y al añadir ---------- */

function pickArtist(artist) {
  const { chosen } = picker;
  if (chosen.has(artist.id)) {
    chosen.delete(artist.id);
    render();
    return;
  }
  chosen.set(artist.id, artist);
  render();
  // Sugiere artistas parecidos. Si falla, no hace falta avisar.
  call('related', artist.id).then((found) => {
    const known = new Set(picker.related.map(({ id }) => id));
    picker.related = [...found.filter(({ id }) => !known.has(id)), ...picker.related].slice(0, 40);
    if (route.name === 'add') render();
  }).catch(() => {});
}

function pickCard(artist) {
  const saved = findArtist(artist.id);
  const complete = saved && !saved.partial; // con solo algún disco, se puede completar
  const chosen = picker.chosen.has(artist.id);
  return el(`button.pick${chosen ? '.chosen' : ''}`, {
    disabled: Boolean(complete),
    onclick: () => pickArtist(artist),
    aria: { pressed: chosen },
    data: { key: `pick ${artist.id}` }
  }, picture(artist.image), el('strong', {}, artist.name),
  complete && el('small', {}, 'En tu biblioteca'));
}

function foundAlbumCard(album) {
  const saved = data.artists.some((artist) =>
    albumsOn(artist).some((item) => item.id === album.id));
  const add = () => change(async () => {
    if (!await call('addAlbum', album.id)) throw new Error('Sin artista');
  }, 'No se puede añadir: es un disco de varios artistas o ha fallado la conexión.',
  `«${album.title}» añadido`, false);
  return card({
    id: album.id,
    cover: picture(album.image),
    title: album.title,
    about: saved ? 'En tu biblioteca' : album.about,
    onOpen: saved ? () => {} : add,
    actions: saved ? [] : [{ icon: '+', label: `Añadir ${album.title}`, onclick: add }]
  });
}

async function loadSuggestions() {
  picker.loading = true;
  picker.failed = false;
  try {
    picker.suggestions = await call('suggest');
  } catch {
    picker.failed = true;
  }
  picker.loading = false;
  if (route.name === 'add') render();
}

let searchTimer;
function searchSoon(query) {
  picker.query = query;
  clearTimeout(searchTimer);
  if (!query) {
    picker.results = null;
    render();
    return;
  }
  searchTimer = setTimeout(async () => {
    let results;
    try {
      results = await call('search', query);
    } catch {
      results = { failed: true, artists: [], albums: [] };
    }
    if (picker.query !== query) return; // ya se ha escrito otra cosa
    picker.results = results;
    if (route.name === 'add') render();
  }, SEARCH_DELAY);
}

function pickerScreen() {
  const { query, results, suggestions, related, loading, failed } = picker;
  const picks = (title, artists) =>
    (artists.length ? section(title, grid(artists.map(pickCard), '.picks')) : null);

  if (query) {
    if (!results) return [el('p.note', {}, 'Buscando…')];
    if (results.failed) {
      return [empty('No se ha podido buscar', 'Comprueba tu conexión y vuelve a probar.')];
    }
    if (!results.artists.length && !results.albums.length) {
      return [empty('Sin resultados', 'Prueba con otro nombre.')];
    }
    const albums = data.artists.length && results.albums.length
      ? section('Álbumes: añade solo ese disco', grid(results.albums.map(foundAlbumCard)))
      : null;
    return [picks('Artistas: añade toda su discografía', results.artists), albums];
  }

  if (!suggestions && !loading && !failed) loadSuggestions();
  const chosen = [...picker.chosen.values()];
  const seen = new Set(chosen.map(({ id }) => id));
  const fresh = (artists) => artists.filter(({ id }) => {
    if (seen.has(id) || findArtist(id)) return false;
    seen.add(id);
    return true;
  });
  return [
    picks('Elegidos', chosen),
    picks('Parecidos a los que has elegido', fresh(related)),
    picks('De tu biblioteca de YouTube Music', fresh(suggestions?.mine ?? [])),
    picks('Los más escuchados', fresh(suggestions?.popular ?? [])),
    !suggestions && (failed
      ? el('p.note', {}, 'No se han podido cargar las sugerencias. Puedes buscar a tus artistas o ',
        el('button.link', { onclick: () => { loadSuggestions(); render(); }, data: { key: 'retry' } }, 'reintentar'), '.')
      : el('p.note', {}, 'Cargando sugerencias…'))
  ];
}

async function addChosen() {
  const button = $('chosen').lastElementChild;
  button.disabled = true;
  const first = !data.artists.length;
  const count = picker.chosen.size;
  const ok = await run(async () => {
    await call('add', [...picker.chosen.values()]);
    data = await call('get');
  }, FAILED);
  button.disabled = false;
  if (!ok) return;
  Object.assign(picker, { query: '', results: null, related: [], chosen: new Map() });
  openTab(first ? 'lists' : 'artists');
  if (!first) toast(plural(count, 'artista añadido', 'artistas añadidos'));
}

/* ---------- Pintar ---------- */

// Los buscadores están fuera de #content: se conservan al actualizarlo.
function renderTop() {
  if ($('top').childElementCount) return;
  if (route.name === 'add') {
    const first = !data.artists.length;
    const input = el('input', {
      id: 'search', type: 'text', maxLength: 200, spellcheck: false, autocomplete: 'off',
      value: picker.query,
      placeholder: first ? 'Busca un artista' : 'Busca un artista o un álbum',
      oninput: () => searchSoon(input.value.trim()),
      aria: { label: 'Buscar' }
    });
    $('top').append(...(first
      ? [el('div.intro', {},
        el('h1', {}, 'Crea tu biblioteca'),
        el('p', {}, 'Elige a todos tus artistas favoritos. k0ver reunirá sus discografías, ' +
          'analizará sus estilos, épocas y sentimientos, y creará con ellas listas solo para ti.'))]
      : [backButton(), el('h1', {}, 'Añadir a tu biblioteca')]), input);
    input.focus();
  } else if (['artists', 'albums'].includes(route.name)) {
    const input = el('input', {
      id: 'filter', type: 'text', maxLength: 200, spellcheck: false, autocomplete: 'off',
      value: filter,
      placeholder: route.name === 'artists' ? 'Filtrar artistas' : 'Filtrar por álbum o artista',
      oninput: () => { filter = input.value.trim(); render(); },
      aria: { label: 'Filtrar' }
    });
    $('top').append(input);
  }
}

// Gráficos pequeños del análisis.
const MINUTE = 60000;
const MAX_BARS = 20;
const CHART = { width: 240, height: 40 };

// Se recuerda si se han plegado.
let details = true;
try { details = localStorage.getItem('details') !== 'off'; } catch {}

function svg(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function duration(ms) {
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 1) return 'menos de 1 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const clock = (at) => new Date(at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const percent = ({ done, total }) => `${Math.floor((done / total) * 100)} %`;

// draw devuelve { shapes, points, summary }. Al pasar el ratón, el título del gráfico
// muestra el dato de ese momento, aunque el gráfico se actualice.
function createChart(id, draw) {
  const { width, height } = CHART;
  const plot = svg('svg', { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', role: 'img' });
  const value = $(id).querySelector('b');
  const cursor = svg('line', { class: 'cursor', y1: 0, y2: height });
  let chart = { points: [], summary: '' };
  let pointer = null;
  $(id).append(plot);

  function showValue() {
    cursor.remove();
    value.textContent = chart.summary;
    if (pointer === null || !chart.points.length) return;
    const distance = (point) => Math.abs(point.x - pointer);
    const near = chart.points.reduce((best, point) => (distance(point) < distance(best) ? point : best));
    value.textContent = near.text;
    cursor.setAttribute('x1', near.x);
    cursor.setAttribute('x2', near.x);
    plot.append(cursor);
  }
  $(id).onpointermove = (e) => {
    const box = plot.getBoundingClientRect();
    pointer = ((e.clientX - box.left) / box.width) * width;
    showValue();
  };
  $(id).onpointerleave = () => { pointer = null; showValue(); };

  return (history) => {
    chart = draw(history);
    plot.replaceChildren(
      svg('line', { class: 'base', x1: 0, x2: width, y1: height - 0.5, y2: height - 0.5 }), ...chart.shapes);
    plot.setAttribute('aria-label', chart.summary);
    showValue();
  };
}

// De 0 a 100 %, desde que empezó este análisis.
const drawDone = createChart('chart-done', (history) => {
  if (history.length < 2) return { shapes: [], points: [], summary: 'Midiendo…' };
  const { width, height } = CHART;
  const start = history[0].at;
  const last = history.at(-1);
  const points = history.map((sample) => ({
    x: ((sample.at - start) / (last.at - start)) * width,
    y: height - 1 - (sample.done / sample.total) * (height - 3),
    text: `${clock(sample.at)} · ${percent(sample)}`
  }));
  const line = points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return {
    shapes: [
      svg('polygon', { class: 'area', points: `0,${height} ${line} ${width},${height}` }),
      svg('polyline', { class: 'line', points: line })
    ],
    points,
    summary: `${percent(last)} · ${duration(last.at - start)}`
  };
});

// Una barra por minuto completo.
const drawRate = createChart('chart-rate', (history) => {
  const bars = [];
  let from = history[0];
  for (const sample of history) {
    const time = sample.at - from.at;
    if (time < MINUTE) continue;
    bars.push({ at: from.at, rate: ((sample.albums - from.albums) / time) * MINUTE });
    from = sample;
  }
  const shown = bars.slice(-MAX_BARS);
  if (!shown.length) return { shapes: [], points: [], summary: 'Midiendo…' };
  const { width, height } = CHART;
  const max = Math.max(1, ...shown.map(({ rate }) => rate));
  const step = width / MAX_BARS;
  const points = shown.map(({ at, rate }, i) => ({
    x: (i + 0.5) * step,
    size: (rate / max) * (height - 2),
    text: `${clock(at)} · ${Math.round(rate)}`
  }));
  return {
    shapes: points.map(({ x, size }) =>
      svg('rect', { class: 'bar', x: x - step / 2 + 1, y: height - size, width: step - 2, height: size })),
    points,
    summary: String(Math.round(shown.at(-1).rate))
  };
});

function renderStats(active) {
  const { albums, tracks, info, lyrics, remaining, history } = data.stats;
  $('progress').querySelector('small').textContent = active && remaining !== null
    ? `Tiempo restante aproximado: ${duration(remaining)}` : '';
  $('details').hidden = !active;
  $('details').textContent = details ? 'Ocultar detalles' : 'Ver detalles';
  $('details').setAttribute('aria-expanded', String(details));
  $('stats').hidden = !active || !details;
  if ($('stats').hidden) return;
  const rows = [['Canciones', tracks], ['Estilo y época', info], ['Sentimientos', lyrics]];
  $('stats').querySelector('dl').replaceChildren(...rows.flatMap(([name, count]) =>
    [el('dt', {}, name), el('dd', {}, `${count} de ${albums} lanzamientos`)]));
  drawDone(history);
  drawRate(history);
}

function renderProgress() {
  const { done, total, failed, working } = data.progress;
  const active = data.artists.length > 0 && done < total && working;
  renderStats(active);
  $('progress').hidden = !active && !(failed && done < total);
  if ($('progress').hidden) return;
  $('progress').classList.toggle('paused', !active);
  $('progress').firstElementChild.textContent = active
    ? `Analizando tu biblioteca: ${done} de ${total}`
    : `No se han podido analizar ${plural(failed, 'elemento', 'elementos')}. k0ver lo intentará al volver a abrirse.`;
  $('progress').querySelector('i').style.width = `${(done / total) * 100}%`;
}

// Si las burbujas o la cascada ya están puestas no se quitan: se podrían estar usando.
function paint(nodes) {
  const content = $('content');
  const bar = content.firstElementChild;
  const fixed = [bubbleMap?.root, cascade?.root].includes(nodes.at(-1));
  if (fixed && content.lastElementChild === nodes.at(-1)) {
    bar.replaceWith(nodes[0]);
  } else {
    content.replaceChildren(...nodes);
  }
}

function render() {
  if (!data) return;
  // La biblioteca se ha vaciado, o se ha quitado lo que se estaba viendo.
  if (!data.artists.length && route.name !== 'add') {
    history = [];
    show({ name: 'add' });
    return;
  }
  const artistId = { artist: route.id, album: route.artist }[route.name];
  if (artistId && !findArtist(artistId)) {
    history = history.filter(({ route: old }) => ![old.id, old.artist].includes(artistId));
    back();
    return;
  }

  $('tabs').hidden = $('add').hidden = !data.artists.length;
  const tab = [route, ...history.map((item) => item.route).reverse()]
    .find(({ name }) => TABS.includes(name))?.name;
  for (const button of $('tabs').children) {
    button.setAttribute('aria-current', String(route.name !== 'add' && button.dataset.tab === tab));
  }
  const count = picker.chosen.size;
  $('chosen').hidden = route.name !== 'add' || !count;
  $('chosen').firstElementChild.textContent = plural(count, 'artista elegido', 'artistas elegidos');
  $('chosen').lastElementChild.textContent = data.artists.length ? 'Añadir' : 'Crear mi biblioteca';
  renderProgress();
  renderTop();

  // Durante el análisis llegan muchos cambios: solo se pinta si se notan.
  const { tracks, failed } = route;
  const state = route.name === 'add'
    ? [data.artists.map(({ id, partial, albums }) => [id, partial, albums.filter((a) => a.on).length]),
      { ...picker, chosen: [...picker.chosen.keys()] }]
    : route.name === 'list' ? route.list.id
      : route.name === 'lists' ? [data.playlists, data.progress.working, bubbles]
        : route.name === 'genres' ? [data.genres, data.progress.working]
          : [data.artists, filter, tracks, failed];
  const next = JSON.stringify([route.name, state, route.name !== 'add' && data.source?.id]);
  if (next === shown) return;
  shown = next;
  const scroll = scroller.scrollTop;
  const key = $('content').contains(document.activeElement) && document.activeElement.dataset.key;
  paint(SCREENS[route.name](route).filter(Boolean));
  if (key) $('content').querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  scroller.scrollTop = scroll;
}

/* ---------- Inicio ---------- */

$('logo').onclick = () => home.showPage('home');
$('k0ver-visualizer-button').onclick = () => home.toggleVisualizer();
$('details').onclick = () => {
  details = !details;
  try { localStorage.setItem('details', details ? 'on' : 'off'); } catch {}
  render();
};
$('add').onclick = () => { if (route.name !== 'add') open({ name: 'add' }); };
for (const button of $('tabs').children) button.onclick = () => openTab(button.dataset.tab);
$('chosen').lastElementChild.onclick = addChosen;
$('toast').lastElementChild.onclick = () => {
  $('toast').hidden = true;
  change(() => call('undo'), 'No se ha podido deshacer.');
};
home.onPlaying((on) => document.documentElement.classList.toggle('k0ver-playing', on));

onSpace(window, () => home.togglePlay());

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const { target } = e;
  if (target instanceof HTMLInputElement && target.value) {
    target.value = '';
    target.dispatchEvent(new Event('input'));
  } else {
    back();
  }
});

const load = async () => {
  try {
    await refresh();
  } catch (err) {
    console.error(err);
    if (!data) {
      $('content').replaceChildren(empty('No se ha podido abrir tu biblioteca', 'Cierra k0ver y vuelve a abrirlo.'));
    }
  }
};
window.k0verArtists.onChange(load);
window.k0verArtists.onSource((source) => {
  if (!data) return; // la primera carga ya lo trae
  data.source = source;
  render();
});

// Se ha pulsado la lista que suena, en la barra de reproducción.
const showWanted = () => run(async () => {
  const wanted = await call('takeWanted');
  if (wanted && data) await showSource(wanted);
}, 'No se ha podido abrir la lista. Vuelve a probar.');
window.k0verArtists.onWanted(showWanted);
load().then(showWanted);
