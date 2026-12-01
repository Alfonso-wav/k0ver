// Biblioteca de artistas: se guarda en un archivo y se completa en segundo plano.
// No hay lista de tareas: lo pendiente es lo que le falta a cada artista y disco, así
// que el análisis sigue donde estaba al volver a abrir k0ver.
//
// artista: { id, name, image, added, partial, checked, genres, albums }
//   partial: solo los discos elegidos; los demás se añaden quitados.
//   checked: cuándo se leyó su discografía. genres: null si falta por analizar.
// disco: { id, title, kind, year, image, off, tracks, info, lyrics }
//   lyrics: sentimientos de cada canción, o null si no se sabe por su letra. Sin las
//     que no se han buscado porque del artista casi no hay letras (ver isRarelyFound).
//   off: quitado por el usuario. tracks, info y lyrics: null si faltan.
// Los directos, las remezclas y similares no entran en las listas: no se analizan. Sus
// canciones se leen al abrirlos.
const fs = require('fs');
const { cleanTitle, normalize } = require('../visualizer/lyrics');
const { titleKey } = require('./musicbrainz');
const { readLyrics } = require('./moods');
const { isListed, isListedSong } = require('./playlists');

const LYRICS_API = 'https://lrclib.net/api/search';
const REFRESH = 7 * 24 * 60 * 60 * 1000; // cada cuánto se buscan discos nuevos
const RETRY = [15000, 60000, 300000];    // después, hasta que se vuelva a abrir k0ver
const PAUSE = 250;                       // entre peticiones, para no saturar a nadie
const SAVE_DELAY = 1000;
const STALLED = 10 * 60 * 1000; // sin avanzar, por ejemplo sin conexión
// Los subtítulos también usan LRCLIB: si la biblioteca lo satura, se quedan sin letra.
// Una petición por segundo va bien. Si aun así pide esperar, se va más despacio.
const LYRICS_INTERVAL = 1000;
const MAX_LYRICS_INTERVAL = 4000;
const LYRICS_BUSY = 60000; // si pide esperar sin decir cuánto
const MAX_SONG_SEARCHES = 5; // por disco
// Si tras estas canciones y lanzamientos casi ninguna letra ha servido (por ejemplo, si
// es instrumental), no se buscan más de ese artista. Con menos, podría ser casualidad.
const MIN_SEARCHED_SONGS = 100;
const MIN_SEARCHED_RELEASES = 10;
const MIN_FOUND = 0.05;
const HISTORY_GAP = 60000;   // si se para más tiempo, los gráficos empiezan de nuevo
const MAX_HISTORY = 1080;    // 3 horas, con un dato cada 10 segundos
const ESTIMATE = 3 * 60000;  // el tiempo restante se calcula con el ritmo reciente
const ORDER = { album: 0, ep: 1, single: 2 };

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isOn = (album) => !album.off;
// Lo que se analiza: artistas y discos. Un disco puede estar en varios artistas.
const isArtistReady = (artist) => Boolean(artist.checked && artist.genres);
const isAlbumReady = (album) =>
  !isListed(album) || Boolean(album.tracks && album.info && album.lyrics);
const albumKey = (artist, album) => `${artist.id} ${album.id}`;
// Cuántas búsquedas de letras necesita un disco, como mucho. missing: canciones que
// no están en otros discos ya analizados.
const workload = ({ kind }, missing) => {
  if (!missing) return 0;
  return kind === 'single' ? 1 : 1 + Math.min(MAX_SONG_SEARCHES, missing);
};

// La misma canción en varios discos tiene la misma clave. Se guarda: se usa mucho.
const songKeys = new Map();
function songKey({ title }) {
  if (!songKeys.has(title)) songKeys.set(title, titleKey(cleanTitle(title)));
  return songKeys.get(title);
}

// Canciones del artista ya buscadas. scores: clave -> sentimientos, o null si no se
// saben. releases: cuántos lanzamientos aportaron alguna.
function findKnown(artist) {
  const scores = new Map();
  let releases = 0;
  for (const { tracks, lyrics } of artist.albums) {
    if (!lyrics) continue;
    const before = scores.size;
    for (const track of tracks ?? []) {
      const score = lyrics[track.id];
      const key = songKey(track);
      // Si en un disco se encontró y en otro no, vale la que se encontró.
      if (score !== undefined && !scores.get(key)) scores.set(key, score);
    }
    if (scores.size > before) releases++;
  }
  return { scores, releases };
}

function isRarelyFound({ scores, releases }) {
  if (scores.size < MIN_SEARCHED_SONGS || releases < MIN_SEARCHED_RELEASES) return false;
  return [...scores.values()].filter(Boolean).length / scores.size < MIN_FOUND;
}

// Claves de las canciones de un disco que aún hay que buscar, sin repetir.
const findMissing = (album, known) => [...new Set(album.tracks.filter(isListedSong).map(songKey))]
  .filter((key) => !known.has(key));

// Cuántas búsquedas faltan, como mucho. Cada canción cuenta solo en su primer disco.
function pendingWork(artist) {
  const pending = artist.albums
    .filter((album) => isOn(album) && isListed(album) && !album.lyrics)
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  if (!pending.length) return 0;
  const found = findKnown(artist);
  if (isRarelyFound(found)) return 0;
  const known = found.scores;
  return pending.reduce((sum, album) => {
    if (!album.tracks) return sum + workload(album, MAX_SONG_SEARCHES);
    const missing = findMissing(album, known);
    for (const key of missing) known.set(key, null);
    return sum + workload(album, missing.length);
  }, 0);
}
const newAlbum = ({ id, title, kind, year, image }, off) =>
  ({ id, title, kind, year, image, off, tracks: null, info: null, lyrics: null });

class Library {
  // catalog y musicbrainz: de donde salen los datos. onChange: algo ha cambiado.
  constructor({ file, fetch, catalog, musicbrainz, onChange }) {
    Object.assign(this, { file, fetch, catalog, musicbrainz, onChange });
    this.failures = new Map(); // tarea -> { count, until }
    this.lanes = new Map();    // trabajos en marcha
    this.closed = false;
    this.lastProgress = 0; // cuándo avanzó el análisis por última vez
    this.finished = null; // lo analizado en colas anteriores (ver updateQueue)
    this.history = []; // avance de este análisis: { at, done, total, albums, work }
    this.albumsRead = 0; // discos con sus letras ya analizadas, y sus búsquedas
    this.workDone = 0;
    this.lyricsInterval = LYRICS_INTERVAL;
    this.nextLyrics = 0; // cuándo se puede hacer la siguiente búsqueda
    this.saveTimer = null;
    this.undoData = null;
    this.artists = this.load();
    this.finished ??= this.findFinished();
    this.updateQueue();
  }

  /* ---------- Archivo ---------- */

  load() {
    try {
      const { artists, finished } = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(finished)) this.finished = new Set(finished);
      return new Map(artists.map((artist) => [artist.id, artist]));
    } catch (err) {
      if (err.code === 'ENOENT') return new Map(); // la primera vez
      console.error('No se ha podido leer la biblioteca:', err.message);
      // Se aparta para no sobrescribirla. Si no se puede, no se guardará nada.
      try {
        fs.renameSync(this.file, `${this.file}.${Date.now()}.bak`);
      } catch {
        this.file = null;
      }
      return new Map();
    }
  }

  // Primero en otro archivo: si se corta a medias, el bueno sigue entero.
  saveNow() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.file) return;
    try {
      const temporary = `${this.file}.tmp`;
      fs.writeFileSync(temporary, JSON.stringify({
        version: 1, finished: [...this.finished], artists: [...this.artists.values()]
      }));
      fs.renameSync(temporary, this.file);
    } catch (err) {
      console.error('No se ha podido guardar la biblioteca:', err.message);
    }
  }

  changed() {
    this.updateQueue();
    this.saveTimer ??= setTimeout(() => this.saveNow(), SAVE_DELAY);
    this.onChange();
  }

  close() {
    this.closed = true;
    if (this.saveTimer) this.saveNow();
  }

  /* ---------- Cambios del usuario ---------- */

  // Permite deshacer el último cambio de un artista.
  remember(id) {
    this.undoData = { id, artist: structuredClone(this.artists.get(id) ?? null) };
  }

  undo() {
    if (!this.undoData) return false;
    const { id, artist } = this.undoData;
    this.undoData = null;
    if (artist) this.artists.set(id, artist);
    else this.artists.delete(id);
    this.edited();
    return true;
  }

  edited() {
    this.changed();
    this.resume();
  }

  create({ id, name, image }, partial) {
    const artist = {
      id, name, image, added: Date.now(), partial, checked: 0, genres: null, albums: []
    };
    this.artists.set(id, artist);
    return artist;
  }

  // Con toda su discografía, incluidos los discos que se hubieran quitado.
  addArtists(list) {
    for (const data of list) {
      const artist = this.artists.get(data.id) ?? this.create(data, false);
      artist.partial = false;
      for (const album of artist.albums) album.off = false;
    }
    this.edited();
  }

  removeArtist(id) {
    if (!this.artists.has(id)) return;
    this.remember(id);
    this.artists.delete(id);
    this.edited();
  }

  // Un solo disco. Si su artista no está, se añade solo con él.
  addAlbum(album) {
    const { owner, tracks } = album;
    const artist = this.artists.get(owner.id) ??
      this.create({ ...owner, image: album.image }, true);
    const known = artist.albums.find((item) => item.id === album.id);
    if (known) known.off = false;
    else artist.albums.push({ ...newAlbum(album, false), tracks });
    this.edited();
    return artist.id;
  }

  // Al quitar su último disco, se quita también el artista.
  setAlbum(artistId, albumId, on) {
    const artist = this.artists.get(artistId);
    const album = artist?.albums.find((item) => item.id === albumId);
    if (!album || isOn(album) === on) return;
    this.remember(artistId);
    album.off = !on;
    if (artist.checked && !artist.albums.some(isOn)) this.artists.delete(artistId);
    this.edited();
  }

  // Las canciones de un disco; si aún no se han leído, se leen ahora.
  async getTracks(artistId, albumId) {
    const find = () => this.artists.get(artistId)?.albums.find((item) => item.id === albumId);
    const album = find();
    if (!album) return [];
    if (album.tracks) return album.tracks;
    const { tracks } = await this.catalog.album(albumId);
    const current = find();
    if (current) {
      current.tracks = tracks;
      this.changed();
    }
    return tracks;
  }

  /* ---------- Análisis ---------- */

  // Tareas pendientes, por orden. Cada fuente de datos trabaja a su ritmo.
  *tasks(lane) {
    const artists = [...this.artists.values()];
    if (lane === 'youtube') {
      for (const artist of artists) {
        if (Date.now() - artist.checked > REFRESH) {
          yield { key: `discography ${artist.id}`, run: () => this.readDiscography(artist) };
        }
      }
    }
    if (lane === 'musicbrainz') {
      for (const artist of artists) {
        if (artist.checked && (!artist.genres || artist.albums.some((album) => isOn(album) && !album.info))) {
          yield { key: `info ${artist.id}`, run: () => this.readInfo(artist) };
        }
      }
      return;
    }
    for (const kind of Object.keys(ORDER)) { // los álbumes, antes que los sencillos
      for (const artist of artists) {
        for (const album of artist.albums) {
          if (album.off || album.kind !== kind || !isListed(album)) continue;
          if (lane === 'youtube' && !album.tracks) {
            yield { key: `tracks ${album.id}`, run: () => this.getTracks(artist.id, album.id) };
          }
          if (lane === 'lyrics' && album.tracks && !album.lyrics) {
            yield { key: `lyrics ${album.id}`, run: () => this.readAlbumLyrics(artist, album) };
          }
        }
      }
    }
  }

  // Sigue con lo pendiente y vuelve a intentar lo que haya fallado.
  resume() {
    this.failures.clear();
    this.lastProgress = Date.now();
    this.work();
  }

  work() {
    for (const lane of ['youtube', 'musicbrainz', 'lyrics']) {
      if (this.lanes.has(lane)) continue;
      this.lanes.set(lane, this.runLane(lane).finally(() => {
        this.lanes.delete(lane);
        if (this.closed) return;
        if (!this.lanes.size) this.finishQueue(); // lo que ha fallado pasa a la siguiente
        this.onChange(); // actualiza el progreso
      }));
    }
  }

  async runLane(lane) {
    while (!this.closed) {
      await wait(lane === 'lyrics' ? 0 : PAUSE); // searchLyrics ya espera lo necesario
      const pending = [...this.tasks(lane)];
      const retries = pending.map(({ key }) => this.failures.get(key)?.until ?? 0);
      const now = Date.now();
      const task = pending[retries.findIndex((until) => until <= now)];
      if (!task) {
        // Espera a que toque reintentar o a que otra fuente termine antes.
        const waiting = retries.some((until) => until < Infinity) ||
          [...this.lanes.keys()].some((other) => other === 'youtube' && other !== lane);
        if (!waiting) return;
        await wait(1000);
        continue;
      }
      try {
        await task.run();
        this.lastProgress = Date.now();
        this.failures.delete(task.key);
        this.changed();
      } catch (err) {
        const count = (this.failures.get(task.key)?.count ?? 0) + 1;
        const delay = RETRY[count - 1] ?? Infinity;
        this.failures.set(task.key, { count, until: Date.now() + delay });
        console.error(`Biblioteca (${task.key}):`, err?.message ?? err);
        this.onChange();
      }
    }
  }

  // Si queda trabajo y avanza.
  isActive() {
    const { done, total, working } = this.progress();
    return working && done < total && Date.now() - this.lastProgress < STALLED;
  }

  // Todo lo que hay en la biblioteca: { key, ready, album }, sin album si es un artista.
  items() {
    return [...this.artists.values()].flatMap((artist) => [
      { key: artist.id, ready: isArtistReady(artist) },
      ...artist.albums.filter(isOn).map((album) =>
        ({ key: albumKey(artist, album), ready: isAlbumReady(album), album }))
    ]);
  }

  // Cola del análisis: lo que se añade mientras está en marcha se suma a ella. Cuando
  // termina, lo siguiente empieza una cola nueva, desde cero. finished es lo de antes.
  queue() {
    return this.items().filter(({ key }) => !this.finished.has(key));
  }

  updateQueue() {
    const pending = this.items().filter(({ ready }) => !ready);
    for (const { key } of pending) this.finished.delete(key); // se ha vuelto a añadir
    if (!pending.length) this.finishQueue();
  }

  finishQueue() {
    this.finished = new Set(this.items().filter(({ ready }) => ready).map(({ key }) => key));
    this.history = [];
    this.saveTimer ??= setTimeout(() => this.saveNow(), SAVE_DELAY);
  }

  // Los archivos de antes no guardan finished: son los artistas ya completos.
  findFinished() {
    return new Set([...this.artists.values()]
      .filter((artist) => isArtistReady(artist) && artist.albums.filter(isOn).every(isAlbumReady))
      .flatMap((artist) => [artist.id, ...artist.albums.filter(isOn).map((album) => albumKey(artist, album))]));
  }

  // { done, total, failed }: discos y artistas de la cola ya analizados.
  progress() {
    const queue = this.queue();
    const done = queue.filter(({ ready }) => ready).length;
    const failed = [...this.failures.values()].filter(({ until }) => until === Infinity).length;
    return { done, total: queue.length, failed, working: this.lanes.size > 0 };
  }

  // Guarda un dato para los gráficos. Se llama cada pocos segundos.
  record() {
    if (!this.isActive()) return;
    const { done, total } = this.progress();
    const at = Date.now();
    if (at - this.history.at(-1)?.at > HISTORY_GAP) this.history = [];
    this.history.push({ at, done, total, albums: this.albumsRead, work: this.workDone });
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.onChange();
  }

  // Para los gráficos. remaining: milisegundos que faltan, o null si aún no se sabe.
  stats() {
    const artists = [...this.artists.values()];
    const albums = this.queue().map(({ album }) => album).filter((album) => album && isListed(album));
    const count = (field) => albums.filter((album) => album[field]).length;
    const pending = artists.reduce((sum, artist) => sum + pendingWork(artist), 0);
    const last = this.history.at(-1);
    const first = this.history.find(({ at }) => last.at - at <= ESTIMATE);
    const time = last ? last.at - first.at : 0;
    const work = last ? last.work - first.work : 0;
    const known = pending > 0 && time >= 60000 && work > 0 && artists.every(({ checked }) => checked);
    return {
      albums: albums.length,
      tracks: count('tracks'),
      info: count('info'),
      lyrics: count('lyrics'),
      remaining: known ? (pending / work) * time : null,
      history: this.history.map(({ at, done, total, albums: read }) => ({ at, done, total, albums: read }))
    };
  }

  async readDiscography(artist) {
    const { name, image, releases } = await this.catalog.artist(artist.id);
    if (!releases.length && !artist.albums.length) throw new Error('No tiene discos');
    if (name) artist.name = name;
    if (image) artist.image = image;
    const known = new Set(artist.albums.map((album) => album.id));
    for (const release of releases) {
      if (!known.has(release.id)) artist.albums.push(newAlbum(release, artist.partial));
    }
    artist.albums.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (b.year ?? 0) - (a.year ?? 0));
    artist.checked = Date.now();
  }

  // De todos los discos, también de los quitados: es la misma petición.
  async readInfo(artist) {
    const albums = [...artist.albums];
    const { genres, releases } = await this.musicbrainz.analyze(artist, albums);
    artist.genres = genres;
    for (const album of albums) album.info = releases.get(album.id) ?? {};
  }

  // Solo se guarda el resultado: las letras no.
  async readAlbumLyrics(artist, album) {
    const name = normalize(artist.name);
    // Muchas canciones están también en otros discos: no se vuelven a pedir. Así, los
    // sencillos que ya vienen en un álbum no hacen ninguna búsqueda.
    const known = findKnown(artist);
    const { scores } = known;
    const songs = album.tracks.filter(isListedSong);
    if (isRarelyFound(known)) {
      // Las demás no se guardan como null: no se han buscado.
      album.lyrics = Object.fromEntries(songs.filter((track) => scores.has(songKey(track)))
        .map((track) => [track.id, scores.get(songKey(track))]));
      return;
    }
    const work = workload(album, findMissing(album, scores).length);
    const read = (items) => {
      for (const item of items) {
        const key = songKey({ title: String(item.trackName) });
        if (scores.get(key) || !` ${normalize(String(item.artistName))} `.includes(` ${name} `)) continue;
        const score = typeof item.plainLyrics === 'string' && readLyrics(item.plainLyrics);
        if (score) scores.set(key, score);
      }
    };
    const nextMissing = () => songs.find((track) => !scores.has(songKey(track)));
    if (work) {
      // Una búsqueda encuentra muchas. titleKey quita "(Deluxe)" y similares.
      read(await this.searchLyrics({ q: `${artist.name} ${titleKey(album.title)}` }));
    }
    if (album.kind !== 'single') {
      // Se comprueba cada vez: un título puede repetirse, o haber aparecido en otra búsqueda.
      for (let i = 0; i < MAX_SONG_SEARCHES; i++) {
        const track = nextMissing();
        if (!track) break;
        if (this.closed || album.off) return;
        read(await this.searchLyrics({
          track_name: cleanTitle(track.title), artist_name: artist.name
        }));
        if (!scores.has(songKey(track))) scores.set(songKey(track), null);
      }
    }
    if (this.closed) return; // quedaría a medias
    album.lyrics = Object.fromEntries(songs
      .map((track) => [track.id, scores.get(songKey(track)) ?? null]));
    this.albumsRead++;
    this.workDone += work;
  }

  async searchLyrics(params) {
    while (!this.closed && Date.now() < this.nextLyrics) {
      await wait(Math.min(1000, this.nextLyrics - Date.now()));
    }
    if (this.closed) return [];
    this.nextLyrics = Date.now() + this.lyricsInterval;
    const response = await this.fetch(`${LYRICS_API}?${new URLSearchParams(params)}`, {
      credentials: 'omit',
      headers: { 'User-Agent': 'lyrics-client/1.0' },
      signal: AbortSignal.timeout(20000)
    });
    if (response.status === 429 || response.status === 503) {
      // Se para todo y después se repite la búsqueda: no es un fallo del disco.
      this.lyricsInterval = Math.min(this.lyricsInterval * 2, MAX_LYRICS_INTERVAL);
      const seconds = Number(response.headers.get('retry-after'));
      this.nextLyrics = Date.now() + Math.max(seconds * 1000 || 0, LYRICS_BUSY);
      return this.searchLyrics(params);
    }
    if (!response.ok) throw new Error(`LRCLIB: ${response.status}`);
    const items = await response.json();
    return Array.isArray(items) ? items : [];
  }
}

module.exports = { Library };
