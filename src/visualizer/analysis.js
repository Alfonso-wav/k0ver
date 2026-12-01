// Análisis musical de "Sync". No depende de Web Audio: recibe muestras y
// avanza a pasos fijos, así que el resultado no cambia con los FPS.
import { Texture, Harmony, Sections } from './character.js';

export const BAND_COUNT = 48;
export const MIN_HZ = 30;
export const MAX_HZ = 16000;
export const ONSETS = ['kick', 'snare', 'hat'];

const GROUPS = { bass: [30, 150], mid: [150, 2500], treble: [2500, 12000] };
const SPLIT_HZ = 400;     // por debajo, FFT larga (notas); por encima, corta (rapidez)
const SILENCE_DB = -66;
const FLOOR_DB = -100;
const BAND_RANGE = 24;    // dB bajo el pico de una banda en los que su valor llega a 0
const GLOBAL_RANGE = 40;  // dB bajo el pico general: más abajo se trata como ruido
const PEAK_FALL = 1.5;    // dB por segundo
const FIXED_REF_DB = -20; // referencia mínima sin ganancia automática

// Zonas donde se busca cada golpe. Son aproximadas: un bajo puede parecer un bombo.
// depth: dB bajo el pico reciente de la zona a partir de los que se ignora el sonido
// (restos de otros instrumentos). below: lo mismo, respecto al pico general.
const DETECTORS = {
  kick: { range: [0, 120], parts: 1, wait: 0.14, rise: 3, depth: 10, below: 10 },
  snare: { range: [1200, 6000], parts: 6, wait: 0.12, rise: 3.5, depth: 12, below: 40 },
  hat: { range: [7000, 15000], parts: 4, wait: 0.07, rise: 3.5, depth: 26, below: 45 }
};

const toDb = (power) => Math.max(FLOOR_DB, 10 * Math.log10(power + 1e-12));
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// Subida lenta y bajada corta al final. La ventana habitual, centrada, retrasaría
// los graves unos 85 ms; esta da más peso al sonido reciente.
function recentWindow(size) {
  const fall = size / 8;
  const rise = size - fall;
  return Float32Array.from({ length: size }, (_, i) => (i < rise
    ? 0.5 - 0.5 * Math.cos((Math.PI * i) / rise)
    : 0.5 + 0.5 * Math.cos((Math.PI * (i - rise)) / fall)));
}

const hann = (size) =>
  Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));

class PowerSpectrum {
  constructor(window) {
    const n = window.length;
    this.size = n;
    this.window = window;
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
    this.power = new Float32Array(n / 2);
    this.cos = Float32Array.from({ length: n / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / n));
    this.sin = Float32Array.from({ length: n / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / n));
    const bits = Math.log2(n);
    this.reversed = Uint32Array.from({ length: n }, (_, i) => {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      return r;
    });
    // Un tono a escala completa suma 1 (0 dB), sea cual sea el tamaño de la FFT.
    this.norm = 4 / (n * window.reduce((sum, w) => sum + w * w, 0));
  }

  // Analiza las últimas muestras de "history".
  compute(history) {
    const { size: n, re, im, cos, sin } = this;
    const start = history.length - n;
    for (let i = 0; i < n; i++) {
      re[this.reversed[i]] = history[start + i] * this.window[i];
    }
    im.fill(0);
    for (let half = 1; half < n; half *= 2) {
      const stride = n / (half * 2);
      for (let base = 0; base < n; base += half * 2) {
        for (let k = 0; k < half; k++) {
          const a = base + k;
          const b = a + half;
          const c = cos[k * stride];
          const s = sin[k * stride];
          const x = re[b] * c + im[b] * s;
          const y = im[b] * c - re[b] * s;
          re[b] = re[a] - x;
          im[b] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
      }
    }
    for (let k = 0; k < n / 2; k++) {
      this.power[k] = (re[k] * re[k] + im[k] * im[k]) * this.norm;
    }
  }
}

// Reparte los puntos de la FFT entre lo y hi, también por fracciones: las
// bandas graves pueden ser más estrechas que un punto.
function makeBand(spectrum, sampleRate, lo, hi) {
  const hz = sampleRate / spectrum.size;
  const bins = [];
  for (let k = 0; k < spectrum.power.length; k++) {
    const weight = Math.min(hi / hz, k + 0.5) - Math.max(lo / hz, k - 0.5);
    if (weight > 0) bins.push([k, Math.min(1, weight)]);
  }
  return () => {
    let sum = 0;
    for (const [k, weight] of bins) sum += spectrum.power[k] * weight;
    return toDb(sum);
  };
}

export class MusicAnalyzer {
  constructor(sampleRate) {
    // A 96 o 192 kHz se alargan las ventanas para que duren lo mismo.
    const factor = 2 ** Math.max(0, Math.round(Math.log2(sampleRate / 48000)));
    this.hop = 512 * factor;
    this.hopSeconds = this.hop / sampleRate;
    this.short = new PowerSpectrum(hann(1024 * factor));
    this.long = new PowerSpectrum(recentWindow(8192 * factor));
    this.texture = new Texture(sampleRate / this.short.size);
    this.harmony = new Harmony(sampleRate / this.long.size);
    this.sections = new Sections();
    this.history = new Float32Array(this.long.size);
    this.block = new Float32Array(this.hop);

    const edge = (i) => MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / BAND_COUNT);
    this.readers = [];
    this.groups = { bass: [], mid: [], treble: [] };
    for (let i = 0; i < BAND_COUNT; i++) {
      const center = edge(i + 0.5);
      const spectrum = center < SPLIT_HZ ? this.long : this.short;
      this.readers.push(makeBand(spectrum, sampleRate, edge(i), edge(i + 1)));
      for (const [name, [lo, hi]] of Object.entries(GROUPS)) {
        if (center >= lo && center < hi) this.groups[name].push(i);
      }
    }

    this.detectors = ONSETS.map((name) => {
      const { range: [lo, hi], parts, ...options } = DETECTORS[name];
      const step = (hi - lo) / parts;
      const readers = Array.from({ length: parts }, (_, i) =>
        makeBand(this.short, sampleRate, lo + i * step, lo + (i + 1) * step));
      return { name, readers, ...options };
    });

    this.autoGain = true;
    this.onFrame = null; // lo usa el espectrograma
    this.frame = {
      bands: new Float32Array(BAND_COUNT),
      reference: FLOOR_DB,
      silent: true,
      flux: new Float32Array(ONSETS.length),
      threshold: new Float32Array(ONSETS.length),
      hit: new Float32Array(ONSETS.length),
      chroma: this.harmony.chroma,
      chord: 0,
      section: 0
    };
    this.reset();
  }

  reset() {
    this.filled = 0;
    this.hops = 0;
    this.frame.silent = true;
    this.time = 0;
    this.history.fill(0);
    this.bands = this.frame.bands.fill(FLOOR_DB);
    this.peaks = new Float32Array(BAND_COUNT).fill(FLOOR_DB);
    this.globalPeak = FLOOR_DB;
    this.levels = { bass: 0, mid: 0, treble: 0 };
    this.pending = { kick: 0, snare: 0, hat: 0, chord: 0, section: 0 };
    this.silent = true;
    this.texture.reset();
    this.harmony.reset();
    this.sections.reset();
    this.long.power.fill(0);
    for (const d of this.detectors) {
      d.before = d.readers.map(() => [FLOOR_DB, FLOOR_DB]); // los dos pasos anteriores
      d.recent = new Float32Array(Math.round(1 / this.hopSeconds));
      d.peak = FLOOR_DB;
      d.maxFlux = 0;
      d.lastHit = -1;
      d.armed = true;
    }
  }

  push(samples) {
    for (const sample of samples) {
      this.block[this.filled++] = sample;
      if (this.filled === this.hop) {
        this.filled = 0;
        this.history.copyWithin(0, this.hop);
        this.history.set(this.block, this.history.length - this.hop);
        this.step();
      }
    }
  }

  // Golpes y cambios desde la última lectura. Se acumulan para que no se pierda ninguno
  // entre dos imágenes.
  takeEvents() {
    const events = { ...this.pending };
    for (const name of Object.keys(this.pending)) this.pending[name] = 0;
    return events;
  }

  step() {
    this.hops++;
    this.time += this.hopSeconds;
    let energy = 0;
    for (const s of this.block) energy += s * s;
    const silent = toDb(energy / this.hop) < SILENCE_DB;

    this.frame.silent = this.silent = silent;

    this.short.compute(this.history);
    if (this.hops % 2 === 0) this.long.compute(this.history); // los graves cambian más despacio
    this.updateLevels(silent);
    this.detectors.forEach((detector, i) => this.detect(detector, i, silent));
    this.updateCharacter(silent);
    this.onFrame?.(this.frame);
  }

  // En silencio se conserva lo último: una pausa no es un cambio musical.
  updateCharacter(silent) {
    const { frame, pending } = this;
    frame.chroma = this.harmony.chroma;
    frame.chord = 0;
    frame.section = 0;
    if (silent) return;
    this.texture.update(this.bands, this.short.power, this.hopSeconds);
    if (this.hops % 2 === 0) { // cuando hay una FFT larga nueva
      frame.chord = this.harmony.update(this.long.power, this.hopSeconds * 2);
    }
    frame.section = this.sections.update(this.bands, frame.reference, this.hopSeconds);
    pending.chord = Math.max(pending.chord, frame.chord);
    pending.section = Math.max(pending.section, frame.section);
  }

  updateLevels(silent) {
    const fall = PEAK_FALL * this.hopSeconds;
    let loudest = FLOOR_DB;
    this.readers.forEach((read, i) => {
      this.bands[i] = read();
      loudest = Math.max(loudest, this.bands[i]);
    });
    this.globalPeak = Math.max(loudest, this.globalPeak - fall);
    const reference = Math.max(this.globalPeak, this.autoGain ? SILENCE_DB : FIXED_REF_DB);
    const floor = reference - GLOBAL_RANGE;
    this.frame.reference = reference;

    for (const [name, bands] of Object.entries(this.groups)) {
      let total = 0;
      let weights = 0;
      for (const i of bands) {
        this.peaks[i] = Math.max(this.bands[i], this.peaks[i] - fall, floor);
        // Cada banda se compara con su propio pico. Las que no suenan apenas pesan.
        const weight = (this.peaks[i] - floor) / GLOBAL_RANGE;
        total += weight * clamp01(1 + (this.bands[i] - this.peaks[i]) / BAND_RANGE);
        weights += weight;
      }
      this.levels[name] = silent ? 0 : (total / Math.max(weights, 0.5)) ** 2;
    }
  }

  // Spectral flux: cuánto ha subido la energía en dos pasos (unos 21 ms). Al
  // medirse en dB, no depende del volumen.
  detect(d, index, silent) {
    const now = d.readers.map((read) => read());
    d.peak = Math.max(...now, d.peak - PEAK_FALL * 2 * this.hopSeconds, FLOOR_DB);
    const floor = Math.max(d.peak - d.depth, this.globalPeak - d.below, SILENCE_DB - 20);
    let flux = 0;
    now.forEach((db, i) => {
      const [older, newer] = d.before[i];
      flux += Math.max(0, Math.max(db, floor) - Math.max(older, floor)) / now.length;
      d.before[i] = [newer, db];
    });
    if (silent) flux = 0;

    // El umbral sube en pasajes con mucha variación y tras golpes muy marcados.
    const median = Float32Array.from(d.recent).sort()[d.recent.length >> 1];
    const threshold = d.rise + 1.5 * median + 0.25 * Math.min(d.maxFlux, 16);
    d.recent[this.hops % d.recent.length] = flux;
    d.maxFlux = Math.max(flux, d.maxFlux * Math.exp(-this.hopSeconds / 2));

    let hit = 0;
    const strength = clamp01(0.5 + (flux - threshold) / 16);
    if (flux <= threshold) {
      d.armed = true;
    } else if (d.armed && this.time - d.lastHit >= d.wait) {
      hit = strength;
      d.lastHit = this.time;
      d.armed = false;
    }
    // Si el golpe sigue creciendo justo después, se actualiza su fuerza.
    if (hit || (flux > threshold && this.time - d.lastHit < 0.025)) {
      this.pending[d.name] = Math.max(this.pending[d.name], strength);
    }
    this.frame.flux[index] = flux;
    this.frame.threshold[index] = threshold;
    this.frame.hit[index] = hit;
  }
}
