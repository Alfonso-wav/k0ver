import { onSpace } from '../space.js';

const COLUMNS = 6; // hojas de 6 x 5 fotogramas (tools/icons/render.js)
const ROWS = 5;
const FRAMES = COLUMNS * ROWS;
const LOOP = 1100; // ms
const LEAVE = 260; // ms; igual que en style.css

const WAITING = {
  random: 'Buscando algo para ti…',
  search: 'Buscando…'
};
const FAILED = {
  random: 'No se ha podido lanzar nada. Comprueba tu conexión y vuelve a probar.',
  search: 'No se ha podido buscar. Comprueba tu conexión y vuelve a probar.'
};

const api = window.k0verHome;
const $ = (id) => document.getElementById(id);
const main = document.querySelector('main');
const form = $('search');
const query = $('query');
const searchTile = document.querySelector('[data-action="search"]');
const still = matchMedia('(prefers-reduced-motion: reduce)');
let busy = false;

function showFrame(icon, frame) {
  const x = (frame % COLUMNS) / (COLUMNS - 1);
  const y = Math.floor(frame / COLUMNS) / (ROWS - 1);
  icon.style.backgroundPosition = `${x * 100}% ${y * 100}%`;
}

// Hace la animación completa al pasar por encima y la repite mientras carga.
// Nunca se corta a medias, así que no da saltos.
const animated = new WeakSet();
function animate(tile) {
  if (still.matches || animated.has(tile)) return;
  animated.add(tile);
  const icon = tile.querySelector('.icon');
  let start = performance.now();
  const step = (time) => {
    const t = Math.max(0, time - start) / LOOP;
    if (t >= 1 && !tile.classList.contains('busy')) {
      showFrame(icon, 0);
      animated.delete(tile);
      return;
    }
    if (t >= 1) start = time;
    const p = t % 1;
    const eased = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2;
    showFrame(icon, Math.floor(eased * FRAMES) % FRAMES);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function leave() {
  busy = true;
  main.classList.add('leaving');
  setTimeout(() => api.close(), still.matches ? 0 : LEAVE);
}

function showSearch(open) {
  form.inert = !open;
  searchTile.setAttribute('aria-expanded', open);
  $('status').textContent = '';
}

function openSearch() {
  showSearch(true);
  query.focus();
  query.select();
}

function closeSearch() {
  showSearch(false);
  searchTile.focus();
}

async function go(tile, text) {
  if (busy) return;
  const { action } = tile.dataset;
  busy = true;
  if (tile !== searchTile) showSearch(false);
  main.classList.add('busy');
  tile.classList.add('busy');
  animate(tile);
  $('status').textContent = WAITING[action];
  if (await api.go(action, text).catch(() => false)) {
    leave();
    return;
  }
  busy = false;
  main.classList.remove('busy');
  tile.classList.remove('busy');
  $('status').textContent = FAILED[action];
}

for (const tile of document.querySelectorAll('.tile')) {
  for (const type of ['pointerenter', 'focus']) tile.addEventListener(type, () => animate(tile));
  tile.addEventListener('click', () => {
    if (busy) return;
    if (tile.dataset.action === 'artists') api.showPage('artists');
    else if (tile !== searchTile) go(tile);
    else if (form.inert) openSearch();
    else closeSearch();
  });
}

$('k0ver-visualizer-button').addEventListener('click', () => api.toggleVisualizer());
api.onPlaying((on) => document.documentElement.classList.toggle('k0ver-playing', on));

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = query.value.trim();
  if (text) go(searchTile, text);
  else query.focus();
});

onSpace(window, () => api.togglePlay());

window.addEventListener('keydown', (e) => {
  if (busy) return;
  if (e.key === 'Escape') {
    if (form.inert) leave();
    else closeSearch();
    return;
  }
  // Al empezar a escribir se abre el buscador, que recibe ya la primera letra.
  const letter = e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.altKey && !e.metaKey;
  if (letter && form.inert) openSearch();
});
