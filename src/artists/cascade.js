// Los estilos como una cascada: un diagrama de Sankey que cae de arriba abajo. Las tres
// esferas son las mismas que las del mapa (orbs.js). Al pulsar una rama, cae otro nivel.
import { createFlat, createOrbs } from './orbs.js';

const KINDS = { 'genre:pop': 'mood', 'genre:jazz': 'decade', 'genre:clasica': 'mix' }; // ver orbs.js
const COLORS = { mood: '#ff3d8b', decade: '#2f9bff', mix: '#ffd60a' };
const HERO = 290;      // alto de las esferas, en px
const MAX_ORB = 112;
const MIN_ORB = 30;    // con menos no se podría pulsar
const INSIDE = 62;     // desde qué radio cabe el nombre dentro
const FALL = 124;      // alto de cada caída
const PLATE = 84;      // y de cada nivel de nombres
const MIN_CELL = 88;
const GAP = 8;         // entre caudales
const MIN_BAR = 3;
const BOTTOM = 56;
const DRIP = 34;       // lo que cae de una rama cerrada que tiene más
const POUR = 750;      // ms que tarda en caer un nivel
const STAGGER = 28;    // ms entre un nombre y el siguiente
const FRAME = 24;      // ms: las gotas no necesitan más
const MAX_RATIO = 2;

const still = matchMedia('(prefers-reduced-motion: reduce)');
const approach = (from, to, speed, dt) => to + (from - to) * Math.exp(-speed * dt);
const alpha = (hex, value) => `${hex}${Math.round(value * 255).toString(16).padStart(2, '0')}`;
// Siempre el mismo número para lo mismo, de 0 a 1.
const noise = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// Ancho de cada hueco y de cada caudal. Los caudales de un nivel son proporcionales a sus
// canciones (los mínimos, no), y los huecos tienen sitio para el nombre.
function fitRow(values, width) {
  const cells = (scale) => values.map((value) => Math.max(MIN_CELL, value * scale + GAP));
  const sum = (list) => list.reduce((total, size) => total + size, 0);
  let low = 0;
  let high = width / Math.max(1, sum(values));
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (sum(cells(middle)) <= width) low = middle;
    else high = middle;
  }
  const sizes = cells(low);
  let x = Math.max(0, (width - sum(sizes)) / 2);
  return sizes.map((size, i) => {
    const bar = Math.max(MIN_BAR, values[i] * low);
    const place = { x, width: size, bar, left: x + (size - bar) / 2 };
    x += size;
    return place;
  });
}

// el y plural: las utilidades de app.js. onPlay(rama): reproducirla en aleatorio; devuelve
// si ha ido bien. onOpen(rama): ver sus canciones.
// -> { root, update(ramas, id de lo que suena) }. Se usa siempre el mismo.
export function createCascade({ el, plural, onPlay, onOpen }) {
  const falls = el('canvas.falls');
  const drops = el('canvas.drops');
  let spheres = el('canvas.spheres');
  const layer = el('div.cells');
  const tip = el('div.tip', { hidden: true }, el('strong'), el('span'), el('small'), el('em'));
  const stage = el('div.cascade-stage', {}, falls, drops, spheres, layer, tip);
  const root = el('div.cascade', {}, stage);
  const cells = new Map(); // id -> { box, main, play, item, ... }
  const pointer = { x: 0, y: 0, on: 0, inside: false };
  const pours = new Map(); // id de la rama abierta -> cuándo empezó a caer
  let roots = [];
  let path = null;    // ids de las ramas abiertas, de arriba abajo
  let playing = '';
  let busy = '';
  let rows = [];
  let ribbons = [];
  let nodes = [];     // las esferas
  let hover = null;
  let lit = new Set(); // la rama señalada y las que llevan hasta ella
  let orbs = null;
  let width = 0;
  let height = 0;
  let stale = true;   // hay que volver a pintar las caídas
  let request = 0;
  let last = 0;

  /* ---------- Colocación ---------- */

  function openBranches() {
    const open = [];
    let items = roots;
    for (const id of path ?? []) {
      const item = items.find((other) => other.id === id);
      if (!item?.children.length) break;
      open.push(item);
      items = item.children;
    }
    return open;
  }

  // La primera vez se abren las ramas más grandes: se ve enseguida cómo funciona.
  function firstPath() {
    const result = [];
    let items = roots;
    for (let i = 0; i < 2; i++) {
      const item = items.filter(({ children }) => children.length)
        .reduce((best, other) => (!best || other.total > best.total ? other : best), null);
      if (!item) break;
      result.push(item.id);
      items = item.children;
    }
    return result;
  }

  function layout() {
    const visible = root.clientWidth;
    if (!visible || !roots.length) return;
    const open = openBranches();
    path = open.map(({ id }) => id);
    const longest = Math.max(roots.length * 110, ...open.map(({ children }) => children.length * MIN_CELL));
    width = Math.max(visible, longest);
    height = HERO + open.length * (FALL + PLATE) + BOTTOM;
    stage.style.width = `${width}px`;
    stage.style.height = `${height}px`;

    const largest = Math.max(1, ...roots.map(({ total }) => total));
    const limit = Math.min(MAX_ORB, (width / roots.length - 16) / 2);
    const radii = roots.map(({ total }) => Math.max(MIN_ORB, Math.sqrt(total / largest) * limit));
    const boxes = radii.map((r) => Math.max(110, r * 2));
    const free = Math.min(110, (width - boxes.reduce((sum, size) => sum + size, 0)) / (roots.length + 1));
    let x = (width - boxes.reduce((sum, size) => sum + size, 0) - free * (roots.length - 1)) / 2;
    const old = new Map(nodes.map((node) => [node.id, node]));
    const top = roots.map((item, i) => {
      const r = radii[i];
      const kind = KINDS[item.id] ?? 'style';
      const node = old.get(item.id) ?? {
        id: item.id, kind, seed: noise(i + 3), look: [0, 0], spin: 0, hot: 0, dim: 0
      };
      Object.assign(node, { x: x + boxes[i] / 2, y: HERO / 2 + 4, r });
      x += boxes[i] + free;
      const color = COLORS[kind] ?? '#8f3dff';
      return { item, node, color, parent: null, out: [node.x - r * 0.62, r * 1.24, node.y + r * 0.72] };
    });
    nodes = top.map(({ node }) => node);

    rows = [top];
    ribbons = [];
    open.forEach((branch, level) => {
      const parent = rows[level].find(({ item }) => item === branch);
      const y = HERO + FALL + level * (FALL + PLATE);
      const places = fitRow(branch.children.map(({ total }) => total), width);
      const [from, size, start] = parent.out;
      const sum = branch.children.reduce((total, child) => total + child.total, 0) || 1;
      let used = 0;
      rows.push(branch.children.map((item, i) => {
        const place = places[i];
        const entry = { item, parent: branch, color: parent.color, y, ...place, out: [place.left, place.bar, y + PLATE] };
        const share = (item.total / sum) * size;
        ribbons.push({
          id: item.id, branch: branch.id, color: parent.color, seed: ribbons.length * 17 + level,
          from: from + used, fromSize: share, start, to: place.left, toSize: place.bar, end: y
        });
        used += share;
        return entry;
      }));
    });
    for (const id of pours.keys()) if (!path.includes(id)) pours.delete(id);
    for (const id of path) if (!pours.has(id)) pours.set(id, performance.now());

    placeCells();
    const ratio = Math.min(MAX_RATIO, Math.max(1, devicePixelRatio));
    for (const canvas of [falls, drops]) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    prepare();
    orbs.resize(width, HERO, Math.max(1.5, ratio));
    stale = true;
    wake();
  }

  function prepare() {
    if (orbs) return;
    const useFlat = () => { // un lienzo no puede cambiar de tipo
      const other = el('canvas.spheres');
      spheres.replaceWith(other);
      spheres = other;
      orbs = createFlat(spheres);
      if (width) orbs.resize(width, HERO, 1.5);
      wake();
    };
    try {
      orbs = createOrbs(spheres);
      spheres.addEventListener('webglcontextlost', useFlat, { once: true });
    } catch (err) {
      console.error('Cascada:', err.message);
      useFlat();
    }
  }

  /* ---------- Nombres y botones ---------- */

  function createCell(id) {
    const main = el('button.main', { data: { key: `cascade ${id}` } }, el('strong'), el('small'), el('em'));
    const play = el('button.play', { data: { key: `cascade play ${id}` } }, '▶');
    const cell = { box: el('div.cell', {}, main, play), main, play, entry: null };
    main.onclick = () => {
      if (cell.entry.item.children.length) toggle(cell.entry.item);
      else start(cell.entry.item);
    };
    play.onclick = () => start(cell.entry.item);
    cell.box.oncontextmenu = (e) => { // también con la tecla de menú
      e.preventDefault();
      if (cell.entry.item.total) onOpen(cell.entry.item);
    };
    cell.box.onpointerenter = () => activate(cell);
    cell.box.onpointerleave = () => activate(null);
    cell.box.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) activate(cell); });
    cell.box.addEventListener('focusout', () => activate(null));
    return cell;
  }

  function placeCells() {
    const current = new Set();
    const order = [];
    rows.forEach((row, level) => row.forEach((entry, i) => {
      const { item, node } = entry;
      current.add(item.id);
      let cell = cells.get(item.id);
      const fresh = !cell;
      if (fresh) {
        cell = createCell(item.id);
        cells.set(item.id, cell);
      }
      cell.entry = entry;
      const { box, main, play } = cell;
      const isOpen = path.includes(item.id);
      const [name, count, era] = main.children;
      name.textContent = item.name;
      count.textContent = item.total.toLocaleString('es');
      era.textContent = item.era;
      era.hidden = !item.era;
      const about = plural(item.total, 'canción', 'canciones');
      main.setAttribute('aria-label', item.children.length
        ? `${item.name}: ${about}. ${isOpen ? 'Cerrar' : 'Abrir'} sus estilos`
        : `Reproducir en aleatorio ${item.name}: ${about}`);
      if (item.children.length) main.setAttribute('aria-expanded', String(isOpen));
      else main.removeAttribute('aria-expanded');
      main.disabled = !item.total;
      play.hidden = !item.total;
      play.title = `Reproducir en aleatorio ${item.name}`;
      play.setAttribute('aria-label', play.title);
      box.style.setProperty('--tint', entry.color);
      box.className = ['cell', node ? 'orb' : 'plate', isOpen && 'open',
        node && node.r >= INSIDE && 'inside', item.children.length && 'more',
        item.id === playing && 'playing', item.id === busy && 'busy',
        fresh && !still.matches && 'enter'].filter(Boolean).join(' ');
      const [left, y, w, h] = node
        ? [node.x - node.r, node.y - node.r, node.r * 2, node.r * 2]
        : [entry.x, entry.y, entry.width, PLATE];
      Object.assign(box.style, { left: `${left}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      if (fresh) box.style.animationDelay = `${level ? POUR * 0.55 + i * STAGGER : i * 90}ms`;
      order.push(box);
    }));
    for (const [id, cell] of cells) {
      if (current.has(id)) continue;
      if (hover === cell) activate(null);
      cell.box.remove();
      cells.delete(id);
    }
    // Con el teclado se recorren de arriba abajo. Solo se mueven si hace falta: si no, se
    // perdería el foco.
    order.forEach((box, i) => { if (layer.children[i] !== box) layer.insertBefore(box, layer.children[i] ?? null); });
  }

  function toggle(item) {
    const level = rows.findIndex((row) => row.some((entry) => entry.item === item));
    const isOpen = path[level] === item.id;
    path = [...path.slice(0, level), ...(isOpen ? [] : [item.id])];
    layout();
    activate(hover);
    if (isOpen) return;
    // Baja lo justo para que se vea el nivel nuevo, y lo centra si no cabe a lo ancho.
    const behavior = still.matches ? 'auto' : 'smooth';
    const largest = rows.at(-1).reduce((best, entry) => (entry.item.total > best.item.total ? entry : best));
    cells.get(largest.item.id).box.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior });
  }

  // Si se pulsan varias seguidas, app.js solo atiende la primera.
  async function start(item) {
    if (busy || !item.total) return;
    busy = item.id;
    placeCells();
    activate(hover);
    await onPlay(item);
    busy = '';
    placeCells();
    activate(hover);
  }

  function activate(cell) {
    if (hover !== cell) stale = true;
    hover = cell;
    lit = new Set();
    tip.hidden = !cell;
    if (cell) {
      const level = rows.findIndex((row) => row.includes(cell.entry));
      lit = new Set([...path.slice(0, level), cell.entry.item.id]);
      const { item, parent, node } = cell.entry;
      const [name, count, about, hint] = tip.children;
      name.textContent = item.title;
      const part = parent && parent.total ? (item.total / parent.total) * 100 : 0;
      count.textContent = plural(item.total, 'canción', 'canciones') +
        (parent ? ` · ${part < 1 ? 'menos del 1' : Math.round(part)} % de ${parent.name}` : '') +
        (item.era ? ` · ${item.era}` : '');
      about.textContent = item.total ? item.artists.join(', ') : 'Aún no hay música de este estilo en tu biblioteca';
      hint.hidden = !item.total;
      if (item.id === busy) hint.textContent = 'Preparando…';
      else if (item.id === playing) hint.textContent = '▶ Suena ahora';
      else if (item.children.length) hint.textContent = 'Clic: ver sus estilos · ▶: reproducir · Clic derecho: ver canciones';
      else hint.textContent = 'Clic: reproducir en aleatorio · Clic derecho: ver canciones';
      const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = cell.box;
      const left = Math.min(Math.max(root.scrollLeft, x + w / 2 - tip.offsetWidth / 2),
        root.scrollLeft + root.clientWidth - tip.offsetWidth);
      // Los nombres, encima, sobre la caída. Las esferas, a un lado si cabe.
      const above = node ? y + h + 8 : y - tip.offsetHeight - 10;
      tip.style.transform = `translate(${Math.max(0, left)}px, ${Math.min(above, height - tip.offsetHeight)}px)`;
    }
    wake();
  }

  /* ---------- Dibujo ---------- */

  function trace(g, { from, fromSize, start, to, toSize, end }) {
    const middle = (start + end) / 2;
    g.beginPath();
    g.moveTo(from, start);
    g.bezierCurveTo(from, middle, to, middle, to, end);
    g.lineTo(to + toSize, end);
    g.bezierCurveTo(to + toSize, middle, from + fromSize, middle, from + fromSize, start);
    g.closePath();
  }

  const eased = (t) => 1 - (1 - t) ** 3;
  const poured = (branch, now) => (still.matches ? 1 : eased(Math.min(1, (now - (pours.get(branch) ?? 0)) / POUR)));

  function drawFalls(now) {
    const g = falls.getContext('2d');
    g.clearRect(0, 0, width, height);
    for (const ribbon of ribbons) {
      const { start, end, color, to, toSize } = ribbon;
      const progress = poured(ribbon.branch, now);
      const on = lit.has(ribbon.id);
      const quiet = hover && !on && !hover.entry.node;
      const strength = on ? 1 : quiet ? 0.5 : 0.78;
      g.save();
      g.beginPath();
      g.rect(0, start, width, (end - start) * progress);
      g.clip();
      trace(g, ribbon);
      const fill = g.createLinearGradient(0, start, 0, end);
      fill.addColorStop(0, alpha(color, 0.85 * strength));
      fill.addColorStop(0.5, alpha('#5a1fb8', 0.62 * strength));
      fill.addColorStop(1, alpha(color, 0.7 * strength));
      g.fillStyle = fill;
      g.fill();
      // Líneas de pantalla y, en los bordes, un tubo de neón.
      g.save();
      g.clip();
      g.fillStyle = 'rgba(7, 5, 12, 0.3)';
      for (let y = Math.ceil(start / 4) * 4; y < end; y += 4) g.fillRect(0, y, width, 1);
      g.restore();
      trace(g, ribbon);
      g.lineWidth = on ? 2 : 1;
      g.strokeStyle = alpha(on ? '#ffffff' : color, on ? 0.9 : 0.75 * strength);
      g.shadowColor = color;
      g.shadowBlur = on ? 18 : 7;
      g.stroke();
      g.restore();
      if (progress < 0.97) continue;
      // Donde rompe la caída, una barra de luz.
      g.save();
      g.shadowColor = color;
      g.shadowBlur = on ? 26 : 14;
      g.fillStyle = on ? '#ffffff' : color;
      g.fillRect(to, end - 2, toSize, 4);
      g.restore();
    }
    // Detrás de cada nombre sigue cayendo su caudal. Si la rama está cerrada y tiene más
    // estilos, asoma por debajo.
    for (const row of rows.slice(1)) {
      for (const { item, parent, color, left, bar, y } of row) {
        if (poured(parent.id, now) < 0.97) continue;
        const isOpen = path.includes(item.id);
        const drip = !isOpen && item.children.length;
        const bottom = y + PLATE + (drip ? DRIP : 0);
        const fill = g.createLinearGradient(0, y, 0, bottom);
        fill.addColorStop(0, alpha(color, lit.has(item.id) ? 0.5 : 0.3));
        if (isOpen) fill.addColorStop(1, alpha(color, 0.85));
        else {
          if (drip) fill.addColorStop(0.7, alpha(color, 0.26));
          fill.addColorStop(1, alpha(color, 0));
        }
        g.fillStyle = fill;
        g.fillRect(left, y, bar, bottom - y);
      }
    }
  }

  // Gotas de luz que siguen la curva de cada caudal, cada una por su carril.
  function drawDrops(now) {
    const g = drops.getContext('2d');
    g.clearRect(0, 0, width, height);
    if (still.matches) return;
    g.lineCap = 'round';
    for (const ribbon of ribbons) {
      const progress = poured(ribbon.branch, now);
      const on = lit.has(ribbon.id);
      const count = Math.min(16, 1 + Math.round(ribbon.toSize / 9));
      for (let i = 0; i < count; i++) {
        const seed = ribbon.seed + i * 3.7;
        const lane = 0.06 + noise(seed) * 0.88;
        const speed = (0.22 + noise(seed + 1) * 0.3) * (on ? 1.9 : 1);
        const head = (now / 1000 * speed + noise(seed + 2)) % 1.15;
        const tail = Math.max(0, head - 0.09 - noise(seed + 4) * 0.1);
        if (tail >= Math.min(1, progress)) continue;
        const x0 = ribbon.from + ribbon.fromSize * lane;
        const x1 = ribbon.to + ribbon.toSize * lane;
        g.beginPath();
        for (let step = 0; step <= 4; step++) {
          const t = Math.min(progress, 1, tail + ((head - tail) * step) / 4);
          // La misma curva que el borde: el vertical no avanza siempre igual.
          const x = x0 + (x1 - x0) * (3 * t * t - 2 * t * t * t);
          const y = ribbon.start + (ribbon.end - ribbon.start) * (1.5 * t - 1.5 * t * t + t * t * t);
          if (step) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.lineWidth = 1 + noise(seed + 5) * 1.4;
        g.strokeStyle = alpha(noise(seed + 6) > 0.7 ? '#ffffff' : ribbon.color, on ? 0.95 : 0.7);
        g.stroke();
        // Al romper contra la barra, salpica.
        if (head < 1 || progress < 1) continue;
        const splash = (head - 1) / 0.15;
        g.fillStyle = alpha('#ffffff', 0.8 * (1 - splash));
        for (const side of [-1, 1]) {
          g.fillRect(x1 + side * splash * (5 + noise(seed + 7) * 9),
            ribbon.end - 3 - Math.sin(splash * Math.PI) * (5 + noise(seed + 8) * 8), 1.6, 1.6);
        }
      }
    }
  }

  function drawOrbs(now, dt) {
    const time = now / 1000;
    pointer.on = approach(pointer.on, pointer.inside && !still.matches ? 1 : 0, 5, dt);
    for (const node of nodes) {
      const on = hover?.entry.node === node || node.id === busy || node.id === playing;
      const ease = still.matches ? 1000 : 9;
      node.hot = approach(node.hot, on ? 1 : path[0] === node.id ? 0.45 : 0, ease, dt);
      node.dim = approach(node.dim, path[0] && path[0] !== node.id && !on ? 0.4 : 0, ease, dt);
      if (still.matches) continue;
      const dx = pointer.x - node.x;
      const dy = pointer.y - node.y;
      const distance = Math.hypot(dx, dy) + 160;
      const sway = time + node.seed * 20;
      const x = pointer.on * (dx / distance) + (1 - pointer.on) * Math.sin(sway * 0.6) * 0.45;
      const y = pointer.on * (-dy / distance) + (1 - pointer.on) * Math.cos(sway * 0.5) * 0.45;
      node.look[0] = approach(node.look[0], x * 0.3, 6, dt);
      node.look[1] = approach(node.look[1], y * 0.3, 6, dt);
      node.spin += (0.12 + 1.5 * node.hot + (node.id === busy ? 5 : 0)) * dt;
    }
    orbs.draw({ nodes, links: [], pointer, view: { k: 1, x: 0, y: 0 }, time: still.matches ? 1 : time % 3600 });
  }

  function frame(now) {
    request = 0;
    if (!root.isConnected || !width || !orbs) return;
    if (!still.matches) {
      request = requestAnimationFrame(frame);
      if (now - last < FRAME - 2) return;
    }
    const dt = still.matches ? 1 : Math.min(Math.max(now - last, 1), 100) / 1000;
    last = now;
    const pouring = [...pours.values()].some((at) => now - at < POUR + 100);
    if (stale || pouring) {
      stale = false;
      drawFalls(now);
    }
    drawDrops(now);
    drawOrbs(now, dt);
  }

  // Sin animaciones solo se dibuja cuando cambia algo.
  function wake() {
    request ||= requestAnimationFrame(frame);
  }

  stage.addEventListener('pointermove', (e) => {
    const box = stage.getBoundingClientRect();
    Object.assign(pointer, { x: e.clientX - box.left, y: e.clientY - box.top, inside: true });
  });
  stage.addEventListener('pointerleave', () => { pointer.inside = false; });
  still.addEventListener('change', () => { stale = true; wake(); });

  // También avisa al mostrarla y al quitarla. Al volver, cae otra vez.
  let shownWidth = 0;
  function resize() {
    if (root.clientWidth === shownWidth) return;
    if (!shownWidth) pours.clear();
    shownWidth = root.clientWidth;
    if (!shownWidth) {
      activate(null);
      pointer.inside = false;
    } else layout();
  }
  // En otro fotograma: al colocarla puede cambiar otra vez el ancho, si sale la barra
  // de desplazamiento.
  new ResizeObserver(() => requestAnimationFrame(resize)).observe(root);

  return {
    root,
    update(branches, current) {
      roots = branches;
      playing = current;
      path ??= firstPath();
      if (root.isConnected && shownWidth) {
        layout();
        activate(hover);
      }
    }
  };
}
