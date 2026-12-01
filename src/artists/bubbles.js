// Coloca las burbujas de las listas. Con los mismos datos y el mismo espacio, el
// resultado es siempre igual: no usa números al azar.
const FILL = 0.5;       // parte del espacio que ocupan las burbujas
const MAX_RADIUS = 0.24; // respecto al lado menor
const GAP = 10;         // separación entre burbujas
const STEPS = 300;
const SETTLE = 300;     // pasos finales, solo para separarlas
const ATTEMPTS = 12;    // si no caben, se reducen todas por igual
const SHRINK = 0.92;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

// Cada mezcla se une a las listas de las que sale: "mix:sad+rock", a "mood:sad" y
// "style:rock". Solo si esas listas existen. Devuelve parejas de posiciones.
export function findLinks(lists) {
  const key = (list) => list.id.slice(list.kind.length + 1);
  return lists.flatMap((mix, i) => (mix.kind !== 'mix' ? [] : lists.flatMap((list, j) =>
    (list.kind !== 'mix' && (key(mix).startsWith(`${key(list)}+`) || key(mix).endsWith(`+${key(list)}`))
      ? [[i, j]] : []))));
}

// Separa las que se tocan y las mantiene dentro. Devuelve cuánto se solapaban.
// weight: cuánto cuesta moverlas, además de por su tamaño.
export function separate(nodes, width, height) {
  let overlap = 0;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 1;
      const excess = a.r + b.r + GAP - distance;
      if (excess <= 0) continue;
      overlap = Math.max(overlap, excess);
      // La grande se mueve menos.
      const massA = a.r * a.r * (a.weight ?? 1);
      const massB = b.r * b.r * (b.weight ?? 1);
      const share = massB / (massA + massB || 1);
      const ux = (dx || 1) / distance;
      const uy = dy / distance;
      a.x -= ux * excess * share;
      a.y -= uy * excess * share;
      b.x += ux * excess * (1 - share);
      b.y += uy * excess * (1 - share);
    }
  }
  for (const node of nodes) {
    const margin = node.r + GAP / 2;
    node.x = Math.min(Math.max(node.x, margin), width - margin);
    node.y = Math.min(Math.max(node.y, margin), height - margin);
  }
  return overlap;
}

function place(values, links, width, height, scale, starts) {
  const spread = Math.min(width, height) / 2;
  const nodes = values.map((value, i) => {
    const distance = Math.sqrt((i + 0.5) / values.length) * spread;
    return {
      r: Math.sqrt(value) * scale,
      x: starts[i]?.x ?? width / 2 + (Math.cos(i * GOLDEN_ANGLE) * distance * width) / (2 * spread),
      y: starts[i]?.y ?? height / 2 + (Math.sin(i * GOLDEN_ANGLE) * distance * height) / (2 * spread)
    };
  });
  // Si ya estaban colocadas, solo se separan: no se mueve todo por un cambio pequeño.
  const steps = starts.some(Boolean) ? 0 : STEPS;
  for (let step = 0; step < steps; step++) {
    const force = 1 - step / STEPS;
    for (const [i, j] of links) {
      const a = nodes[i];
      const b = nodes[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 1;
      const pull = (Math.max(0, distance - a.r - b.r - GAP * 3) / distance) * 0.04 * force;
      a.x += dx * pull;
      a.y += dy * pull;
      b.x -= dx * pull;
      b.y -= dy * pull;
    }
    // Hacia el centro, con menos fuerza a lo largo del lado mayor.
    for (const node of nodes) {
      node.x += (width / 2 - node.x) * 0.02 * force * Math.min(1, height / width);
      node.y += (height / 2 - node.y) * 0.02 * force * Math.min(1, width / height);
    }
    separate(nodes, width, height);
  }
  let overlap = Infinity;
  for (let step = 0; step < SETTLE && overlap > 0.5; step++) overlap = separate(nodes, width, height);
  return { nodes, fits: overlap < GAP / 2 };
}

// Centra el conjunto: deja el mismo aire a los dos lados, y arriba y abajo.
function center(nodes, width, height) {
  for (const [axis, size] of [['x', width], ['y', height]]) {
    const start = Math.min(...nodes.map((node) => node[axis] - node.r));
    const end = Math.max(...nodes.map((node) => node[axis] + node.r));
    const shift = (size - start - end) / 2;
    for (const node of nodes) node[axis] += shift;
  }
}

// El área de cada burbuja es proporcional a su valor. starts: dónde estaba cada una,
// si ya estaba. Devuelve [{ x, y, r }].
export function layoutBubbles(values, links, width, height, starts = []) {
  if (!values.length) return [];
  const total = values.reduce((sum, value) => sum + value, 0);
  let scale = Math.min(
    Math.sqrt((width * height * FILL) / (Math.PI * total)),
    (Math.min(width, height) * MAX_RADIUS) / Math.sqrt(Math.max(...values))
  );
  let result;
  for (let i = 0; i < ATTEMPTS; i++) {
    result = place(values, links, width, height, scale, starts);
    if (result.fits) break;
    scale *= SHRINK;
  }
  center(result.nodes, width, height);
  return result.nodes;
}
