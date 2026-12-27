import * as THREE from 'three';
import { STROKES } from '../textures';
import type { DecorDef, Tuple3 } from '../types';
import { GOLD, IRON, LACQUER, RUBBER, STEEL, WOOD, ZINC, cable, chamfer, dice, join, lathe, lumpy, part, place, rod, slab, smoothNormals, stuff, tube } from './geo';
import type { Stuff, V3 } from './geo';
import type { Lamp } from './light';

/** Collects modelled scenery. The stage turns each pile into one draw call. */
export interface Bin {
  solid(g: THREE.BufferGeometry, tag?: string): void;
  /** Self-lit shapes. Colours above 1 bloom. */
  glow(g: THREE.BufferGeometry, tag?: string): void;
  lantern(g: THREE.BufferGeometry, tag?: string): void;
  pane(g: THREE.BufferGeometry, lit: boolean, tag?: string): void;
  picture(g: THREE.BufferGeometry, key: string, tag?: string): void;
  halo(p: V3, size: number, color: string, a: number): void;
  lamp(l: Lamp): void;
  steam(p: V3): void;
}

type Face = 'z' | 'px' | 'nx';
const turn = (f: Face): number => (f === 'px' ? Math.PI / 2 : f === 'nx' ? -Math.PI / 2 : 0);
const lampAt = (p: V3, color: string, power: number, range: number): Lamp => ({ x: p[0], y: p[1], z: p[2], color: new THREE.Color(color), power, range });

/** Flat colour for self-lit parts, scaled past white so it glows. */
function lightUp(g: THREE.BufferGeometry, color: string, k: number): THREE.BufferGeometry {
  const o = part(g, stuff(color, 1, 0));
  const c = o.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < c.array.length; i++) c.array[i]! *= k;
  return o;
}

// ---------------------------------------------------------------- lanterns
export function lantern(b: Bin, p: Tuple3, s: number, tag: string, wire = 0.5): void {
  // Pleated paper: ribs that bulge between the hoops.
  const prof: THREE.Vector2[] = [];
  const N = 27;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = (t - 0.5) * 0.52;
    const r = 0.315 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t - 0.5) * 1.86, 2.3)), 0.5) + 0.015;
    prof.push(new THREE.Vector2(r + (i % 3 === 0 ? -0.006 : 0.005), y));
  }
  const paper = new THREE.LatheGeometry(prof, 22);
  paper.deleteAttribute('uv');
  b.lantern(place(paper.toNonIndexed(), p, [0, 0, 0], s), tag);
  const metal = [
    lathe(GOLD, [[0, 0.32], [0.05, 0.32], [0.13, 0.3], [0.145, 0.25], [0.135, 0.23]], 18),
    lathe(GOLD, [[0.135, -0.23], [0.145, -0.25], [0.13, -0.3], [0.05, -0.32], [0, -0.32]], 18),
    rod(IRON, [0, 0.31, 0], [0, 0.31 + wire, 0], 0.008, 5),
    lathe(stuff('#c0342a', 0.8), [[0, -0.33], [0.03, -0.35], [0.022, -0.39], [0.045, -0.43], [0.05, -0.66], [0, -0.66]], 10),
    lathe(GOLD, [[0.026, -0.385], [0.034, -0.4], [0.026, -0.415]], 10),
  ];
  b.solid(place(join(metal), p, [0, 0, 0], s), tag);
  b.halo(p, 1.9 * s, '#ff6a24', 0.2);
}

// ---------------------------------------------------------------- neon
/** Letters as single strokes, the way neon tube is bent. 4 wide, 6 high, y down. */
const LETTERS: Record<string, number[][]> = {
  A: [[0, 6, 2, 0, 4, 6], [0.8, 3.9, 3.2, 3.9]],
  B: [[0, 6, 0, 0, 2.6, 0, 3.5, 0.7, 3.5, 2, 2.6, 2.8, 0, 2.8], [2.6, 2.8, 3.9, 3.6, 3.9, 5.2, 2.8, 6, 0, 6]],
  D: [[0, 0, 0, 6, 2.2, 6, 3.8, 4.6, 3.8, 1.4, 2.2, 0, 0, 0]],
  E: [[3.8, 0, 0, 0, 0, 6, 3.8, 6], [0, 2.9, 3, 2.9]],
  G: [[3.8, 1.1, 2.8, 0, 1.2, 0, 0, 1.4, 0, 4.6, 1.2, 6, 2.8, 6, 3.8, 4.8, 3.8, 3.3, 2.2, 3.3]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  K: [[0, 0, 0, 6], [3.8, 0, 0, 3.4], [1.2, 2.5, 3.9, 6]],
  L: [[0, 0, 0, 6, 3.6, 6]],
  N: [[0, 6, 0, 0, 4, 6, 4, 0]],
  O: [[1.3, 0, 2.7, 0, 4, 1.4, 4, 4.6, 2.7, 6, 1.3, 6, 0, 4.6, 0, 1.4, 1.3, 0]],
  R: [[0, 6, 0, 0, 2.6, 0, 3.7, 0.9, 3.7, 2.3, 2.6, 3.2, 0, 3.2], [1.9, 3.2, 3.9, 6]],
  S: [[3.8, 1, 2.8, 0, 1.2, 0, 0.1, 1, 0.3, 2.3, 3.5, 3.6, 3.9, 4.9, 2.8, 6, 1.1, 6, 0, 5]],
  T: [[0, 0, 4, 0], [2, 0, 2, 6]],
  U: [[0, 0, 0, 4.7, 1.2, 6, 2.8, 6, 4, 4.7, 4, 0]],
  W: [[0, 0, 0.9, 6, 2, 1.8, 3.1, 6, 4, 0]],
  Y: [[0, 0, 2, 3, 4, 0], [2, 3, 2, 6]],
};
function strokes(b: Bin, list: number[][], ox: number, oy: number, k: number, r: number, color: string, m: THREE.Matrix4, tag: string, power = 3.4): void {
  for (const st of list) {
    const pts: V3[] = [];
    for (let i = 0; i < st.length; i += 2) pts.push([ox + st[i]! * k, oy - st[i + 1]! * k, 0.05]);
    const white = tube(stuff('#fff'), pts, r, 7);
    b.glow(lightUp(white, color, power).applyMatrix4(m), tag);
    // Clips that hold the glass off the board
    b.solid(rod(IRON, [pts[0]![0], pts[0]![1], -0.04], [pts[0]![0], pts[0]![1], 0.05], r * 0.8, 5).applyMatrix4(m), tag);
  }
}

function sign(b: Bin, d: Extract<DecorDef, { kind: 'sign' }>, tag: string): void {
  const [w, h] = d.size;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...d.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn(d.face), 0)), new THREE.Vector3(1, 1, 1));
  const add = (g: THREE.BufferGeometry): void => b.solid(g.applyMatrix4(m), tag);
  const board: Stuff = stuff(d.color, 0.38, 0.05);
  add(slab(stuff('#1c1518', 0.6, 0.4), w + 0.08, h + 0.08, 0.16, [0, 0, -0.09], undefined, 0.02));
  add(slab(board, w - 0.06, h - 0.06, 0.03, [0, 0, 0], undefined, 0.012));
  // Raised gold border
  const e = Math.min(w, h) * 0.075;
  for (const s of [1, -1]) {
    add(slab(GOLD, w - e * 1.4, 0.035, 0.04, [0, s * (h / 2 - e), 0.015], undefined, 0.01));
    add(slab(GOLD, 0.035, h - e * 1.4, 0.04, [s * (w / 2 - e), 0, 0.015], undefined, 0.01));
  }
  const inkGlow = d.glow ? 1.9 : 0.8;
  if (d.text) {
    const n = d.text.length;
    const unit = Math.min((h * 0.52) / 6, (w * 0.82) / (n * 5.1 - 1.1));
    const total = (n * 5.1 - 1.1) * unit;
    [...d.text].forEach((ch, i) => strokes(b, LETTERS[ch] ?? [], -total / 2 + i * 5.1 * unit, 3 * unit, unit, 0.026, d.ink, m, tag, inkGlow));
    // Border tube
    const bx = w / 2 - e * 2;
    const by = h / 2 - e * 2;
    strokes(b, [[-bx, by, bx, by, bx, -by, -bx, -by, -bx, by]], 0, 0, 1, 0.014, '#ff4a3a', m, tag, inkGlow * 1.1);
  }
  const gl = [...(d.glyphs ?? '')];
  gl.forEach((ch, i) => {
    const across = d.vertical ? 1 : gl.length;
    const down = d.vertical ? gl.length : 1;
    const s = Math.min(w / across, h / down) * 0.68;
    const cx = d.vertical ? 0 : (i + 0.5 - gl.length / 2) * (w / across) * 0.94;
    const cy = d.vertical ? (gl.length / 2 - i - 0.5) * (h / down) * 0.94 : 0;
    strokes(b, STROKES[ch] ?? [], cx - s / 2, cy + s / 2, s / 10, s * 0.034, d.ink, m, tag, inkGlow);
  });
  if (d.vertical && d.face === 'z') {
    // Hung off the wall on two arms
    const s = Math.sign(d.pos[0]);
    for (const y of [h / 2 - 0.2, -h / 2 + 0.2]) add(rod(IRON, [0, y, -0.09], [s * 0.7, y, -0.09], 0.025, 6));
  }
  if (d.glow) {
    const out = new THREE.Vector3(0, 0, 0.5).applyMatrix4(m);
    const mix = new THREE.Color(d.ink).lerp(new THREE.Color(d.color), 0.45);
    const n = d.face === 'z' && d.vertical ? 1 : Math.max(1, Math.round(w / 1.8));
    for (let i = 0; i < n; i++) {
      const q = new THREE.Vector3(n > 1 ? ((i + 0.5) / n - 0.5) * w : 0, 0, 0.5).applyMatrix4(m);
      b.lamp({ x: q.x, y: q.y, z: q.z, color: mix, power: 2.3 / Math.sqrt(n), range: 7 });
    }
    b.halo([out.x, out.y, out.z], Math.max(w, h) * 1.3, d.color, 0.1);
  }
}

// ---------------------------------------------------------------- windows and doors
function windowUnit(b: Bin, d: Extract<DecorDef, { kind: 'window' }>, tag: string): void {
  const [w, h] = d.size;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...d.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn(d.face), 0)), new THREE.Vector3(1, 1, 1));
  const add = (g: THREE.BufferGeometry): void => b.solid(g.applyMatrix4(m), tag);
  const stone = stuff('#7d7068', 0.85);
  const frame = stuff('#3b2420', 0.5);
  add(slab(stone, w + 0.34, 0.13, 0.28, [0, -h / 2 - 0.06, 0.1], undefined, 0.02));
  add(slab(stone, w + 0.3, 0.2, 0.14, [0, h / 2 + 0.1, 0.05], undefined, 0.02));
  add(slab(stone, w + 0.4, 0.05, 0.2, [0, h / 2 + 0.22, 0.08], undefined, 0.012));
  for (const s of [1, -1]) {
    add(slab(stone, 0.13, h, 0.1, [s * (w / 2 + 0.065), 0, 0.03], undefined, 0.015));
    add(slab(frame, 0.07, h, 0.08, [s * (w / 2 - 0.035), 0, 0.03]));
    add(slab(frame, w, 0.07, 0.08, [0, s * (h / 2 - 0.035), 0.03]));
  }
  add(slab(frame, 0.045, h, 0.06, [0, 0, 0.035]));
  add(slab(frame, w, 0.05, 0.07, [0, h * 0.08, 0.04]));
  const pane = new THREE.PlaneGeometry(w - 0.1, h - 0.1).translate(0, 0, 0.012);
  b.pane(pane.applyMatrix4(m), d.lit, tag);
  if (d.lit) {
    const q = new THREE.Vector3(0, 0, 0.35).applyMatrix4(m);
    b.lamp(lampAt([q.x, q.y, q.z], '#ffae58', 1.5, 6));
  }
}

function doorUnit(b: Bin, d: Extract<DecorDef, { kind: 'door' }>, tag: string, awn: string): void {
  const [w, h] = d.size;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...d.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn(d.face), 0)), new THREE.Vector3(1, 1, 1));
  const add = (g: THREE.BufferGeometry): void => b.solid(g.applyMatrix4(m), tag);
  const stone = stuff('#6d625c', 0.85);
  const paint = stuff('#14504a', 0.42);
  add(slab(stuff('#1d1416', 0.7), w + 0.02, h, 0.06, [0, 0, 0]));
  for (const s of [1, -1]) add(slab(stone, 0.18, h + 0.1, 0.16, [s * (w / 2 + 0.05), 0, 0.05], undefined, 0.02));
  add(slab(stone, w + 0.42, 0.24, 0.2, [0, h / 2 + 0.08, 0.06], undefined, 0.02));
  add(slab(paint, w - 0.1, h - 0.1, 0.05, [0, -0.03, 0.045]));
  for (const y of [-0.62, 0.32]) {
    for (const s of [1, -1]) {
      add(slab(stuff('#0e3c38', 0.45), w * 0.36, y < 0 ? 0.7 : 0.86, 0.02, [s * w * 0.22, y, 0.072], undefined, 0.008));
      add(slab(paint, w * 0.27, y < 0 ? 0.56 : 0.72, 0.03, [s * w * 0.22, y, 0.078], undefined, 0.014));
    }
  }
  add(lathe(GOLD, [[0, 0.05], [0.03, 0.045], [0.034, 0.02], [0.014, 0], [0.02, -0.02]], 12, [w / 2 - 0.16, -0.1, 0.1], [Math.PI / 2, 0, 0]));
  add(slab(stuff('#574f4c', 0.9), w + 0.5, 0.1, 0.34, [0, -h / 2 + 0.05, 0.12], undefined, 0.02));
  // Little cloth canopy and a bulkhead lamp
  clothRoof(b, w + 0.5, 0.62, awn, new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(0, h / 2 + 0.62, 0.02)), tag, 0.34);
  add(slab(IRON, 0.1, 0.06, 0.12, [0, h / 2 + 0.3, 0.1]));
  b.glow(lightUp(new THREE.SphereGeometry(0.06, 10, 8), '#ffd9a0', 3.5).translate(0, h / 2 + 0.23, 0.15).applyMatrix4(m), tag);
  const q = new THREE.Vector3(0, h / 2 + 0.1, 0.3).applyMatrix4(m);
  b.lamp(lampAt([q.x, q.y, q.z], '#ffbe7a', 1.6, 5));
}

/** Striped cloth stretched over a frame, sloping away from the wall, with a scalloped edge. */
export function clothRoof(b: Bin, w: number, depth: number, color: string, m: THREE.Matrix4, tag: string, drop = 0.3, frill = 0.2): void {
  const stripes = Math.max(4, Math.round(w / 0.26));
  const parts: THREE.BufferGeometry[] = [];
  const sw = w / stripes;
  for (let i = 0; i < stripes; i++) {
    const s = stuff(i % 2 ? '#e9dcc2' : color, 0.9);
    const g = new THREE.PlaneGeometry(sw, 1, 4, 7);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k) / sw + 0.5;
      const t = 0.5 - p.getY(k);
      const x = -w / 2 + (i + u) * sw;
      const sagv = Math.sin(u * Math.PI) * 0.012 + Math.sin(t * Math.PI) * 0.035;
      if (t < 0.8) p.setXYZ(k, x, -drop * (t / 0.8) - sagv, (depth * t) / 0.8);
      else {
        const f = (t - 0.8) / 0.2;
        p.setXYZ(k, x, -drop - f * frill * (0.55 + 0.45 * Math.sin(u * Math.PI)), depth + f * 0.012);
      }
    }
    g.computeVertexNormals();
    const back = g.clone();
    const idx = back.index!.array as Uint16Array;
    for (let q = 0; q < idx.length; q += 3) [idx[q], idx[q + 1]] = [idx[q + 1]!, idx[q]!];
    back.computeVertexNormals();
    back.translate(0, -0.006, 0);
    parts.push(part(g, s), part(back, s, () => 0.7));
  }
  parts.push(rod(IRON, [-w / 2, -drop - 0.02, depth - 0.01], [w / 2, -drop - 0.02, depth - 0.01], 0.014, 6));
  for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) parts.push(rod(IRON, [x, -drop - 0.02, depth], [x, -drop - 0.25, 0], 0.012, 6));
  b.solid(join(parts).applyMatrix4(m), tag);
}

// ---------------------------------------------------------------- street furniture
function aircon(b: Bin, p: V3, face: Face, tag: string): void {
  const white = stuff('#b9b6ae', 0.55, 0.15);
  const g = [
    slab(white, 0.95, 0.68, 0.38, [0, 0, 0.22], undefined, 0.03),
    lathe(stuff('#1a1a1e', 0.7), [[0, 0], [0.26, 0], [0.275, 0.012]], 22, [-0.14, 0, 0.405], [Math.PI / 2, 0, 0]),
    ...[0.08, 0.15, 0.22].map((r) => place(part(new THREE.TorusGeometry(r, 0.006, 5, 22), ZINC), [-0.14, 0, 0.425])),
    slab(ZINC, 0.5, 0.012, 0.012, [-0.14, 0, 0.425]),
    slab(ZINC, 0.012, 0.5, 0.012, [-0.14, 0, 0.425]),
    ...[-0.22, -0.11, 0, 0.11, 0.22].map((y) => slab(stuff('#8f8c86', 0.6), 0.2, 0.03, 0.02, [0.3, y, 0.41])),
    slab(IRON, 0.05, 0.05, 0.46, [-0.36, -0.38, 0.22]),
    slab(IRON, 0.05, 0.05, 0.46, [0.36, -0.38, 0.22]),
    rod(IRON, [-0.36, -0.4, 0.42], [-0.36, -0.68, 0], 0.014, 5),
    rod(IRON, [0.36, -0.4, 0.42], [0.36, -0.68, 0], 0.014, 5),
    tube(stuff('#d6d0c4', 0.7), [[0.42, -0.2, 0.1], [0.56, -0.3, 0.06], [0.58, -0.9, 0.04], [0.55, -1.6, 0.04]], 0.024, 7, true),
  ];
  b.solid(place(join(g), p, [0, turn(face), 0]), tag);
}
function bags(b: Bin, x: number, z: number, n: number, seed: number, tag: string): void {
  const r = dice(seed);
  for (let i = 0; i < n; i++) {
    const s = 0.24 + r() * 0.1;
    const c = r() < 0.75 ? '#17161b' : '#2a3a4a';
    const px = x + (r() - 0.5) * 0.24;
    const pz = z + (i - n / 2) * 0.42 + r() * 0.1;
    b.solid(join([lumpy(stuff(c, 0.32), s, [px, s * 0.52, pz], [0.9, 0.95, 1], seed + i * 5, 0.07, 4), lathe(stuff(c, 0.35), [[0.02, 0], [0.028, 0.03], [0.06, 0.09], [0.03, 0.1]], 8, [px, s * 1.42, pz], [0.2, 0, 0.2])]), tag);
  }
}
function plant(b: Bin, x: number, z: number, h: number, seed: number, tag: string, y = 0): void {
  const r = dice(seed);
  const pot = stuff(['#8a4028', '#2f5f74', '#6a5a4c'][Math.floor(r() * 3)]!, 0.45);
  const g: THREE.BufferGeometry[] = [
    lathe(pot, [[0, 0], [0.12, 0], [0.17, 0.24], [0.19, 0.25], [0.19, 0.3], [0.165, 0.3], [0.15, 0.26], [0, 0.26]], 18),
  ];
  const leaves = 26;
  for (let i = 0; i < leaves; i++) {
    const a = r() * Math.PI * 2;
    const len = h * (0.5 + r() * 0.5);
    const lean = 0.25 + r() * 0.75;
    const wd = 0.028 + r() * 0.03;
    const pos: number[] = [];
    const segs = 5;
    const at = (t: number): THREE.Vector3 => new THREE.Vector3(Math.cos(a) * lean * len * t * t * 0.8, 0.26 + len * t - lean * len * t * t * 0.42, Math.sin(a) * lean * len * t * t * 0.8);
    for (let k = 0; k < segs; k++) {
      const p0 = at(k / segs);
      const p1 = at((k + 1) / segs);
      const w0 = wd * Math.sin(((k + 0.35) / (segs + 0.35)) * Math.PI);
      const w1 = k === segs - 1 ? 0.001 : wd * Math.sin(((k + 1.35) / (segs + 0.35)) * Math.PI);
      const sx = -Math.sin(a);
      const sz = Math.cos(a);
      const q = [[p0.x - sx * w0, p0.y, p0.z - sz * w0], [p0.x + sx * w0, p0.y, p0.z + sz * w0], [p1.x + sx * w1, p1.y, p1.z + sz * w1], [p1.x - sx * w1, p1.y, p1.z - sz * w1]];
      for (const j of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) pos.push(...q[j]!);
    }
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    leaf.computeVertexNormals();
    g.push(part(leaf, stuff(['#2f6b34', '#4a8a3c', '#235a38'][i % 3]!, 0.55), (v) => 0.45 + Math.min(1, (v.y - 0.2) / h) * 0.8));
  }
  b.solid(join(g).translate(x, y, z), tag);
}
function boxes(b: Bin, x: number, z: number, seed: number, tag: string): void {
  const r = dice(seed);
  let y = 0;
  for (let i = 0; i < 3; i++) {
    const w = 0.5 - i * 0.07;
    const h = 0.28 + r() * 0.1;
    const yaw = (r() - 0.5) * 0.5;
    const card = stuff(['#9a7448', '#8a653c', '#a88454'][i % 3]!, 0.92);
    b.solid(place(join([slab(card, 0.42, h, w, [0, h / 2, 0], undefined, 0.008), slab(stuff('#c9b48c', 0.5), 0.425, 0.004, 0.06, [0, h, 0]), slab(stuff('#c9b48c', 0.5), 0.425, h * 0.4, 0.06, [0, h * 0.8, 0])]), [x, y, z], [0, yaw, 0]), tag);
    y += h;
  }
}
/** Closed shop: ribbed shutter, frame, sign board and a strip light. */
function shopfront(b: Bin, p: V3, face: Face, w: number, color: string, tag: string): void {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn(face), 0)), new THREE.Vector3(1, 1, 1));
  const add = (g: THREE.BufferGeometry): void => b.solid(g.applyMatrix4(m), tag);
  const h = 2.5;
  const slats: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 24; i++) slats.push(slab(stuff(i % 7 === 3 ? '#77797c' : '#84868a', 0.5, 0.55), w - 0.2, 0.1, 0.05, [0, 0.06 + i * 0.1, 0.02], [0.18, 0, 0], 0.016));
  add(join(slats));
  for (const s of [1, -1]) add(slab(stuff(color, 0.5), 0.2, h + 0.1, 0.17, [s * (w / 2), h / 2, 0.05], undefined, 0.02));
  add(slab(stuff(color, 0.45), w + 0.3, 0.62, 0.24, [0, h + 0.3, 0.06], undefined, 0.03));
  add(slab(GOLD, w + 0.1, 0.03, 0.02, [0, h + 0.5, 0.185]));
  add(slab(GOLD, w + 0.1, 0.03, 0.02, [0, h + 0.1, 0.185]));
  add(slab(IRON, 0.16, 0.05, 0.05, [0, 0.12, 0.06]));
  b.glow(lightUp(new THREE.CylinderGeometry(0.018, 0.018, w * 0.8, 8), '#ffd6a6', 3.2).rotateZ(Math.PI / 2).translate(0, h - 0.06, 0.2).applyMatrix4(m), tag);
  for (const x of w > 2.6 ? [-w / 4, w / 4] : [0]) {
    const q = new THREE.Vector3(x, h - 0.15, 0.4).applyMatrix4(m);
    b.lamp(lampAt([q.x, q.y, q.z], '#ffc894', 1.5, 5.5));
  }
}
function fireEscape(b: Bin, x: number, z0: number, z1: number, levels: number[], dir: number, tag: string): void {
  const g: THREE.BufferGeometry[] = [];
  const d = 1.15 * dir;
  const paint = stuff('#2f3338', 0.6, 0.5);
  levels.forEach((y, i) => {
    for (let k = 0; k <= 9; k++) g.push(slab(paint, 0.035, 0.03, z1 - z0, [x + (d * k) / 9, y, (z0 + z1) / 2], undefined, 0.004));
    for (const z of [z0, (z0 + z1) / 2, z1]) {
      g.push(slab(paint, Math.abs(d), 0.07, 0.05, [x + d / 2, y - 0.04, z]));
      g.push(rod(paint, [x, y - 0.7, z], [x + d * 0.85, y - 0.05, z], 0.018, 5));
    }
    for (const yy of [0.5, 1]) {
      g.push(rod(paint, [x + d, y + yy, z0], [x + d, y + yy, z1], 0.018, 6));
      for (const z of [z0, z1]) g.push(rod(paint, [x, y + yy, z], [x + d, y + yy, z], 0.018, 6));
    }
    for (let k = 0; k <= 10; k++) g.push(rod(paint, [x + d, y, z0 + ((z1 - z0) * k) / 10], [x + d, y + 1, z0 + ((z1 - z0) * k) / 10], 0.01, 5));
    const up = levels[i + 1];
    if (up !== undefined) {
      for (const s of [0.3, 0.75]) g.push(rod(paint, [x + d * s, y, z0 + 0.3], [x + d * s, up, z1 - 0.7], 0.022, 6));
      for (let k = 1; k < 10; k++) g.push(slab(paint, Math.abs(d) * 0.45, 0.02, 0.18, [x + d * 0.52, y + ((up - y) * k) / 10, z0 + 0.3 + ((z1 - z0 - 1) * k) / 10]));
    }
  });
  b.solid(join(g), tag);
}

// ---------------------------------------------------------------- level decor
export function buildDecor(b: Bin, decor: readonly DecorDef[]): void {
  let doors = 0;
  for (const d of decor) {
    const p = 'pos' in d ? d.pos : d.from;
    const tag = p[0] > 4.2 && p[0] < 5.05 && p[2] > -30 && d.kind !== 'lanternRow' && d.kind !== 'laundry' ? 'alleyRight' : '';
    switch (d.kind) {
      case 'lantern':
        lantern(b, d.pos, d.scale ?? 1, tag);
        b.lamp(lampAt(d.pos, '#ff9450', 8 * (d.scale ?? 1), 10));
        break;
      case 'lanternRow': {
        const at = (t: number): V3 => [d.from[0] + (d.to[0] - d.from[0]) * t, d.from[1] + (d.to[1] - d.from[1]) * t - Math.sin(t * Math.PI) * 0.7, d.from[2] + (d.to[2] - d.from[2]) * t];
        b.solid(tube(RUBBER, Array.from({ length: 11 }, (_, i) => at(i / 10)), 0.012, 5, true, 30), tag);
        for (let i = 0; i < d.count; i++) {
          const q = at((i + 0.5) / d.count);
          const l: Tuple3 = [q[0], q[1] - 0.42, q[2]];
          lantern(b, l, 0.72, tag, 0.2);
          b.lamp(lampAt(l, '#ff9450', 2.5, 7.5));
        }
        break;
      }
      case 'arrow': {
        // Neon arrow that points the way
        const rz = d.dir === 'up' ? Math.PI / 2 : d.dir === 'left' ? Math.PI : 0;
        const m = new THREE.Matrix4().compose(new THREE.Vector3(...d.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn(d.face), rz)), new THREE.Vector3(1, 1, 1));
        b.solid(slab(stuff('#221a1c', 0.6, 0.3), 1.2, 0.86, 0.05, [0, 0, 0], undefined, 0.02).applyMatrix4(m), tag);
        strokes(b, [[-0.46, 0, 0.42, 0], [0.12, -0.28, 0.44, 0, 0.12, 0.28]], 0, 0, 1, 0.028, '#ffc23a', m, tag, 4);
        b.lamp(lampAt([p[0], p[1], p[2] + (d.face === 'z' ? 0.3 : 0)], '#ffc040', 1.1, 4.5));
        break;
      }
      case 'sign':
        sign(b, d, tag);
        break;
      case 'window':
        windowUnit(b, d, tag);
        break;
      case 'door':
        doorUnit(b, d, tag, ['#a3262a', '#1f6a58', '#a3262a'][doors++ % 3]!);
        break;
      case 'poster': {
        const g = new THREE.PlaneGeometry(0.9, 1.24, 4, 5);
        const q = g.getAttribute('position');
        for (let i = 0; i < q.count; i++) q.setZ(i, 0.012 + Math.max(0, Math.abs(q.getX(i)) * Math.abs(q.getY(i)) - 0.16) * 0.35);
        g.computeVertexNormals();
        b.picture(place(g, d.pos, [0, turn(d.face), 0.02]), `poster${d.variant}`, tag);
        break;
      }
      case 'grate': {
        const bars = [slab(IRON, 1.4, 0.03, 0.08, [0, 0.012, 0.66]), slab(IRON, 1.4, 0.03, 0.08, [0, 0.012, -0.66]), slab(IRON, 0.08, 0.03, 1.4, [0.66, 0.012, 0]), slab(IRON, 0.08, 0.03, 1.4, [-0.66, 0.012, 0]), part(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2).translate(0, 0.004, 0), stuff('#050406', 0.9))];
        for (let i = 0; i < 9; i++) bars.push(slab(IRON, 0.045, 0.026, 1.26, [-0.56 + i * 0.14, 0.012, 0]));
        b.solid(join(bars).translate(d.pos[0], d.pos[1], d.pos[2]), tag);
        b.steam([d.pos[0], d.pos[1] + 0.1, d.pos[2]]);
        break;
      }
      case 'pipe': {
        const s = stuff('#5f4238', 0.5, 0.45);
        const g = [rod(s, d.pos, [d.pos[0], d.pos[1] + d.height, d.pos[2]], 0.085, 14)];
        for (let y = 0.8; y < d.height; y += 1.9) {
          g.push(lathe(s, [[0.086, -0.06], [0.112, -0.05], [0.112, 0.05], [0.086, 0.06]], 14, [d.pos[0], d.pos[1] + y, d.pos[2]]));
          g.push(slab(IRON, 0.3, 0.05, 0.03, [d.pos[0], d.pos[1] + y + 0.25, d.pos[2]]));
        }
        b.solid(join(g), tag);
        break;
      }
      case 'post':
        b.solid(d.tex === 'redLacquer' ? rod(LACQUER, d.from, d.to, d.size / 2, 20) : rod(d.tex === 'metal' ? ZINC : WOOD, d.from, d.to, d.size / 2, 10), tag);
        break;
      case 'laundry':
        laundry(b, d.from, d.to, tag);
        break;
      case 'shelf': {
        const r = dice(5);
        const g = [slab(WOOD, d.width, 0.05, 0.3, d.pos), slab(WOOD, d.width, 0.05, 0.3, [d.pos[0], d.pos[1] + 0.62, d.pos[2]])];
        const cs = ['#d8d4c4', '#2f7f70', '#a3282c', '#b98a3a', '#5a7498'];
        for (let i = 0; i * 0.26 < d.width - 0.4; i++) {
          for (const row of [0, 0.62]) {
            const h = 0.14 + r() * 0.16;
            const w = 0.06 + r() * 0.05;
            g.push(lathe(stuff(cs[Math.floor(r() * 5)]!, 0.25), [[0, 0], [w, 0], [w * 1.15, h * 0.4], [w * 0.95, h * 0.75], [w * 0.45, h * 0.88], [w * 0.5, h], [0, h]], 14, [d.pos[0] - d.width / 2 + 0.2 + i * 0.26, d.pos[1] + row + 0.025, d.pos[2]]));
          }
        }
        b.solid(join(g), tag);
        break;
      }
      case 'stove': {
        const [x, y, z] = d.pos;
        const g = [slab(IRON, 1.5, 0.12, 0.8, [x, y + 0.06, z], undefined, 0.02)];
        for (const s of [-0.36, 0.36]) {
          for (let i = 0; i < 4; i++) g.push(slab(IRON, 0.4, 0.03, 0.03, [x + s, y + 0.15, z], [0, (i * Math.PI) / 4, 0]));
          b.glow(lightUp(new THREE.TorusGeometry(0.12, 0.018, 6, 20).rotateX(Math.PI / 2), '#4a8cff', 3).translate(x + s, y + 0.135, z), tag);
        }
        g.push(lathe(STEEL, [[0, 0], [0.24, 0], [0.25, 0.04], [0.25, 0.36], [0.27, 0.38], [0.24, 0.38]], 24, [x + 0.36, y + 0.17, z]));
        g.push(lathe(STEEL, [[0.27, 0.38], [0.2, 0.44], [0.04, 0.47], [0.05, 0.5], [0, 0.52]], 24, [x + 0.36, y + 0.17, z]));
        b.solid(join(g), tag);
        b.lamp(lampAt([x, y + 0.5, z + 0.3], '#7fa8ff', 0.8, 3));
        b.steam([x + 0.36, y + 0.7, z]);
        break;
      }
      case 'barrel': {
        const s = stuff('#1f5f6e', 0.45, 0.4);
        b.solid(join([
          lathe(s, [[0, 0], [0.34, 0], [0.36, 0.03], [0.345, 0.05], [0.345, 0.31], [0.365, 0.33], [0.345, 0.35], [0.345, 0.64], [0.365, 0.66], [0.345, 0.68], [0.345, 0.94], [0.36, 0.97], [0.34, 1], [0.32, 0.97], [0, 0.97]], 24),
          lathe(stuff('#c4892a', 0.5), [[0.347, 0.4], [0.349, 0.4], [0.349, 0.58], [0.347, 0.58]], 24),
          lathe(ZINC, [[0, 0.99], [0.05, 0.99], [0.05, 0.96]], 10, [0.16, 0, 0]),
        ]).translate(...d.pos), tag);
        break;
      }
      case 'fan':
        aircon(b, [d.pos[0], d.pos[1], d.pos[2] - 0.2], 'z', tag);
        break;
      case 'tank': {
        const [x, y, z] = d.pos;
        const g: THREE.BufferGeometry[] = [];
        for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
          g.push(rod(IRON, [x + i, y, z + j], [x + i * 0.9, y + 3, z + j * 0.9], 0.07, 8));
          g.push(rod(IRON, [x + i, y + 0.4, z + j], [x - i * 0.9, y + 2.7, z + j * 0.95], 0.025, 5));
        }
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2;
          g.push(slab(stuff(['#7a4a2c', '#6a3f26', '#855434'][i % 3]!, 0.8), 0.35, 2.6, 0.08, [x + Math.sin(a) * 1.55, y + 4.3, z + Math.cos(a) * 1.55], [0, a, 0], 0.02));
        }
        for (const h of [3.2, 3.9, 4.7, 5.4]) g.push(place(part(new THREE.TorusGeometry(1.61, 0.022, 6, 36), IRON), [x, y + h, z], [Math.PI / 2, 0, 0]));
        g.push(lathe(stuff('#4a3230', 0.7), [[1.8, 0], [1.76, 0.05], [0, 1.15]], 28, [x, y + 5.6, z]));
        b.solid(join(g), tag);
        break;
      }
      case 'paifang':
        paifang(b, d.pos, tag);
        break;
    }
  }
}

function laundry(b: Bin, from: Tuple3, to: Tuple3, tag: string): void {
  const at = (t: number): V3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 0.9 * t * (1 - t), from[2] + (to[2] - from[2]) * t];
  b.solid(tube(stuff('#cfc6b8', 0.9), Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.008, 4, true, 24), tag);
  const r = dice(Math.round(from[2] * 13));
  const cs = ['#d9cdb4', '#5a7f9a', '#a8443c', '#c79a4a', '#6d7a5c', '#cfd2d0'];
  let t = 0.14;
  while (t < 0.86) {
    const w = 0.5 + r() * 0.55;
    const h = 0.6 + r() * 0.75;
    const g = new THREE.PlaneGeometry(w, h, 8, 8);
    const q = g.getAttribute('position');
    const ph = r() * 9;
    for (let i = 0; i < q.count; i++) {
      const k = 0.5 - q.getY(i) / h;
      q.setZ(i, Math.sin(q.getX(i) * 11 + ph) * 0.045 * (0.3 + k) + k * k * 0.12);
      q.setY(i, q.getY(i) - h / 2);
    }
    g.computeVertexNormals();
    const c = stuff(cs[Math.floor(r() * cs.length)]!, 0.95);
    const back = g.clone();
    const idx = back.index!.array as Uint16Array;
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1]!, idx[i]!];
    back.computeVertexNormals();
    b.solid(place(join([part(g, c), part(back, c)]), at(t), [0, 0.05, 0]), tag);
    t += (w + 0.12) / Math.hypot(to[0] - from[0], to[2] - from[2]);
  }
}

function paifang(b: Bin, p: Tuple3, tag: string): void {
  const [x, y, z] = p;
  const jade = stuff('#1c5a48', 0.3);
  const g: THREE.BufferGeometry[] = [];
  for (const s of [-2.1, 2.1]) {
    g.push(rod(LACQUER, [x, y, z + s], [x, y + 4.2, z + s], 0.25, 24));
    g.push(lathe(stuff('#8a8078', 0.8), [[0.42, 0], [0.42, 0.18], [0.34, 0.26], [0.36, 0.34], [0.27, 0.42]], 24, [x, y, z + s]));
    for (const h of [0.6, 3.1]) g.push(lathe(GOLD, [[0.255, 0], [0.275, 0.02], [0.275, 0.1], [0.255, 0.12]], 24, [x, y + h, z + s]));
  }
  g.push(slab(LACQUER, 0.34, 0.42, 5.4, [x, y + 3.55, z], undefined, 0.04), slab(GOLD, 0.37, 0.05, 5.4, [x, y + 3.8, z]), slab(GOLD, 0.37, 0.05, 5.4, [x, y + 3.3, z]));
  const roof = (w: number, len: number, h: number): void => {
    for (const s of [1, -1]) {
      for (let i = 0; i < Math.round(len / 0.2); i++) {
        const q = -len / 2 + 0.1 + i * 0.2;
        const lift = Math.pow(Math.abs(q) / (len / 2), 4) * 0.35;
        g.push(place(part(new THREE.CylinderGeometry(0.075, 0.085, w * 0.62, 10), jade), [x + s * w * 0.26, h + lift, z + q], [0, 0, s * 1.15]));
        g.push(lathe(GOLD, [[0, 0.02], [0.07, 0.02], [0.08, 0]], 10, [x + s * w * 0.55, h - w * 0.13 + lift, z + q], [0, 0, -s * 1.57]));
      }
    }
    g.push(tube(jade, [[x, h + 0.55, z - len / 2 - 0.15], [x, h + 0.24, z - len / 2 + 0.4], [x, h + 0.16, z], [x, h + 0.24, z + len / 2 - 0.4], [x, h + 0.55, z + len / 2 + 0.15]], 0.11, 10, true));
  };
  roof(1.6, 6, y + 4.4);
  roof(1.1, 3.4, y + 5.15);
  g.push(slab(LACQUER, 0.3, 0.6, 2.6, [x, y + 4.75, z]));
  b.solid(join(g), tag);
}

// ---------------------------------------------------------------- the alley, dressed
export function dressAlley(b: Bin): void {
  const R = 'alleyRight';
  const stone = stuff('#6b5f5a', 0.88);
  const run = (x: number, y: number, z0: number, z1: number, h: number, d: number, s: Stuff, tag: string): void => {
    // Long mouldings in short lengths, so stored light has points to live on.
    const n = Math.max(1, Math.round((z1 - z0) / 1.2));
    for (let i = 0; i < n; i++) b.solid(slab(s, d, h, (z1 - z0) / n - 0.012, [x, y, z0 + ((i + 0.5) * (z1 - z0)) / n], undefined, 0.02), tag);
  };
  for (const [x, z0, z1, tag] of [[-4.96, -19.1, 9, ''], [-4.96, -38, -20.9, ''], [4.96, -30, 9, R]] as const) {
    run(x, 0.17, z0, z1, 0.34, 0.12, stone, tag);
    run(x, 4.12, z0, z1, 0.16, 0.14, stone, tag);
    run(x, 4.24, z0, z1, 0.07, 0.24, stone, tag);
    run(x, 8.72, z0, z1, 0.3, 0.26, stone, tag);
    run(x, 8.95, z0, z1, 0.14, 0.44, stone, tag);
  }
  // Brick piers
  for (const z of [6.4, -7.4, -16.4, -31.5]) b.solid(slab(stone, 0.2, 8.6, 0.5, [-4.94, 4.3, z], undefined, 0.03));
  for (const z of [5.4, -10.4, -20.6, -29.6]) b.solid(slab(stone, 0.2, 8.6, 0.5, [4.94, 4.3, z], undefined, 0.03), R);

  shopfront(b, [4.93, 0, -0.6], 'nx', 3.6, '#7e1c20', R);
  shopfront(b, [4.93, 0, -16.6], 'nx', 3.4, '#1d4a5e', R);
  shopfront(b, [-4.93, 0, -4.4], 'px', 3, '#23594a', '');
  shopfront(b, [-4.93, 0, -28], 'px', 3.2, '#8a5a1e', '');

  fireEscape(b, 5, -15.4, -11, [4.5, 7.1], -1, R);
  fireEscape(b, -5, -36, -31.6, [4.4, 7], 1, '');
  aircon(b, [-4.95, 3.5, -1.6], 'px', '');
  aircon(b, [-4.95, 5.2, -7], 'px', '');
  aircon(b, [-4.95, 7.2, -13], 'px', '');
  aircon(b, [4.95, 3.55, -3.9], 'nx', R);
  aircon(b, [4.95, 7, -7.6], 'nx', R);
  aircon(b, [4.95, 3.5, -21.6], 'nx', R);

  // Overhead cables and conduit
  const r = dice(11);
  for (let i = 0; i < 11; i++) {
    const z = 4 - i * 3.9;
    b.solid(cable([-5, 6.5 + r() * 2, z + r() * 2], [5, 6.4 + r() * 2.2, z - r() * 3], 0.35 + r() * 0.6, 0.009 + r() * 0.008));
  }
  for (const [x, tag] of [[-4.9, ''], [4.9, R]] as const) {
    b.solid(cable([x, 3.8, 8], [x, 3.7, -8], 0.12, 0.016), tag);
    b.solid(cable([x, 3.9, -8], [x, 3.75, -18], 0.1, 0.016), tag);
    b.solid(cable([x, 3.72, 8], [x, 3.62, -14], 0.1, 0.011), tag);
    b.solid(cable([x, 3.75, -20.5], [x, 3.8, -30], 0.14, 0.016), tag);
  }
  for (const [x, y, z, tag] of [[-4.93, 1.5, -8.4, ''], [4.93, 1.6, -9.9, R], [4.93, 1.5, -22.4, R]] as const) {
    const s = -Math.sign(x);
    b.solid(join([slab(ZINC, 0.14, 0.6, 0.42, [x + s * 0.04, y, z], undefined, 0.02), slab(stuff('#c99a2c', 0.5), 0.01, 0.12, 0.12, [x + s * 0.115, y + 0.12, z]), rod(ZINC, [x + s * 0.03, y + 0.3, z], [x + s * 0.03, 3.8, z], 0.02, 7)]), tag);
  }

  // Things left against the walls
  bags(b, -4.58, 2.2, 3, 3, '');
  bags(b, -4.6, -14.4, 2, 8, '');
  bags(b, 4.6, 2.4, 2, 5, R);
  bags(b, 4.6, -26.8, 3, 12, R);
  boxes(b, 4.62, -8.3, 4, R);
  boxes(b, -4.62, -11.6, 9, '');
  boxes(b, -4.62, -35, 2, '');
  plant(b, -4.62, -8.9, 0.8, 4, '');
  plant(b, -4.62, 0.2, 0.95, 7, '');
  plant(b, 4.62, -5.4, 0.85, 9, R);
  plant(b, 4.62, -13.7, 0.7, 2, R);
  plant(b, 4.62, -25.8, 0.9, 6, R);
  plant(b, -4.62, -23.8, 1, 13, '');
  for (const [x, z, tag] of [[-4.86, -4, ''], [4.86, -13, R]] as const) for (const o of [-0.5, 0, 0.5]) plant(b, x, z + o, 0.35, Math.round(z * 7 + o * 10), tag, 4.36);

  // Manholes, litter and paper lying about
  for (const [x, z] of [[-1.9, -9.5], [2, -22], [0.6, 1.2]] as const) {
    const rings: THREE.BufferGeometry[] = [lathe(IRON, [[0, 0.012], [0.36, 0.012], [0.38, 0.018], [0.42, 0.018], [0.44, 0]], 28)];
    for (let i = 0; i < 6; i++) rings.push(slab(IRON, 0.6, 0.012, 0.03, [0, 0.016, -0.25 + i * 0.1]));
    b.solid(join(rings).translate(x, 0, z));
  }
  const bits = ['#c9bfa8', '#a8433a', '#d8c9a0', '#8f9aa0'];
  for (let i = 0; i < 70; i++) {
    const side = r() < 0.7;
    const x = side ? (r() < 0.5 ? -1 : 1) * (4 + r() * 0.8) : (r() - 0.5) * 8;
    const g = new THREE.PlaneGeometry(0.08 + r() * 0.12, 0.1 + r() * 0.12, 2, 2);
    const q = g.getAttribute('position');
    for (let k = 0; k < q.count; k++) q.setZ(k, 0.012 + r() * 0.03);
    g.computeVertexNormals();
    b.solid(place(part(g, stuff(bits[Math.floor(r() * 4)]!, 0.95)), [x, 0, 6 - r() * 42], [-Math.PI / 2, 0, r() * 6]));
  }
  // Gutters
  for (const x of [-4.55, 4.55]) for (let z = 8; z > -37; z -= 1.2) b.solid(slab(stuff('#2e2a2c', 0.5), 0.22, 0.012, 1.18, [x, 0.004, z], undefined, 0.004));

  // Dim sum steamers on a cart behind the start barrier, for the title shot
  const cart: THREE.BufferGeometry[] = [
    slab(LACQUER, 2, 0.7, 0.9, [0, 0.75, 0], undefined, 0.03),
    slab(stuff('#a88a5c', 0.5), 2.2, 0.06, 1.05, [0, 1.13, 0], undefined, 0.015),
    ...[-0.95, 0.95].flatMap((x) => [-0.42, 0.42].map((z) => rod(WOOD, [x, 0.4, z], [x, 2.5, z], 0.03, 8))),
    ...[-0.6, 0.6].map((x) => lathe(RUBBER, [[0.24, -0.04], [0.3, -0.03], [0.3, 0.03], [0.24, 0.04]], 24, [x, 0.3, 0.5], [Math.PI / 2, 0, 0])),
  ];
  for (const [x, n] of [[-0.55, 4], [0, 3], [0.55, 5]] as const)
    for (let i = 0; i < n; i++) cart.push(lathe(stuff('#b98d54', 0.8), [[0, 0], [0.2, 0], [0.215, 0.015], [0.215, 0.12], [0.2, 0.135], [0, 0.135]], 22, [x, 1.17 + i * 0.14, 0]));
  const cm = new THREE.Matrix4().makeTranslation(2.9, 0, 9.4);
  b.solid(join(cart).applyMatrix4(cm));
  clothRoof(b, 2.5, 1.5, '#a3262a', new THREE.Matrix4().makeRotationY(Math.PI).setPosition(2.9, 2.75, 10.1), '', 0.25);
  lantern(b, [2, 2.1, 8.9], 0.6, '');
  lantern(b, [3.8, 2.1, 8.9], 0.6, '');
  b.lamp(lampAt([2.9, 2, 8.7], '#ff9a50', 7, 9));
  b.steam([2.9, 1.8, 9.4]);
  b.steam([2.35, 1.8, 9.4]);
}

/** Taller buildings behind the walls, with rows of windows, so the street sits inside a city. */
export function cityBlocks(b: Bin): void {
  const r = dice(29);
  const block = (x: number, z: number, w: number, d: number, h: number, faces: [Face, number][], tag = ''): void => {
    const s = stuff(['#4a3340', '#573a3c', '#3f3346', '#5c4038'][Math.floor(r() * 4)]!, 0.9);
    b.solid(slab(s, w, h, d, [x, h / 2, z], undefined, 0.05), tag);
    b.solid(slab(stuff('#3a2c34', 0.9), w + 0.5, 0.4, d + 0.5, [x, h, z], undefined, 0.06), tag);
    if (r() < 0.6) b.solid(slab(stuff('#46363c', 0.9), w * 0.4, 1.8, d * 0.4, [x + w * 0.1, h + 0.9, z], undefined, 0.05), tag);
    for (const [f, off] of faces) {
      const span = f === 'z' ? w : d;
      for (let y = 10; y < h - 1.4; y += 2.6)
        for (let u = -span / 2 + 1.2; u < span / 2 - 0.8; u += 2.2) {
          const on = r() < 0.42;
          const p: V3 = f === 'z' ? [x + u, y, off] : [off, y, z + u];
          const g = new THREE.PlaneGeometry(1.1, 1.5);
          if (on) b.glow(place(lightUp(g, ['#ffb560', '#ff9a48', '#ffd08a', '#8fb4ff'][Math.floor(r() * 4)]!, 0.75 + r() * 0.9), p, [0, turn(f), 0]), tag);
          else b.solid(place(part(g, stuff('#1b1a2a', 0.15)), p, [0, turn(f), 0]), tag);
        }
    }
  };
  for (let i = 0; i < 6; i++) {
    const h1 = 13 + r() * 9;
    const h2 = 13 + r() * 9;
    const z = 6 - i * 8.6;
    block(-11.6 - r() * 1.5, z, 8, 8, h1, [['px', -7.55]]);
    if (z > -26) block(11.8 + r() * 1.5, z, 8, 8, h2, [['nx', 7.75]], 'alleyRight');
  }
  for (let i = 0; i < 5; i++) {
    const x = -14 + i * 9 + r() * 2;
    const h = 16 + r() * 10;
    const z = -46 - r() * 5;
    block(x, z, 7.6, 7, h, [['z', z + 3.55]]);
  }
}
export { chamfer, smoothNormals };
