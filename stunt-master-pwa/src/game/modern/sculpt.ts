import * as THREE from 'three';

/**
 * Characters are sculpted from distance functions (soft blends of balls and
 * tapered bars) and then turned into meshes, the way a sculptor builds up clay.
 */
export type Dist = (x: number, y: number, z: number) => number;
export type P3 = readonly [number, number, number];

export const ball = (c: P3, r: number): Dist => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
export const egg = (c: P3, r: P3): Dist => (x, y, z) => {
  const a = (x - c[0]) / r[0];
  const b = (y - c[1]) / r[1];
  const d = (z - c[2]) / r[2];
  const k0 = Math.hypot(a, b, d);
  const k1 = Math.hypot(a / r[0], b / r[1], d / r[2]);
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** Bar that tapers from radius ra at a to rb at b. */
export const bar = (a: P3, b: P3, ra: number, rb = ra): Dist => {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  return (x, y, z) => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / l2));
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
  };
};
export const brick = (c: P3, h: P3, r: number): Dist => (x, y, z) => {
  const a = Math.abs(x - c[0]) - h[0] + r;
  const b = Math.abs(y - c[1]) - h[1] + r;
  const d = Math.abs(z - c[2]) - h[2] + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r;
};
/** Half-space: negative on the side the normal points away from. */
export const plane = (p: P3, n: P3): Dist => {
  const l = Math.hypot(...n);
  return (x, y, z) => ((x - p[0]) * n[0] + (y - p[1]) * n[1] + (z - p[2]) * n[2]) / l;
};
export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const blend = (k: number, ...d: Dist[]): Dist => (x, y, z) => {
  let v = d[0]!(x, y, z);
  for (let i = 1; i < d.length; i++) v = smin(v, d[i]!(x, y, z), k);
  return v;
};
export const carve = (a: Dist, b: Dist, k = 0.006): Dist => (x, y, z) => -smin(-a(x, y, z), b(x, y, z), k);
export const keep = (a: Dist, b: Dist, k = 0.004): Dist => (x, y, z) => -smin(-a(x, y, z), -b(x, y, z), k);
export const grow = (a: Dist, r: number): Dist => (x, y, z) => a(x, y, z) - r;
export const mirror = (a: Dist): Dist => (x, y, z) => a(Math.abs(x), y, z);
export const wrinkle = (a: Dist, f: (x: number, y: number, z: number) => number): Dist => (x, y, z) => {
  const d = a(x, y, z);
  return d < 0.05 && d > -0.05 ? d + f(x, y, z) : d;
};

export interface Skin {
  index: [number, number, number, number];
  weight: [number, number, number, number];
}
export interface Paint {
  c: THREE.Color;
  r: number;
  /** Metalness, or -1 for skin. */
  m: number;
}

/** Growing pile of vertices for one character. */
export class Clay {
  constructor(private readonly fine = 1) {}
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly mat: number[] = [];
  readonly si: number[] = [];
  readonly sw: number[] = [];
  readonly idx: number[] = [];

  /**
   * Mesh a distance function with surface nets. A coarse pass finds which blocks
   * hold surface, so only those are worked out finely.
   */
  add(d: Dist, lo: P3, hi: P3, h: number, paint: (x: number, y: number, z: number) => Paint, skin: (x: number, y: number, z: number) => Skin): void {
    h *= this.fine;
    const B = 4;
    const n = [0, 1, 2].map((i) => Math.ceil((hi[i]! - lo[i]!) / h / B) * B + 1) as [number, number, number];
    const [nx, ny, nz] = n;
    const F = new Float32Array(nx * ny * nz).fill(1);
    const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
    const reach = h * B * 1.35;
    const done = new Uint8Array(nx * ny * nz);
    const active: [number, number, number][] = [];
    for (let k = 0; k < nz - 1; k += B)
      for (let j = 0; j < ny - 1; j += B)
        for (let i = 0; i < nx - 1; i += B) {
          const c = d(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h);
          if (Math.abs(c) < reach) {
            active.push([i, j, k]);
            for (let c2 = 0; c2 <= B; c2++)
              for (let b2 = 0; b2 <= B; b2++)
                for (let a2 = 0; a2 <= B; a2++) {
                  const q = at(i + a2, j + b2, k + c2);
                  if (done[q]) continue;
                  done[q] = 1;
                  F[q] = d(lo[0] + (i + a2) * h, lo[1] + (j + b2) * h, lo[2] + (k + c2) * h);
                }
          }
        }
    const cell = new Map<number, number>();
    const e = h * 0.4;
    const base = this.pos.length / 3;
    let count = 0;
    for (const [bi, bj, bk] of active)
      for (let k = bk; k < bk + B; k++)
        for (let j = bj; j < bj + B; j++)
          for (let i = bi; i < bi + B; i++) {
            let mask = 0;
            for (let c = 0; c < 8; c++) if (F[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]! < 0) mask |= 1 << c;
            if (mask === 0 || mask === 255) continue;
            let sx = 0;
            let sy = 0;
            let sz = 0;
            let m = 0;
            for (let c = 0; c < 8; c++)
              for (let ax = 0; ax < 3; ax++) {
                const o = c | (1 << ax);
                if (o === c || ((mask >> c) & 1) === ((mask >> o) & 1)) continue;
                const fa = F[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!;
                const fb = F[at(i + (o & 1), j + ((o >> 1) & 1), k + (o >> 2))]!;
                const t = fa / (fa - fb);
                sx += (c & 1) + (ax === 0 ? t : 0);
                sy += ((c >> 1) & 1) + (ax === 1 ? t : 0);
                sz += (c >> 2) + (ax === 2 ? t : 0);
                m++;
              }
            let x = lo[0] + (i + sx / m) * h;
            let y = lo[1] + (j + sy / m) * h;
            let z = lo[2] + (k + sz / m) * h;
            let gx = 0;
            let gy = 0;
            let gz = 1;
            for (let it = 0; it < 2; it++) {
              const v = d(x, y, z);
              gx = d(x + e, y, z) - d(x - e, y, z);
              gy = d(x, y + e, z) - d(x, y - e, z);
              gz = d(x, y, z + e) - d(x, y, z - e);
              const l = Math.hypot(gx, gy, gz);
              if (l < 1e-6) {
                gx = 0;
                gy = 1;
                gz = 0;
                break;
              }
              gx /= l;
              gy /= l;
              gz /= l;
              if (it === 0) {
                const s = Math.max(-h * 0.5, Math.min(h * 0.5, v));
                x -= gx * s;
                y -= gy * s;
                z -= gz * s;
              }
            }
            cell.set(at(i, j, k), base + count++);
            this.vertex(x, y, z, gx, gy, gz, paint(x, y, z), skin(x, y, z));
          }
    // One quad per grid edge that crosses the surface
    for (const [bi, bj, bk] of active)
      for (let k = bk; k < bk + B; k++)
        for (let j = bj; j < bj + B; j++)
          for (let i = bi; i < bi + B; i++) {
            const a = F[at(i, j, k)]! < 0;
            const quad = (o: number, p: number, q: number): void => {
              if (F[o]! < 0 === a) return;
              const s = at(i, j, k);
              const v0 = cell.get(s);
              const v1 = cell.get(s - p);
              const v2 = cell.get(s - p - q);
              const v3 = cell.get(s - q);
              if (v0 === undefined || v1 === undefined || v2 === undefined || v3 === undefined) return;
              if (a) this.idx.push(v0, v1, v2, v0, v2, v3);
              else this.idx.push(v0, v2, v1, v0, v3, v2);
            };
            quad(at(i + 1, j, k), nx, nx * ny);
            quad(at(i, j + 1, k), nx * ny, 1);
            quad(at(i, j, k + 1), 1, nx);
          }
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, p: Paint, s: Skin): void {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(p.c.r, p.c.g, p.c.b);
    this.mat.push(p.r, p.m);
    this.si.push(...s.index);
    this.sw.push(...s.weight);
  }

  /** Add an ordinary mesh, such as an eyeball. */
  mesh(g: THREE.BufferGeometry, paint: (x: number, y: number, z: number) => Paint, skin: Skin): void {
    const base = this.pos.length / 3;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) this.vertex(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), paint(p.getX(i), p.getY(i), p.getZ(i)), skin);
    const q = g.index;
    if (q) for (let i = 0; i < q.count; i++) this.idx.push(base + q.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 2));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    return g;
  }
}
