// Builds "Stunt Block", the game's own display typeface, from the little letter
// grids below. Run: node scripts/make-font.mjs  -> src/assets/stuntblock.ttf
import { writeFileSync } from 'node:fs';

const G = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.####|#....|#....|#....|#....|#....|.####', D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####', F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.####|#....|#....|#..##|#...#|#...#|.####', H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '###|.#.|.#.|.#.|.#.|.#.|###', J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#', R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.', V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#', X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', 1: '.#.|##.|.#.|.#.|.#.|.#.|###',
  2: '.###.|#...#|....#|..##.|.#...|#....|#####', 3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '#...#|#...#|#...#|#####|....#|....#|....#', 5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.', 7: '#####|....#|...#.|..#..|..#..|..#..|..#..',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.', 9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  '.': '.|.|.|.|.|.|#', ',': '..|..|..|..|..|.#|#.', '!': '#|#|#|#|#|.|#', '?': '.###.|#...#|....#|..##.|..#..|.....|..#..',
  ':': '.|.|#|.|.|#|.', '-': '....|....|....|####|....|....|....', '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....', '%': '#...#|....#|...#.|..#..|.#...|#....|#...#',
  "'": '#|#|.|.|.|.|.', '"': '#.#|#.#|...|...|...|...|...', '(': '.#|#.|#.|#.|#.|#.|.#', ')': '#.|.#|.#|.#|.#|.#|#.',
  '&': '.##..|#..#.|#..#.|.##..|#..##|#..#.|.##.#', '=': '....|....|####|....|####|....|....', '#': '.#.#.|.#.#.|#####|.#.#.|#####|.#.#.|.#.#.',
  '>': '#...|##..|###.|####|###.|##..|#...', '<': '...#|..##|.###|####|.###|..##|...#', '*': '.....|#.#.#|.###.|#####|.###.|#.#.#|.....',
};

const SUB = 10; // sub-cells per grid pixel
const FAT = 2; // extra weight on vertical strokes, in sub-cells
const UX = 11; // font units per sub-cell
const UY = 10;
const CHAMFER = 3.6; // corner cut, in sub-cells

function outline(rows) {
  const w = rows[0].length;
  const W = w * SUB + FAT * 2;
  const H = rows.length * SUB;
  const on = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const row = rows[Math.floor(y / SUB)];
    const gx = x - FAT;
    for (let c = Math.floor((gx - FAT) / SUB); c <= Math.floor((gx + FAT) / SUB); c++) {
      if (row[c] === '#' && gx >= c * SUB - FAT && gx < (c + 1) * SUB + FAT) return true;
    }
    return false;
  };
  // Directed boundary edges with the filled side on the right (y grows downward here).
  const edges = new Map();
  const add = (x0, y0, x1, y1) => {
    const k = `${x0},${y0}`;
    if (!edges.has(k)) edges.set(k, []);
    edges.get(k).push([x1, y1]);
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, x + 1, y);
      if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) add(x, y + 1, x, y);
    }
  const loops = [];
  while (edges.size) {
    const [startKey] = edges.keys();
    const start = startKey.split(',').map(Number);
    const pts = [start];
    let cur = start;
    let dir = null;
    for (;;) {
      const k = cur.join(',');
      const outs = edges.get(k);
      // At a pinch point turn right, which keeps diagonal pixels as one shape.
      let i = 0;
      if (outs.length > 1 && dir) {
        const left = outs.findIndex(([x, y]) => dir[0] * (y - cur[1]) - dir[1] * (x - cur[0]) < 0);
        if (left >= 0) i = left;
      }
      const nxt = outs.splice(i, 1)[0];
      if (!outs.length) edges.delete(k);
      dir = [nxt[0] - cur[0], nxt[1] - cur[1]];
      cur = nxt;
      if (cur[0] === start[0] && cur[1] === start[1]) break;
      pts.push(cur);
    }
    const n = pts.length;
    const corners = pts.filter((p, j) => {
      const a = pts[(j + n - 1) % n];
      const b = pts[(j + 1) % n];
      return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]);
    });
    const m = corners.length;
    const cut = [];
    corners.forEach((p, j) => {
      for (const q of [corners[(j + m - 1) % m], corners[(j + 1) % m]]) {
        const d = Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]);
        const c = Math.min(CHAMFER, d / 2);
        cut.push([p[0] + (Math.sign(q[0] - p[0]) * c), p[1] + Math.sign(q[1] - p[1]) * c]);
      }
    });
    loops.push(cut.map(([x, y]) => [Math.round(x * UX), Math.round((H - y) * UY)]).filter((p, j, a) => {
      const q = a[(j + a.length - 1) % a.length];
      return p[0] !== q[0] || p[1] !== q[1];
    }));
  }
  return { loops, width: W * UX };
}

// ------------------------------------------------------------ TrueType tables
const u16 = (v) => [(v >> 8) & 255, v & 255];
const u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const pad4 = (b) => { while (b.length % 4) b.push(0); return b; };
const GAP = 22;

const glyphs = [{ code: null, loops: [[[60, 0], [60, 700], [500, 700], [500, 0]]], adv: 560 }, { code: 32, loops: [], adv: 330 }];
for (const [ch, s] of Object.entries(G)) {
  const { loops, width } = outline(s.split('|'));
  glyphs.push({ code: ch.charCodeAt(0), loops: loops.map((l) => l.map(([x, y]) => [x + GAP, y])), adv: width + GAP * 2 });
}
glyphs.sort((a, b) => (a.code ?? -1) - (b.code ?? -1));

const glyf = [];
const loca = [];
const metrics = [];
let maxPts = 0;
let maxCont = 0;
const box = [9999, 9999, -9999, -9999];
for (const g of glyphs) {
  loca.push(glyf.length);
  if (!g.loops.length) { metrics.push([g.adv, 0]); continue; }
  const pts = g.loops.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  box[0] = Math.min(box[0], b[0]); box[1] = Math.min(box[1], b[1]); box[2] = Math.max(box[2], b[2]); box[3] = Math.max(box[3], b[3]);
  maxPts = Math.max(maxPts, pts.length);
  maxCont = Math.max(maxCont, g.loops.length);
  const out = [...u16(g.loops.length), ...b.flatMap(u16)];
  let end = -1;
  for (const l of g.loops) out.push(...u16((end += l.length)));
  out.push(0, 0);
  for (const _ of pts) out.push(1);
  for (const axis of [0, 1]) { let prev = 0; for (const p of pts) { out.push(...u16(p[axis] - prev)); prev = p[axis]; } }
  glyf.push(...pad4(out));
  metrics.push([g.adv, b[0]]);
}
loca.push(glyf.length);

const mapped = glyphs.map((g, i) => [g.code, i]).filter(([c]) => c !== null);
for (let c = 97; c <= 122; c++) mapped.push([c, glyphs.findIndex((g) => g.code === c - 32)]);
mapped.sort((a, b) => a[0] - b[0]);
const segs = [...mapped.map(([c, i]) => [c, c, (i - c) & 0xffff]), [0xffff, 0xffff, 1]];
const pow = 2 ** Math.floor(Math.log2(segs.length));
const sub = [
  ...u16(4), ...u16(16 + segs.length * 8), ...u16(0), ...u16(segs.length * 2), ...u16(pow * 2), ...u16(Math.log2(pow)), ...u16((segs.length - pow) * 2),
  ...segs.flatMap((s) => u16(s[1])), 0, 0, ...segs.flatMap((s) => u16(s[0])), ...segs.flatMap((s) => u16(s[2])), ...segs.flatMap(() => u16(0)),
];
const names = { 1: 'Stunt Block', 2: 'Regular', 3: 'StuntBlock-Regular-1', 4: 'Stunt Block Regular', 5: 'Version 1.0', 6: 'StuntBlock-Regular' };
const recs = [];
const strs = [];
for (const [id, s] of Object.entries(names)) {
  const b = [...s].flatMap((c) => u16(c.charCodeAt(0)));
  recs.push(...u16(3), ...u16(1), ...u16(0x409), ...u16(Number(id)), ...u16(b.length), ...u16(strs.length));
  strs.push(...b);
}
const ASC = 800;
const DESC = -120;
const avg = Math.round(metrics.reduce((n, m) => n + m[0], 0) / metrics.length);
const tables = {
  'OS/2': [
    ...u16(4), ...u16(avg), ...u16(900), ...u16(5), ...u16(0), ...[650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0].flatMap(u16),
    ...[2, 0, 9, 0, 0, 0, 0, 0, 0, 0], ...u32(1), ...u32(0), ...u32(0), ...u32(0), 83, 84, 78, 84, ...u16(0x40), ...u16(32), ...u16(122),
    ...u16(ASC), ...u16(DESC), ...u16(0), ...u16(ASC), ...u16(-DESC), ...u32(1), ...u32(0), ...u16(700), ...u16(700), ...u16(0), ...u16(32), ...u16(1),
  ],
  cmap: [...u16(0), ...u16(1), ...u16(3), ...u16(1), ...u32(12), ...sub],
  glyf,
  head: [...u32(0x10000), ...u32(0x10000), ...u32(0), ...u32(0x5f0f3cf5), ...u16(3), ...u16(1000), ...u32(0), ...u32(3800000000), ...u32(0), ...u32(3800000000),
    ...box.flatMap(u16), ...u16(0), ...u16(8), ...u16(2), ...u16(1), ...u16(0)],
  hhea: [...u32(0x10000), ...u16(ASC), ...u16(DESC), ...u16(0), ...u16(Math.max(...metrics.map((m) => m[0]))), ...u16(0), ...u16(0), ...u16(box[2]), ...u16(1), ...u16(0), ...u16(0),
    ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(glyphs.length)],
  hmtx: metrics.flatMap(([a, l]) => [...u16(a), ...u16(l)]),
  loca: loca.flatMap(u32),
  maxp: [...u32(0x10000), ...u16(glyphs.length), ...u16(maxPts), ...u16(maxCont), ...u16(0), ...u16(0), ...u16(2), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u16(0)],
  name: [...u16(0), ...u16(Object.keys(names).length), ...u16(6 + recs.length), ...recs, ...strs],
  post: [...u32(0x30000), ...u32(0), ...u16(-75), ...u16(50), ...u32(0), ...u32(0), ...u32(0), ...u32(0), ...u32(0)],
};
const sum = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0; return s; };
const tags = Object.keys(tables).sort();
const n = tags.length;
const p2 = 2 ** Math.floor(Math.log2(n));
const head = [...u32(0x10000), ...u16(n), ...u16(p2 * 16), ...u16(Math.log2(p2)), ...u16((n - p2) * 16)];
let off = 12 + n * 16;
const body = [];
let headAt = 0;
for (const t of tags) {
  const data = tables[t];
  const len = data.length;
  const padded = pad4([...data]);
  if (t === 'head') headAt = off;
  head.push(...[...t].map((c) => c.charCodeAt(0)), ...u32(sum(padded)), ...u32(off), ...u32(len));
  body.push(...padded);
  off += padded.length;
}
const file = [...head, ...body];
file.splice(headAt + 8, 4, ...u32((0xb1b0afba - sum(file)) >>> 0));
writeFileSync(new URL('../src/assets/stuntblock.ttf', import.meta.url), Buffer.from(file));
console.log(`stuntblock.ttf: ${glyphs.length} glyphs, ${file.length} bytes`);
