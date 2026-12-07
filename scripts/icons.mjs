// Draws the app icons (PNG) with no dependencies: a dark tile with a small shape of four cubes,
// drawn in an isometric view in the game's cube colour with dark edges.
// Run it only when the icon design changes, then run scripts/build.mjs.
//
//   node scripts/icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/icons');

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const BG = hex('#F5F3EF'), TILE = hex('#2D3348'), EDGE = hex('#1C2130');
const TOP = hex('#A9CBFF'), LEFT = hex('#6FA8FF'), RIGHT = hex('#3F7FE0');
const CELLS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, -1]]; // a twisted shape: it has a left and right hand

function sdRoundRect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = (x1 - x0) / 2 - r, hh = (y1 - y0) / 2 - r;
  const dx = Math.abs(x - cx) - hw, dy = Math.abs(y - cy) - hh;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Shrink a polygon toward its centre (for the dark edge around each face).
function inset(pts, k) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  return pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
}

// Layers: [test(x, y), colour], painted in order. `s` scales the content toward the centre.
function scene(full, s) {
  const k = (v) => 0.5 + (v - 0.5) * s;
  const layers = [];
  if (full) layers.push([() => true, BG]);
  layers.push([(x, y) => sdRoundRect(x, y, k(0.06), k(0.06), k(0.94), k(0.94), 0.2 * s) <= 0, TILE]);
  // Isometric projection, scaled and centred on the tile.
  const c30 = Math.cos(Math.PI / 6), s30 = 0.5;
  const P = (x, y, z) => [(x - z) * c30, -y + (x + z) * s30];
  const all = [];
  for (const [x, y, z] of CELLS) for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) all.push(P(x + dx, y + dy, z + dz));
  const minX = Math.min(...all.map((p) => p[0])), maxX = Math.max(...all.map((p) => p[0]));
  const minY = Math.min(...all.map((p) => p[1])), maxY = Math.max(...all.map((p) => p[1]));
  const size = 0.6 * s / Math.max(maxX - minX, maxY - minY);
  const T = ([u, v]) => [0.5 + (u - (minX + maxX) / 2) * size, 0.5 + (v - (minY + maxY) / 2) * size];
  // Far cubes first.
  const order = CELLS.slice().sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]) || a[1] - b[1]);
  for (const [x, y, z] of order) {
    const faces = [
      [[x, y + 1, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1], [x, y + 1, z + 1], TOP],       // top
      [[x, y, z + 1], [x + 1, y, z + 1], [x + 1, y + 1, z + 1], [x, y + 1, z + 1], LEFT],     // front-left (+z)
      [[x + 1, y, z], [x + 1, y, z + 1], [x + 1, y + 1, z + 1], [x + 1, y + 1, z], RIGHT],    // front-right (+x)
    ];
    for (const f of faces) {
      const pts = f.slice(0, 4).map((p) => T(P(...p)));
      layers.push([(px, py) => inPoly(px, py, pts), EDGE]);
      const inner = inset(pts, 0.8);
      layers.push([(px, py) => inPoly(px, py, inner), f[4]]);
    }
  }
  return layers;
}

function render(size, layers, opaque) {
  const px = Buffer.alloc(size * size * 4);
  const N = 4; // 4 x 4 samples per pixel for smooth edges
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sj = 0; sj < N; sj++) for (let si = 0; si < N; si++) {
        const x = (i + (si + 0.5) / N) / size, y = (j + (sj + 0.5) / N) / size;
        let c = null;
        for (const [test, col] of layers) if (test(x, y)) c = col;
        if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
      }
      const n = N * N, o = (j * size + i) * 4;
      if (a) { px[o] = Math.round(r / (a / 255)); px[o + 1] = Math.round(g / (a / 255)); px[o + 2] = Math.round(b / (a / 255)); }
      px[o + 3] = opaque ? 255 : Math.round(a / n);
    }
  }
  return png(size, px);
}

// Minimal PNG encoder (RGBA, 8 bit).
function png(size, px) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xFFFFFFFF; for (const x of buf) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon-192.png'), render(192, scene(false, 1)));
fs.writeFileSync(path.join(out, 'icon-512.png'), render(512, scene(false, 1)));
// Maskable: full-bleed background, content inside the central safe zone.
fs.writeFileSync(path.join(out, 'icon-maskable-512.png'), render(512, scene(true, 0.78), true));
// iPhone home screen: opaque, iOS rounds the corners itself.
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), render(180, scene(true, 0.9), true));
console.log('Icons written to docs/icons/');
