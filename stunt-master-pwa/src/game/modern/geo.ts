import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Colour, roughness and metalness of a modelled part. */
export interface Stuff {
  c: string;
  r: number;
  m: number;
}
export const stuff = (c: string, r = 0.7, m = 0): Stuff => ({ c, r, m });
export const IRON = stuff('#2b2a2e', 0.55, 0.7);
export const STEEL = stuff('#8d939b', 0.4, 0.85);
export const ZINC = stuff('#6f757c', 0.55, 0.7);
export const GOLD = stuff('#d29a3c', 0.32, 0.9);
export const LACQUER = stuff('#8e1016', 0.28, 0);
export const WOOD = stuff('#5b3520', 0.65, 0);
export const RUBBER = stuff('#141316', 0.75, 0);

export type V3 = readonly [number, number, number];
type Geo = THREE.BufferGeometry;
const col = new THREE.Color();

/** Give a shape its material. Every part ends up with the same attributes, so parts can merge. */
export function part(g: Geo, s: Stuff, shade?: (v: THREE.Vector3) => number): Geo {
  const o = g.index ? g.toNonIndexed() : g;
  o.deleteAttribute('uv');
  const p = o.getAttribute('position');
  const color = new Float32Array(p.count * 3);
  const mat = new Float32Array(p.count * 2);
  const v = new THREE.Vector3();
  col.set(s.c);
  for (let i = 0; i < p.count; i++) {
    const k = shade ? shade(v.fromBufferAttribute(p, i)) : 1;
    color.set([col.r * k, col.g * k, col.b * k], i * 3);
    mat.set([s.r, s.m], i * 2);
  }
  o.setAttribute('color', new THREE.BufferAttribute(color, 3));
  o.setAttribute('aMat', new THREE.BufferAttribute(mat, 2));
  return o;
}
export const join = (parts: Geo[]): Geo => mergeGeometries(parts);

export function place(g: Geo, p: V3, rot: V3 = [0, 0, 0], scale = 1): Geo {
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(scale, scale, scale)));
  return g;
}

/** A box with chamfered edges, which is what makes an edge catch the light. */
export function chamfer(w: number, h: number, d: number, b = 0.012): Geo {
  b = Math.min(b, w * 0.45, h * 0.45, d * 0.45);
  const X = w / 2;
  const Y = h / 2;
  const Z = d / 2;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const tri = (a: V3, c: V3, e: V3, n: V3, u: (p: V3) => [number, number]): void => {
    // Fix the winding from the normal, so faces can be listed in any order.
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
    const vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    const s = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    for (const p of s >= 0 ? [a, c, e] : [a, e, c]) {
      pos.push(...p);
      nor.push(...n);
      uv.push(...u(p));
    }
  };
  const quad = (a: V3, c: V3, e: V3, f: V3, n: V3, u: (p: V3) => [number, number]): void => {
    tri(a, c, e, n, u);
    tri(a, e, f, n, u);
  };
  const ux = (p: V3): [number, number] => [p[2], p[1]];
  const uy = (p: V3): [number, number] => [p[0], p[2]];
  const uz = (p: V3): [number, number] => [p[0], p[1]];
  const k = Math.SQRT1_2;
  for (const s of [1, -1]) {
    quad([s * X, -Y + b, -Z + b], [s * X, Y - b, -Z + b], [s * X, Y - b, Z - b], [s * X, -Y + b, Z - b], [s, 0, 0], ux);
    quad([-X + b, s * Y, -Z + b], [X - b, s * Y, -Z + b], [X - b, s * Y, Z - b], [-X + b, s * Y, Z - b], [0, s, 0], uy);
    quad([-X + b, -Y + b, s * Z], [X - b, -Y + b, s * Z], [X - b, Y - b, s * Z], [-X + b, Y - b, s * Z], [0, 0, s], uz);
    for (const t of [1, -1]) {
      quad([s * X, t * (Y - b), -Z + b], [s * (X - b), t * Y, -Z + b], [s * (X - b), t * Y, Z - b], [s * X, t * (Y - b), Z - b], [s * k, t * k, 0], uy);
      quad([s * X, -Y + b, t * (Z - b)], [s * (X - b), -Y + b, t * Z], [s * (X - b), Y - b, t * Z], [s * X, Y - b, t * (Z - b)], [s * k, 0, t * k], uz);
      quad([-X + b, s * Y, t * (Z - b)], [-X + b, s * (Y - b), t * Z], [X - b, s * (Y - b), t * Z], [X - b, s * Y, t * (Z - b)], [0, s * k, t * k], uz);
      for (const q of [1, -1]) {
        const n = 1 / Math.sqrt(3);
        tri([s * X, t * (Y - b), q * (Z - b)], [s * (X - b), t * Y, q * (Z - b)], [s * (X - b), t * (Y - b), q * Z], [s * n, t * n, q * n], uz);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
export const slab = (s: Stuff, w: number, h: number, d: number, p: V3 = [0, 0, 0], rot?: V3, b?: number): Geo => place(part(chamfer(w, h, d, b), s), p, rot);

/** Round bar, pipe or cable through a list of points. */
export function tube(s: Stuff, pts: V3[], r: number, sides = 8, smooth = false, steps = 0): Geo {
  const v = pts.map((p) => new THREE.Vector3(...p));
  let curve: THREE.Curve<THREE.Vector3>;
  if (smooth) curve = new THREE.CatmullRomCurve3(v, false, 'centripetal');
  else {
    const c = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < v.length; i++) c.add(new THREE.LineCurve3(v[i - 1]!, v[i]!));
    curve = c;
  }
  return part(new THREE.TubeGeometry(curve, steps || (smooth ? v.length * 5 : Math.max(1, (v.length - 1) * 4)), r, sides, false), s);
}
/** A cable hanging between two points. */
export function cable(a: V3, b: V3, sag: number, r = 0.012, s: Stuff = RUBBER): Geo {
  const pts: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
  }
  return tube(s, pts, r, 5, true, 16);
}
export function rod(s: Stuff, a: V3, b: V3, r: number, sides = 10): Geo {
  const from = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(from);
  const g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  const mid = from.addScaledVector(d, 0.5);
  return part(g.translate(mid.x, mid.y, mid.z), s);
}
/** Turned shape from a profile of [radius, height] pairs. */
export const lathe = (s: Stuff, profile: [number, number][], sides = 20, p: V3 = [0, 0, 0], rot?: V3): Geo =>
  place(part(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), sides), s), p, rot);

export function lumpy(s: Stuff, r: number, p: V3, squash: V3, seed: number, amount = 0.16, detail = 3): Geo {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const q = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i);
    const n = v.clone().normalize();
    const f = Math.sin(n.x * 7 + seed) * Math.sin(n.y * 6 + seed * 2.1) * Math.sin(n.z * 8 + seed * 0.7) + 0.5 * Math.sin(n.x * 15 + n.y * 13 + seed * 3);
    v.multiplyScalar(1 + f * amount);
    q.setXYZ(i, v.x * squash[0], Math.max(-r * 0.55, v.y * squash[1]), v.z * squash[2]);
  }
  const m = g.index ? g : g;
  m.computeVertexNormals();
  return place(part(smoothNormals(m), s), p);
}

/** Average normals of vertices that share a position (non-indexed shapes come out faceted). */
export function smoothNormals(g: Geo): Geo {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number): string => `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const s = sum.get(k) ?? new THREE.Vector3();
    s.add(v.fromBufferAttribute(n, i));
    sum.set(k, s);
  }
  for (let i = 0; i < p.count; i++) {
    v.copy(sum.get(key(i))!).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Deterministic random numbers for dressing. */
export function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return ((s >>> 8) & 0xffff) / 0x10000;
  };
}
