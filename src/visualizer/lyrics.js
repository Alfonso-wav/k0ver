// Busca letras sincronizadas en LRCLIB (https://lrclib.net). Solo se envían el
// título, el artista, el álbum y la duración: sin cookies ni datos de la cuenta.
const API = 'https://lrclib.net/api/';
const TIMEOUT = 15000;
const MAX_DIFFERENCE = 3; // segundos: otra versión tendría los tiempos desfasados
const CACHE_SIZE = 50;
const MAX_LINES = 1000;
const MAX_TEXT = 300;

// "[01:02.50]Texto" -> { time: 62.5, text: 'Texto' }. Una línea puede tener
// varios tiempos. Si no tiene texto, marca una pausa.
function parseLrc(source) {
  const offset = Number(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(source)?.[1] ?? 0) / 1000;
  const lines = [];
  for (const row of source.split(/\r?\n/)) {
    const match = /^\s*((?:\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+)(.*)$/.exec(row);
    if (!match) continue;
    // Algunas letras marcan también cada palabra: <01:02.50>
    const text = match[2].replace(/<\d+:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
      .replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
    for (const [, min, sec, part = '0'] of match[1].matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)) {
      const time = Number(min) * 60 + Number(sec) + Number(`0.${part}`);
      lines.push({ time: Math.max(0, time - offset), text });
    }
  }
  return lines.sort((a, b) => a.time - b.time).slice(0, MAX_LINES);
}

// Quita añadidos como "(Official Video)" o "(feat. X)", pero conserva "(Live)" o
// "(Remix)", que son otras versiones.
const EXTRAS = /\s*[([][^()[\]]*\b(?:official|oficial|video|vídeo|audio|lyrics?|letra|visuali[sz]er|remaster(?:ed)?|remasterizado|hd|4k|feat|ft|with)\b[^()[\]]*[)\]]/gi;

function cleanTitle(title) {
  return title.replace(EXTRAS, '').replace(/\s+(?:feat|ft)\.?\s.*$/i, '').trim() || title;
}

function normalize(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const hasWords = (text, part) => ` ${text} `.includes(` ${part} `);

function matches(item, track) {
  if (typeof item?.syncedLyrics !== 'string' || !item.syncedLyrics) return false;
  if (!(Math.abs(item.duration - track.duration) <= MAX_DIFFERENCE)) return false;
  if (normalize(cleanTitle(String(item.trackName))) !== normalize(cleanTitle(track.title))) {
    return false;
  }
  const found = normalize(String(item.artistName));
  const wanted = normalize(track.artist);
  return Boolean(found && wanted) && (hasWords(found, wanted) || hasWords(wanted, found));
}

class LyricsFinder {
  constructor(fetch) {
    this.fetch = fetch;
    this.cache = new Map(); // solo en memoria
  }

  // -> { status: 'found', lines } | { status: 'none' | 'instrumental', lines: [] }
  // Lanza un error si falla la conexión, que no se guarda: se podrá reintentar.
  async find(track) {
    const key = JSON.stringify([track.title, track.artist, track.album, Math.round(track.duration)]);
    if (this.cache.has(key)) return this.cache.get(key);
    const result = await this.search(track);
    this.cache.set(key, result);
    if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value);
    return result;
  }

  async search(track) {
    const exact = await this.request('get', {
      track_name: track.title,
      artist_name: track.artist,
      ...(track.album && { album_name: track.album }),
      duration: Math.round(track.duration)
    });
    let best = this.use(exact && matches(exact, track) ? exact : null);
    if (best) return best;

    // Con varios artistas, se prueba también solo con el primero. Nunca como
    // primera opción: hay grupos con "&" o comas en el nombre.
    const title = cleanTitle(track.title);
    const first = track.artist.split(/\s*(?:,|&|\by\b|\band\b|\bfeat\b|\bft\b)\s*/i)[0];
    for (const artist of new Set([track.artist, first].filter(Boolean))) {
      const items = await this.request('search', { track_name: title, artist_name: artist });
      if (!Array.isArray(items)) continue;
      const distance = (item) => Math.abs(item.duration - track.duration);
      const sorted = items.filter((item) => matches(item, track))
        .sort((a, b) => distance(a) - distance(b));
      for (const item of sorted) {
        best = this.use(item);
        if (best) return best;
      }
    }
    return { status: exact?.instrumental === true ? 'instrumental' : 'none', lines: [] };
  }

  use(item) {
    const lines = item ? parseLrc(item.syncedLyrics) : [];
    return lines.some((line) => line.text) ? { status: 'found', lines } : null;
  }

  async request(path, params) {
    const response = await this.fetch(`${API}${path}?${new URLSearchParams(params)}`, {
      credentials: 'omit',
      headers: { 'User-Agent': 'lyrics-client/1.0' },
      signal: AbortSignal.timeout(TIMEOUT)
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`LRCLIB: ${response.status}`);
    return response.json();
  }
}

module.exports = { LyricsFinder, parseLrc, cleanTitle, normalize, matches };
