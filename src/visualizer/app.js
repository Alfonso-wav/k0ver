import GUI from '../../node_modules/lil-gui/dist/lil-gui.esm.min.js';
import { onSpace } from '../space.js';
import { AudioEngine, BANDS, TRIGGERS } from './audio.js';
import {
  SCENES, COMMON, PaperRenderer, isRange, modulationTargets, sceneDefaults
} from './scenes.js';
import { Evolution } from './evolution.js';
import { Subtitles, SUBTITLE_DEFAULTS, LANGUAGES } from './subtitles.js';
import { Spectrogram } from './spectrogram.js';
import { PALETTES, PALETTE_IDS, getPalette, paint, rampOf } from './palettes.js';
import { MilkdropRenderer, MILKDROP_DEFAULTS, MILKDROP_EVOLVE } from './milkdrop.js';

const STORE_KEY = 'k0ver-visualizer-v1';
const OLD_STORE_KEY = 'melo-visualizer-v1'; // de cuando la app se llamaba Melo
const MILKDROP = 'milkdrop';
const $ = (id) => document.getElementById(id);

/* ---------- Ajustes guardados ---------- */

const defaults = () => ({
  scene: 'neuro',
  speed: 1,    // de todos los efectos, además de la de cada uno
  palette: '', // vacía: los colores de cada efecto
  audio: {
    sync: false, sensitivity: 1, smoothing: 0.35, autoGain: true,
    triggers: Object.fromEntries(Object.keys(TRIGGERS).map((key) => [key, true]))
  },
  subtitles: { ...SUBTITLE_DEFAULTS },
  evolution: { enabled: true, amount: 0.5, speed: 1, color: 0.5 },
  image: { hue: 0, saturation: 1, brightness: 1, contrast: 1 },
  performance: { quality: 1, fps: 60 },
  milkdrop: { ...MILKDROP_DEFAULTS },
  scenes: Object.fromEntries(
    Object.entries(SCENES).map(([id, scene]) => [id, sceneDefaults(scene)])
  ),
  closedFolders: {}
});

// Copia sobre los valores por defecto solo lo que existe y es del mismo tipo,
// para que unos ajustes antiguos o dañados no rompan el visualizador.
function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return;
  for (const key of Object.keys(base)) {
    if (!Object.hasOwn(saved, key) || typeof saved[key] !== typeof base[key]) continue;
    if (typeof base[key] === 'object') merge(base[key], saved[key]);
    else base[key] = saved[key];
  }
}

function loadState() {
  const loaded = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? localStorage.getItem(OLD_STORE_KEY));
    merge(loaded, saved);
    loaded.closedFolders = { ...saved?.closedFolders };
  } catch {}
  if (!getPalette(loaded.palette)) loaded.palette = '';
  if (loaded.scene !== MILKDROP && !SCENES[loaded.scene]) loaded.scene = 'neuro';
  return loaded;
}

const state = loadState();

// No se guarda: el visualizador se abre siempre con los ajustes ocultos y sin la
// ventana de Sync y espectrograma.
const ui = { panel: false, panelOpen: true, analysis: false };
let saveTimer;

function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {}
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}
window.addEventListener('pagehide', saveNow);

/* ---------- Audio ---------- */

const audio = new AudioEngine();
const paper = new PaperRenderer($('paper'));
const milkdrop = new MilkdropRenderer($('milkdrop'), audio, state.milkdrop);

let retry = null;
function showStatus(text, onRetry = null) {
  $('status-text').textContent = text;
  $('status').hidden = !text;
  retry = onRetry;
}
$('btn-retry').onclick = () => retry?.();

// La llama el proceso principal al cargar y al recargarse YTM.
window.k0verStartCapture = async () => {
  try {
    await audio.start();
    showStatus('');
  } catch (err) {
    console.error('Captura de audio:', err);
    showStatus('No se pudo acceder al audio.', window.k0verStartCapture);
  }
};
audio.onEnded = () =>
  showStatus('Se ha interrumpido la captura de audio.', window.k0verStartCapture);

const spectrogram = new Spectrogram(audio);

async function applyAnalysis() {
  try {
    await audio.setAnalyzing(
      state.audio.sync || ui.analysis || state.evolution.enabled
    );
  } catch (err) {
    console.error('Análisis de audio:', err);
    showStatus('No se pudo iniciar el análisis de la música.', () => {
      showStatus('');
      applyAnalysis();
    });
  }
}

/* ---------- Efectos ---------- */

const evolution = new Evolution();
const isMilkdrop = () => state.scene === MILKDROP;
let gui = null;
let presetController = null;
let presetClock = 0;

// Calidad 1 = resolución de la pantalla, con un tope equivalente a 1440p.
function renderSize() {
  const ratio = devicePixelRatio * state.performance.quality;
  const width = Math.max(1, innerWidth * ratio);
  const height = Math.max(1, innerHeight * ratio);
  const limit = Math.min(1, Math.sqrt((2560 * 1440) / (width * height)));
  return [Math.max(1, Math.round(width * limit)), Math.max(1, Math.round(height * limit))];
}

function applySize() {
  const [width, height] = renderSize();
  if (isMilkdrop()) milkdrop.resize(width, height);
  else paper.setMaxPixels(width * height);
}
window.addEventListener('resize', applySize);

let stageFilter = '';

// El color de la evolución se suma al elegido, sin cambiar los ajustes.
function applyImage() {
  const { brightness, contrast } = state.image;
  // Con una paleta, la evolución no cambia el tono: dejaría de ser esa paleta.
  const hue = state.image.hue + (state.palette ? 0 : Math.round(evolution.color.hue));
  const saturation = Number((state.image.saturation * evolution.color.saturation).toFixed(2));
  const neutral = hue === 0 && saturation === 1 && brightness === 1 && contrast === 1;
  const filter = neutral
    ? ''
    : `hue-rotate(${hue}deg) saturate(${saturation}) brightness(${brightness}) contrast(${contrast})`;
  if (filter === stageFilter) return; // se llama en cada frame
  stageFilter = filter;
  $('stage').style.filter = filter;
}

/* ---------- Paletas ---------- */

const painted = {}; // id del efecto -> sus ajustes con los colores de la paleta

// Los ajustes con los que se dibuja un efecto. Los guardados no se tocan. Lo demás se
// lee siempre de ellos, así que sus cambios se ven al momento.
function settingsFor(id) {
  const settings = state.scenes[id];
  const palette = getPalette(state.palette);
  if (!palette) return settings;
  if (painted[id]?.palette !== palette || painted[id].settings !== settings) {
    painted[id] = { palette, settings, view: Object.assign(Object.create(settings), paint(SCENES[id], settings, palette)) };
  }
  return painted[id].view;
}

function gradient({ back, colors }) {
  const list = [...colors, back];
  const size = 100 / list.length;
  return `linear-gradient(105deg, ${list.map((color, i) =>
    `${color} ${i * size}% ${(i + 1) * size}%`).join(', ')})`;
}

function applyPalette() {
  const palette = getPalette(state.palette);
  if (palette) {
    const parts = document.querySelectorAll('#palette-filter feComponentTransfer > *');
    rampOf(palette).forEach((values, i) => parts[i].setAttribute('tableValues', values));
  }
  $('milkdrop').style.filter = palette ? 'url(#palette-filter)' : '';
  $('btn-palettes').querySelector('span').textContent = palette?.name ?? 'Paletas';
  const swatch = $('btn-palettes').querySelector('i');
  if (palette) swatch.style.background = gradient(palette);
  else swatch.removeAttribute('style');
  for (const button of $('palettes').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.palette === state.palette));
  }
  applyImage();
}

function setPalette(id) {
  state.palette = id;
  applyPalette();
  buildPanel(); // los colores del panel son los que se ven
  save();
}

function nextPalette() {
  const ids = ['', ...PALETTE_IDS];
  setPalette(ids[(ids.indexOf(state.palette) + 1) % ids.length]);
}

// Si se cambia un color con una paleta puesta, sus colores pasan a ser los del efecto.
function keepPalette() {
  if (!state.palette) return;
  const { fixed, colors } = settingsFor(state.scene);
  Object.assign(state.scenes[state.scene].fixed, fixed);
  Object.assign(state.scenes[state.scene].colors, colors);
  delete painted[state.scene]; // el panel ha cambiado esa copia
  state.palette = '';
  applyPalette();
}

function buildPalettes() {
  const create = (id, name, background) => {
    const button = document.createElement('button');
    const swatch = document.createElement('i');
    button.dataset.palette = id;
    swatch.style.background = background;
    button.append(swatch, name);
    button.onclick = () => setPalette(id);
    return button;
  };
  const addGroup = (title, buttons) => {
    const group = document.createElement('div');
    group.append(...buttons);
    if (title) {
      const heading = document.createElement('h2');
      heading.textContent = title;
      $('palettes').append(heading);
    }
    $('palettes').append(group);
  };
  addGroup('', [create('', 'Original', 'repeating-linear-gradient(135deg, #34245a 0 6px, #191228 6px 12px)')]);
  for (const [title, group] of Object.entries(PALETTES)) {
    addGroup(title, Object.keys(group).map((id) => {
      const palette = getPalette(id);
      return create(id, palette.name, gradient(palette));
    }));
  }
}

function showPalettes(visible) {
  $('palettes').hidden = !visible;
  $('btn-palettes').setAttribute('aria-expanded', String(visible));
}

/* ---------- Velocidad y sensibilidad ---------- */

// MilkDrop tiene su propia sensibilidad: su "Reacción al audio".
const SLIDERS = {
  speed: () => [state, 'speed'],
  sensitivity: () => (isMilkdrop() ? [state.milkdrop, 'reaction'] : [state.audio, 'sensitivity'])
};

// Se llama también cuando cambian desde el panel.
function updateSliders() {
  for (const [id, target] of Object.entries(SLIDERS)) {
    const [object, key] = target();
    const input = $(id);
    input.value = object[key];
    input.style.setProperty('--fill', object[key] / input.max);
    input.nextElementSibling.textContent =
      `×${object[key].toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

for (const [id, target] of Object.entries(SLIDERS)) {
  const set = (value) => {
    const [object, key] = target();
    object[key] = value;
    updateSliders();
    save();
  };
  $(id).oninput = () => set(Number($(id).value));
  $(id).ondblclick = () => set(1);
}

/* ---------- MilkDrop ---------- */

function setPreset(name, blend = state.milkdrop.blend) {
  presetClock = 0;
  try {
    milkdrop.setPreset(name, blend);
  } catch (err) {
    console.error('Preset no válido:', name, err);
  }
  save();
}

// Cambia de preset desde fuera del selector y lo refleja en el panel.
function randomPreset() {
  setPreset(milkdrop.randomName());
  // El panel puede estar filtrado por la búsqueda: se vuelve a mostrar la lista completa.
  if (presetController) presetController = presetController.options(milkdrop.names);
}

async function showScene() {
  const id = state.scene;
  $('milkdrop').hidden = id !== MILKDROP;
  $('paper').hidden = id === MILKDROP;
  try {
    if (id === MILKDROP) {
      paper.hide();
      applySize();
      await milkdrop.load();
      if (state.scene !== id) return;
      applySize();
      setPreset(state.milkdrop.preset, 0);
    } else {
      const [width, height] = renderSize();
      await paper.show(id, settingsFor(id), width * height);
      if (state.scene !== id) return;
    }
  } catch (err) {
    console.error('Efecto:', err);
    if (state.scene !== id) return;
    showStatus('No se pudo iniciar este efecto.', () => {
      showStatus('');
      showScene();
    });
  }
  buildPanel();
}

/* ---------- Evolución ---------- */

function updateEvolution(dt) {
  const milk = isMilkdrop();
  const id = milk ? MILKDROP : paper.sceneId;
  if (!id) return;
  evolution.use(id, milk
    ? Object.keys(MILKDROP_EVOLVE)
    : Object.values(modulationTargets(SCENES[id])));
  evolution.update(dt * state.speed, audio.music, state.evolution);
  milkdrop.offsets = milk ? evolution.offsets : {};
  applyImage();
}

/* ---------- Aleatorio ---------- */

const between = (min, max) => min + Math.random() * (max - min);

function hslToHex(h, s, l) {
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function randomize() {
  if (isMilkdrop()) {
    if (milkdrop.viz) randomPreset();
    return;
  }
  const scene = SCENES[state.scene];
  const settings = state.scenes[state.scene];
  for (const [key, spec] of Object.entries(scene.params)) {
    if (isRange(spec)) {
      // Se evitan los extremos, que suelen dejar la pantalla vacía.
      const [, , min, max, step] = spec;
      const margin = (max - min) * 0.1;
      const value = between(min + margin, max - margin);
      settings.params[key] = step === 1 ? Math.round(value) : value;
    } else if (spec.options) {
      const options = Object.values(spec.options);
      settings.params[key] = options[Math.floor(Math.random() * options.length)];
    }
  }
  if (state.palette) { // con una paleta solo cambian las formas
    buildPanel();
    save();
    return;
  }
  const hue = Math.random() * 360;
  const spread = between(25, 75);
  Object.keys(settings.colors).forEach((key, i) => {
    settings.colors[key] = hslToHex((hue + i * spread) % 360, between(0.7, 1), between(0.4, 0.65));
  });
  Object.keys(settings.fixed).forEach((key, i) => {
    if (key === 'u_colorBack' || key === 'u_colorGap') return; // el fondo se conserva
    settings.fixed[key] = hslToHex((hue + i * spread) % 360, 0.9, 0.6);
  });
  buildPanel();
  save();
}

/* ---------- Panel ---------- */

function addSpec(folder, target, key, spec) {
  if (isRange(spec)) {
    const [label, , min, max, step = (max - min) / 200] = spec;
    folder.add(target, key, min, max, step).name(label);
  } else if (spec.options) {
    folder.add(target, key, spec.options).name(spec.label);
  } else {
    folder.add(target, key).name(spec.label);
  }
}

function addFolder(title) {
  const folder = gui.addFolder(title);
  if (state.closedFolders[title]) folder.close();
  folder.onOpenClose((changed) => {
    state.closedFolders[title] = changed._closed;
    save();
  });
  return folder;
}

function buildMilkdropPanel() {
  const settings = state.milkdrop;
  const presets = addFolder('Presets de MilkDrop');
  const search = presets.add({ text: '' }, 'text').name('Buscar');
  presetController = presets.add(settings, 'preset', milkdrop.names)
    .name('Preset')
    .onChange((name) => setPreset(name));
  search.onChange((text) => {
    const query = text.trim().toLowerCase();
    const found = milkdrop.names.filter((name) => name.toLowerCase().includes(query));
    // El preset activo sigue en la lista aunque no coincida con la búsqueda.
    if (!found.includes(settings.preset)) found.unshift(settings.preset);
    presetController = presetController.options(found);
  });
  presets.add({ randomize }, 'randomize').name('Otro preset al azar (N)');
  presets.add(settings, 'auto').name('Cambio automático');
  presets.add(settings, 'seconds', 5, 180, 1).name('Cada (segundos)');
  presets.add(settings, 'blend', 0, 10, 0.1).name('Transición (s)');

  const motion = addFolder('Movimiento');
  motion.add(settings, 'reaction', 0, 3, 0.05).name('Reacción al audio').listen();
  motion.add(settings, 'zoom', 0.9, 1.1, 0.002).name('Zoom');
  motion.add(settings, 'rotation', -0.1, 0.1, 0.002).name('Giro');
  motion.add(settings, 'warp', 0, 4, 0.05).name('Deformación');
  motion.add(settings, 'wave', 0, 3, 0.05).name('Opacidad de la onda');
}

function buildShaderPanel() {
  const scene = SCENES[state.scene];
  const settings = state.scenes[state.scene];

  const shape = addFolder('Forma y movimiento');
  for (const [key, spec] of Object.entries(scene.params)) {
    addSpec(shape, settings.params, key, spec);
  }
  for (const [key, spec] of Object.entries(COMMON)) addSpec(shape, settings, key, spec);
  shape.add(settings, 'speed', 0, 3, 0.05).name('Velocidad');

  const colors = addFolder('Colores');
  const shown = settingsFor(state.scene); // los de la paleta, si hay una
  const addColor = (group, key, label) =>
    colors.addColor(shown[group], key).name(label).onChange((color) => {
      keepPalette();
      settings[group][key] = color; // shown puede ser la copia con la paleta
    });
  for (const [key, [label]] of Object.entries(scene.fixed ?? {})) addColor('fixed', key, label);
  if (scene.colors) {
    colors.add(settings, 'colorsCount', 1, 5, 1).name('Número de colores');
    Object.keys(settings.colors).forEach((key, i) => {
      addColor('colors', key, `Color ${i + 1}`);
    });
  }

  // Cada conexión: "este sonido mueve este parámetro, esta cantidad".
  const reaction = addFolder('Reacción a la música');
  reaction.add(settings, 'audioSpeed', 0, 5, 0.05).name('Acelerar con volumen');
  const targets = modulationTargets(scene);
  Object.values(settings.routes).forEach((route, i) => {
    reaction.add(route, 'band', BANDS).name(`${i + 1} · Sonido`);
    reaction.add(route, 'target', targets).name(`${i + 1} · Mueve`);
    reaction.add(route, 'amount', -1, 1, 0.01).name(`${i + 1} · Cantidad`);
  });
}

function buildPanel() {
  const scroll = $('panel').scrollTop;
  gui?.destroy();
  presetController = null;
  gui = new GUI({ container: $('panel'), title: 'Visualizador' });
  gui.open(ui.panelOpen); // el panel se vuelve a crear al cambiar de efecto
  gui.onOpenClose((changed) => {
    if (changed === gui) ui.panelOpen = !changed._closed;
  });

  const choices = { 'MilkDrop (cientos de presets)': MILKDROP };
  for (const [id, scene] of Object.entries(SCENES)) choices[scene.name] = id;
  gui.add(state, 'scene', choices).name('Efecto').onChange(showScene);
  gui.add(state, 'speed', 0, 3, 0.05).name('Velocidad general').listen();

  if (!isMilkdrop()) buildShaderPanel();
  else if (milkdrop.viz) buildMilkdropPanel();

  const evolve = addFolder('Evolución');
  evolve.add(state.evolution, 'enabled').name('Activar').onChange(applyAnalysis);
  evolve.add(state.evolution, 'amount', 0, 1, 0.01).name('Intensidad');
  evolve.add(state.evolution, 'speed', 0.1, 3, 0.05).name('Velocidad');
  evolve.add(state.evolution, 'color', 0, 1, 0.01).name('Color según la armonía');

  const text = addFolder('Subtítulos');
  text.add(state.subtitles, 'enabled').name('Activar (L)').listen().onChange(setSubtitles);
  text.add(subtitles, 'status').name('Estado').listen().disable();
  text.add(state.subtitles, 'size', 0.5, 2.5, 0.05).name('Tamaño');
  text.add(state.subtitles, 'position', { Abajo: 'bottom', Centro: 'center', Arriba: 'top' })
    .name('Posición');
  text.add(state.subtitles, 'next').name('Mostrar la siguiente frase');
  text.add(state.subtitles, 'delay', -5, 5, 0.1).name('Retraso (segundos)');
  text.add(state.subtitles, 'translate').name('Traducción (T)').listen().onChange(applyTranslation);
  text.add(state.subtitles, 'language', LANGUAGES).name('Traducir a').onChange(applyTranslation);
  text.add(state.subtitles, 'swap').name('Intercambiar con el original');
  text.add(subtitles, 'translationStatus').name('Estado de la traducción').listen().disable();

  const sound = addFolder('Audio');
  sound.add(state.audio, 'autoGain').name('Ganancia automática');
  if (!isMilkdrop()) { // MilkDrop se ajusta con su "Reacción al audio"
    sound.add(state.audio, 'sensitivity', 0, 3, 0.05).name('Sensibilidad').listen();
    sound.add(state.audio, 'smoothing', 0, 1, 0.01).name('Suavizado');
  }

  const image = addFolder('Imagen');
  image.add(state.image, 'hue', 0, 360, 1).name('Tono').onChange(applyImage);
  image.add(state.image, 'saturation', 0, 3, 0.05).name('Saturación').onChange(applyImage);
  image.add(state.image, 'brightness', 0.2, 2, 0.05).name('Brillo').onChange(applyImage);
  image.add(state.image, 'contrast', 0.5, 2, 0.05).name('Contraste').onChange(applyImage);

  const performanceFolder = addFolder('Rendimiento');
  performanceFolder.add(state.performance, 'quality', { Baja: 0.5, Media: 0.75, Alta: 1 })
    .name('Resolución').onChange(applySize);
  performanceFolder.add(state.performance, 'fps', { 30: 30, 60: 60, 'Sin límite': 0 })
    .name('FPS máximos');

  gui.add({ reset }, 'reset').name('Restablecer efecto, paleta, evolución, audio e imagen');
  gui.onChange(() => {
    updateSliders();
    save();
  });
  updateSliders();
  $('panel').scrollTop = scroll;
}

// Los ajustes de los demás efectos no se tocan.
function reset() {
  const fresh = defaults();
  if (isMilkdrop()) {
    const { preset } = state.milkdrop;
    Object.assign(state.milkdrop, fresh.milkdrop, { preset });
  } else {
    state.scenes[state.scene] = fresh.scenes[state.scene];
  }
  state.speed = fresh.speed;
  state.palette = fresh.palette;
  applyPalette();
  Object.assign(state.image, fresh.image);
  Object.assign(state.audio, fresh.audio);
  Object.assign(state.evolution, fresh.evolution);
  applyImage();
  applyAnalysis();
  buildAnalysisControls();
  buildPanel();
  save();
}

/* ---------- Ventana de Sync y espectrograma ---------- */

// Es una ventana de Windows, pero comparte esta página: lee el mismo análisis y
// cambia los mismos ajustes. main.js solo permite abrir esta, por su nombre, y
// guarda su posición y tamaño.
const ANALYSIS_WINDOW = 'k0ver-analysis';
let analysisWindow = null;
window.k0ver.onAdvancing((on) => { spectrogram.advancing = on; });

function buildAnalysisControls() {
  if (!analysisWindow || analysisWindow.closed) return;
  const doc = analysisWindow.document;
  const controls = doc.getElementById('analysis-controls');
  const addToggle = (target, key, label, className = '') => {
    const row = doc.createElement('label');
    const input = doc.createElement('input');
    input.type = 'checkbox';
    input.checked = target[key];
    input.onchange = () => {
      target[key] = input.checked;
      applyAnalysis();
      save();
    };
    row.className = className;
    row.append(input, label);
    controls.append(row);
  };
  controls.replaceChildren();
  addToggle(state.audio, 'sync', 'Sync', 'main');
  for (const [key, label] of Object.entries(TRIGGERS)) addToggle(state.audio.triggers, key, label);
}

function openAnalysis() {
  if (analysisWindow && !analysisWindow.closed) return true;
  const opened = window.open('about:blank', ANALYSIS_WINDOW);
  if (!opened) return false;
  analysisWindow = opened;
  const doc = opened.document;
  doc.documentElement.lang = 'es';
  doc.title = 'Sync y espectrograma · k0ver';
  const style = doc.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('style.css', location.href).href;
  doc.head.append(style);
  doc.body.className = 'analysis-window';
  doc.body.append(doc.importNode($('analysis').content, true));
  buildAnalysisControls();
  spectrogram.attach(doc.getElementById('spectrogram'));
  onSpace(opened, () => window.k0ver.togglePlay());
  opened.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (e.key.toLowerCase() === 'd') setAnalysis(false);
  });

  // Se dibuja al ritmo de esta ventana: sigue aunque el visualizador esté tapado.
  const draw = () => {
    if (analysisWindow !== opened || opened.closed) return;
    spectrogram.draw(audio.values, state.audio.sync && audio.tapActive);
    opened.requestAnimationFrame(draw);
  };
  draw();
  return true;
}

function setAnalysis(visible) {
  if (visible && !openAnalysis()) {
    showStatus('No se pudo abrir la ventana de Sync y espectrograma.', () => {
      showStatus('');
      setAnalysis(true);
    });
    visible = false;
  }
  if (!visible) {
    const old = analysisWindow;
    analysisWindow = null;
    spectrogram.attach(null);
    old?.close();
  }
  ui.analysis = visible;
  $('btn-analysis').setAttribute('aria-pressed', String(visible));
  applyAnalysis();
}

// Si está minimizada, se muestra en vez de cerrarla.
async function toggleAnalysis() {
  if (ui.analysis && await window.k0ver.restoreAnalysis()) return;
  setAnalysis(!ui.analysis);
}

// La llama el proceso principal cuando la ventana se cierra con su botón.
// "closed" puede tardar un poco en actualizarse, así que se vuelve a comprobar.
// Si mientras tanto se ha abierto otra ventana, no se toca.
window.k0verAnalysisClosed = () => {
  const old = analysisWindow;
  let checks = 40;
  const check = () => {
    if (!old || analysisWindow !== old) return;
    if (old.closed) setAnalysis(false);
    else if (--checks) setTimeout(check, 50);
  };
  check();
};

/* ---------- Subtítulos ---------- */

const subtitles = new Subtitles($('subtitles'), state.subtitles);
window.k0ver.onLyrics((lyrics) => subtitles.setLyrics(lyrics));
window.k0ver.onTranslation((translation) => subtitles.setTranslation(translation));
window.k0ver.onPlayback((playback) => subtitles.setPlayback(playback));

function applyTranslation() {
  const { translate, language } = state.subtitles;
  window.k0ver.setTranslation(translate ? language : '');
  updateTextButtons();
}

// La traducción solo se ve con los subtítulos: al activarla, se activan los dos.
const isTranslating = () => state.subtitles.enabled && state.subtitles.translate;

function setTranslation(on) {
  state.subtitles.translate = on;
  applyTranslation();
  if (on && !state.subtitles.enabled) setSubtitles(true);
  save();
}

function updateTextButtons() {
  $('btn-subtitles').setAttribute('aria-pressed', String(state.subtitles.enabled));
  $('btn-translate').setAttribute('aria-pressed', String(isTranslating()));
}

function setSubtitles(on) {
  state.subtitles.enabled = on;
  updateTextButtons();
  window.k0ver.setSubtitles(on);
  save();
}

/* ---------- Botones, teclado y ocultado automático ---------- */

function setPanel(visible) {
  ui.panel = visible;
  $('panel').hidden = !visible;
}

// Se muestran siempre desplegados, aunque se hubieran plegado con su título.
function togglePanel() {
  if (!ui.panel) gui.open();
  setPanel(!ui.panel);
}

// La llama el proceso principal. No cambia los ajustes: al salir, todo vuelve
// a estar como antes.
let fullScreen = false;
window.k0verSetFullScreen = (on) => {
  fullScreen = on;
  document.body.classList.toggle('fullscreen', on);
  if (on) document.activeElement?.blur(); // los atajos no funcionan dentro de un campo
  wake();
};

$('btn-close').onclick = () => window.k0ver.close();
$('btn-full').onclick = () => window.k0ver.toggleFullScreen();
$('btn-panel').onclick = togglePanel;
$('btn-analysis').onclick = toggleAnalysis;
$('btn-subtitles').onclick = () => setSubtitles(!state.subtitles.enabled);
$('btn-translate').onclick = () => setTranslation(!isTranslating());
$('btn-random').onclick = randomize;
$('btn-palettes').onclick = () => showPalettes($('palettes').hidden);

onSpace(window, () => window.k0ver.togglePlay());
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
  // Está escribiendo o eligiendo en el panel. Las casillas no usan letras.
  if (e.target.closest?.('input:not([type="checkbox"], [type="range"]), select')) return;
  const key = e.key.toLowerCase();
  if (key === 'escape' && !fullScreen && !$('palettes').hidden) showPalettes(false);
  else if (key === 'escape') window.k0ver.escape();
  else if (key === 'f') window.k0ver.toggleFullScreen();
  else if (key === 'h' && !fullScreen) togglePanel();
  else if (key === 'n') randomize();
  else if (key === 'c') nextPalette();
  else if (key === 'l') setSubtitles(!state.subtitles.enabled);
  else if (key === 't') setTranslation(!isTranslating());
  else if (key === 'd') toggleAnalysis();
});

let idleTimer;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!$('panel').matches(':hover')) document.body.classList.add('idle');
  }, 3000);
}
for (const type of ['pointermove', 'pointerdown', 'keydown']) window.addEventListener(type, wake);

/* ---------- Bucle ---------- */

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = now - last;
  const { fps } = state.performance;
  // 2 ms de margen: sin él, un monitor de 60 Hz podría quedarse en 30 FPS.
  if (fps && elapsed < 1000 / fps - 2) return;
  last = now;
  const dt = Math.min(Math.max(elapsed, 0) / 1000, 0.1); // sin saltos tras una pausa

  const levels = audio.update(dt, now, state.audio);
  updateEvolution(dt);
  subtitles.update();
  if (!isMilkdrop()) {
    if (paper.sceneId) paper.render(dt * state.speed, settingsFor(paper.sceneId), levels, evolution.offsets);
    return;
  }
  if (!milkdrop.viz) return;
  presetClock += dt;
  // Con la evolución, el cambio automático sigue también las secciones de la canción.
  const newSection = state.evolution.enabled && audio.music?.section;
  if (state.milkdrop.auto && (newSection || presetClock >= state.milkdrop.seconds)) randomPreset();
  milkdrop.render(dt, state.speed);
}

buildPalettes();
applyPalette();
applyAnalysis();
applyTranslation();
setSubtitles(state.subtitles.enabled);
buildPanel();
showScene();
wake();
requestAnimationFrame(frame);
