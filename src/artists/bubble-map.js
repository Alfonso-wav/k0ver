// Las listas como burbujas: calcula cómo se mueven y pone encima los botones con sus
// nombres. El dibujo está en orbs.js y las posiciones de partida, en bubbles.js.
import { findLinks, layoutBubbles, separate } from './bubbles.js';
import { createFlat, createOrbs } from './orbs.js';

const MIN_LABEL = 11; // px
const MAX_LABEL = 24;
const SPRING = 26;    // con qué fuerza vuelve cada burbuja a su sitio
const DRAG = 3.2;     // freno
const MAX_SPEED = 2200; // px/s
const FLOAT = 3;      // cuánto flotan, en px. Es menos que la separación entre ellas
const SWELL = 1.05;   // al pasar el ratón
const GRAB = 45;      // con qué rapidez sigue al ratón la que se arrastra
const GRAB_WEIGHT = 8; // y cuánto les cuesta moverla a las demás
const CONTACTS = 4;   // veces que se revisan los choques en cada paso
const PULL = 0.3;     // cuánto siguen las burbujas unidas a la que se arrastra
const CLICK = 6;      // px: si se mueve más, es arrastrar
const LOOK = 0.34;    // cuánto se inclinan hacia el ratón
const SCREEN = 0.43;  // a qué altura está la pantalla de la esfera (ver orbs.js)
const ENTER = 35;     // ms entre una burbuja y la siguiente, al aparecer
const IDLE = 3000;    // ms sin usarlas: se dibujan la mitad de fotogramas
const IDLE_FRAME = 30;
const MAX_SCALE = 2;
const MIN_SCALE = 0.75;
const SLOW_FRAME = 26; // ms de media: se baja la resolución
const SAMPLES = 40;
const HINT = 'Clic: reproducir en aleatorio · Clic derecho: ver la lista';

const still = matchMedia('(prefers-reduced-motion: reduce)');

// Se acerca a un valor igual de rápido con cualquier número de fotogramas.
const approach = (from, to, speed, dt) => to + (from - to) * Math.exp(-speed * dt);

// Escribe el nombre y el número si caben en la pantalla octogonal. Si no, solo uno.
function fitLabel(label, r) {
  const [title, count] = label.children;
  label.style.width = `${r * 1.34}px`;
  const largest = Math.min(MAX_LABEL, Math.max(MIN_LABEL, Math.floor(r * 0.22)));
  for (const [showTitle, showCount] of [[true, true], [true, false], [false, true]]) {
    label.hidden = false;
    title.hidden = !showTitle;
    count.hidden = !showCount;
    for (let size = largest; size >= MIN_LABEL; size--) {
      label.style.fontSize = `${size}px`;
      if (label.scrollWidth <= label.clientWidth && label.offsetHeight <= r * 0.84) return;
    }
  }
  label.hidden = true;
}

// el y plural: las utilidades de app.js. onPlay(lista): se ha pulsado una burbuja;
// espera a que suene y devuelve si ha ido bien. onOpen(lista): con el botón derecho.
// -> { root, update(listas) }. Se usa siempre el mismo: conserva las posiciones.
export function createBubbleMap({ el, plural, onPlay, onOpen }) {
  let canvas = el('canvas');
  const layer = el('div.nodes');
  const tip = el('div.tip', { hidden: true }, el('strong'), el('span'), el('small'), el('em'));
  const root = el('div.bubbles', {}, canvas, layer, tip);
  const known = new Map(); // id de la lista -> nodo
  const pointer = { x: 0, y: 0, on: 0, inside: false };
  let orbs = null;
  let nodes = [];
  let links = [];
  let width = 0;
  let height = 0;
  let active = null;
  let loading = null; // la lista que se está preparando
  let next = null;    // la última que se ha pulsado mientras tanto: suena después
  let started = null; // la que acaba de empezar a sonar, hasta que se deja de señalar
  let drag = null;
  let tipSize = [0, 0];
  let request = 0;
  let last = 0;
  let lastInput = 0;
  let scale = 0;
  let samples = [];

  /* ---------- Dibujo ---------- */

  function resizeCanvas() {
    scale ||= Math.min(MAX_SCALE, Math.max(1.5, devicePixelRatio));
    orbs.resize(width, height, scale);
  }

  // Si se pierde la tarjeta gráfica, sigue sin ella. Un lienzo no puede cambiar de tipo.
  function useFlat() {
    const other = el('canvas');
    canvas.replaceWith(other);
    canvas = other;
    orbs = createFlat(canvas);
    if (width) resizeCanvas();
    wake();
  }

  function prepare() {
    if (orbs) return;
    try {
      orbs = createOrbs(canvas);
      canvas.addEventListener('webglcontextlost', useFlat, { once: true });
    } catch (err) {
      console.error('Burbujas:', err.message);
      useFlat();
    }
  }

  // Si va lento, baja la resolución.
  function measure(ms) {
    samples.push(ms);
    if (samples.length < SAMPLES) return;
    const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
    samples = [];
    if (average < SLOW_FRAME || scale <= MIN_SCALE) return;
    scale = Math.max(MIN_SCALE, scale * 0.8);
    resizeCanvas();
  }

  /* ---------- Movimiento ---------- */

  // Mientras se prepara, la burbuja gira deprisa. Si se pulsan varias, solo la última.
  const isBusy = (node) => node === (next ?? loading);

  function move(now, dt) {
    const time = now / 1000;
    const pulled = new Map();
    if (drag?.moved) {
      const { node } = drag;
      for (const { a, b } of links) {
        const other = a === node ? b : b === node ? a : null;
        if (other) pulled.set(other, [(node.x - node.home.x) * PULL, (node.y - node.home.y) * PULL]);
      }
    }
    const before = nodes.map(({ x, y }) => [x, y]);
    for (const node of nodes) {
      const target = now < node.enter ? 0 : node.size * (1 + (SWELL - 1) * node.hot);
      // Al aparecer se pasa un poco de tamaño y vuelve, como un muelle.
      node.grow += ((target - node.r) * 130 - node.grow * 15) * dt;
      node.r = Math.max(0, node.r + node.grow * dt);
      const held = Boolean(drag?.moved && drag.node === node);
      node.weight = held ? GRAB_WEIGHT : 1;
      if (held) { // va hacia el ratón, pero no atraviesa a las que no tienen adónde ir
        node.x = approach(node.x, drag.x, GRAB, dt);
        node.y = approach(node.y, drag.y, GRAB, dt);
        continue;
      }
      const [pullX, pullY] = pulled.get(node) ?? [0, 0];
      const phase = node.seed * Math.PI * 2;
      const toX = node.home.x + pullX + Math.sin(time * 0.7 + phase) * FLOAT;
      const toY = node.home.y + pullY + Math.cos(time * 0.9 + phase * 3) * FLOAT;
      node.vx += ((toX - node.x) * SPRING - node.vx * DRAG) * dt;
      node.vy += ((toY - node.y) * SPRING - node.vy * DRAG) * dt;
      node.x += node.vx * dt;
      node.y += node.vy * dt;
    }
    for (let i = 0; i < CONTACTS && separate(nodes, width, height) > 0.5; i++);
    // La velocidad sale de lo que se ha movido de verdad: así, los choques empujan.
    nodes.forEach((node, i) => {
      const vx = (node.x - before[i][0]) / dt;
      const vy = (node.y - before[i][1]) / dt;
      const limit = Math.min(1, MAX_SPEED / (Math.hypot(vx, vy) || 1));
      node.vx = vx * limit;
      node.vy = vy * limit;
    });
  }

  function animate(now, dt) {
    const near = active && new Set([active, ...links
      .filter(({ a, b }) => a === active || b === active).flatMap(({ a, b }) => [a, b])]);
    const ease = still.matches ? 1000 : 10;
    pointer.on = approach(pointer.on, pointer.inside && !still.matches ? 1 : 0, 5, dt);
    for (const node of nodes) {
      node.hot = approach(node.hot, node === active || isBusy(node) ? 1 : 0, ease, dt);
      node.dim = approach(node.dim, near && !near.has(node) ? 1 : 0, ease, dt);
      if (still.matches) {
        Object.assign(node, { x: node.home.x, y: node.home.y, r: node.size });
        continue;
      }
      // Miran hacia el ratón. Si no está, se balancean un poco.
      const dx = pointer.x - node.x;
      const dy = pointer.y - node.y;
      const distance = Math.hypot(dx, dy) + 160;
      const sway = now / 1000 + node.seed * 20;
      const lookX = pointer.on * (dx / distance) + (1 - pointer.on) * Math.sin(sway * 0.6) * 0.45;
      const lookY = pointer.on * (-dy / distance) + (1 - pointer.on) * Math.cos(sway * 0.5) * 0.45;
      node.look[0] = approach(node.look[0], lookX * LOOK, 6, dt);
      node.look[1] = approach(node.look[1], lookY * LOOK, 6, dt);
      const way = node.seed < 0.5 ? -1 : 1;
      node.spin += (way * (0.12 + 1.5 * node.hot + (isBusy(node) ? 5 : 0)) + node.vx / Math.max(node.r, 20) * 0.5) * dt;
    }
    for (const link of links) {
      const on = link.a === active || link.b === active;
      link.hot = approach(link.hot, on ? 1 : 0, ease, dt);
      link.dim = approach(link.dim, active && !on ? 1 : 0, ease, dt);
    }
  }

  function placeButtons() {
    for (const { button, label, x, y, r, size, look } of nodes) {
      if (!size) continue;
      button.style.transform = `translate(${x - size}px, ${y - size}px) scale(${r / size})`;
      // El texto está en la pantalla de la esfera, que se inclina con ella.
      const shift = (SCREEN * size) / Math.hypot(look[0], look[1], 1);
      label.style.transform = `translate(${look[0] * shift}px, ${-look[1] * shift}px)`;
    }
  }

  // Encima de la burbuja, o debajo si no cabe, y sin salirse por los lados.
  function placeTip() {
    if (!active || tip.hidden) return;
    const { x, y, r } = active;
    const [tipWidth, tipHeight] = tipSize;
    const left = Math.max(0, Math.min(x - tipWidth / 2, width - tipWidth));
    const above = y - r - tipHeight - 12;
    const top = above >= 0 ? above : y + r + 12;
    tip.style.transform = `translate(${left}px, ${top}px)`;
  }

  function frame(now) {
    request = 0;
    if (!root.isConnected || !width || !orbs) return;
    const passed = now - last;
    const idle = now - lastInput > IDLE && nodes.every((node) => now > node.enter + IDLE);
    if (!still.matches) {
      request = requestAnimationFrame(frame);
      if (idle && passed < IDLE_FRAME) return;
    }
    last = now;
    if (idle) samples = [];
    else if (passed > 0 && passed < 200) measure(passed);
    const dt = Math.min(Math.max(passed, 1), 33) / 1000;
    if (!still.matches) {
      move(now, dt / 2); // dos pasos cortos: los choques salen mejor
      move(now, dt / 2);
    }
    animate(now, still.matches ? 1 : dt);
    placeButtons();
    placeTip();
    orbs.draw({ nodes, links, pointer, time: still.matches ? 1 : (now / 1000) % 3600 });
  }

  // Sin animaciones solo se dibuja cuando cambia algo.
  function wake() {
    lastInput = performance.now();
    if (request) return;
    last = lastInput;
    request = requestAnimationFrame(frame);
  }

  /* ---------- Ratón y teclado ---------- */

  // Destaca una burbuja y las que están unidas a ella. Con null, ninguna.
  function activate(node) {
    if (node !== active) started = null;
    active = node;
    tip.hidden = !node || Boolean(drag?.moved);
    if (node) {
      const { title, total, songs, artists } = node.list;
      const [name, count, about, hint] = tip.children;
      name.textContent = title;
      count.textContent = plural(total, 'canción', 'canciones') +
        (songs.length < total ? ` · la lista de hoy tiene ${songs.length}` : '');
      about.textContent = artists.slice(0, 4).join(', ');
      hint.textContent = isBusy(node) ? 'Preparando…' : node === started ? '▶ Suena en aleatorio' : HINT;
      tipSize = [tip.offsetWidth, tip.offsetHeight];
    }
    wake();
  }

  // Con el teclado se destaca la que tiene el foco. Con el ratón no: se quedaría fija.
  const focused = () => nodes.find(({ button }) => button.matches(':focus-visible')) ?? null;

  async function start(node) {
    started = null;
    if (loading) {
      next = node === loading ? null : node;
      activate(active);
      return;
    }
    for (loading = node; loading; loading = next, next = null) {
      activate(active);
      const ok = await onPlay(loading.list);
      if (ok && !next && loading === active) started = loading;
    }
    activate(active);
  }

  function locate(e) {
    const box = root.getBoundingClientRect();
    pointer.x = e.clientX - box.left;
    pointer.y = e.clientY - box.top;
    pointer.inside = true;
    wake();
  }
  root.addEventListener('pointermove', locate);

  // En toda la ventana: al arrastrar deprisa, el ratón se sale de la burbuja.
  function drop() {
    if (!drag) return;
    const { node } = drag;
    drag = null;
    activate(node.button.matches(':hover') ? node : focused());
  }
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!(e.buttons & 1)) { // se ha soltado fuera de la ventana
      drop();
      return;
    }
    locate(e);
    if (!drag.moved && Math.hypot(pointer.x - drag.startX, pointer.y - drag.startY) > CLICK) {
      drag.moved = drag.node.dragged = true;
      tip.hidden = true;
    }
    drag.x = pointer.x + drag.offsetX;
    drag.y = pointer.y + drag.offsetY;
  });
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, drop);
  root.addEventListener('pointerleave', () => { pointer.inside = false; });

  function createNode({ id, kind }) {
    const label = el('span', {}, el('strong'), el('small'));
    const button = el('button.bubble', { data: { key: `open ${id}` } }, label);
    const node = {
      button, label, kind, list: null, fitted: '', dragged: false,
      x: 0, y: 0, vx: 0, vy: 0, r: 0, grow: 0, size: 0, home: null, enter: 0, weight: 1,
      look: [0, 0], spin: 0, hot: 0, dim: 0,
      seed: [...id].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) % 997, 7) / 997
    };
    button.onpointerenter = () => { if (!drag) activate(node); };
    button.onpointerleave = () => { if (!drag) activate(focused()); };
    button.onfocus = () => { if (button.matches(':focus-visible')) activate(node); };
    button.onblur = () => { if (!drag && active === node && !button.matches(':hover')) activate(null); };
    button.onpointerdown = (e) => {
      node.dragged = false;
      if (e.button !== 0 || still.matches) return;
      locate(e);
      drag = {
        node, moved: false, x: node.x, y: node.y,
        startX: pointer.x, startY: pointer.y, offsetX: node.x - pointer.x, offsetY: node.y - pointer.y
      };
    };
    // Al soltarla después de arrastrarla también hay un clic. Con el teclado, detail es 0.
    button.onclick = (e) => { if (!node.dragged || e.detail === 0) start(node); };
    // También con la tecla de menú.
    button.oncontextmenu = (e) => {
      e.preventDefault();
      if (!drag?.moved) onOpen(node.list);
    };
    return node;
  }

  /* ---------- Listas y tamaño ---------- */

  // Parte de donde están, si ya estaban: así, un cambio pequeño no lo mueve todo.
  function arrange() {
    if (!width || !nodes.length) return;
    const places = layoutBubbles(
      nodes.map(({ list }) => list.total),
      links.map(({ a, b }) => [nodes.indexOf(a), nodes.indexOf(b)]),
      width, height, nodes.map(({ home }) => home)
    );
    const now = performance.now();
    let entering = 0;
    places.forEach(({ x, y, r }, i) => {
      const node = nodes[i];
      if (!node.home) { // aparece desde el centro
        Object.assign(node, {
          x: width / 2 + (x - width / 2) * 0.45,
          y: height / 2 + (y - height / 2) * 0.45,
          vx: 0, vy: 0, r: 0, grow: 0, enter: now + entering++ * ENTER
        });
      }
      node.home = { x, y };
      node.size = r;
      node.button.style.width = node.button.style.height = `${r * 2}px`;
      const fitted = `${node.list.title} ${node.list.total} ${Math.round(r)}`;
      if (fitted !== node.fitted) {
        node.fitted = fitted;
        fitLabel(node.label, r);
      }
    });
    wake();
  }

  function update(lists) {
    nodes = lists.map((list) => {
      if (!known.has(list.id)) known.set(list.id, createNode(list));
      const node = known.get(list.id);
      const [title, count] = node.label.children;
      node.list = list;
      title.textContent = list.title;
      count.textContent = String(list.total);
      node.button.setAttribute('aria-label', `Reproducir en aleatorio ${list.title}: ${plural(list.total, 'canción', 'canciones')}`);
      if (!node.button.isConnected && node.button.parentNode !== layer) layer.append(node.button);
      return node;
    });
    const current = new Set(nodes);
    for (const [id, node] of known) {
      if (current.has(node)) continue;
      node.button.remove();
      known.delete(id);
      if (drag?.node === node) drag = null;
    }
    const old = links;
    links = findLinks(lists).map(([i, j]) =>
      old.find(({ a, b }) => a === nodes[i] && b === nodes[j]) ?? { a: nodes[i], b: nodes[j], hot: 0, dim: 0 });
    arrange();
    activate(current.has(active) ? active : null);
  }

  // También avisa al mostrarlo y al quitarlo. Al volver, aparecen otra vez.
  new ResizeObserver(() => {
    const [oldWidth, oldHeight] = [width, height];
    width = root.clientWidth;
    height = root.clientHeight;
    if (!width) {
      drag = active = null;
      tip.hidden = true;
      pointer.inside = false;
      return;
    }
    prepare();
    resizeCanvas();
    // Si solo cambia el tamaño (por ejemplo, al salir la barra de reproducción), cada
    // una sigue en su zona.
    for (const node of nodes) {
      node.home = oldWidth && node.home
        ? { x: (node.home.x * width) / oldWidth, y: (node.home.y * height) / oldHeight }
        : null;
    }
    arrange();
  }).observe(root);
  document.fonts.ready.then(() => {
    for (const node of nodes) node.fitted = '';
    arrange();
  });
  still.addEventListener('change', wake);

  return { root, update };
}
