// Catálogo de shaders de Paper Shaders.
// params: uniform -> [etiqueta, valor, mín, máx, paso?] o { label, value, options? }.
// routes: reacción inicial al audio -> [banda, parámetro, cantidad (-1..1)].
// Para añadir un shader, basta con una entrada nueva: el panel se genera solo.
import { evolve } from './evolution.js';
import * as P from '../../node_modules/@paper-design/shaders/dist/index.js';

const BACK = { u_colorBack: ['Fondo', '#07050c'] };

export const SCENES = {
  neuro: {
    name: 'Red neuronal', fragment: P.neuroNoiseFragmentShader, sizing: 'pattern',
    fixed: { u_colorFront: ['Brillo', '#ffd60a'], u_colorMid: ['Color principal', '#8f3dff'], ...BACK },
    params: {
      u_brightness: ['Luminosidad', 0.1, 0, 1],
      u_contrast: ['Contraste de la red', 0.3, 0, 1]
    },
    routes: [['bass', 'u_brightness', 0.6], ['beat', 'scale', 0.06], ['treble', 'u_contrast', 0.3]]
  },
  godrays: {
    name: 'Rayos de luz', fragment: P.godRaysFragmentShader, sizing: 'object', noise: true,
    colors: ['#ffd60a', '#8f3dff', '#ff9d00', '#4a12b8'],
    fixed: { u_colorBloom: ['Resplandor', '#b98aff'], ...BACK },
    params: {
      u_intensity: ['Intensidad', 0.5, 0, 1],
      u_density: ['Densidad', 0.3, 0, 1],
      u_spotty: ['Fragmentación', 0.3, 0, 1],
      u_bloom: ['Mezcla del resplandor', 0.4, 0, 1],
      u_midSize: ['Tamaño del centro', 0.2, 0, 1],
      u_midIntensity: ['Brillo del centro', 0.4, 0, 1]
    },
    routes: [['bass', 'u_midSize', 0.5], ['level', 'u_intensity', 0.5], ['treble', 'u_bloom', 0.5]]
  },
  warp: {
    name: 'Fluido', fragment: P.warpFragmentShader, sizing: 'pattern', noise: true,
    colors: ['#07050c', '#ffd60a', '#8f3dff', '#e6d4ff'],
    params: {
      u_proportion: ['Proporción', 0.45, 0, 1],
      u_softness: ['Suavidad', 1, 0, 1],
      u_shape: { label: 'Patrón', value: 0, options: { Cuadros: 0, Rayas: 1, Borde: 2 } },
      u_shapeScale: ['Escala del patrón', 0.1, 0, 1],
      u_distortion: ['Distorsión', 0.25, 0, 1],
      u_swirl: ['Remolino', 0.6, 0, 1],
      u_swirlIterations: ['Capas de remolino', 10, 2, 20, 1]
    },
    routes: [['bass', 'u_distortion', 0.3], ['mid', 'u_proportion', 0.2], ['beat', 'scale', 0.06]]
  },
  mesh: {
    name: 'Degradado líquido', fragment: P.meshGradientFragmentShader, sizing: 'object',
    colors: ['#ffd60a', '#240046', '#ff8a00', '#8f3dff'],
    params: {
      u_distortion: ['Distorsión', 0.5, 0, 1],
      u_swirl: ['Remolino', 0.2, 0, 1],
      u_grainMixer: ['Grano en bordes', 0, 0, 1],
      u_grainOverlay: ['Grano general', 0, 0, 1]
    },
    routes: [['bass', 'u_distortion', 0.5], ['mid', 'u_swirl', 0.5], ['treble', 'u_grainMixer', 0.2]]
  },
  metaballs: {
    name: 'Burbujas', fragment: P.metaballsFragmentShader, sizing: 'object', noise: true,
    colors: ['#ffd60a', '#8f3dff', '#ff9d00', '#4a12b8'], fixed: BACK,
    params: {
      u_count: ['Cantidad', 10, 1, 20],
      u_size: ['Tamaño', 0.6, 0, 1]
    },
    routes: [['bass', 'u_size', 0.4], ['treble', 'u_count', 0.4], ['beat', 'scale', 0.08]]
  },
  smokering: {
    name: 'Anillo de humo', fragment: P.smokeRingFragmentShader, sizing: 'object', noise: true,
    colors: ['#ffffff', '#ffd60a', '#8f3dff'], fixed: BACK,
    params: {
      u_thickness: ['Grosor', 0.4, 0.01, 1],
      u_radius: ['Radio', 0.25, 0, 1],
      u_innerShape: ['Relleno interior', 0.7, 0, 4],
      u_noiseScale: ['Escala del humo', 2, 0.01, 5],
      u_noiseIterations: ['Detalle', 6, 1, 8, 1]
    },
    routes: [['bass', 'u_radius', 0.2], ['mid', 'u_thickness', 0.4], ['beat', 'scale', 0.08]]
  },
  swirl: {
    name: 'Espiral de color', fragment: P.swirlFragmentShader, sizing: 'object',
    colors: ['#ffd60a', '#e6d4ff', '#8f3dff'], fixed: BACK,
    params: {
      u_bandCount: ['Bandas', 4, 0, 15, 1],
      u_twist: ['Torsión', 0.3, 0, 1],
      u_center: ['Centro', 0.2, 0, 1],
      u_proportion: ['Proporción', 0.5, 0, 1],
      u_softness: ['Suavidad', 0.2, 0, 1],
      u_noise: ['Ruido', 0.2, 0, 1],
      u_noiseFrequency: ['Frecuencia del ruido', 0.4, 0, 1]
    },
    routes: [['bass', 'u_twist', 0.3], ['mid', 'u_noise', 0.4], ['treble', 'u_softness', 0.4]]
  },
  spiral: {
    name: 'Espiral de tinta', fragment: P.spiralFragmentShader, sizing: 'pattern', scale: 1.3,
    fixed: { u_colorFront: ['Tinta', '#ffd60a'], ...BACK },
    params: {
      u_density: ['Densidad', 0.5, 0, 1],
      u_distortion: ['Distorsión', 0.1, 0, 1],
      u_strokeWidth: ['Grosor', 0.4, 0, 1],
      u_strokeTaper: ['Afinado', 0, 0, 1],
      u_strokeCap: ['Grosor del centro', 0.2, 0, 1],
      u_noise: ['Ruido', 0.1, 0, 1],
      u_noiseFrequency: ['Frecuencia del ruido', 0.3, 0, 1],
      u_softness: ['Suavidad', 0.1, 0, 1]
    },
    routes: [['bass', 'u_strokeWidth', 0.35], ['mid', 'u_distortion', 0.4], ['treble', 'u_noise', 0.4]]
  },
  voronoi: {
    name: 'Células', fragment: P.voronoiFragmentShader, sizing: 'pattern', noise: true,
    colors: ['#ffd60a', '#8f3dff', '#ff7a00'],
    fixed: { u_colorGlow: ['Resplandor', '#ffffff'], u_colorGap: ['Separación', '#07050c'] },
    params: {
      u_stepsPerColor: ['Tonos por color', 2, 1, 3, 1],
      u_distortion: ['Distorsión', 0.3, 0, 0.5],
      u_gap: ['Ancho de separación', 0.03, 0, 0.1],
      u_glow: ['Intensidad del resplandor', 0.1, 0, 1]
    },
    routes: [['bass', 'u_glow', 0.8], ['mid', 'u_gap', 0.4], ['beat', 'scale', 0.06]]
  },
  dots: {
    name: 'Puntos en órbita', fragment: P.dotOrbitFragmentShader, sizing: 'pattern', noise: true,
    colors: ['#ffd60a', '#8f3dff', '#ff9d00', '#4a12b8'], fixed: BACK,
    params: {
      u_stepsPerColor: ['Tonos por color', 2, 1, 4, 1],
      u_size: ['Tamaño', 0.4, 0, 1],
      u_sizeRange: ['Variación de tamaño', 0.2, 0, 1],
      u_spreading: ['Amplitud de órbita', 0.6, 0, 1]
    },
    routes: [['bass', 'u_size', 0.6], ['treble', 'u_sizeRange', 0.5], ['beat', 'scale', 0.06]]
  },
  grain: {
    name: 'Formas con grano', fragment: P.grainGradientFragmentShader, sizing: 'object', noise: true,
    colors: ['#ffd60a', '#ff7a00', '#8f3dff'], fixed: BACK,
    params: {
      u_shape: {
        label: 'Forma', value: 5,
        options: { Onda: 1, Puntos: 2, Truchet: 3, Esquinas: 4, Ondulación: 5, Mancha: 6, Esfera: 7 }
      },
      u_softness: ['Suavidad', 0.6, 0, 1],
      u_intensity: ['Distorsión', 0.3, 0, 1],
      u_noise: ['Grano', 0.2, 0, 1]
    },
    routes: [['bass', 'u_intensity', 0.6], ['treble', 'u_noise', 0.4], ['beat', 'scale', 0.06]]
  },
  panels: {
    name: 'Paneles 3D', fragment: P.colorPanelsFragmentShader, sizing: 'object',
    colors: ['#ffd60a', '#8f3dff', '#ff9d00', '#4a12b8'], fixed: BACK,
    params: {
      u_density: ['Densidad', 3, 0.25, 7],
      u_angle1: ['Ángulo 1', 0, -1, 1],
      u_angle2: ['Ángulo 2', 0, -1, 1],
      u_length: ['Longitud', 1.1, 0, 3],
      u_edges: { label: 'Resaltar bordes', value: true },
      u_blur: ['Desenfoque', 0, 0, 0.5],
      u_fadeIn: ['Fundido interior', 0.8, 0, 1],
      u_fadeOut: ['Fundido exterior', 0.3, 0, 1],
      u_gradient: ['Degradado', 0.3, 0, 1]
    },
    routes: [['bass', 'u_length', 0.3], ['mid', 'u_angle1', 0.25], ['treble', 'u_blur', 0.4]]
  }
};

// Parámetros comunes a todos los shaders.
export const COMMON = {
  scale: ['Escala', 1, 0.2, 4],
  rotation: ['Rotación', 0, 0, 360]
};

// La evolución mueve poco estos dos: afectan a toda la imagen.
const EVOLVE_LIMIT = { scale: 0.15, rotation: 0.1 };

export const isRange = (spec) => Array.isArray(spec);

// Los valores enteros (paso 1) no se modulan: darían saltos.
export function modulationTargets(scene) {
  return Object.fromEntries(
    Object.entries({ ...scene.params, ...COMMON })
      .filter(([, spec]) => isRange(spec) && spec[4] !== 1)
      .map(([key, spec]) => [spec[0], key])
  );
}

export function sceneDefaults(scene) {
  const params = {};
  for (const [key, spec] of Object.entries(scene.params)) {
    params[key] = isRange(spec) ? spec[1] : spec.value;
  }
  const fixed = {};
  for (const [key, [, color]] of Object.entries(scene.fixed ?? {})) fixed[key] = color;
  const palette = scene.colors ?? [];
  const colors = {};
  if (palette.length) {
    for (let i = 0; i < 5; i++) colors[`c${i}`] = palette[i % palette.length];
  }
  const routes = {};
  scene.routes.forEach(([band, target, amount], i) => {
    routes[`r${i}`] = { band, target, amount };
  });
  return {
    params, fixed, colors, routes,
    colorsCount: palette.length,
    scale: scene.scale ?? COMMON.scale[1],
    rotation: COMMON.rotation[1],
    speed: 0.6,
    audioSpeed: 1.2
  };
}

function buildUniforms(scene, settings, audio, noise, offsets = {}) {
  const values = { ...settings.params, scale: settings.scale, rotation: settings.rotation };
  if (audio) {
    const specs = { ...scene.params, ...COMMON };
    // Primero la evolución, que es lenta; encima, la reacción de cada conexión.
    for (const [key, offset] of Object.entries(offsets)) {
      if (!isRange(specs[key])) continue;
      const [, , min, max] = specs[key];
      values[key] = evolve(values[key], offset * (EVOLVE_LIMIT[key] ?? 1), min, max);
    }
    for (const { band, target, amount } of Object.values(settings.routes)) {
      const spec = specs[target];
      if (!isRange(spec)) continue;
      const [, , min, max] = spec;
      const moved = values[target] + amount * (audio[band] ?? 0) * (max - min);
      values[target] = Math.min(max, Math.max(min, moved));
    }
  }

  const { scale, rotation, ...uniforms } = values;
  const sizing = scene.sizing === 'pattern' ? P.defaultPatternSizing : P.defaultObjectSizing;
  Object.assign(uniforms, {
    u_fit: P.ShaderFitOptions[sizing.fit],
    u_scale: scale,
    u_rotation: rotation,
    u_offsetX: sizing.offsetX,
    u_offsetY: sizing.offsetY,
    u_originX: sizing.originX,
    u_originY: sizing.originY,
    u_worldWidth: sizing.worldWidth,
    u_worldHeight: sizing.worldHeight
  });
  for (const [key, color] of Object.entries(settings.fixed)) {
    uniforms[key] = P.getShaderColorFromString(color);
  }
  if (scene.colors) {
    uniforms.u_colors = Object.values(settings.colors)
      .slice(0, settings.colorsCount)
      .map((color) => P.getShaderColorFromString(color));
    uniforms.u_colorsCount = settings.colorsCount;
  }
  if (scene.noise) uniforms.u_noiseTexture = noise;
  return uniforms;
}

export class PaperRenderer {
  constructor(parent) {
    this.parent = parent;
    this.sceneId = null; // efecto montado: puede no ser aún el elegido en el panel
    this.mount = null;
    this.time = 0;
    this.token = 0;
    this.noise = P.getShaderNoiseTexture();
  }

  async show(id, settings, maxPixels) {
    const scene = SCENES[id];
    const token = ++this.token;
    if (scene.noise) await this.noise.decode();
    if (token !== this.token) return; // se cambió de efecto mientras cargaba
    this.mount?.dispose();
    this.mount = null;
    this.sceneId = id;
    // Velocidad 0: dibuja el bucle de la app, así hay un solo render por frame.
    this.mount = new P.ShaderMount(
      this.parent, scene.fragment, buildUniforms(scene, settings, null, this.noise),
      undefined, 0, this.time, 1, maxPixels
    );
  }

  hide() {
    this.token++;
    this.mount?.dispose();
    this.mount = null;
  }

  setMaxPixels(count) {
    this.mount?.setMaxPixelCount(count);
  }

  render(dt, settings, audio, offsets) {
    if (!this.mount) return;
    this.time += dt * 1000 * (settings.speed + settings.audioSpeed * audio.level);
    // Se asigna el tiempo sin setFrame(), que provocaría un segundo render.
    // Es un campo interno: por eso la versión está fijada en package.json.
    this.mount.currentFrame = this.time;
    this.mount.setUniforms(buildUniforms(
      SCENES[this.sceneId], settings, audio, this.noise, offsets
    ));
  }
}
