import { MusicAnalyzer } from './analysis.js';

// Captura el audio de YTM y lo resume en valores 0..1 para mover los shaders.
export const BANDS = {
  'Nada': 'none',
  'Graves': 'bass',
  'Medios': 'mid',
  'Agudos': 'treble',
  'Volumen': 'level',
  'Golpe de ritmo': 'beat',
  // Solo con Sync: sin él valen 0.
  'Bombo (Sync)': 'kick',
  'Caja (Sync)': 'snare',
  'Charles (Sync)': 'hat',
  'Cambio de acorde (Sync)': 'chord',
  'Cambio de sección (Sync)': 'section',
  'Brillo del timbre (Sync)': 'brightness',
  'Ruido del timbre (Sync)': 'noise',
  'Densidad (Sync)': 'density',
  'Tensión armónica (Sync)': 'tension'
};

// Elementos que se pueden desactivar. Afecta a Sync y a la evolución.
export const TRIGGERS = {
  kick: 'Bombo',
  snare: 'Caja',
  hat: 'Charles',
  chord: 'Cambio de acorde',
  section: 'Cambio de sección',
  texture: 'Textura (timbre)',
  harmony: 'Armonía'
};

const PULSES = { kick: 0.12, snare: 0.12, hat: 0.12, chord: 0.5, section: 1.2 }; // s de caída
const FEATURES = { brightness: 'texture', noise: 'texture', density: 'texture', tension: 'harmony' };
const SYNC_ONLY = [...Object.keys(PULSES), ...Object.keys(FEATURES)];

const RANGES = { bass: [20, 150], mid: [150, 2500], treble: [2500, 12000] };

export class AudioEngine {
  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.input = this.ctx.createAnalyser(); // nivel original, antes de la ganancia
    this.input.fftSize = 2048;
    this.output = this.ctx.createGain();    // señal normalizada (también para Butterchurn)
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    this.analyser.minDecibels = -85;
    this.analyser.maxDecibels = -15;
    this.input.connect(this.output).connect(this.analyser);
    // No se conecta a ctx.destination: el sonido ya sale por YTM.

    this.wave = new Float32Array(this.input.fftSize);
    this.freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.values = { none: 0, bass: 0, mid: 0, treble: 0, level: 0, beat: 0 };
    for (const key of SYNC_ONLY) this.values[key] = 0;
    this.peaks = { bass: 0.2, mid: 0.2, treble: 0.2 };
    this.loudness = 0.1;
    this.bassAverage = 0;
    this.lastBeat = 0;
    this.stream = null;
    this.source = null;
    this.pending = null;
    this.onEnded = () => {};

    this.analyzer = new MusicAnalyzer(this.ctx.sampleRate);
    this.tap = null;         // AudioWorkletNode que entrega las muestras
    this.tapLoading = null;
    this.tapActive = false;
    this.analyzing = false;
    this.triggers = null;
    this.music = null;       // lo que se ha analizado en este frame, o null si está apagado
    this.milkdrop = null;    // niveles para MilkDrop; null = los suyos
    this.average = { bass: 0, mid: 0, treble: 0 };
    this.punch = { kick: 0, snare: 0, hat: 0 };
  }

  // Si ya hay una petición en curso, se reutiliza.
  start() {
    this.pending ??= this.capture().finally(() => { this.pending = null; });
    return this.pending;
  }

  async capture() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      // Sin "latency", Chromium entrega el audio en bloques de 43 ms y todo va más tarde.
      audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false, latency: 0
      }
    });
    stream.getVideoTracks().forEach((t) => t.stop());
    const track = stream.getAudioTracks()[0];
    if (!track) throw new Error('La captura no incluye audio');

    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = new MediaStream([track]);
    track.onended = () => this.onEnded(); // no salta con nuestro propio stop()
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.input);
    await this.ctx.resume();
  }

  // Solo se analiza si Sync o el espectrograma lo necesitan.
  async setAnalyzing(on) {
    this.analyzing = on;
    if (on && !this.tap) {
      this.tapLoading ??= this.createTap().finally(() => { this.tapLoading = null; });
      await this.tapLoading;
    }
    // Pudo cambiar mientras cargaba: cuenta la última petición.
    if (!this.tap || this.tapActive === this.analyzing) return;
    this.tapActive = this.analyzing;
    if (this.tapActive) {
      this.analyzer.reset();
      this.average = { bass: 0, mid: 0, treble: 0 };
      this.input.connect(this.tap).connect(this.ctx.destination); // solo emite silencio
    } else {
      this.input.disconnect(this.tap);
      this.tap.disconnect();
    }
  }

  async createTap() {
    await this.ctx.audioWorklet.addModule(new URL('capture-worklet.js', import.meta.url).href);
    const tap = new AudioWorkletNode(this.ctx, 'k0ver-capture');
    tap.port.onmessage = ({ data }) => {
      if (this.tapActive) this.analyzer.push(data);
    };
    this.tap = tap;
  }

  // Resume el análisis para Sync y la evolución, sin los elementos desactivados.
  readMusic() {
    const { analyzer, triggers } = this;
    const events = analyzer.takeEvents();
    for (const key of Object.keys(events)) if (!triggers[key]) events[key] = 0;
    const { kick, snare, hat, chord, section } = events;
    const { levels, texture, harmony, silent } = analyzer;
    const features = { ...texture.values, tension: harmony.tension };
    for (const [key, trigger] of Object.entries(FEATURES)) {
      if (!triggers[trigger]) features[key] = 0.5; // neutro: ni suma ni resta
    }
    return {
      silent, chord, section, features,
      hits: { kick, snare, hat },
      energy: (levels.bass + levels.mid + levels.treble) / 3,
      harmony: triggers.harmony ? { x: harmony.x, y: harmony.y } : { x: 0, y: 0 }
    };
  }

  update(dt, now, { sync, sensitivity, smoothing, autoGain, triggers }) {
    const v = this.values;
    this.input.getFloatTimeDomainData(this.wave);
    let sum = 0;
    for (const s of this.wave) sum += s * s;
    const rms = Math.sqrt(sum / this.wave.length);
    const silent = rms < 0.0005;

    // Ganancia automática: reacciona igual con el volumen de YTM bajo.
    if (!silent) {
      const speed = rms > this.loudness ? 2 : 0.25;
      this.loudness += (rms - this.loudness) * (1 - Math.exp(-dt * speed));
    }
    const gain = autoGain
      ? Math.min(30, Math.max(0.5, 0.2 / Math.max(this.loudness, 0.001)))
      : 1;
    this.output.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.1);

    this.analyser.getByteFrequencyData(this.freq);
    const hzPerBin = this.ctx.sampleRate / this.analyser.fftSize;
    const follow = (key, target) => {
      // Sube deprisa y baja despacio; "smoothing" alarga ambos tiempos.
      const tau = target > v[key] ? 0.01 + smoothing * 0.12 : 0.05 + smoothing * 0.6;
      v[key] += (target - v[key]) * (1 - Math.exp(-dt / tau));
    };

    follow('level', silent ? 0 : Math.min(1, rms * gain * 2.5 * sensitivity));
    this.analyzer.autoGain = autoGain;
    this.triggers = triggers;
    this.music = this.tapActive ? this.readMusic() : null;
    if (sync && this.music) this.updateSync(dt, follow, sensitivity, smoothing);
    else this.updateClassic(dt, now, silent, hzPerBin, follow, sensitivity, smoothing);
    return v;
  }

  updateSync(dt, follow, sensitivity, smoothing) {
    const v = this.values;
    const { levels } = this.analyzer;
    const { hits, chord, section, features, silent } = this.music;
    const pulses = { ...hits, chord, section };
    for (const key of ['bass', 'mid', 'treble']) {
      follow(key, Math.min(1, levels[key] * sensitivity));
    }
    for (const [key, fall] of Object.entries(PULSES)) {
      const decay = Math.exp(-dt / (fall + smoothing * 0.3));
      v[key] = Math.max(v[key] * decay, Math.min(1, pulses[key] * sensitivity));
    }
    for (const [key, trigger] of Object.entries(FEATURES)) {
      const active = !silent && this.triggers[trigger];
      follow(key, active ? Math.min(1, features[key] * sensitivity) : 0);
    }
    for (const key of ['kick', 'snare', 'hat']) {
      this.punch[key] = Math.max(this.punch[key] * Math.exp(-dt / 0.12), hits[key]);
    }
    v.beat = Math.max(v.kick, v.snare);

    // MilkDrop espera valores en torno a 1: 1 es la media reciente de esa zona.
    // Aquí no influyen la sensibilidad ni el suavizado de los shaders.
    const next = {};
    for (const [name, key, hit] of [
      ['bass', 'bass', 'kick'], ['mid', 'mid', 'snare'], ['treb', 'treble', 'hat']
    ]) {
      // Arranca en el nivel actual para no dar un salto al activarse.
      this.average[key] ||= levels[key];
      this.average[key] += (levels[key] - this.average[key]) * (1 - Math.exp(-dt / 4));
      const ratio = (levels[key] + 0.15) / (this.average[key] + 0.15);
      next[name] = Math.min(3, ratio + this.punch[hit] * 0.6);
      const before = this.milkdrop?.[`${name}_att`] ?? next[name];
      next[`${name}_att`] = before + (next[name] - before) * (1 - Math.exp(-dt / 0.1));
    }
    this.milkdrop = next;
  }

  // Análisis original, sin Sync.
  updateClassic(dt, now, silent, hzPerBin, follow, sensitivity, smoothing) {
    const v = this.values;
    this.milkdrop = null;
    for (const key of SYNC_ONLY) v[key] = 0;
    this.punch = { kick: 0, snare: 0, hat: 0 };
    let rawBass = 0;
    for (const [key, [lo, hi]] of Object.entries(RANGES)) {
      const from = Math.max(1, Math.floor(lo / hzPerBin));
      const to = Math.min(this.freq.length - 1, Math.ceil(hi / hzPerBin));
      let total = 0;
      for (let i = from; i <= to; i++) total += this.freq[i];
      const raw = silent ? 0 : total / (to - from + 1) / 255;
      if (key === 'bass') rawBass = raw;
      this.peaks[key] = Math.max(raw, 0.15, this.peaks[key] * Math.exp(-dt / 12));
      follow(key, Math.min(1, (raw / this.peaks[key]) ** 2 * sensitivity));
    }

    // Golpe: los graves superan claramente su media reciente.
    v.beat *= Math.exp(-dt / (0.12 + smoothing * 0.3));
    if (rawBass > 0.2 && rawBass > this.bassAverage * 1.18 && now - this.lastBeat > 220) {
      v.beat = Math.min(1, sensitivity);
      this.lastBeat = now;
    }
    this.bassAverage += (rawBass - this.bassAverage) * (1 - Math.exp(-dt / 0.4));
  }
}
