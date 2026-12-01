// Panel de diagnóstico (tecla D): muestra lo que detecta el análisis de Sync y
// los valores que usan los shaders. Sirve para saber si falla la detección o el efecto.
import { BAND_COUNT, MIN_HZ, MAX_HZ, ONSETS } from './analysis.js';

const WIDTH = 600;
const HEIGHT = 398;
const LEFT = 62;         // etiquetas
const PLOT = 440;        // una columna por paso: unos 4,7 s a 48 kHz
const SPEC_TOP = 26;
const SPEC_HEIGHT = BAND_COUNT * 3;
const LANE_TOP = SPEC_TOP + SPEC_HEIGHT + 10;
const LANE_HEIGHT = 46;
const LANE_GAP = 4;
const CHROMA_TOP = LANE_TOP + 3 * (LANE_HEIGHT + LANE_GAP) + 10; // 8 px para las marcas
const NOTE_HEIGHT = 4;   // una fila por nota, de Do (abajo) a Si (arriba)
const BARS = LEFT + PLOT + 14;
const FLUX_MAX = 24;     // dB en lo alto de cada carril
const RANGE_DB = 60;     // dB que cubre el color

const SURFACE = '#0e0a18';
const PLOT_SURFACE = '#1a1a19';
const INK = '#f0efec';
const MUTED = '#a5a39c';
const GRID = 'rgba(240, 239, 236, 0.3)';
const LANES = {
  kick: ['Bombo', '#3987e5'],
  snare: ['Caja', '#d95926'],
  hat: ['Charles', '#199e70']
};
const METERS = [
  ['bass', 'Graves'], ['mid', 'Medios'], ['treble', 'Agudos'], ['level', 'Volumen'],
  ['beat', 'Golpe'], ['kick', 'Bombo'], ['snare', 'Caja'], ['hat', 'Charles'],
  ['brightness', 'Brillo'], ['noise', 'Ruido'], ['density', 'Densidad'], ['tension', 'Tensión']
];

// Un solo tono, de oscuro a claro: más claro es más energía.
const COLORS = (() => {
  const stops = [[26, 26, 25], [13, 54, 107], [42, 120, 214], [134, 182, 239], [240, 246, 255]];
  return Array.from({ length: 64 }, (_, i) => {
    const position = (i / 63) * (stops.length - 1);
    const from = Math.min(stops.length - 2, Math.floor(position));
    const mix = position - from;
    const rgb = stops[from].map((c, k) => Math.round(c + (stops[from + 1][k] - c) * mix));
    return `rgb(${rgb.join()})`;
  });
})();

export class Spectrogram {
  constructor(audio) {
    this.audio = audio;
    this.canvas = null;
    this.ctx = null;
    // Historial circular: cada paso solo dibuja su columna.
    this.history = document.createElement('canvas');
    this.history.width = PLOT;
    this.history.height = HEIGHT;
    this.columns = this.history.getContext('2d');
    this.x = 0;
    this.advancing = false; // la canción avanza: ni en pausa ni cargando
  }

  // El lienzo está en otra ventana y cambia cada vez que se abre. null = cerrada.
  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas?.getContext('2d') ?? null;
    this.audio.analyzer.onFrame = canvas ? (frame) => this.addColumn(frame) : null;
    this.columns.clearRect(0, 0, PLOT, HEIGHT);
    this.x = 0;
  }

  addColumn({ bands, reference, silent, flux, threshold, hit, chroma, chord, section }) {
    // En pausa se detiene, pero solo cuando ha llegado ya todo el sonido. Un silencio
    // de la propia canción sí avanza.
    if (silent && !this.advancing) return;
    const { columns: c, x } = this;
    c.clearRect(x, 0, 1, HEIGHT);
    for (let i = 0; i < BAND_COUNT; i++) {
      const value = silent ? 0 : Math.min(1, Math.max(0, 1 + (bands[i] - reference) / RANGE_DB));
      c.fillStyle = COLORS[Math.round(value * (COLORS.length - 1))];
      c.fillRect(x, SPEC_TOP + SPEC_HEIGHT - (i + 1) * 3, 1, 3);
    }
    if (section) { // línea vertical
      c.fillStyle = INK;
      c.fillRect(x, SPEC_TOP, 1, SPEC_HEIGHT);
    }
    const top = Math.max(...chroma);
    if (!silent && top > 0) {
      chroma.forEach((value, note) => {
        c.fillStyle = COLORS[Math.round((value / top) * (COLORS.length - 1))];
        c.fillRect(x, CHROMA_TOP + (11 - note) * NOTE_HEIGHT, 1, NOTE_HEIGHT);
      });
    }
    if (chord) {
      c.fillStyle = INK;
      c.fillRect(x, CHROMA_TOP - 8, 1, 8);
    }
    ONSETS.forEach((name, lane) => {
      const bottom = LANE_TOP + lane * (LANE_HEIGHT + LANE_GAP) + LANE_HEIGHT;
      const scale = (value) => Math.round(Math.min(1, value / FLUX_MAX) * (LANE_HEIGHT - 8));
      c.fillStyle = LANES[name][1];
      c.fillRect(x, bottom - scale(flux[lane]), 1, scale(flux[lane]));
      c.fillStyle = MUTED;
      c.fillRect(x, bottom - scale(threshold[lane]), 1, 1);
      if (hit[lane]) {
        c.fillStyle = INK; // marca de golpe, en lo alto del carril
        c.fillRect(x, bottom - LANE_HEIGHT, 1, 8);
      }
    });
    this.x = (x + 1) % PLOT;
  }

  draw(levels, sync) {
    const { ctx, canvas } = this;
    if (!canvas?.clientWidth || !canvas.clientHeight) return;
    // Nítido a cualquier tamaño y con la escala del monitor donde esté la ventana.
    const fit = Math.min(canvas.clientWidth / WIDTH, canvas.clientHeight / HEIGHT);
    const ratio = fit * canvas.ownerDocument.defaultView.devicePixelRatio;
    const width = Math.max(1, Math.round(WIDTH * ratio));
    const height = Math.max(1, Math.round(HEIGHT * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = SURFACE;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.font = '500 11px "Chakra Petch", "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = PLOT_SURFACE;
    ctx.fillRect(LEFT, SPEC_TOP, PLOT, SPEC_HEIGHT);
    ONSETS.forEach((_, lane) => {
      ctx.fillRect(LEFT, LANE_TOP + lane * (LANE_HEIGHT + LANE_GAP), PLOT, LANE_HEIGHT);
    });

    ctx.fillRect(LEFT, CHROMA_TOP, PLOT, 12 * NOTE_HEIGHT);

    // Lo más antiguo a la izquierda y lo más reciente a la derecha.
    const older = PLOT - this.x;
    ctx.drawImage(this.history, this.x, 0, older, HEIGHT, LEFT, 0, older, HEIGHT);
    if (this.x) {
      ctx.drawImage(this.history, 0, 0, this.x, HEIGHT, LEFT + older, 0, this.x, HEIGHT);
    }

    ctx.fillStyle = INK;
    ctx.fillText('Espectrograma', LEFT, 13);
    ctx.fillText(sync ? 'Sync: sí' : 'Sync: no', BARS, 13);
    ctx.fillStyle = MUTED;
    ctx.fillText('gris = umbral · marca = golpe o acorde · línea vertical = sección', LEFT + 84, 13);

    // Los límites entre graves, medios y agudos.
    ctx.textAlign = 'right';
    for (const [hz, label] of [[150, '150 Hz'], [2500, '2,5 kHz'], [12000, '12 kHz']]) {
      const position = Math.log(hz / MIN_HZ) / Math.log(MAX_HZ / MIN_HZ);
      const y = Math.round(SPEC_TOP + SPEC_HEIGHT * (1 - position));
      ctx.fillStyle = GRID;
      ctx.fillRect(LEFT, y, PLOT, 1);
      ctx.fillStyle = MUTED;
      ctx.fillText(label, LEFT - 6, y);
    }
    ctx.textAlign = 'left';

    const { stream, analyzer, triggers, music } = this.audio;
    const problem = !stream?.active ? 'Sin captura de audio'
      : analyzer.frame.silent && (this.advancing ? 'Sin señal de audio' : 'En pausa');
    if (problem) {
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.fillText(problem, LEFT + PLOT / 2, SPEC_TOP + SPEC_HEIGHT / 2);
      ctx.textAlign = 'left';
    }

    ONSETS.forEach((name, lane) => {
      const [label, color] = LANES[name];
      const y = LANE_TOP + lane * (LANE_HEIGHT + LANE_GAP) + LANE_HEIGHT / 2;
      ctx.fillStyle = color;
      ctx.fillRect(8, y - 4, 4, 8);
      // Un elemento desactivado se sigue viendo, en gris, pero no mueve nada.
      ctx.fillStyle = triggers?.[name] === false ? MUTED : INK;
      ctx.fillText(label, 16, y);
    });

    ctx.fillStyle = triggers?.harmony === false ? MUTED : INK;
    ctx.fillText('Armonía', 8, CHROMA_TOP + 6 * NOTE_HEIGHT);
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'right';
    ctx.fillText('Si', LEFT - 6, CHROMA_TOP + 4);
    ctx.fillText('Do', LEFT - 6, CHROMA_TOP + 12 * NOTE_HEIGHT - 4);
    ctx.textAlign = 'left';

    // Valores que usan los shaders. Los de textura y armonía se ven también sin Sync.
    const values = { ...levels, ...(music && !music.silent ? music.features : {}) };
    const step = (HEIGHT - SPEC_TOP - 8) / METERS.length;
    METERS.forEach(([key, label], i) => {
      const y = SPEC_TOP + i * step;
      ctx.fillStyle = INK;
      ctx.fillText(label, BARS, y + 8);
      ctx.fillStyle = '#383835';
      ctx.fillRect(BARS, y + 18, 72, 6);
      ctx.fillStyle = LANES[key]?.[1] ?? MUTED;
      ctx.fillRect(BARS, y + 18, 72 * values[key], 6);
    });
  }
}
