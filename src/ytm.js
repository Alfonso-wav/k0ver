// Acciones en la página de YouTube Music, sin recargarla: así la música no se corta.
// Usan la propia web, que ya tiene la sesión; k0ver no lee ninguna credencial.
const ORIGIN = 'https://music.youtube.com';
const TIMEOUT = 45000;
const SETTLE = 5000; // como mucho, entre una reproducción y la siguiente

// Las funciones se ejecutan en la página y no pueden usar nada de fuera. Si el ordenador
// se suspende o la página se recarga, puede que no respondan nunca: hay un tiempo límite.
function run(contents, fn, ...args) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('YouTube Music no responde')), TIMEOUT);
  });
  const result = contents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`, true);
  return Promise.race([result, timeout]).finally(() => clearTimeout(timer));
}

// Al abrir k0ver, el landing aparece antes de que YouTube Music esté listo.
async function waitForApp() {
  for (let i = 0; i < 150; i++) {
    if (document.readyState === 'complete' &&
      document.querySelector('ytmusic-app')?.networkManager &&
      document.querySelector('ytmusic-app-layout')) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

// Poco después de cargar, YTM recupera la última canción, en pausa. Si mientras tanto se
// reproduce otra, mezcla las dos colas. Solo se espera al abrir: 2 segundos, porque puede
// no haber ninguna, o hasta 5 si es una sola canción y faltan las de la reproducción
// automática. Con una lista no las pide.
async function waitForRestored() {
  const [{ loadEventEnd }] = performance.getEntriesByType('navigation');
  for (;;) {
    const age = performance.now() - loadEventEnd;
    const queue = document.querySelector('ytmusic-player-queue')?.queue?.store?.store?.getState().queue;
    if (queue?.automixItems?.length || age > (queue?.items.length === 1 ? 5000 : 2000)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// Navega y comprueba que la dirección ha cambiado a la esperada. Con el reproductor
// minimizado (al abrir, con la última canción), la música cambia pero la dirección no:
// entonces se comprueba que la cola es otra y que el reproductor tiene lo que se ha pedido.
async function navigateInPage(endpoint, pathname, params) {
  const getItems = () =>
    document.querySelector('ytmusic-player-queue')?.queue?.store?.store?.getState().queue.items;
  const before = getItems();
  const isPlaying = () => {
    if (pathname !== '/watch' || getItems() === before) return false;
    const { video_id: video, list } = document.querySelector('#movie_player')?.getVideoData?.() ?? {};
    return params.v ? video === params.v : Boolean(list) && list === params.list;
  };
  document.querySelector('ytmusic-app').dispatchEvent(new CustomEvent('yt-navigate', {
    bubbles: true, composed: true, detail: { endpoint }
  }));
  for (let i = 0; i < 60; i++) {
    const url = new URL(location.href);
    if (url.pathname === pathname &&
      Object.entries(params).every(([key, value]) => url.searchParams.get(key) === value)) return true;
    if (isPlaying()) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

// Si YouTube cambia su web y no responde, se carga la dirección de la forma normal.
async function navigate(contents, endpoint, pathname, params = {}) {
  const ready = await run(contents, waitForApp).catch(() => false);
  if (ready && await run(contents, navigateInPage, endpoint, pathname, params).catch(() => false)) return;
  const url = new URL(pathname, ORIGIN);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await contents.loadURL(url.href);
}

const search = (contents, query) =>
  navigate(contents, { searchEndpoint: { query } }, '/search', { q: query });

// Elige entre tus recomendaciones y una lista de cualquier género o estado de ánimo.
async function pickRandomInPage() {
  const { networkManager } = document.querySelector('ytmusic-app');
  const browse = (browseId, params) =>
    networkManager.fetch('/browse', params ? { browseId, params } : { browseId });
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  const collect = (data, key, found = []) => {
    if (!data || typeof data !== 'object') return found;
    if (data[key]) found.push(data[key]);
    for (const value of Object.values(data)) collect(value, key, found);
    return found;
  };

  const sources = [
    async () => {
      const song = any(collect(await browse('FEmusic_home'), 'watchEndpoint').filter((e) => e.videoId));
      // RDAMVM: después siguen canciones parecidas.
      return song && { videoId: song.videoId, playlistId: `RDAMVM${song.videoId}` };
    },
    async () => {
      const genre = any(collect(await browse('FEmusic_moods_and_genres'), 'browseEndpoint')
        .filter((e) => e.browseId === 'FEmusic_moods_and_genres_category'));
      if (!genre) return null;
      const list = any(collect(await browse(genre.browseId, genre.params), 'watchPlaylistEndpoint')
        .filter((e) => e.playlistId));
      return list && { playlistId: list.playlistId };
    }
  ];
  if (Math.random() < 0.5) sources.reverse();
  for (const source of sources) {
    try {
      const pick = await source();
      if (pick) return pick;
    } catch {}
  }
  return null;
}

async function playRandom(contents) {
  if (!await run(contents, waitForApp)) throw new Error('YouTube Music no ha terminado de cargar');
  const pick = await run(contents, pickRandomInPage);
  if (!pick) throw new Error('No hay nada que reproducir');
  await run(contents, waitForRestored).catch(() => {});
  const { videoId, playlistId } = pick;
  if (videoId) {
    await navigate(contents, { watchEndpoint: { videoId, playlistId } }, '/watch',
      { v: videoId, list: playlistId });
  } else {
    // Este parámetro es el de «Aleatorio» en la web.
    await navigate(contents, { watchPlaylistEndpoint: { playlistId, params: 'wAEB8gECGAE%3D' } },
      '/watch', { list: playlistId });
  }
}

// Una petición de la web a YouTube Music. Se pasa como texto porque la respuesta puede
// llevar dentro cosas que no se pueden copiar.
async function request(contents, path, body) {
  if (!await run(contents, waitForApp)) throw new Error('YouTube Music no ha terminado de cargar');
  return JSON.parse(await run(contents, async (endpoint, data) => JSON.stringify(
    await document.querySelector('ytmusic-app').networkManager.fetch(endpoint, data)
  ), path, body));
}

// Espera a que la cola tenga solo la primera canción y añade las demás detrás.
// Devuelve 'ok', 'empty' si YTM ha dejado la cola vacía (ver playSongs) o 'failed'.
async function queueInPage(first, rest) {
  const { networkManager } = document.querySelector('ytmusic-app');
  let items = [];
  for (let i = 0; i < 4 && rest.length && !items.length; i++) { // a veces falla al cambiar de canción
    if (i) await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      const { queueDatas = [] } = await networkManager.fetch('/music/get_queue', { videoIds: rest });
      items = queueDatas.map((data) => data.content).filter(Boolean);
    } catch {}
  }
  if (rest.length && !items.length) return 'failed';
  let empty = 0;
  for (let i = 0; i < 100; i++) {
    const store = document.querySelector('ytmusic-player-queue')?.queue?.store?.store;
    const queue = store?.getState().queue;
    // Con el reproductor minimizado, la dirección no cambia (ver navigateInPage).
    const current = new URL(location.href).searchParams.get('v') === first ||
      document.querySelector('#movie_player')?.getVideoData?.().video_id === first;
    if (current && queue?.items.length === 1) {
      if (!items.length) return 'ok';
      store.dispatch({
        type: 'ADD_ITEMS',
        payload: {
          nextQueueItemIndex: queue.nextQueueItemIndex,
          index: 1,
          items,
          shuffleEnabled: false,
          shouldAssignIds: true
        }
      });
      return 'ok';
    }
    // Con las siguientes pero sin la actual. Puede ser solo un momento.
    empty = current && queue?.items.length === 0 && queue.automixItems?.length ? empty + 1 : 0;
    if (empty === 15) return 'empty';
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return 'failed';
}

// Espera a que YTM tenga las canciones de la reproducción automática. Las pide siempre,
// también si está desactivada.
async function settleInPage(limit) {
  for (let time = 0; time < limit; time += 100) {
    const queue = document.querySelector('ytmusic-player-queue')?.queue?.store?.store?.getState().queue;
    if (queue?.automixItems?.length) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// Reproduce estas canciones en orden, sin crear ninguna lista en la cuenta.
// Después de empezar, YTM pide las de la reproducción automática. Si antes de tenerlas se
// reproduce otra cosa, las confunde: deja la cola vacía y quita la barra de reproducción.
// Por eso se espera a que las tenga y, si aun así la deja vacía, se repite.
let settled = Promise.resolve();
async function playSongs(contents, [first, ...rest]) {
  await settled;
  if (await run(contents, waitForApp).catch(() => false)) {
    await run(contents, waitForRestored).catch(() => {});
  }
  let result;
  for (let i = 0; i < 2 && (!i || result === 'empty'); i++) {
    await navigate(contents, { watchEndpoint: { videoId: first } }, '/watch', { v: first });
    result = await run(contents, waitForApp) ? await run(contents, queueInPage, first, rest) : 'failed';
  }
  // Si la página se recarga, puede que no responda: aquí también hay un límite.
  settled = Promise.race([
    run(contents, settleInPage, SETTLE).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, SETTLE))
  ]);
  if (result !== 'ok' && rest.length) throw new Error('No se han podido añadir las canciones a la cola');
}

// Los ids de la canción actual, o null si aún no hay. Son varios: la misma canción puede
// tener una versión de audio y otra de vídeo, y YTM cambia de una a otra.
async function currentIds(contents) {
  return run(contents, () => {
    const queue = document.querySelector('ytmusic-player-queue')?.queue?.store?.store?.getState().queue;
    const item = queue?.items[queue.selectedItemIndex];
    const ids = [document.querySelector('#movie_player')?.getVideoData?.().video_id];
    const wrapper = item?.playlistPanelVideoWrapperRenderer;
    for (const version of [item, wrapper?.primaryRenderer,
      ...(wrapper?.counterpart ?? []).map((other) => other.counterpartRenderer)]) {
      ids.push(version?.playlistPanelVideoRenderer?.videoId);
    }
    const found = ids.filter(Boolean);
    return found.length ? found : null;
  });
}

// Con el reproductor de la propia web, para que sus botones sigan al día.
function togglePlayInPage() {
  const player = document.querySelector('#movie_player');
  const video = document.querySelector('video.html5-main-video') ?? document.querySelector('video');
  if (!video) return;
  if (video.paused) {
    if (player?.playVideo) player.playVideo();
    else video.play().catch(() => {});
  } else if (player?.pauseVideo) player.pauseVideo();
  else video.pause();
}

async function togglePlay(contents) {
  if (contents.isDestroyed() || !contents.getURL().startsWith(ORIGIN)) return;
  await run(contents, togglePlayInPage).catch((err) => console.error('Pausa:', err.message));
}

module.exports = { search, playRandom, playSongs, currentIds, togglePlay, request };
