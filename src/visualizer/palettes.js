// Paletas de color. Se aplican encima de los efectos, sin cambiar los colores elegidos
// en los ajustes: con «Original» vuelven los de siempre.
// Cada una: id: [nombre, fondo, color principal, segundo, tercero, cuarto, quinto].
export const PALETTES = {
  'Cyberpunk': {
    neon: ['Lluvia de neón', '#07040f', '#ff2a6d', '#05d9e8', '#7700ff', '#f9f002', '#d1f7ff'],
    chrome: ['Cromo ácido', '#050805', '#c6ff00', '#ff00c8', '#00ffd0', '#5d00ff', '#f4ffe0'],
    alley: ['Callejón 2099', '#0a0612', '#ff6a00', '#00e5ff', '#ff0055', '#3d1a78', '#ffe29a'],
    implant: ['Implante', '#02070a', '#00fff0', '#ff003c', '#0066ff', '#13293d', '#e8ffff'],
    toxic: ['Residuo tóxico', '#060a02', '#39ff14', '#faff00', '#8a00ff', '#0b5d1e', '#eaffd0'],
    holo: ['Holograma roto', '#080414', '#8df9ff', '#ff71ce', '#b967ff', '#fffb96', '#01cdfe']
  },
  'Gaming': {
    arcade: ['Arcade 8 bits', '#050512', '#ffcc00', '#ff2e2e', '#00c2ff', '#39e639', '#ffffff'],
    pocket: ['Consola de bolsillo', '#0f1f0f', '#9bbc0f', '#8bac0f', '#306230', '#4f7a28', '#e0f8a0'],
    boss: ['Jefe final', '#0b0203', '#ff1a1a', '#ff8c00', '#7a0019', '#ffd166', '#fff3e0'],
    loot: ['Botín legendario', '#0c0714', '#ff9d00', '#a335ee', '#0070dd', '#1eff00', '#fff2cc'],
    rgb: ['Teclado RGB', '#040406', '#ff0040', '#00ff85', '#0080ff', '#ffea00', '#d400ff'],
    mana: ['Vida y maná', '#05060f', '#e4003a', '#1e6bff', '#6ef3ff', '#ffb000', '#ffffff']
  },
  'Fantasía': {
    dragon: ['Aliento de dragón', '#0d0402', '#ff4d00', '#ffc300', '#8f0d1b', '#2ec4b6', '#fff1c1'],
    elven: ['Bosque élfico', '#04100b', '#7bf1a8', '#f7e27d', '#1f7a5c', '#8ecae6', '#f5ffe8'],
    aurora: ['Aurora boreal', '#030b17', '#4dffb8', '#38a3ff', '#a259ff', '#ff6fd8', '#e6fff7'],
    potion: ['Poción prohibida', '#0c0514', '#b517ff', '#2dffb3', '#ff4fa3', '#4b1fa8', '#f3d9ff'],
    crystal: ['Cueva de cristal', '#060818', '#7de2ff', '#c77dff', '#5a7bff', '#ff9ee2', '#f4fbff'],
    phoenix: ['Fénix', '#100306', '#ff5e3a', '#ffd23f', '#e0004d', '#8c2bff', '#fff0d6']
  },
  'Potentes': {
    magma: ['Magma', '#080202', '#ff3c00', '#ffb700', '#b80000', '#5c0a0a', '#ffe9a8'],
    voltage: ['Alto voltaje', '#03040c', '#fff200', '#2b59ff', '#ffffff', '#0017a8', '#7df9ff'],
    blood: ['Sangre y acero', '#060607', '#e10600', '#b8c0cc', '#6b0f1a', '#4a5568', '#ffffff'],
    plasma: ['Plasma', '#08020f', '#f0f921', '#f89540', '#cc4778', '#7e03a8', '#3a1ad6'],
    nuclear: ['Amanecer nuclear', '#0a0500', '#ff8800', '#f6ff00', '#ff004c', '#004e64', '#fffbd1']
  },
  'Clásicas': {
    brand: ['k0ver', '#07050c', '#ffd60a', '#8f3dff', '#ff9d00', '#b98aff', '#e6d4ff'],
    sunset: ['Atardecer', '#12061a', '#ff7b54', '#ffb26b', '#c2336b', '#5c2a9d', '#ffe8b8'],
    ocean: ['Océano', '#020b16', '#00b4d8', '#0077b6', '#90e0ef', '#1b3a8f', '#e8fbff'],
    gold: ['Oro y negro', '#080705', '#d4af37', '#8c6a1c', '#f5e1a4', '#4d3a10', '#fffaf0'],
    vinyl: ['Vinilo de los 70', '#140b06', '#e07a1f', '#f2c14e', '#a63d2f', '#2f6f6a', '#f7ead0'],
    mono: ['Blanco y negro', '#060606', '#ffffff', '#8c8c8c', '#d0d0d0', '#404040', '#f2f2f2']
  },
  'Modernas': {
    nordic: ['Nórdica', '#10151c', '#88c0d0', '#d08770', '#5e81ac', '#a3be8c', '#eceff4'],
    candy: ['Caramelo', '#170d1a', '#ff8fab', '#a0e7e5', '#b4a7ff', '#ffd6a5', '#fff5fa'],
    terracotta: ['Terracota', '#14100d', '#e2725b', '#f2d0a4', '#7c9885', '#8b4a3c', '#fff6e9'],
    electric: ['Índigo eléctrico', '#07071a', '#6366f1', '#22d3ee', '#f472b6', '#312e81', '#eef2ff'],
    citrus: ['Cítrica', '#0a1208', '#d9f24b', '#ff9f1c', '#2ec27e', '#ff5d73', '#fbffe3']
  },
  'Innovadoras': {
    infrared: ['Infrarrojo', '#06031a', '#ff2e00', '#ffe600', '#00e1ff', '#5b00d6', '#ffffff'],
    oil: ['Mancha de aceite', '#08090f', '#ff5fa2', '#3affd0', '#ffd84d', '#5a4dff', '#e9f7ff'],
    deepsea: ['Bioluminiscente', '#01060d', '#00ffc8', '#0a7cff', '#c0ff3e', '#00405c', '#f0fffb'],
    mars: ['Colonia en Marte', '#120604', '#ff6b35', '#2ee6d6', '#a8320f', '#f7c59f', '#e8fffd'],
    xray: ['Rayos X', '#01050a', '#b8f3ff', '#3d8bff', '#e6fbff', '#0b3b75', '#ffffff'],
    glitch: ['Error del sistema', '#050505', '#00ff9c', '#ff00f7', '#ffffff', '#0011ff', '#fff700']
  }
};

const BY_ID = new Map(Object.values(PALETTES).flatMap((group) =>
  Object.entries(group).map(([id, [name, back, ...colors]]) => [id, { id, name, back, colors }])));

export const PALETTE_IDS = [...BY_ID.keys()];
export const getPalette = (id) => BY_ID.get(id) ?? null;

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const light = (hex) => {
  const [r, g, b] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Los ajustes de un efecto con los colores de la paleta, en una copia. Los fondos siguen
// siendo fondos.
export function paint(scene, settings, { back, colors }) {
  const fixed = {};
  let next = 0;
  for (const key of Object.keys(settings.fixed)) {
    fixed[key] = /Back$|Gap$/.test(key) ? back : colors[next++ % colors.length];
  }
  // Algunos efectos usan su primer color como fondo.
  const list = scene.colors && light(scene.colors[0]) < 0.02 ? [back, ...colors] : colors;
  const painted = Object.fromEntries(Object.keys(settings.colors).map((key, i) => [key, list[i]]));
  return { fixed, colors: painted };
}

// Para MilkDrop, que no deja elegir los colores: cada tono de la imagen pasa al de la
// paleta con la misma luz. Devuelve los valores de cada canal para el filtro de SVG.
export function rampOf({ back, colors }) {
  const steps = [back, ...[...colors].sort((a, b) => light(a) - light(b))].map(channels);
  return [0, 1, 2].map((channel) => steps.map((step) => step[channel].toFixed(3)).join(' '));
}
