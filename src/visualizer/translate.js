// Traduce la letra frase a frase. Usa la dirección pública de Google Traductor,
// que no es una API oficial: puede cambiar o limitar su uso. Para usar otro
// servicio, basta con cambiar request().
const API = 'https://translate.googleapis.com/translate_a/single';
const TIMEOUT = 15000;
const MAX_CHARS = 1500; // por petición
const MAX_LINES = 40;
const CACHE_SIZE = 50;

const LANGUAGES = ['es', 'ca', 'gl', 'eu', 'en', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'zh-CN'];

const base = (language) => String(language).toLowerCase().split('-')[0];
const simplify = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Las frases repetidas, como las del estribillo, se traducen una sola vez.
function makeBatches(texts) {
  const batches = [];
  let size = Infinity;
  for (const text of new Set(texts.filter(Boolean))) {
    if (size + text.length > MAX_CHARS || batches.at(-1).length >= MAX_LINES) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1).push(text);
    size += text.length + 1;
  }
  return batches;
}

class Translator {
  constructor(fetch) {
    this.fetch = fetch;
    this.cache = new Map(); // solo en memoria
  }

  // -> { status: 'ready', lines } con una posición por frase ('' = sin traducción)
  //    { status: 'same', lines: [] } si ya está en ese idioma
  //    null si isCurrent() indica que ya no hace falta
  // Lanza un error si falla la conexión, que no se guarda.
  async translate(texts, language, isCurrent = () => true) {
    const key = JSON.stringify([language, texts]);
    if (this.cache.has(key)) return this.cache.get(key);

    const translated = new Map();
    const pending = makeBatches(texts);
    while (pending.length) {
      if (!isCurrent()) return null;
      const batch = pending.shift();
      const { text, source } = await this.request(batch.join('\n'), language);
      if (base(source) === base(language)) continue; // hay canciones en varios idiomas
      const lines = batch.length === 1 ? [text.replace(/\s+/g, ' ')] : text.split('\n');
      if (lines.length !== batch.length) {
        // Se ha unido o separado alguna frase y ya no se sabe cuál es cuál.
        const half = batch.length >> 1;
        pending.unshift(batch.slice(0, half), batch.slice(half));
        continue;
      }
      batch.forEach((original, i) => {
        const line = lines[i].trim();
        // "Oh, oh" no necesita aparecer dos veces.
        if (simplify(line) !== simplify(original)) translated.set(original, line);
      });
    }

    const result = translated.size
      ? { status: 'ready', lines: texts.map((text) => translated.get(text) ?? '') }
      : { status: 'same', lines: [] };
    this.cache.set(key, result);
    if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value);
    return result;
  }

  async request(text, language) {
    const query = new URLSearchParams({ client: 'gtx', sl: 'auto', tl: language, dt: 't' });
    const response = await this.fetch(`${API}?${query}`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'User-Agent': 'lyrics-client/1.0',
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'
      },
      body: new URLSearchParams({ q: text }).toString(),
      signal: AbortSignal.timeout(TIMEOUT)
    });
    if (!response.ok) throw new Error(`Traductor: ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data?.[0])) throw new Error('Traductor: respuesta no válida');
    return {
      text: data[0].map((part) => (typeof part?.[0] === 'string' ? part[0] : '')).join(''),
      source: data[2] ?? ''
    };
  }
}

module.exports = { Translator, LANGUAGES, makeBatches };
