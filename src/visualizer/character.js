// Carácter de la música: textura del sonido, armonía y cambios de sección.
// No identifica instrumentos: describe cómo suena el conjunto.
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const step = (dt, tau) => 1 - Math.exp(-dt / tau);

// Lleva un valor a 0..1 según lo que ha variado en la canción. Si apenas
// cambia, se queda cerca de 0,5 en vez de amplificar diferencias mínimas.
class AdaptiveRange {
  constructor(minSpan) {
    this.minSpan = minSpan;
    this.low = null;
    this.high = null;
  }

  normalize(value, dt) {
    this.low ??= value;
    this.high ??= value;
    const k = step(dt, 30);
    this.low = Math.min(value, this.low + (value - this.low) * k);
    this.high = Math.max(value, this.high + (value - this.high) * k);
    const span = Math.max(this.minSpan, this.high - this.low);
    return clamp01(0.5 + (value - (this.low + this.high) / 2) / span);
  }
}

// brightness: grave y oscuro (0) o agudo y brillante (1).
// noise: notas limpias (0) o ruido, distorsión y platos (1).
// density: pocas frecuencias (0) o muchas a la vez (1).
export class Texture {
  constructor(hzPerBin) {
    this.from = Math.ceil(300 / hzPerBin);
    this.to = Math.floor(8000 / hzPerBin);
    this.reset();
  }

  reset() {
    this.raw = null;
    this.values = { brightness: 0.5, noise: 0.5, density: 0.5 };
    this.ranges = {
      brightness: new AdaptiveRange(0.15),
      noise: new AdaptiveRange(0.3),
      density: new AdaptiveRange(0.2)
    };
  }

  update(bands, power, dt) {
    const floor = Math.max(...bands) - 40;
    let total = 0;
    let position = 0;
    bands.forEach((db, i) => {
      const weight = clamp01((db - floor) / 40);
      total += weight;
      position += weight * (i / (bands.length - 1));
    });

    // Planitud espectral: 0 dB sería un espectro totalmente plano.
    let sum = 0;
    let logs = 0;
    for (let k = this.from; k <= this.to; k++) {
      sum += power[k] + 1e-12;
      logs += Math.log(power[k] + 1e-12);
    }
    const count = this.to - this.from + 1;
    const flatness = (10 / Math.LN10) * (logs / count - Math.log(sum / count));

    const now = {
      brightness: position / Math.max(total, 1e-6),
      noise: clamp01(1 + flatness / 30),
      density: total / bands.length
    };
    this.raw ??= { ...now };
    for (const key of Object.keys(now)) {
      this.raw[key] += (now[key] - this.raw[key]) * step(dt, 0.5);
      this.values[key] = this.ranges[key].normalize(this.raw[key], dt);
    }
  }
}

const FIFTHS = Array.from({ length: 12 }, (_, note) => {
  const angle = (2 * Math.PI * 7 * note) / 12;
  return [Math.cos(angle), Math.sin(angle)];
});

const CHANGE = 0.16; // diferencia entre las notas de ahora y las del acorde anterior
const HOLD = 0.1;    // segundos que debe mantenerse
const CHORD_GAP = 0.6;

// Reparte la energía entre las 12 notas. Con ellas calcula:
// x, y: posición en el círculo de quintas; los acordes parecidos quedan cerca.
// tension: 0 si las notas encajan entre sí, 1 si están muy dispersas.
export class Harmony {
  constructor(hzPerBin) {
    this.hz = hzPerBin;
    this.from = Math.ceil(80 / hzPerBin);
    this.to = Math.floor(2000 / hzPerBin);
    this.reset();
  }

  reset() {
    this.chroma = new Float32Array(12);
    this.reference = new Float32Array(12);
    this.ready = false;
    this.x = 0;
    this.y = 0;
    this.tension = 0;
    this.changedFor = 0;
    this.sinceChange = 0;
  }

  // Devuelve la fuerza del cambio de acorde, o 0 si no lo hay.
  update(power, dt) {
    this.sinceChange += dt;
    const notes = this.findNotes(power);
    if (!notes) { // solo percusión o ruido: se conserva la última armonía
      this.changedFor = 0;
      return 0;
    }
    if (!this.ready) {
      this.chroma.set(notes);
      this.reference.set(notes);
      this.ready = true;
    }

    const settling = this.sinceChange < CHORD_GAP;
    let dot = 0;
    let a = 0;
    let b = 0;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 12; i++) {
      this.chroma[i] += (notes[i] - this.chroma[i]) * step(dt, 0.2);
      // Tras un cambio, la referencia sigue al acorde nuevo hasta que se asienta.
      if (settling) this.reference[i] = this.chroma[i];
      else this.reference[i] += (this.chroma[i] - this.reference[i]) * step(dt, 2);
      dot += this.chroma[i] * this.reference[i];
      a += this.chroma[i] ** 2;
      b += this.reference[i] ** 2;
      x += this.chroma[i] * FIFTHS[i][0];
      y += this.chroma[i] * FIFTHS[i][1];
    }
    this.x = x;
    this.y = y;
    this.tension = clamp01(1 - Math.hypot(x, y) / 0.65);

    const distance = 1 - dot / Math.sqrt(a * b);
    this.changedFor = distance > CHANGE ? this.changedFor + dt : 0;
    if (settling || this.changedFor < HOLD) return 0;
    this.changedFor = 0;
    this.sinceChange = 0;
    return clamp01(0.5 + (distance - CHANGE) * 2);
  }

  // Solo cuentan los picos que destacan de lo que tienen alrededor.
  findNotes(power) {
    let total = 0;
    let loudest = 0;
    for (let k = this.from; k <= this.to; k++) {
      total += power[k];
      loudest = Math.max(loudest, power[k]);
    }
    const notes = new Float32Array(12);
    let sum = 0;
    let tonal = 0;
    for (let k = this.from; k <= this.to; k++) {
      const p = power[k];
      if (p < loudest * 1e-4 || p <= power[k - 1] || p < power[k + 1]) continue;
      let around = 0;
      for (let j = k - 6; j <= k + 6; j++) around += power[Math.max(0, j)] / 13;
      if (p < around * 3.5) continue;
      for (let j = k - 2; j <= k + 2; j++) tonal += power[j];

      // Frecuencia entre dos puntos de la FFT, con una parábola sobre el pico.
      const left = Math.log(power[k - 1] + 1e-12);
      const center = Math.log(p + 1e-12);
      const right = Math.log(power[k + 1] + 1e-12);
      const shift = (0.5 * (left - right)) / (left - 2 * center + right || 1);
      const pitch = 69 + 12 * Math.log2(((k + shift) * this.hz) / 440);
      // Se reparte entre los dos semitonos vecinos: también sirve para música
      // microtonal o que no esté afinada a 440 Hz.
      const note = Math.floor(pitch);
      const part = pitch - note;
      const weight = p ** 0.25; // así una voz fuerte no tapa el acorde
      notes[note % 12] += weight * (1 - part);
      notes[(note + 1) % 12] += weight * part;
      sum += weight;
    }
    if (!sum || tonal < total * 0.4) return null;
    return notes.map((value) => value / sum);
  }
}

const SECTION_BANDS = 8;
const SECTION_DB = 5;   // diferencia media entre lo reciente y lo anterior
const SECTION_GAP = 10; // segundos

// En directo no se conoce la estructura de la canción: un cambio de sección es
// un cambio claro y mantenido del sonido, y se detecta poco después de empezar.
export class Sections {
  constructor() {
    this.reset();
  }

  reset() {
    this.recent = null;
    this.previous = null;
    this.since = 0;
  }

  update(bands, reference, dt) {
    this.since += dt;
    const size = bands.length / SECTION_BANDS;
    const now = Array.from({ length: SECTION_BANDS }, (_, i) => {
      let sum = 0;
      for (let j = i * size; j < (i + 1) * size; j++) sum += Math.max(bands[j], reference - 40);
      return sum / size;
    });
    this.recent ??= [...now];
    this.previous ??= [...now];
    // Al principio se promedia más deprisa para tener pronto una referencia.
    const slow = this.since < SECTION_GAP ? 2 : 10;
    let distance = 0;
    for (let i = 0; i < SECTION_BANDS; i++) {
      this.recent[i] += (now[i] - this.recent[i]) * step(dt, 1.2);
      this.previous[i] += (this.recent[i] - this.previous[i]) * step(dt, slow);
      distance += Math.abs(this.recent[i] - this.previous[i]) / SECTION_BANDS;
    }
    if (this.since < SECTION_GAP || distance < SECTION_DB) return 0;
    this.since = 0;
    this.previous = [...this.recent];
    return 1;
  }
}
