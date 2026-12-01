// Renderiza los iconos de icons.frag y los guarda en src/brand/icons.
//   npm run icons            todos
//   npm run icons -- search  solo uno
// Cada icono animado es una hoja WebP de 6 x 5 fotogramas.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const OUT = path.join(__dirname, '..', '..', 'src', 'brand', 'icons');
const COLUMNS = 6;
const ROWS = 5;
const SUPERSAMPLE = 3;
const ICONS = {
  random: { id: 0, size: 400 },
  artists: { id: 1, size: 400 },
  search: { id: 2, size: 400 },
  visualizer: { id: 3, size: 112 },
  app: { id: 4, still: [16, 24, 32, 48, 64, 128, 256] }
};

// Se ejecuta en la página. Devuelve imágenes en base64.
async function draw(source, { id, size, still }, columns, rows, supersample) {
  const gl = document.createElement('canvas').getContext('webgl2', { preserveDrawingBuffer: true });
  const program = gl.createProgram();
  const add = (type, text) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  };
  add(gl.VERTEX_SHADER, `#version 300 es
    void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`);
  add(gl.FRAGMENT_SHADER, `#version 300 es\n#define ICON ${id}\n${source}`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);

  const render = (pixels, t) => {
    gl.canvas.width = gl.canvas.height = pixels;
    gl.viewport(0, 0, pixels, pixels);
    gl.uniform2f(gl.getUniformLocation(program, 'u_res'), pixels, pixels);
    gl.uniform1f(gl.getUniformLocation(program, 'u_t'), t);
    // Por franjas: un fotograma entero podría superar el tiempo máximo de la GPU.
    gl.enable(gl.SCISSOR_TEST);
    for (let y = 0; y < pixels; y += 100) {
      gl.scissor(0, y, pixels, 100);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.finish();
    }
  };
  const createSheet = (width, height) => {
    const g = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
    g.imageSmoothingQuality = 'high';
    return g;
  };

  if (still) {
    return still.map((pixels) => {
      render(Math.max(512, pixels * supersample), 0);
      const g = createSheet(pixels, pixels);
      g.drawImage(gl.canvas, 0, 0, pixels, pixels);
      return g.canvas.toDataURL('image/png').split(',')[1];
    });
  }
  const g = createSheet(size * columns, size * rows);
  const total = columns * rows;
  for (let i = 0; i < total; i++) {
    render(size * supersample, i / total);
    g.drawImage(gl.canvas, (i % columns) * size, Math.floor(i / columns) * size, size, size);
  }
  return [g.canvas.toDataURL('image/webp', 0.86).split(',')[1]];
}

// Un .ico es un índice seguido de los PNG.
function buildIco(sizes, images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((image, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(sizes[i] % 256, at); // 0 significa 256
    header.writeUInt8(sizes[i] % 256, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(image.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  return Buffer.concat([header, ...images]);
}

app.setPath('userData', path.join(os.tmpdir(), 'k0ver-icons'));
app.whenReady().then(async () => {
  let code = 0;
  try {
    const only = process.argv.slice(2).filter((name) => Object.hasOwn(ICONS, name));
    const source = fs.readFileSync(path.join(__dirname, 'icons.frag'), 'utf8');
    const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
    await win.loadURL('about:blank');
    fs.mkdirSync(OUT, { recursive: true });
    for (const [name, icon] of Object.entries(ICONS)) {
      if (only.length && !only.includes(name)) continue;
      const args = [source, icon, COLUMNS, ROWS, SUPERSAMPLE].map((value) => JSON.stringify(value));
      const images = (await win.webContents.executeJavaScript(`(${draw})(${args})`))
        .map((data) => Buffer.from(data, 'base64'));
      if (icon.still) {
        fs.writeFileSync(path.join(OUT, `${name}.ico`), buildIco(icon.still, images));
        fs.writeFileSync(path.join(OUT, `${name}.png`), images.at(-1));
      } else {
        fs.writeFileSync(path.join(OUT, `${name}.webp`), images[0]);
      }
      console.log(`${name}: ${Math.round(images.reduce((sum, { length }) => sum + length, 0) / 1024)} KB`);
    }
  } catch (err) {
    console.error(err);
    code = 1;
  }
  app.exit(code);
});
