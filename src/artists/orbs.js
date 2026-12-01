// Dibuja las burbujas como esferas mecánicas en 3D. Las formas, los materiales y la luz
// son los de los iconos (tools/icons/icons.frag), pero en tiempo real. La cámara no
// tiene perspectiva: así el tamaño en pantalla es siempre el de la burbuja.
//
// createOrbs(canvas) -> { resize(width, height, scale), draw(scene) }
//   scene: { nodes, links, pointer, view, time }
//   view: { k, x, y }. En pantalla, cada cosa está en su posición * k + (x, y).
//   nodo: { x, y, r, kind, seed, look: [x, y], spin, hot, dim }. hot y dim van de 0 a 1.
//   enlace: { a, b, hot, dim }, con sus dos nodos. Las medidas están en px CSS.
const KINDS = ['style', 'mix', 'mood', 'decade'];
const COLORS = { style: '#8f3dff', mix: '#ffd60a', mood: '#ff3d8b', decade: '#2f9bff' };
const MARGIN = 1.4; // sitio alrededor de la esfera para su luz y su sombra
const NODE_SIZE = 12; // números por nodo
const LINK_SIZE = 8;

const COMMON = `#version 300 es
precision highp float;
const float TAU = 6.2831853;
float hash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
vec3 hex(vec2 p) { // x: distancia al borde de la celda; yz: centro de la celda
  vec2 r = vec2(1., 1.732), h = r * .5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g);
  return vec3(.5 - max(dot(q, normalize(r)), q.x), p - g);
}
`;

/* ---------- Suelo ---------- */

const FLOOR_VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`;

const FLOOR_FRAGMENT = `${COMMON}
uniform vec2 u_size;
uniform float u_scale, u_time;
uniform vec3 u_pointer; // z: cuánto se nota
uniform vec3 u_view; // xy: desplazamiento; z: zoom
out vec4 outColor;
void main() {
  vec2 p = gl_FragCoord.xy / u_scale;
  p.y = u_size.y - p.y;
  vec2 shift = (u_pointer.xy - u_size * .5) * -.02 * u_pointer.z; // está más lejos
  vec3 h = hex(((p - u_view.xy) / u_view.z + shift) / 30.);
  float line = 1. - smoothstep(.015, .06, h.x);
  float near = exp(-dot(p - u_pointer.xy, p - u_pointer.xy) / 26000.) * u_pointer.z;
  // Una onda sale del centro cada pocos segundos.
  float wave = length(h.yz * 30. - shift - u_size * .5) - mod(u_time * 150., 1300.);
  wave = smoothstep(-160., 0., wave) * step(wave, 0.);
  float cell = step(.88, hash(vec3(floor(h.yz * 3.), 2.)));
  float light = line * (.1 + .3 * near + .22 * wave) + cell * (.035 + .1 * near + .16 * wave);
  vec2 side = smoothstep(vec2(0), vec2(90), min(p, u_size - p));
  light *= side.x * side.y;
  outColor = vec4(vec3(.56, .24, 1.) * light, light * .5);
}`;

/* ---------- Enlaces ---------- */

const LINK_VERTEX = `${COMMON}
layout(location = 0) in vec4 a_ends;
layout(location = 1) in vec4 a_state; // hot, dim, zoom
uniform vec2 u_size;
out vec2 v_at;
out vec4 v_state;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 span = a_ends.zw - a_ends.xy;
  float size = max(length(span), .001);
  vec2 dir = span / size;
  v_at = vec2(corner.x * size / a_state.z, (corner.y * 2. - 1.) * 16.); // sin zoom
  v_state = a_state;
  vec2 p = a_ends.xy + (dir * v_at.x + vec2(-dir.y, dir.x) * v_at.y) * a_state.z;
  gl_Position = vec4((p / u_size * 2. - 1.) * vec2(1, -1), 0, 1);
}`;

const LINK_FRAGMENT = `${COMMON}
uniform float u_time;
in vec2 v_at;
in vec4 v_state;
out vec4 outColor;
void main() {
  float hot = v_state.x, d = abs(v_at.y);
  float radius = 3. + hot;
  // Un cable redondo, con anillos, y pulsos de luz que lo recorren.
  float tube = 1. - smoothstep(radius - .7, radius + .7, d);
  float bump = sqrt(max(0., 1. - d * d / (radius * radius)));
  float ring = smoothstep(.3, .36, abs(fract(v_at.x / 12.) - .5));
  float wave = fract((v_at.x - u_time * mix(45., 150., hot)) / 130.);
  float pulse = smoothstep(.72, .97, wave) * (1. - smoothstep(.97, 1., wave));
  vec3 neon = mix(vec3(.56, .24, 1.), vec3(1., .84, .04), hot);
  vec3 color = mix(vec3(.1, .075, .15), vec3(.2, .13, .33), ring) * (.25 + bump);
  color += vec3(.5, .45, .6) * pow(bump, 14.) * .35;
  color = mix(color, neon * (.6 + bump * .7), max(pulse, hot * .55));
  float glow = exp(-d * d / 45.) * (.1 + .5 * pulse + .35 * hot);
  float a = max(tube, glow * .35);
  outColor = vec4(color * tube + neon * glow * (1. - tube), a) * mix(1., .3, v_state.y);
}`;

/* ---------- Esferas ---------- */

const ORB_VERTEX = `${COMMON}
layout(location = 0) in vec4 a_place; // x, y, radio, color
layout(location = 1) in vec4 a_turn;  // hacia dónde mira, giro, semilla
layout(location = 2) in vec4 a_state; // hot, dim
uniform vec2 u_size;
out vec2 v_uv;
flat out vec4 v_place, v_turn, v_state;
void main() {
  v_uv = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * ${MARGIN.toFixed(2)};
  v_place = a_place;
  v_turn = a_turn;
  v_state = a_state;
  vec2 p = a_place.xy + vec2(v_uv.x, -v_uv.y) * a_place.z;
  gl_Position = vec4((p / u_size * 2. - 1.) * vec2(1, -1), 0, 1);
}`;

const ORB_FRAGMENT = `${COMMON}
uniform float u_time, u_scale, u_pass; // 0: sombra y luz alrededor; 1: la esfera
in vec2 v_uv;
flat in vec4 v_place, v_turn, v_state;
out vec4 outColor;

const float SHELL = 1., BLACK = 2., GLOW = 3., LENS = 4.;
vec2 turn; // coseno y seno del giro de la carcasa

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec2 e = vec2(0, 1);
  return mix(
    mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y),
    mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0., a = .53;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= .5; }
  return v;
}
float oct(vec2 p) {
  p = abs(p);
  return max(max(p.x, p.y), (p.x + p.y) * .7071);
}
float prism(float d2, float z, float h) {
  vec2 q = vec2(d2, abs(z) - h);
  return min(max(q.x, q.y), 0.) + length(max(q, 0.));
}
vec2 join(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
vec2 spun(vec2 p) { return vec2(turn.x * p.x - turn.y * p.y, turn.y * p.x + turn.x * p.y); }

vec2 map(vec3 p) {
  float len = length(p), o = oct(p.xy);
  // Hueco octogonal al frente: deja ver el núcleo, que brilla en sus paredes.
  float hole = prism(o - .75, p.z - 1., .58);
  float shell = len - 1.;
  // Ocho ranuras que giran con la carcasa.
  vec2 s = abs(spun(p.xy));
  if (s.y > s.x) s = s.yx;
  float slot = abs(dot(s, vec2(-.3827, .9239)));
  shell = max(shell, -max(max(slot - .05, abs(p.z - .26) - .2), .88 - len));
  shell = max(shell, -max(abs(p.z + .02) - .014, .965 - len));
  shell = max(shell, -hole);
  vec2 r = vec2(shell, SHELL);
  r = join(r, vec2(max(len - .93, -hole), GLOW));
  r = join(r, vec2(prism(o - .745, p.z - .3, .13), LENS));
  return join(r, vec2(max(prism(abs(o - .765) - .022, p.z - .4, .25), len - 1.015), BLACK));
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(.0015, -.0015);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x +
    e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}
// El mismo estudio que en los iconos.
vec3 studio(vec3 d, float rough) {
  float s = mix(.06, .5, rough);
  vec3 c = mix(vec3(.015, .01, .03), vec3(.1, .08, .16), d.y * .5 + .5);
  c += vec3(1.5, 1.45, 1.4) * (1. - smoothstep(-s, s, abs(d.y - .72) - .16)) * (1. - smoothstep(.5, .95 + s, abs(d.x + .2)));
  c += vec3(.75, .2, 1.8) * (1. - smoothstep(-s, s, abs(d.x - .8) - .13));
  c += vec3(.7, .45, .05) * (1. - smoothstep(-s, s, abs(d.x + .9) - .07));
  return c;
}

void main() {
  float hot = v_state.x, dim = v_state.y, seed = v_turn.w;
  int kind = int(v_place.w + .5);
  float len = length(v_uv);
  vec3 neon = mix(vec3(.5, .12, 1.), vec3(.6, .22, 1.), hot);

  if (u_pass < .5) {
    float edge = 1. - smoothstep(1., ${MARGIN.toFixed(2)}, len);
    float shadow = (1. - smoothstep(.75, 1.32, length(v_uv + vec2(0, .12)))) * .8;
    float glow = exp(-max(0., len - 1.) * 8.) * (.12 + .5 * hot) * edge * mix(1., .2, dim);
    outColor = vec4(neon * glow, max(shadow * edge, glow * .3));
    return;
  }
  // Borde suave: la esfera siempre llena su círculo.
  float alpha = clamp((1. - len) * v_place.z * u_scale + .5, 0., 1.);
  if (alpha <= 0.) discard;
  vec2 uv = v_uv * min(1., .998 / max(len, .001));

  // El rayo se pasa a la posición de la esfera, que mira hacia look.
  vec3 f = normalize(vec3(v_turn.xy, 1.));
  vec3 right = normalize(cross(vec3(0, 1, 0), f)), up = cross(f, right);
  mat3 world = mat3(right, up, f); // de la esfera a la pantalla
  vec3 rd = vec3(0, 0, -1) * world;
  vec3 ro = vec3(uv, sqrt(max(0., 1. - dot(uv, uv))) + .001) * world;
  turn = vec2(cos(v_turn.z), sin(v_turn.z));

  float t = 0.;
  vec2 hit = vec2(1., SHELL);
  for (int i = 0; i < 48; i++) {
    hit = map(ro + rd * t);
    if (hit.x < .001 || t > 2.) break;
    t += hit.x * .85;
  }
  vec3 p = ro + rd * t, nl = normalAt(p);
  // En el contorno, un rayo rasante puede no acertar: se usa la propia esfera.
  if (t > 2.) { p = ro; nl = normalize(ro); hit.y = SHELL; }
  float mat = hit.y;

  float ao = 0., w = 1.;
  for (int i = 1; i < 5; i++) {
    float h = .045 * float(i);
    ao += (h - map(p + nl * h).x) * w;
    w *= .75;
  }
  ao = clamp(1. - 2. * ao, 0., 1.);
  float edge = clamp(1. + map(p - nl * .05).x / .05, 0., 1.);

  vec3 q = vec3(spun(p.xy), p.z) + seed * 13.;
  float detail = smoothstep(20., 70., v_place.z * u_scale); // en las pequeñas sería ruido
  float grain = mix(.5, noise(q * 70.), detail);
  float dirt = fbm(q * 3.2 + 4.);
  float chips = fbm(q * 7. + 11.);
  float wear = smoothstep(.5, .57, edge * .22 + chips * .75 - .06);
  wear = max(wear, smoothstep(.645, .665, chips));
  vec3 steel = vec3(.12, .11, .14) + .1 * grain;

  vec3 albedo, emit = vec3(0);
  float rough = .5, metal = 0., bump = .02;
  if (mat == SHELL) {
    vec3 dark, lit;
    if (kind == 1) { dark = vec3(1., .67, 0.); lit = vec3(1., .8, .04); }
    else if (kind == 2) { dark = vec3(.8, .0, .13); lit = vec3(1., .02, .2); }
    else if (kind == 3) { dark = vec3(.0, .12, .75); lit = vec3(.0, .2, 1.); }
    else { dark = vec3(.13, .0, .6); lit = vec3(.22, .015, .95); }
    albedo = mix(dark, lit, dirt);
    // Las mezclas llevan además franjas de aviso por detrás del borde.
    if (kind == 1) {
      float stripe = smoothstep(-.12, .12, sin(atan(q.y - seed * 13., q.x - seed * 13.) * 24. + p.z * 14.));
      albedo *= mix(1., stripe + .015, 1. - smoothstep(.0, .012, p.z - .1));
    }
    albedo *= mix(.62, 1., smoothstep(.25, .55, dirt + .1 * grain));
    albedo = mix(albedo, steel, wear);
    metal = wear;
    rough = mix(.36 + .2 * grain, .3, wear);
    bump = .02 + .04 * wear;
  } else if (mat == GLOW) {
    albedo = vec3(.02);
    emit = mix(vec3(.26, .03, .85), vec3(.42, .1, 1.), hot) * (1.1 + .5 * hot)
      * (.85 + .15 * sin(u_time * 2. + seed * TAU));
  } else if (mat == LENS) {
    // Oscura, para que el texto se lea. Al pasar el ratón, la recorre una línea.
    vec3 h = hex(p.xy * 9.);
    float line = 1. - smoothstep(.02, .08, h.x);
    float rim = smoothstep(.45, .78, oct(p.xy));
    float scan = mod(p.y + .8 - u_time * .9, 1.6);
    float beam = (1. - smoothstep(0., .22, scan)) * hot;
    albedo = vec3(.008, .004, .018);
    emit = vec3(.3, .07, .8) * (line * detail * (.012 + .16 * rim) + .03 * rim * rim);
    emit += vec3(1., .8, .1) * beam * (.05 + line * .3);
    rough = .12;
    metal = .1;
    bump = 0.;
  } else {
    albedo = vec3(.028, .024, .036) * (.7 + .6 * grain);
    albedo = mix(albedo, steel, .6 * smoothstep(.6, .85, edge * .5 + chips * .7));
    metal = .5;
    rough = .45;
  }
  if (bump > 0.) {
    nl = normalize(nl + bump * 3. * detail * (vec3(noise(q * 50.), noise(q * 50. + 19.), noise(q * 50. + 47.)) - .5));
  }

  vec3 n = world * nl, view = vec3(0, 0, 1);
  vec3 key = normalize(vec3(-.5, 1.1, .75)), side = normalize(vec3(1., .15, .1));
  float fresnel = pow(1. - max(n.z, 0.), 5.);
  float power = mix(160., 12., rough);
  vec3 f0 = mix(vec3(.04), albedo, metal);
  vec3 color = albedo * (1. - metal * .8) * vec3(1.45, 1.4, 1.34) * max(dot(n, key), 0.) * mix(.4, 1., ao);
  color += albedo * (1. - metal * .6) * vec3(.6, .2, 1.28) * max(dot(n, side), 0.);
  color += albedo * vec3(.4, .37, .46) * ao * (.75 + .25 * n.y);
  color += (f0 + .04) * pow(max(dot(n, normalize(key + view)), 0.), power) * (power + 8.) / 24. * ao;
  float shine = mat == LENS ? .06 : mat == SHELL ? .55 : .8; // casi sin reflejos detrás del texto
  color += shine * studio(reflect(-view, n), rough) * (f0 + (1. - f0) * fresnel * (1. - rough)) * mix(.5, 1., ao);
  color += vec3(.18, .05, .35) * fresnel * (ao + hot * .5);
  color *= mix(.35, 1., ao);
  // La luz del núcleo llega a lo que tiene cerca.
  if (mat != GLOW) color += neon * smoothstep(.12, 0., abs(oct(p.xy) - .75)) * step(0., p.z) * (.06 + .12 * hot);
  color += emit;

  color = color * (2.51 * color + .03) / (color * (2.43 * color + .59) + .14);
  color = pow(clamp(color, 0., 1.), vec3(1. / 2.2)) * mix(1., .28, dim);
  outColor = vec4(color * alpha, alpha);
}`;

function createProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

// Un grupo de números (de cuatro en cuatro) por cada copia que se dibuja.
function createInstances(gl, size) {
  const array = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (let i = 0; i < size / 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, size * 4, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  return (values) => {
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.DYNAMIC_DRAW);
    return values.length / size;
  };
}

function createSolid(canvas, gl) {
  const floor = createProgram(gl, FLOOR_VERTEX, FLOOR_FRAGMENT);
  const cable = createProgram(gl, LINK_VERTEX, LINK_FRAGMENT);
  const orb = createProgram(gl, ORB_VERTEX, ORB_FRAGMENT);
  const empty = gl.createVertexArray();
  const setLinks = createInstances(gl, LINK_SIZE);
  const setNodes = createInstances(gl, NODE_SIZE);
  let size = [1, 1];
  let scale = 1;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function use({ program, uniforms }, time) {
    gl.useProgram(program);
    gl.uniform2f(uniforms.u_size, ...size);
    gl.uniform1f(uniforms.u_scale, scale);
    gl.uniform1f(uniforms.u_time, time);
    return uniforms;
  }

  return {
    resize(width, height, newScale) {
      size = [width, height];
      scale = newScale;
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
    },
    draw({ nodes, links, pointer, view: { k, x: left, y: top }, time }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const { u_pointer: place, u_view: view } = use(floor, time);
      gl.uniform3f(place, pointer.x, pointer.y, pointer.on);
      gl.uniform3f(view, left, top, k);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      use(cable, time);
      const cables = setLinks(links.flatMap(({ a, b, hot, dim }) => [
        a.x * k + left, a.y * k + top, b.x * k + left, b.y * k + top, hot, dim, k, 0
      ]));
      if (cables) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cables);

      const { u_pass: pass } = use(orb, time);
      const orbs = setNodes(nodes.flatMap(({ x, y, r, kind, look, spin, seed, hot, dim }) =>
        [x * k + left, y * k + top, r * k, Math.max(0, KINDS.indexOf(kind)), look[0], look[1], spin, seed, hot, dim, 0, 0]));
      if (!orbs) return;
      for (const step of [0, 1]) { // primero todas las sombras
        gl.uniform1f(pass, step);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, orbs);
      }
    }
  };
}

// Sin tarjeta gráfica: círculos y líneas.
function createFlat(canvas) {
  const g = canvas.getContext('2d');
  let scale = 1;
  return {
    resize(width, height, newScale) {
      scale = newScale;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    },
    draw({ nodes, links, view: { k, x: left, y: top } }) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(scale * k, 0, 0, scale * k, scale * left, scale * top);
      g.lineWidth = 2;
      for (const { a, b, hot } of links) {
        g.strokeStyle = hot > 0.5 ? '#ffd60a' : '#6f51b0';
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      }
      for (const { x, y, r, kind, dim } of nodes) {
        for (const [color, radius] of [['#07050c', 1], [COLORS[kind], 1], ['#0e0a18', 0.82]]) {
          g.globalAlpha = color === COLORS[kind] ? 1 - dim * 0.7 : 1;
          g.fillStyle = color;
          g.beginPath();
          g.arc(x, y, Math.max(0, r * radius), 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalAlpha = 1;
    }
  };
}

export function createOrbs(canvas) {
  // Dibujarlo sin tarjeta gráfica sería muy lento: en ese caso no da WebGL.
  const gl = canvas.getContext('webgl2', {
    antialias: false, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true
  });
  return gl ? createSolid(canvas, gl) : createFlat(canvas);
}

export { createFlat };
