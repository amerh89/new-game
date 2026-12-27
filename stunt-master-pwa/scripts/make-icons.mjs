// Draws the app icons in code and writes real PNG files. Run: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const seg = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return [Math.hypot(px - ax - dx * t, py - ay - dy * t), t];
};
// A flying kick, in a 100 x 100 space: [from, to, radius at from, radius at to, colour]
const SKIN = [240, 178, 122], BLUE = [38, 84, 190], WHITE = [250, 246, 235], SAND = [214, 176, 110], HAIR = [32, 22, 30];
const limbs = [
  [[44, 60], [31, 70], 6.2, 5, SAND], [[31, 70], [40, 80], 5, 4, SAND], [[41, 81], [45, 80], 4, 3.4, WHITE], // tucked leg
  [[47, 57], [66, 47], 6.4, 5.2, SAND], [[66, 47], [82, 38], 5.2, 4, SAND], [[83, 34], [86, 42], 4.4, 3.6, WHITE], // kicking leg
  [[34, 39], [22, 47], 4.4, 3.8, BLUE], [[22, 47], [15, 38], 3.6, 3.2, BLUE], [[14, 36], [14, 35], 4, 4, SKIN], // back arm
  [[36, 36], [46, 58], 8.4, 7, BLUE], // body
  [[41, 37], [54, 40], 4.4, 3.8, BLUE], [[54, 40], [61, 32], 3.6, 3.2, BLUE], [[62, 30], [62, 29], 4, 4, SKIN], // front arm
  [[33, 25], [34, 27], 8, 7.4, SKIN], [[31, 20.5], [36, 19.5], 6.6, 5.6, HAIR], [[27, 24], [28, 27], 4.4, 3.6, HAIR], // head
];
function pixel(x, y) {
  let c = lerp([255, 176, 74], [176, 28, 46], Math.min(1, y / 100));
  const cx = x - 54, cy = y - 50;
  const a = Math.atan2(cy, cx);
  if (Math.floor(((a + Math.PI) / (Math.PI * 2)) * 24) % 2 === 0) c = lerp(c, [255, 214, 120], 0.22);
  const r = Math.hypot(cx, cy);
  if (r < 33) c = lerp([255, 236, 170], [255, 190, 76], r / 33);
  // Rooftops along the bottom.
  const roof = 84 + (Math.floor(x / 14) % 2) * 5;
  if (y > roof) c = [70, 22, 42];
  if (y > roof && y < roof + 1.8) c = [226, 158, 54];
  let line = 99, fill = null;
  for (const [p, q, r0, r1, col] of limbs) {
    const [d, t] = seg(x, y, p, q);
    const e = d - (r0 + (r1 - r0) * t);
    line = Math.min(line, e);
    if (e < 0) fill = lerp(col, [0, 0, 0], Math.max(0, (e + 1.6) * 0.12));
  }
  if (line < 1.7) c = [30, 14, 30];
  if (fill) c = fill;
  return c;
}
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
function png(size) {
  const AA = 3;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0;
    for (let x = 0; x < size; x++) {
      const s = [0, 0, 0];
      for (let j = 0; j < AA; j++) for (let i = 0; i < AA; i++) {
        const p = pixel(((x + (i + 0.5) / AA) / size) * 100, ((y + (j + 0.5) / AA) / size) * 100);
        for (let k = 0; k < 3; k++) s[k] += p[k];
      }
      for (let k = 0; k < 3; k++) raw[o++] = Math.max(0, Math.min(255, Math.round(s[k] / (AA * AA))));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const dir = new URL('../public/icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  const data = png(size);
  writeFileSync(new URL(name, dir), data);
  console.log(name, size, data.length, 'bytes');
}
