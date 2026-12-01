// Catálogo de YouTube Music: busca artistas y álbumes y lee sus discografías.
// Las peticiones las hace la propia web (ytm.request). Aquí solo se interpretan, sin
// depender del idioma de la cuenta salvo para distinguir los sencillos y los EP.
const ytm = require('../ytm');

const ARTISTS = 'EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D'; // filtros del buscador de la web
const ALBUMS = 'EgWKAQIYAWoKEAkQBRAKEAMQBA%3D%3D';
const LIBRARY = ['FEmusic_library_corpus_track_artists', 'FEmusic_library_corpus_artists'];
const IMAGE_HOSTS = /^https:\/\/(?:[\w-]+\.(?:googleusercontent|ggpht)\.com|i\.ytimg\.com)\//;
const ARTIST_ID = /^UC[\w-]{22}$/;
const ALBUM_ID = /^MPREb_[\w-]{5,40}$/;
const SONG_ID = /^[\w-]{11}$/;
const MAX_PAGES = 10;

function collect(data, key, found = []) {
  if (!data || typeof data !== 'object') return found;
  if (data[key]) found.push(data[key]);
  for (const value of Object.values(data)) collect(value, key, found);
  return found;
}

const text = (value) => (value?.runs?.map((run) => run.text).join('') ?? '').slice(0, 300);
const yearOf = (value) => Number(/(?:^|\D)((?:19|20)\d\d)$/.exec(value.trim())?.[1]) || null;

// La imagen más grande, a un tamaño razonable.
function image(data) {
  const url = collect(data, 'thumbnails')[0]?.at(-1)?.url ?? '';
  if (!IMAGE_HOSTS.test(url)) return '';
  return url.replace(/=w\d+-h\d+.*$/, '=w400-h400-p-l90-rj').replace(/=s\d+.*$/, '=s400');
}

function pageOf(endpoint) {
  return endpoint?.browseEndpointContextSupportedConfigs
    ?.browseEndpointContextMusicConfig?.pageType ?? '';
}

// Los artistas de tu biblioteca llevan un prefijo delante de su id.
const artistId = (id) => {
  const clean = String(id ?? '').replace(/^MPLA(?=UC)/, '');
  return ARTIST_ID.test(clean) ? clean : null;
};

const unique = (items) => [...new Map(items.map((item) => [item.id, item])).values()];

// Artistas en filas (buscador, biblioteca y éxitos) o en tarjetas (parecidos).
function readArtists(data) {
  const rows = collect(data, 'musicResponsiveListItemRenderer').map((row) => ({
    endpoint: row.navigationEndpoint?.browseEndpoint,
    name: text(row.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text),
    image: image(row.thumbnail)
  }));
  const cards = collect(data, 'musicTwoRowItemRenderer').map((card) => ({
    endpoint: card.navigationEndpoint?.browseEndpoint,
    name: text(card.title),
    image: image(card.thumbnailRenderer)
  }));
  return unique([...rows, ...cards]
    .filter(({ endpoint, name }) => name && /ARTIST$/.test(pageOf(endpoint)))
    .map(({ endpoint, name, image: url }) => ({ id: artistId(endpoint.browseId), name, image: url }))
    .filter(({ id }) => id));
}

function kindOf(subtitle) {
  if (/\b(?:single|sencillo)\b/i.test(subtitle)) return 'single';
  return /(?:^|\s)EP(?:\s|$)/.test(subtitle) ? 'ep' : 'album';
}

// Discos en tarjetas, como en la página del artista.
function readReleases(data) {
  return unique(collect(data, 'musicTwoRowItemRenderer').map((card) => {
    const subtitle = text(card.subtitle);
    return {
      id: card.navigationEndpoint?.browseEndpoint?.browseId,
      title: text(card.title),
      kind: kindOf(subtitle),
      year: yearOf(subtitle),
      image: image(card.thumbnailRenderer)
    };
  }).filter(({ id, title }) => ALBUM_ID.test(id ?? '') && title));
}

function readAlbum(data, id) {
  const header = collect(data, 'musicResponsiveHeaderRenderer')[0];
  if (!header) throw new Error('El álbum no tiene el formato esperado');
  const subtitle = text(header.subtitle);
  const owner = (header.straplineTextOne?.runs ?? [])
    .map((run) => ({ id: artistId(run.navigationEndpoint?.browseEndpoint?.browseId), name: run.text }))
    .find((artist) => artist.id) ?? null;
  // Solo las canciones del disco: la página recomienda además otros discos.
  const shelf = collect(data, 'musicShelfRenderer')[0];
  const tracks = collect(shelf, 'musicResponsiveListItemRenderer').map((row) => {
    const time = text(row.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text);
    return {
      id: row.playlistItemData?.videoId, // sin id, no está disponible
      title: text(row.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text),
      seconds: time.split(':').reduce((sum, part) => sum * 60 + (Number(part) || 0), 0)
    };
  }).filter((track) => SONG_ID.test(track.id ?? '') && track.title);
  return {
    id,
    title: text(header.title),
    kind: kindOf(subtitle),
    year: yearOf(subtitle),
    image: image(header.thumbnail),
    owner,
    tracks: unique(tracks)
  };
}

class Catalog {
  // request(ruta, datos): respuesta de YouTube Music.
  constructor(request) {
    this.request = request;
  }

  async search(query) {
    const [artists, albums] = await Promise.all([
      this.request('/search', { query, params: ARTISTS }),
      this.request('/search', { query, params: ALBUMS })
    ]);
    return {
      artists: readArtists(artists).slice(0, 12),
      albums: unique(collect(albums, 'musicResponsiveListItemRenderer').map((row) => {
        const [title, about] = (row.flexColumns ?? [])
          .map((column) => text(column.musicResponsiveListItemFlexColumnRenderer?.text));
        return {
          id: row.navigationEndpoint?.browseEndpoint?.browseId,
          title: title ?? '',
          about: about ?? '',
          image: image(row.thumbnail)
        };
      }).filter(({ id, title }) => ALBUM_ID.test(id ?? '') && title)).slice(0, 12)
    };
  }

  // Los artistas de tu biblioteca de YouTube Music y los más escuchados. Sin sesión
  // iniciada o sin biblioteca, solo los segundos.
  async suggest() {
    const read = (browseId) => this.request('/browse', { browseId }).then(readArtists);
    const [popular, ...own] = await Promise.allSettled(['FEmusic_charts', ...LIBRARY].map(read));
    if ([popular, ...own].every(({ status }) => status === 'rejected')) throw popular.reason;
    const mine = unique(own.flatMap(({ value }) => value ?? [])).slice(0, 60);
    const known = new Set(mine.map(({ id }) => id));
    return { mine, popular: (popular.value ?? []).filter(({ id }) => !known.has(id)) };
  }

  async related(id) {
    const page = await this.request('/browse', { browseId: id });
    return readArtists(page.contents).filter((artist) => artist.id !== id).slice(0, 8);
  }

  // Toda la discografía: álbumes, EP y sencillos.
  async artist(id) {
    const page = await this.request('/browse', { browseId: id });
    const header = page.header?.musicImmersiveHeaderRenderer ?? page.header?.musicVisualHeaderRenderer;
    const releases = [];
    for (const shelf of collect(page.contents, 'musicCarouselShelfRenderer')) {
      // Con pocos discos no hay página aparte: están todos aquí.
      const more = collect(shelf.header, 'browseEndpoint')
        .find((endpoint) => pageOf(endpoint) === 'MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY');
      releases.push(...(more ? await this.discography(more) : readReleases(shelf.contents)));
    }
    return { name: text(header?.title), image: image(header?.thumbnail), releases: unique(releases) };
  }

  async discography({ browseId, params }) {
    let data = await this.request('/browse', { browseId, params });
    const releases = readReleases(data);
    for (let i = 0; i < MAX_PAGES; i++) {
      const next = collect(data, 'nextContinuationData')[0]?.continuation ??
        collect(data, 'continuationCommand')[0]?.token;
      if (!next) break;
      data = await this.request('/browse', { continuation: next });
      releases.push(...readReleases(data));
    }
    return releases;
  }

  async album(id) {
    return readAlbum(await this.request('/browse', { browseId: id }), id);
  }
}

const createCatalog = (contents) =>
  new Catalog((path, body) => ytm.request(contents, path, body));

module.exports = { Catalog, createCatalog, ARTIST_ID, ALBUM_ID, SONG_ID, IMAGE_HOSTS };
