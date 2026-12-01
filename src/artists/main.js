// Artistas (proceso principal): atiende a la página de la biblioteca, que se abre en
// la misma vista que el landing (src/home/main.js).
const { app, ipcMain, net, powerMonitor, powerSaveBlocker } = require('electron');
const path = require('path');
const ytm = require('../ytm');
const { createCatalog, ARTIST_ID, ALBUM_ID, SONG_ID, IMAGE_HOSTS } = require('./catalog');
const { Library } = require('./library');
const { MusicBrainz } = require('./musicbrainz');
const { collectLists, showList, mixSongs, readSongs, genreName } = require('./playlists');
const { buildGenres, findGenre, summarize } = require('./genres');

const NOTIFY = 1500; // durante el análisis hay muchos cambios seguidos
const TICK = 10000; // gráficos y suspensión
const MAX_ADD = 200;
const MAX_PLAY = 60;
const CHECK_SOURCE = 2000; // cada cuánto se mira si sigue sonando la lista
const MAX_MISSES = 2;      // al cambiar de canción, los datos pueden no cuadrar un momento
const SOURCE_ID = /^.{1,160}$/; // solo se compara con los que hay

// Los datos vienen de una página: se comprueban antes de usarlos.
function check(pattern, value) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('Id no válido');
  return value;
}

function readChosen(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_ADD).map(({ id, name, image }) => ({
    id: check(ARTIST_ID, id),
    name: String(name).slice(0, 300),
    image: typeof image === 'string' && IMAGE_HOSTS.test(image) ? image.slice(0, 500) : ''
  }));
}

// Lo que se está reproduciendo: { id, title }.
function readSource(data) {
  if (!data || typeof data !== 'object') return null;
  const title = String(data.title).trim().slice(0, 200);
  return title ? { id: check(SOURCE_ID, data.id), title } : null;
}

// musicUrl: dirección de YouTube Music. fromView y send: la vista del landing.
function createArtists(win, { musicUrl, fromView, send }) {
  const host = win.webContents;
  const fetch = (url, options) => net.fetch(url, options);
  const catalog = createCatalog(host);
  let timer = null;
  let starting = false; // se está lanzando una reproducción

  const library = new Library({
    file: path.join(app.getPath('userData'), 'artists.json'),
    fetch,
    catalog,
    musicbrainz: new MusicBrainz(fetch),
    onChange: () => {
      timer ??= setTimeout(() => {
        timer = null;
        send('artists:changed');
      }, NOTIFY);
    }
  });

  // La lista, el disco o el artista que suena: { id, title, songs, misses }, o null.
  let source = null;
  let wanted = null; // el que hay que enseñar cuando se abra la biblioteca
  let lastFirst = null; // el artista con el que empezó el último aleatorio

  function setSource(next) {
    if (!source && !next) return;
    source = next;
    const { id, title } = source ?? {};
    send('artists:source', source && { id, title });
    if (!host.isDestroyed()) host.send('home:source', title ?? '');
  }

  // Deja de mostrarse cuando suena otra cosa, por ejemplo si se elige en YouTube Music
  // o si ha empezado la reproducción automática.
  async function checkSource() {
    const current = source;
    if (!current || starting || host.isDestroyed()) return;
    const ids = await ytm.currentIds(host).catch(() => null);
    if (!ids || source !== current || starting) return;
    current.misses = ids.some((id) => current.songs.has(id)) ? 0 : current.misses + 1;
    if (current.misses >= MAX_MISSES) setSource(null);
  }

  async function play(ids, from = null) {
    if (starting || !ids.length) return false;
    starting = true;
    try {
      await ytm.playSongs(host, ids);
      setSource(from && { ...from, songs: new Set(ids), misses: 0 });
      return true;
    } catch (err) {
      setSource(null); // no se sabe qué ha quedado en la cola
      throw err;
    } finally {
      starting = false;
    }
  }

  // Una lista o una rama de la cascada, con todas sus canciones.
  function findList(id) {
    const songs = readSongs([...library.artists.values()]);
    if (!id.startsWith('genre:')) return collectLists(songs).find((list) => list.id === id);
    const genre = findGenre(buildGenres(songs).roots, id);
    return genre && { id, kind: 'genre', title: genre.title, songs: genre.songs };
  }

  const CALLS = {
    get: () => {
      const artists = [...library.artists.values()];
      const songs = readSongs(artists);
      const { roots, unknown } = buildGenres(songs);
      return {
        artists: artists.map(({ id, name, image, partial, checked, genres, albums }) => ({
          id, name, image, partial,
          ready: checked > 0,
          genres: (genres ?? []).slice(0, 3).map(genreName),
          albums: albums.map((album) => ({
            id: album.id, title: album.title, kind: album.kind,
            year: album.year, image: album.image, on: !album.off
          }))
        })),
        playlists: collectLists(songs).map((list) => showList(list)),
        genres: { roots: roots.map(summarize), unknown },
        source: source && { id: source.id, title: source.title },
        progress: library.progress(),
        stats: library.stats()
      };
    },
    suggest: () => catalog.suggest(),
    related: (id) => catalog.related(check(ARTIST_ID, id)),
    search: (query) => {
      const text = String(query).trim().slice(0, 200);
      return text ? catalog.search(text) : { artists: [], albums: [] };
    },
    add: (list) => library.addArtists(readChosen(list)),
    addAlbum: async (id) => {
      const album = await catalog.album(check(ALBUM_ID, id));
      if (!album.owner) return null; // de varios artistas: no tiene página de artista
      return library.addAlbum(album);
    },
    remove: (id) => library.removeArtist(check(ARTIST_ID, id)),
    setAlbum: (artist, album, on) =>
      library.setAlbum(check(ARTIST_ID, artist), check(ALBUM_ID, album), on === true),
    undo: () => library.undo(),
    tracks: (artist, album) =>
      library.getTracks(check(ARTIST_ID, artist), check(ALBUM_ID, album)),
    play: (ids, from) => play(Array.isArray(ids)
      ? ids.slice(0, MAX_PLAY).map((id) => check(SONG_ID, id))
      : [], readSource(from)),
    playArtist: (id) => {
      const artist = library.artists.get(check(ARTIST_ID, id));
      const songs = artist ? mixSongs(readSongs([artist])) : [];
      return play(songs.map((song) => song.id), artist && { id: `artist:${id}`, title: artist.name });
    },
    // Reproduce en aleatorio una lista o una rama de la cascada.
    shuffle: async (id) => {
      const list = findList(check(SOURCE_ID, id));
      const songs = list ? mixSongs(list.songs, lastFirst) : [];
      const ok = await play(songs.map((song) => song.id), list && { id, title: list.title });
      if (ok) lastFirst = songs[0].artistId;
      return ok;
    },
    // Una rama de la cascada, como las demás listas.
    genre: (id) => {
      const list = findList(check(SOURCE_ID, id));
      return list ? showList(list) : null;
    },
    // Lo que se ha pedido ver desde la barra de reproducción. Solo se pide una vez.
    takeWanted: () => {
      const result = wanted;
      wanted = null;
      return result;
    }
  };

  // Devuelve { ok, data }.
  ipcMain.handle('artists:call', async (e, name, ...args) => {
    if (!fromView(e) || host.isDestroyed() || !Object.hasOwn(CALLS, name)) return { ok: false };
    try {
      return { ok: true, data: await CALLS[name](...args) };
    } catch (err) {
      console.error(`Artistas (${name}):`, err?.message ?? err); // YouTube no siempre da un Error
      return { ok: false };
    }
  });

  // Al abrir k0ver, sigue con lo que faltara. Antes del login no se puede.
  const resume = () => {
    if (!host.isDestroyed() && host.getURL().startsWith(musicUrl)) library.resume();
  };
  host.on('did-finish-load', resume);
  powerMonitor.on('resume', resume); // al volver de la suspensión

  // Durante el análisis, el ordenador no se suspende solo. La pantalla sí se apaga.
  let blocker = null;
  function keepAwake(on) {
    if (on === (blocker !== null)) return;
    if (on) {
      blocker = powerSaveBlocker.start('prevent-app-suspension');
    } else {
      powerSaveBlocker.stop(blocker);
      blocker = null;
    }
  }
  const ticker = setInterval(() => {
    keepAwake(library.isActive());
    library.record();
  }, TICK);

  const sourceTimer = setInterval(checkSource, CHECK_SOURCE);
  host.on('did-navigate', () => setSource(null)); // la página nueva empieza sin cola

  win.on('closed', () => {
    clearInterval(sourceTimer);
    clearTimeout(timer);
    clearInterval(ticker);
    keepAwake(false);
    powerMonitor.off('resume', resume);
    library.close();
    ipcMain.removeHandler('artists:call');
  });

  return {
    // Prepara lo que suena para enseñarlo. Devuelve si hay algo.
    wantSource() {
      wanted = source && { id: source.id, title: source.title };
      return Boolean(wanted);
    }
  };
}

module.exports = { createArtists };
