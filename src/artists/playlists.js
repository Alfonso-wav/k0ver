// Crea las listas temáticas con las canciones de la biblioteca. No guarda nada: se
// calculan cada vez, así que siempre reflejan los artistas y discos que hay.
const { cleanTitle } = require('../visualizer/lyrics');
const { titleKey } = require('./musicbrainz');
const moods = require('./moods');
const { artistStyles } = require('./genres');

const MIN_SONGS = 10;
const MAX_SONGS = 50;
const MOOD_LEVEL = 0.28;   // desde qué valor una canción expresa un sentimiento
const MOOD_MARGIN = 0.8;   // y cuánto debe acercarse a su sentimiento principal
const MAX_OVERLAP = 0.65;  // dos listas más parecidas serían casi la misma
const SONG_GENRES = 3;
const LIMITS = { mix: 12, mood: 6, style: 10, decade: 8 };

const MOOD_NAMES = {
  joy: 'Alegría', party: 'Fiesta', love: 'Amor', sad: 'Melancolía', anger: 'Rabia', calm: 'Calma'
};
const MOOD_TITLES = {
  joy: 'Pura alegría', party: 'Modo fiesta', love: 'Con el corazón', sad: 'Días de melancolía',
  anger: 'Soltar la rabia', calm: 'Bajar el ritmo'
};

// MusicBrainz usa los nombres en inglés. Los demás no se suelen traducir.
const GENRE_NAMES = {
  'alternative rock': 'rock alternativo', 'classic rock': 'rock clásico',
  'experimental rock': 'rock experimental', 'progressive rock': 'rock progresivo',
  'psychedelic rock': 'rock psicodélico', 'electronic': 'electrónica', 'classical': 'clásica',
  'latin pop': 'pop latino', 'alternative pop': 'pop alternativo', 'latin': 'música latina',
  'latin rock': 'rock latino', 'latin rap': 'rap latino', 'nuevo flamenco': 'nuevo flamenco',
  'flamenco nuevo': 'nuevo flamenco', 'singer-songwriter': 'cantautor',
  'contemporary folk': 'folk contemporáneo', 'experimental': 'música experimental',
  'contemporary r&b': 'r&b contemporáneo', 'alternative r&b': 'r&b alternativo',
  'spanish folk music': 'folk español', 'latin trap': 'trap latino', 'acoustic': 'acústico'
};

// Directos, remezclas y similares: están en la biblioteca, pero no en las listas.
const VERSION = /[([\-–][^()[\]]*\b(?:live|en vivo|en directo|directo|remix|rmx|mix|karaoke|instrumental|demo|commentary|comentario|acapella|a cappella|interview|entrevista|edit|sped up|slowed)\b/i;
const ALBUM_VERSION = /\b(?:rmx|remix(?:es|ed)?|karaoke|live (?:at|in|from)|en directo|en vivo)\b|^live\b/i;
const OTHER_TYPES = ['Live', 'Remix', 'Interview', 'Spokenword', 'Audio drama', 'Demo', 'DJ-mix'];

// Lo que puede entrar en las listas. El análisis (library.js) se salta lo demás.
const isListed = ({ title, info }) => !VERSION.test(title) && !ALBUM_VERSION.test(title) &&
  !info?.types?.some((type) => OTHER_TYPES.includes(type));
const isListedSong = ({ title }) => !VERSION.test(title);

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
const genreName = (genre) => GENRE_NAMES[genre] ?? genre;
const decadeName = (decade) => `los ${decade < 2000 ? String(decade).slice(2) : decade}`;

// Números al azar, pero siempre los mismos con la misma semilla.
function createRandom(seed) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Todas las canciones, sin repetir: si está en varios discos, se queda con el más
// antiguo, que indica mejor su época.
function readSongs(artists) {
  const songs = new Map();
  for (const artist of artists) {
    const usual = artistStyles(artist);
    for (const album of artist.albums) {
      if (album.off || !album.tracks || !isListed(album)) continue;
      const info = album.info ?? {};
      const year = info.year && (!album.year || info.year < album.year) ? info.year : album.year;
      // Un recopilatorio no dice de qué época son sus canciones. Tampoco un disco con
      // un año anterior en el título, como "Hollywood 1990", publicado en 2018.
      const older = (album.title.match(/\b(?:19|20)\d\d\b/g) ?? []).some((title) => title < year);
      const dated = older || info.types?.includes('Compilation') ? null : year;
      const genres = [...new Set((info.genres?.length ? info.genres : artist.genres ?? []).map(genreName))];
      const raw = { album: info.genres ?? [], artist: usual }; // ver genres.js
      const tags = moods.readTags(info.tags ?? []);
      const styles = moods.readStyles(info.genres?.length ? info.genres : artist.genres ?? []);
      const shared = moods.average(Object.values(album.lyrics ?? {}).filter(Boolean));
      for (const track of album.tracks) {
        if (!isListedSong(track)) continue;
        const key = `${artist.id} ${titleKey(cleanTitle(track.title)) || track.id}`;
        const other = songs.get(key);
        if (other && (other.year ?? Infinity) <= (dated ?? Infinity)) continue;
        songs.set(key, {
          id: track.id,
          title: track.title,
          seconds: track.seconds,
          artist: artist.name,
          artistId: artist.id,
          album: album.title,
          image: album.image,
          year: dated,
          decade: dated && Math.floor(dated / 10) * 10,
          genres: genres.slice(0, SONG_GENRES),
          styles: raw,
          moods: moods.combine({ lyrics: album.lyrics?.[track.id], tags, album: shared, styles })
        });
      }
    }
  }
  return [...new Map([...songs.values()].map((song) => [song.id, song])).values()];
}

function moodsOf(song) {
  if (!song.moods) return [];
  const top = Math.max(...Object.values(song.moods));
  return moods.MOODS.filter((mood) =>
    song.moods[mood] >= MOOD_LEVEL && song.moods[mood] >= top * MOOD_MARGIN);
}

// Reparte las canciones entre los artistas y evita, si se puede, dos seguidas del mismo.
function arrange(songs, random) {
  const groups = new Map();
  for (const song of shuffle(songs, random)) {
    if (!groups.has(song.artistId)) groups.set(song.artistId, []);
    groups.get(song.artistId).push(song);
  }
  const result = [];
  while (result.length < MAX_SONGS && groups.size) {
    const round = shuffle([...groups.keys()], random);
    if (round.length > 1 && round[0] === result.at(-1)?.artistId) round.push(round.shift());
    for (const id of round) {
      result.push(groups.get(id).pop());
      if (!groups.get(id).length) groups.delete(id);
    }
  }
  return result.slice(0, MAX_SONGS);
}

// El modo aleatorio: cada vez elige un artista, todos con las mismas opciones, y después
// una canción suya. Así no salen más los que tienen más discos. Elige entre todas las
// canciones, sin repetirlas, y evita, si se puede, dos seguidas del mismo artista.
// previous: el artista con el que empezó la última vez.
function mixSongs(songs, previous = null, random = Math.random) {
  const groups = new Map();
  for (const song of songs) {
    if (!groups.has(song.artistId)) groups.set(song.artistId, []);
    groups.get(song.artistId).push(song);
  }
  const any = (list) => Math.floor(random() * list.length);
  const result = [];
  let last = previous;
  while (result.length < MAX_SONGS && groups.size) {
    const others = [...groups.keys()].filter((id) => id !== last);
    last = others.length ? others[any(others)] : last;
    const group = groups.get(last);
    result.push(...group.splice(any(group), 1));
    if (!group.length) groups.delete(last);
  }
  return result;
}

// Las listas, con todas sus canciones.
function collectLists(songs) {
  const found = new Map();
  const add = (kind, id, title, song) => {
    if (!found.has(id)) found.set(id, { id, kind, title, songs: [] });
    found.get(id).songs.push(song);
  };
  for (const song of songs) {
    const feelings = moodsOf(song);
    for (const mood of feelings) {
      add('mood', mood, MOOD_TITLES[mood], song);
      if (song.decade) {
        add('mix', `${mood}+${song.decade}`, `${MOOD_NAMES[mood]} de ${decadeName(song.decade)}`, song);
      }
    }
    if (song.decade) {
      add('decade', String(song.decade), capitalize(decadeName(song.decade)), song);
    }
    for (const genre of song.genres) {
      add('style', genre, capitalize(genre), song);
      if (song.decade) {
        add('mix', `${genre}+${song.decade}`, `${capitalize(genre)} de ${decadeName(song.decade)}`, song);
      }
      for (const mood of feelings) {
        add('mix', `${mood}+${genre}`, `${MOOD_NAMES[mood]} en clave de ${genre}`, song);
      }
    }
  }

  const countArtists = (list) => new Set(list.songs.map((song) => song.artistId)).size;
  const score = (list) => Math.min(list.songs.length, MAX_SONGS) * Math.min(countArtists(list), 5);
  const several = new Set(songs.map((song) => song.artistId)).size > 1;
  const accepted = [];
  // Las mezclas van al final: solo quedan las que aportan algo a las demás.
  for (const kind of ['mood', 'style', 'decade', 'mix']) {
    const candidates = [...found.values()]
      .filter((list) => list.kind === kind && list.songs.length >= MIN_SONGS)
      .filter((list) => kind !== 'mix' || !several || countArtists(list) > 1)
      .sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
    let count = 0;
    for (const list of candidates) {
      if (count === LIMITS[kind]) break;
      const ids = new Set(list.songs.map((song) => song.id));
      const repeated = accepted.some((other) => {
        // Entre tipos distintos solo se comparan las mezclas: "Los 90" y "Grunge" se
        // mantienen aunque coincidan.
        if (other.kind !== kind && kind !== 'mix') return false;
        const common = other.songs.filter((song) => ids.has(song.id)).length;
        return common / (ids.size + other.songs.length - common) > MAX_OVERLAP;
      });
      if (repeated) continue;
      accepted.push(list);
      count++;
    }
  }

  return accepted.map((list) => ({ ...list, id: `${list.kind}:${list.id}` }));
}

// Elige las canciones de una lista para mostrarla. day: la selección y el orden cambian
// cada día.
function showList({ id, kind, title, songs }, day = new Date().toDateString()) {
  const chosen = arrange(songs, createRandom(`${id} ${day}`));
  return {
    id,
    kind,
    title,
    total: songs.length, // todas las de la biblioteca, no solo las elegidas
    artists: [...new Set(chosen.map((song) => song.artist))],
    songs: chosen.map((song) => ({
      id: song.id, title: song.title, seconds: song.seconds, artist: song.artist,
      artistId: song.artistId, album: song.album, image: song.image, year: song.year
    }))
  };
}

module.exports = {
  collectLists, showList, mixSongs, readSongs,
  moodsOf, genreName, isListed, isListedSong
};
