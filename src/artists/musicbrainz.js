// Estilos, ambiente y fecha original de los discos, según MusicBrainz
// (https://musicbrainz.org), una base de datos abierta. Solo se envían el canal de
// YouTube y el nombre del artista: sin cookies ni datos de la cuenta.
const { normalize } = require('../visualizer/lyrics');

const API = 'https://musicbrainz.org/ws/2/';
const TIMEOUT = 20000;
const INTERVAL = 1100; // admite una petición por segundo
const ATTEMPTS = 6;    // se satura a menudo
const MAX_GROUPS = 500;
const MAX_GENRES = 6;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// "Agila (Versión 2011)" y "Agila" son el mismo disco, pero "Agila (En directo)" no.
const EDITION = /\s*[([][^()[\]]*\b(?:remaster(?:ed)?|remasteri[sz]ad[oa]|deluxe|edition|edici[oó]n|versi[oó]n|expanded|anniversary|aniversario|bonus|explicit|reissue)(?!\p{L})[^()[\]]*[)\]]/giu;
// También sin paréntesis: "Bleach: Deluxe Edition".
const SUFFIX = /\s*[:\-–]\s*[^:\-–]*\b(?:deluxe|edition|remaster(?:ed)?|remasteri[sz]ad[oa]|anniversary|aniversario|box set)\b[^:\-–]*$/i;
const titleKey = (title) =>
  normalize(title.replace(EDITION, '').replace(SUFFIX, '')) || normalize(title);

// Los más votados primero.
const names = (tags) => (tags ?? [])
  .filter(({ count }) => count > 0)
  .sort((a, b) => b.count - a.count)
  .map(({ name }) => name);

class MusicBrainz {
  constructor(fetch) {
    this.fetch = fetch;
    this.next = 0;
  }

  async request(path, params) {
    for (let attempt = 1; ; attempt++) {
      await wait(this.next - Date.now());
      const response = await this.fetch(
        `${API}${path}?${new URLSearchParams({ ...params, fmt: 'json' })}`, {
          credentials: 'omit',
          headers: { 'User-Agent': 'music-library-client/1.0', Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT)
        });
      this.next = Date.now() + INTERVAL;
      if (response.ok) return response.json();
      if (response.status === 404) return null;
      if (![429, 503].includes(response.status) || attempt === ATTEMPTS) {
        throw new Error(`MusicBrainz: ${response.status}`);
      }
      this.next = Date.now() + INTERVAL + attempt * 1500;
    }
  }

  async groups(mbid) {
    const found = [];
    for (let offset = 0; offset < MAX_GROUPS; offset += 100) {
      const page = await this.request('release-group', {
        artist: mbid,
        type: 'album|ep|single',
        'release-group-status': 'website-default', // sin grabaciones no oficiales
        inc: 'genres+tags',
        limit: 100,
        offset
      });
      found.push(...(page?.['release-groups'] ?? []));
      if (found.length >= (page?.['release-group-count'] ?? 0)) break;
    }
    return found;
  }

  // El canal identifica al artista sin dudas. Si no está, se busca por su nombre y
  // tiene que coincidir algún disco: hay muchos artistas que se llaman igual.
  async identify({ id, name }, keys) {
    for (const host of ['music.youtube.com', 'www.youtube.com']) {
      const found = await this.request('url', {
        resource: `https://${host}/channel/${id}`, inc: 'artist-rels'
      });
      const mbid = found?.relations?.find((relation) => relation.artist)?.artist.id;
      if (mbid) return { mbid, groups: await this.groups(mbid) };
    }
    const query = `artist:"${name.replace(/["\\]/g, ' ')}"`;
    const result = await this.request('artist', { query, limit: 5 });
    const same = (result?.artists ?? []).filter((artist) =>
      [artist.name, ...(artist.aliases ?? []).map((alias) => alias.name)]
        .some((other) => normalize(other) === normalize(name)));
    for (const { id: mbid } of same.slice(0, 3)) {
      const groups = await this.groups(mbid);
      if (groups.some((group) => keys.has(titleKey(group.title)))) return { mbid, groups };
    }
    return null;
  }

  // -> { genres, releases: Map(id del disco -> { year, genres, tags, types }) }
  async analyze(artist, releases) {
    const keys = new Set(releases.map(({ title }) => titleKey(title)));
    const match = await this.identify(artist, keys);
    if (!match) return { genres: [], releases: new Map() };
    const about = await this.request(`artist/${match.mbid}`, { inc: 'genres' });
    const found = new Map();
    for (const release of releases) {
      const key = titleKey(release.title);
      const same = match.groups.filter((group) => titleKey(group.title) === key);
      // Un sencillo y un álbum pueden llamarse igual.
      const group = same.find((item) =>
        String(item['primary-type']).toLowerCase() === release.kind) ?? same[0];
      if (!group) continue;
      found.set(release.id, {
        year: Number(group['first-release-date']?.slice(0, 4)) || null,
        genres: names(group.genres).slice(0, MAX_GENRES),
        tags: names(group.tags).slice(0, 60),
        types: group['secondary-types'] ?? []
      });
    }
    return { genres: names(about?.genres).slice(0, MAX_GENRES), releases: found };
  }
}

module.exports = { MusicBrainz, titleKey };
