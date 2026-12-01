// Motor MilkDrop (Butterchurn). Sus ~3 MB solo se cargan al elegirlo.
const LIB = '../../node_modules/';
const PACKS = ['', 'Extra', 'Extra2', 'MD1'].map((suffix) => `butterchurnPresets${suffix}`);

export const MILKDROP_DEFAULTS = {
  preset: '',
  auto: true,
  seconds: 30,
  blend: 2.7,
  reaction: 1,
  zoom: 1,
  rotation: 0,
  warp: 1,
  wave: 1
};

// Cuánto puede mover la evolución cada ajuste. Son valores pequeños porque
// en MilkDrop el movimiento se acumula de un frame a otro.
export const MILKDROP_EVOLVE = { zoom: 0.015, rotation: 0.025, warp: 0.8, wave: 0.5, reaction: 0.4 };

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = resolve;
    el.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.head.append(el);
  });
}

export class MilkdropRenderer {
  constructor(canvas, audio, settings) {
    this.canvas = canvas;
    this.audio = audio;
    this.settings = settings;
    this.presets = {};
    this.names = [];
    this.viz = null;
    this.loading = null;
    this.offsets = {};
    this.speed = 1; // la cambia render()
    this.clock = 0; // el tiempo de los presets: pasa más o menos deprisa
    let pace = 1;
    const value = (key) => settings[key] + (this.offsets[key] ?? 0) * MILKDROP_EVOLVE[key];

    // Se ejecutan antes y después de las ecuaciones de cada preset. MilkDrop
    // reinicia sus variables en cada frame, así que los cambios no se acumulan.
    window.k0verBefore = (a) => {
      pace = a.time > 0 ? this.clock / a.time : 1;
      a.time = this.clock;
      if (audio.milkdrop) Object.assign(a, audio.milkdrop); // Sync activado
      const reaction = Math.max(0, value('reaction'));
      for (const key of ['bass', 'mid', 'treb', 'bass_att', 'mid_att', 'treb_att']) {
        a[key] = Math.max(0, 1 + (a[key] - 1) * reaction);
      }
    };
    window.k0verAfter = (a) => {
      // Son movimientos por frame: con la velocidad, cada frame avanza más o menos.
      const { speed } = this;
      a.zoom = Math.max(0.01, a.zoom * value('zoom')) ** speed;
      a.rot = (a.rot + value('rotation')) * speed;
      a.warp *= Math.max(0, value('warp')) * speed;
      a.dx *= speed;
      a.dy *= speed;
      a.warpanimspeed *= pace; // así usa también este tiempo
      a.wave_a *= Math.max(0, value('wave'));
    };
  }

  load() {
    this.loading ??= this.init().catch((err) => {
      this.loading = null; // permite reintentar
      throw err;
    });
    return this.loading;
  }

  async init() {
    await Promise.all([
      loadScript(`${LIB}butterchurn/lib/butterchurn.min.js`),
      ...PACKS.map((pack) => loadScript(`${LIB}butterchurn-presets/lib/${pack}.min.js`))
    ]);
    for (const name of PACKS) {
      const pack = window[name].default ?? window[name];
      Object.assign(this.presets, pack.getPresets());
    }
    this.names = Object.keys(this.presets).sort((a, b) => a.localeCompare(b));
    const lib = window.butterchurn.default ?? window.butterchurn;
    const { width, height } = this.canvas;
    this.viz = lib.createVisualizer(this.audio.ctx, this.canvas, {
      width, height, pixelRatio: 1, textureRatio: 1
    });
    this.viz.connectAudio(this.audio.output);
  }

  resize(width, height) {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.viz?.setRendererSize(width, height);
  }

  setPreset(requested, blend) {
    const name = this.presets[requested] ? requested : this.randomName();
    const source = this.presets[name];
    this.settings.preset = name;
    this.viz.loadPreset({
      ...source,
      // loadPreset modifica estas listas: se copian para no tocar el original.
      shapes: source.shapes.map((shape) => ({ ...shape })),
      waves: source.waves.map((wave) => ({ ...wave })),
      frame_eqs_str: `k0verBefore(a);${source.frame_eqs_str ?? ''};k0verAfter(a);`
    }, blend);
  }

  randomName() {
    const others = this.names.filter((name) => name !== this.settings.preset);
    return others[Math.floor(Math.random() * others.length)];
  }

  render(dt, speed) {
    this.speed = speed;
    this.clock += dt * speed;
    this.viz.render();
  }
}
