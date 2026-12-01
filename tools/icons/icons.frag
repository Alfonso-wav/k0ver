// Iconos de k0ver, modelados con funciones de distancia. render.js define ICON:
// 0 dado, 1 micrófono, 2 buscador, 3 visualizador, 4 icono de la app.
// u_t va de 0 a 1 y la animación siempre termina como empieza.
precision highp float;
uniform vec2 u_res;
uniform float u_t;
out vec4 outColor;

const float TAU = 6.2831853;
const float YELLOW = 1., BLACK = 2., GLOW = 3., VIOLET = 4., HAZARD = 5., LENS = 6., CARBON = 7.;
vec3 tex; // posición dentro de la pieza, para que la textura se mueva con ella

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float hash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec2 e = vec2(0, 1);
  return mix(
    mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y),
    mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= .5; }
  return v;
}

/* ---------- Formas ---------- */
float box(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.);
}
// Caja con las aristas cortadas a 45 grados.
float cut(vec3 p, vec3 b, float c) {
  vec3 q = abs(p) - b;
  float d = box(p, b - .012) - .012;
  d = max(d, (q.x + q.y + c) * .7071);
  d = max(d, (q.y + q.z + c) * .7071);
  return max(d, (q.x + q.z + c) * .7071);
}
float oct(vec2 p, float r) {
  p = abs(p);
  return max(max(p.x, p.y), (p.x + p.y) * .7071) - r;
}
float tri(vec2 p, float r) { // apunta hacia +x
  p.y = abs(p.y);
  return max(-p.x - r * .5, dot(p, vec2(.5, .866)) - r * .5);
}
// Extruye una forma 2D. h es la mitad del grosor.
float prism(float d2, float z, float h) {
  vec2 q = vec2(d2, abs(z) - h);
  return min(max(q.x, q.y), 0.) + length(max(q, 0.));
}
vec2 join(vec2 a, vec2 b) { return a.x < b.x ? a : b; }

/* ---------- Piezas ---------- */
#if ICON == 0
float pips(vec2 p, int n) {
  float g = .36, d = 9.;
  if (n == 1 || n == 3 || n == 5) d = oct(p, n == 1 ? .2 : .135);
  if (n >= 2) d = min(d, min(oct(p - g, .135), oct(p + g, .135)));
  if (n >= 4) d = min(d, min(oct(p - vec2(g, -g), .135), oct(p + vec2(g, -g), .135)));
  if (n == 6) d = min(d, min(oct(p - vec2(g, 0), .135), oct(p + vec2(g, 0), .135)));
  return d;
}
vec2 map(vec3 p) {
  p.y -= .12 * sin(u_t * TAU * .5);
  p.xz *= rot(u_t * TAU);
  tex = p;
  vec3 a = abs(p);
  float d = cut(p, vec3(.82), .17);
  d = max(d, (a.x + a.y + a.z - 1.98) * .577);
  vec2 f; float h; int n;
  if (a.y > a.x && a.y > a.z) { f = p.xz; h = a.y; n = p.y > 0. ? 5 : 2; }
  else if (a.x > a.z) { f = p.zy; h = a.x; n = p.x > 0. ? 1 : 6; }
  else { f = p.xy; h = a.z; n = p.z > 0. ? 3 : 4; }
  float k = pips(f, n);
  vec2 r = vec2(max(d, -prism(k, h - .82, .1)), YELLOW);
  // Ranura que recorre cada cara.
  float groove = abs(max(abs(f.x), abs(f.y)) - .6) - .009;
  r.x = max(r.x, -prism(groove, h - .82, .018));
  // Marco negro alrededor de cada punto y luz en el fondo.
  r = join(r, vec2(prism(abs(k - .012) - .022, h - .815, .02), BLACK));
  return join(r, vec2(prism(k, h - .74, .02), GLOW));
}
#elif ICON == 1
vec2 map(vec3 p) {
  p.xy *= rot(-.62 + .1 * sin(u_t * TAU));
  p.y += .12;
  p.xz *= rot(.5 * sin(u_t * TAU));
  tex = p;
  // Rejilla con luz dentro.
  vec3 q = p - vec3(0, .86, 0);
  float ball = max(length(q) - .72, max(oct(q.xz, .66), abs(q.y) - .62));
  vec2 cell = vec2(atan(q.z, q.x) / TAU * 16., q.y * 5.2);
  cell = abs(fract(cell) - .5) - .33;
  float hole = max(max(cell.x * .26, cell.y / 5.2), abs(q.y) - .56);
  float shell = max(ball, -hole) * .8;
  vec2 r = vec2(shell, YELLOW);
  r = join(r, vec2(max(length(q) - .62, oct(q.xz, .57)), GLOW));
  r = join(r, vec2(prism(oct(q.xz, .72), q.y, .085), BLACK));
  // Cuello y mango, que se estrecha hacia abajo.
  r = join(r, vec2(prism(oct(p.xz, .5), p.y - .2, .1), YELLOW));
  r = join(r, vec2(prism(oct(p.xz, .4), p.y - .07, .05), GLOW));
  float width = mix(.25, .39, clamp((p.y + 1.5) / 1.5, 0., 1.));
  float body = prism(oct(p.xz, width), p.y + .68, .7) * .95;
  body = max(body, -prism(abs(p.y + .98) - .015, oct(p.xz, width), .03));
  r = join(r, vec2(body, VIOLET));
  r = join(r, vec2(prism(oct(p.xz, .31), p.y + 1.43, .13), HAZARD));
  vec3 b = p - vec3(0, -.38, .36);
  r = join(r, vec2(cut(b, vec3(.12, .22, .06), .03), BLACK));
  return join(r, vec2(cut(b - vec3(0, .06, .05), vec3(.06, .09, .03), .015), GLOW));
}
#elif ICON == 2
vec2 map(vec3 p) {
  p.xz *= rot(.4 + .2 * sin(u_t * TAU));
  p.yz *= rot(.3 + .1 * sin(u_t * TAU));
  p.xy -= vec2(-.28, .3);
  tex = p;
  float o = oct(p.xy, 0.);
  // Aro en dos niveles, con tornillos.
  float ring = prism(abs(o - .68) - .13, p.z, .15);
  ring = max(ring, (o + abs(p.z) - .91) * .7071);
  ring = max(ring, -prism(abs(o - .7) - .012, abs(p.z) - .15, .02));
  vec2 r = vec2(ring, YELLOW);
  r = join(r, vec2(prism(abs(o - .55) - .035, p.z, .19), BLACK));
  r = join(r, vec2(prism(o - .54, p.z, .03), LENS));
  vec2 s = abs(p.xy);
  if (s.y > s.x) s = s.yx;
  r = join(r, vec2(prism(oct(s - vec2(.74, 0), .04), p.z - .15, .03), BLACK));
  // Mango hacia abajo a la derecha: y recorre su longitud.
  vec3 h = vec3(dot(p.xy, vec2(.7071)), dot(p.xy, vec2(.7071, -.7071)), p.z);
  vec2 g = vec2(cut(h - vec3(0, .92, 0), vec3(.1, .16, .1), .04), BLACK);
  float grip = cut(h - vec3(0, 1.32, 0), vec3(.17, .32, .16), .07);
  float rib = abs(fract((h.y - 1.) * 9.) - .5) / 9. - .015;
  grip = max(grip, -max(rib, .145 - max(abs(h.x), abs(h.z))));
  g = join(g, vec2(grip, CARBON));
  g = join(g, vec2(cut(h - vec3(0, 1.74, 0), vec3(.185, .13, .175), .06), HAZARD));
  g = join(g, vec2(box(h - vec3(0, 1.02, 0), vec3(.185, .022, .175)), GLOW));
  if (g.x < r.x) { r = g; tex = h; }
  return r;
}
#elif ICON == 3
vec2 map(vec3 p) {
  p.xz *= rot(.3);
  vec2 r = vec2(9., 0.);
  vec3 t = p;
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    float base = i == 2 ? .78 : (i == 1 || i == 3 ? .56 : .34);
    float h = base + .17 * sin(u_t * TAU * (i == 1 || i == 4 ? 2. : 1.) + n * 1.9);
    vec3 q = p - vec3((n - 2.) * .43, 0, 0);
    vec2 b = vec2(cut(q, vec3(.155, h, .155), .06), YELLOW);
    vec3 c = vec3(q.x, abs(q.y) - h - .1, q.z);
    b = join(b, vec2(cut(c, vec3(.155, .055, .155), .04), GLOW));
    if (b.x < r.x) { r = b; t = q + vec3(n * 3., 0, 0); }
  }
  tex = t;
  return r;
}
#elif ICON == 4
// El calderón del logotipo: un arco, más grueso arriba, y un punto debajo.
float arc(vec2 p) {
  p.y += .34;
  float d = max(oct(p, .76), -oct(p * vec2(1, 1.16), .54));
  return max(d, -p.y);
}
vec2 map(vec3 p) {
  tex = p;
  float body = cut(p, vec3(1.02, 1.02, .18), .07);
  body = max(body, (abs(p.x + p.y) - 1.66) * .7071);
  float edge = max(max(abs(p.x), abs(p.y)) - .88, (abs(p.x + p.y) - 1.46) * .7071);
  body = max(body, -prism(abs(edge) - .025, p.z - .18, .05));
  vec2 r = vec2(body, CARBON);
  r = join(r, vec2(prism(abs(edge) - .02, p.z - .15, .012), GLOW));
  float m = arc(p.xy);
  r = join(r, vec2(max(prism(m, p.z - .22, .16), (m + p.z - .37) * .7071), YELLOW));
  // El punto: una luz dentro de un marco negro.
  float dot2 = oct(p.xy - vec2(0, -.24), .2);
  r = join(r, vec2(prism(abs(dot2) - .03, p.z - .22, .14), BLACK));
  return join(r, vec2(prism(dot2, p.z - .22, .1), GLOW));
}
#endif

/* ---------- Luz y materiales ---------- */
vec3 normalAt(vec3 p) {
  vec2 e = vec2(.0012, -.0012);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x +
    e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}
float shadow(vec3 p, vec3 l) {
  float s = 1., t = .03;
  for (int i = 0; i < 40; i++) {
    float d = map(p + l * t).x;
    s = min(s, 9. * d / t);
    t += clamp(d, .02, .15);
    if (s < .01 || t > 3.) break;
  }
  return clamp(s, 0., 1.);
}
float occlusion(vec3 p, vec3 n) {
  float o = 0., w = 1.;
  for (int i = 1; i < 6; i++) {
    float h = .05 * float(i);
    o += (h - map(p + n * h).x) * w;
    w *= .75;
  }
  return clamp(1. - 1.7 * o, 0., 1.);
}
// Estudio inventado: un foco blanco arriba, neón violeta a la derecha y amarillo a la izquierda.
vec3 studio(vec3 d, float rough) {
  float s = mix(.06, .5, rough);
  vec3 c = mix(vec3(.015, .01, .03), vec3(.1, .08, .16), d.y * .5 + .5);
  c += vec3(1.5, 1.45, 1.4) * (1. - smoothstep(-s, s, abs(d.y - .72) - .16)) * (1. - smoothstep(.5, .95 + s, abs(d.x + .2)));
  c += vec3(.75, .2, 1.8) * (1. - smoothstep(-s, s, abs(d.x - .8) - .13));
  c += vec3(.7, .45, .05) * (1. - smoothstep(-s, s, abs(d.x + .9) - .07));
  return c;
}
vec3 hex(vec2 p) { // x: distancia al borde de la celda; yz: centro de la celda
  vec2 r = vec2(1., 1.732), h = r * .5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g);
  return vec3(.5 - max(dot(q, normalize(r)), q.x), p - g);
}

void main() {
  vec2 uv = (2. * gl_FragCoord.xy - u_res) / u_res.y;
  vec3 target = vec3(0);
#if ICON == 4
  vec3 ro = vec3(0, 0, 8); float zoom = 7.3;
#elif ICON == 3
  vec3 ro = vec3(0, 1.1, 8); float zoom = 6.6;
#elif ICON == 2
  vec3 ro = vec3(.2, .4, 8); float zoom = 5.6; target = vec3(.03, .01, 0);
#elif ICON == 1
  vec3 ro = vec3(.6, 1.2, 8); float zoom = 4.9; target = vec3(0, -.12, 0);
#else
  vec3 ro = vec3(4.4, 4.2, 5.8); float zoom = 5.3; target = vec3(0, .05, 0);
#endif
  vec3 f = normalize(target - ro), right = normalize(cross(f, vec3(0, 1, 0))), up = cross(right, f);
  vec3 rd = normalize(uv.x * right + uv.y * up + zoom * f);

  float t = 4.5, halo = 0.;
  vec2 hit = vec2(1., 0.);
  bool found = false;
  for (int i = 0; i < 220; i++) {
    hit = map(ro + rd * t);
    if (hit.y == GLOW) halo += .0035 / (.02 + hit.x * hit.x * 14.);
    if (hit.x < .0006) { found = true; break; }
    t += hit.x * .72;
    if (t > 13.) break;
  }
  vec3 neon = vec3(.5, .12, 1.);
  if (!found) {
    float a = clamp(halo * .22, 0., .45) * (1. - smoothstep(.75, 1., max(abs(uv.x), abs(uv.y))));
    outColor = vec4(neon * a, a);
    return;
  }

  vec3 p = ro + rd * t, n = normalAt(p);
  // Cuánto sobresale la arista: la pintura se desgasta antes ahí.
  float edge = clamp(1. + map(p - n * .05).x / .05, 0., 1.);
  float ao = occlusion(p, n);
  float mat = map(p).y;
  vec3 q = tex;

  float grain = noise(q * 85.);
  float dirt = fbm(q * 3.2 + 4.);
  float chips = fbm(q * 9. + 11.);
  float scratch = smoothstep(.79, .86, noise(vec3(dot(q, vec3(3, 2, 1)), dot(q, vec3(60, -85, 50)), 2.)))
    * smoothstep(.45, .65, noise(q * 4.));
  float wear = smoothstep(.5, .56, edge * .65 + chips * .75 - .12);
  wear = max(wear, smoothstep(.655, .67, chips));

  vec3 albedo, emit = vec3(0);
  float rough = .5, metal = 0., bump = .02;
  vec3 steel = vec3(.12, .11, .14) + .1 * grain;

  if (mat == YELLOW || mat == HAZARD) {
    albedo = mix(vec3(1., .67, 0.), vec3(1., .8, .04), dirt);
    if (mat == HAZARD) albedo = mix(vec3(.015), albedo, smoothstep(-.1, .1, sin((q.x + q.y + q.z) * 26.)));
    albedo *= mix(.62, 1., smoothstep(.25, .55, dirt + .1 * grain));
    albedo *= mix(1., .45, scratch);
    albedo = mix(albedo, steel, wear);
    metal = wear;
    rough = mix(.42 + .25 * grain, .3, wear);
    bump = .02 + .05 * wear;
  } else if (mat == CARBON) {
    // Fibra de carbono trenzada.
    vec3 an = abs(n);
    vec2 w = (an.y > an.x && an.y > an.z ? q.xz : an.x > an.z ? q.zy : q.xy) * 15.;
    float over = mod(floor(w.x) + floor(w.y), 2.);
    float strand = abs(fract(over > .5 ? w.x : w.y) - .5);
    albedo = mix(vec3(.075, .065, .1), vec3(.012, .01, .018), over * .7 + strand * .5);
    albedo = mix(albedo, steel * 1.6, smoothstep(.45, .7, edge + chips * .4 - .12));
    rough = .28 + .18 * over;
    metal = .6;
    bump = .008;
  } else if (mat == VIOLET) {
    float brushed = noise(vec3(q.x * 4., q.y * 60., q.z * 90.));
    albedo = mix(vec3(.2, .04, .5), vec3(.4, .12, .85), brushed * .6 + dirt * .4);
    albedo = mix(albedo, vec3(.75, .65, .9), smoothstep(.5, .62, edge * .6 + chips * .7 - .12));
    metal = .75;
    rough = .3 + .2 * brushed;
  } else if (mat == GLOW) {
    albedo = vec3(.02);
    float core = .75 + .25 * noise(q * 30.);
    emit = mix(vec3(.2, .012, .75), vec3(.36, .07, 1.), pow(max(dot(n, -rd), 0.), 2.)) * 1.25 * core;
  } else if (mat == LENS) {
    vec3 h = hex(q.xy * 9.);
    float line = 1. - smoothstep(.02, .07, h.x);
    float lit = hash(vec3(floor(h.yz * 3.), 1.));
    float scan = mod(q.y + .55 - u_t * 1.1, 1.1);
    float beam = 1. - smoothstep(0., .16, scan) + 1.2 * (1. - smoothstep(0., .012, scan));
    albedo = vec3(.03, .01, .07);
    emit = vec3(.35, .08, .85) * (line * .75 + .12 + .25 * step(.72, lit));
    emit += vec3(1., .8, .1) * beam * (.25 + line * .8);
    rough = .05;
    metal = .25;
    bump = 0.;
  } else {
    albedo = vec3(.028, .024, .036) * (.7 + .6 * grain);
    albedo = mix(albedo, steel * 1.5, smoothstep(.5, .75, edge + chips * .4 - .12));
    metal = .7;
    rough = .38;
  }

  // Relieve fino.
  n = normalize(n + bump * 3. * (vec3(noise(q * 60.), noise(q * 60. + 19.), noise(q * 60. + 47.)) - .5));

  vec3 key = normalize(vec3(-.5, 1.1, .75)), rim = normalize(vec3(1., .15, .1));
  float fresnel = pow(1. - max(dot(n, -rd), 0.), 5.);
  float sh = shadow(p + n * .004, key);
  float power = mix(160., 12., rough);
  vec3 f0 = mix(vec3(.04), albedo, metal);
  vec3 color = albedo * (1. - metal * .8) * vec3(1.75, 1.68, 1.6) * max(dot(n, key), 0.) * sh;
  color += albedo * (1. - metal * .6) * vec3(.6, .2, 1.28) * max(dot(n, rim), 0.);
  color += albedo * vec3(.4, .36, .5) * ao * (.65 + .35 * n.y);
  color += (f0 + .04) * pow(max(dot(n, normalize(key - rd)), 0.), power) * (power + 8.) / 24. * sh;
  color += studio(reflect(rd, n), rough) * (f0 + (1. - f0) * fresnel * (1. - rough)) * mix(.5, 1., ao);
  color += vec3(.18, .05, .35) * fresnel * ao;
  color *= mix(.35, 1., ao);
  color += emit + neon * min(halo, 1.2) * .16;

  color = color * (2.51 * color + .03) / (color * (2.43 * color + .59) + .14);
  outColor = vec4(pow(clamp(color, 0., 1.), vec3(1. / 2.2)), 1.);
}
