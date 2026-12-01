// Artistas (proceso principal): atiende a la página de la biblioteca, que se abre en
// la misma vista que el landing (src/home/main.js).
const { app, ipcMain, net, powerMonitor, powerSaveBlocker } = require('electron');
const path = require('path');
const ytm = require('../ytm');
const { createCatalog, ARTIST_ID, ALBUM_ID, SONG_ID, IMAGE_HOSTS } = require('./catalog');
const { Library } = require('./library');
const { MusicBrainz } = require('./musicbrainz');
const { buildPlaylists, readSongs, genreName } = require('./playlists');

const NOTIFY = 1500; // durante el análisis hay muchos cambios seguidos
const TICK = 10000; // gráficos y suspensión
const MAX_ADD = 200;
const MAX_PLAY = 60;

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

  async function play(ids) {
    if (starting || !ids.length) return false;
    starting = true;
    try {
      await ytm.playSongs(host, ids);
      return true;
    } finally {
      starting = false;
    }
  }

  const CALLS = {
    get: () => {
      const artists = [...library.artists.values()];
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
        playlists: buildPlaylists(artists),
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
    play: (ids) => play(Array.isArray(ids)
      ? ids.slice(0, MAX_PLAY).map((id) => check(SONG_ID, id))
      : []),
    playArtist: (id) => {
      const artist = library.artists.get(check(ARTIST_ID, id));
      const songs = artist ? readSongs([artist]) : [];
      const ids = songs.map((song) => [Math.random(), song.id])
        .sort(([a], [b]) => a - b).map(([, song]) => song);
      return play(ids.slice(0, 50));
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

  win.on('closed', () => {
    clearTimeout(timer);
    clearInterval(ticker);
    keepAwake(false);
    powerMonitor.off('resume', resume);
    library.close();
    ipcMain.removeHandler('artists:call');
  });
}

module.exports = { createArtists };
