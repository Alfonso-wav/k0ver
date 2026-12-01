// Evolución: un aleatorio guiado por la música. Calcula desplazamientos (-1..1)
// que se suman a los ajustes del usuario, sin modificarlos.
const FEATURES = ['brightness', 'noise', 'density', 'tension'];

// step: cuánto se mueve un parámetro. glide: segundos que tarda en llegar.
const HITS = {
  kick: { step: 0.6, glide: 0.15 },
  snare: { step: 0.45, glide: 0.12 },
  hat: { step: 0.2, glide: 0.08 }
};
const CHORD_GLIDE = 0.6;
const SECTION_GLIDE = 1.2;
const DRIFT_GLIDE = 2.5;
const DRIFT_SECONDS = 2.5; // cada cuánto cambia un parámetro con música intensa
const TARGET_PART = 0.65;  // peso del azar; el resto es de la textura y la armonía
const HUE_RANGE = 150;     // grados

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);

export class Evolution {
  constructor(random = Math.random) {
    this.random = random;
    this.id = null;
    this.params = [];
    this.offsets = {};
    this.color = { hue: 0, saturation: 1 };
    this.x = 0;
    this.y = 0;
    this.mix = 0; // entra y sale poco a poco
    this.drift = 0;
  }

  // Cada efecto tiene sus propios parámetros.
  use(id, keys) {
    if (id === this.id) return;
    this.id = id;
    this.offsets = {};
    this.params = keys.map((key) => ({ key, target: 0, value: 0, glide: DRIFT_GLIDE }));
    this.assign();
  }

  // Reparte los parámetros entre los golpes y las cualidades del sonido. Se
  // mantiene durante toda la sección para que se note qué mueve cada cosa.
  assign() {
    const order = this.params.map((param) => [this.random(), param]).sort((a, b) => a[0] - b[0]);
    const names = Object.keys(HITS);
    order.forEach(([, param], i) => {
      param.hit = names[i % names.length];
      param.feature = FEATURES[Math.floor(this.random() * FEATURES.length)];
      param.sign = this.random() < 0.5 ? -1 : 1;
    });
  }

  reroll(param, glide) {
    param.target = this.random() * 2 - 1;
    param.glide = glide;
  }

  // music: lo que devuelve AudioEngine.readMusic(), ya sin lo desactivado.
  update(dt, music, { enabled, amount, speed, color }) {
    this.mix += ((enabled ? 1 : 0) - this.mix) * ease(dt, 0.8);
    if (!enabled && this.mix < 0.001) this.mix = 0;
    if (enabled && music && !music.silent) this.react(dt, music, speed);
    for (const { key, value } of this.params) this.offsets[key] = value * amount * this.mix;

    // Cada zona del círculo de quintas tiene su color: un acorde que vuelve
    // recupera su tono, aunque el cambio siempre es gradual.
    const strength = color * this.mix;
    this.color.hue = HUE_RANGE * clamp(this.x / 0.5, -1, 1) * strength;
    this.color.saturation = 1 + 0.35 * clamp(this.y / 0.5, -1, 1) * strength;
  }

  react(dt, music, speed) {
    const { params } = this;
    if (music.section) {
      this.assign();
      for (const param of params) this.reroll(param, SECTION_GLIDE);
    } else if (music.chord) {
      const count = Math.ceil(params.length / 3);
      for (let i = 0; i < count; i++) {
        this.reroll(params[Math.floor(this.random() * params.length)], CHORD_GLIDE);
      }
    }

    for (const param of params) {
      const strength = music.hits[param.hit];
      if (!strength) continue;
      const { step, glide } = HITS[param.hit];
      // Cuanto más lejos está del centro, más probable es que vuelva.
      const direction = this.random() < 0.5 + param.target / 2 ? -1 : 1;
      param.target = clamp(param.target + direction * step * strength, -1, 1);
      param.glide = glide;
    }

    // Deriva: avanza con la intensidad de la música y se detiene en silencio.
    this.drift += (dt * speed * (0.25 + 0.75 * music.energy)) / DRIFT_SECONDS;
    if (this.drift >= 1 && params.length) {
      this.drift = 0;
      this.reroll(params[Math.floor(this.random() * params.length)], DRIFT_GLIDE);
    }

    for (const param of params) {
      const feature = param.sign * (music.features[param.feature] * 2 - 1);
      const goal = param.target * TARGET_PART + feature * (1 - TARGET_PART);
      param.value += (goal - param.value) * ease(dt * speed, param.glide);
    }
    this.x += (music.harmony.x - this.x) * ease(dt * speed, 1.2);
    this.y += (music.harmony.y - this.y) * ease(dt * speed, 1.2);
  }
}

// Aplica un desplazamiento sin salir de los límites. Evita los extremos, que
// suelen dejar la pantalla vacía, salvo que el usuario ya esté en uno.
export function evolve(base, offset, min, max) {
  const margin = (max - min) * 0.1;
  const end = offset > 0 ? Math.max(base, max - margin) : Math.min(base, min + margin);
  return base + Math.abs(offset) * (end - base);
}
