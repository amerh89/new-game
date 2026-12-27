import * as THREE from 'three';
import type { SolidDef, TextureId, Vec3 } from '../types';

/**
 * Light worked out once when a level loads: sky light with soft occlusion, one
 * bounce of sun and lamp light, and every lantern and window with shadows. It is
 * stored on the vertices, so at play time it costs almost nothing.
 *
 * All values are irradiance in the units Three.js uses for its own lights.
 */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
  power: number;
  range: number;
}

/** Direction toward the low evening sun. */
export const SUN_DIR = new THREE.Vector3(-0.46, 0.66, 0.6).normalize();
export const SUN_COLOR = new THREE.Color('#ffc08a');
export const SUN_POWER = 7.2;

const ALBEDO: Partial<Record<TextureId, string>> = {
  brick: '#6b3d38', brickTan: '#6a4a3e', brickDark: '#5c3227', asphalt: '#4b4240', pavement: '#6c7074', planks: '#7a5a44', crate: '#a87c4c', concrete: '#6a6866',
  roof: '#5c5a5a', tileFloor: '#b87458', tileWall: '#2c6a50', kitchenWall: '#b8b0a0', metal: '#8a9098', awning: '#b04038', awningGreen: '#3f7a5a', graffiti: '#8a6a50',
  dumpster: '#3a5a40', wallpaper: '#a03a30', water: '#1c3a40',
};

interface Box {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  r: number; g: number; b: number;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Cosine-weighted directions around +Y. */
const HEMI: [number, number, number][] = Array.from({ length: 40 }, (_, i) => {
  const u = (i + 0.5) / 40;
  const r = Math.sqrt(u);
  return [Math.cos(i * GOLDEN) * r, Math.sqrt(1 - u), Math.sin(i * GOLDEN) * r];
});

/** Radiance of the dusk sky, matching the painted dome. */
export function skyRadiance(x: number, y: number, z: number, out: [number, number, number]): void {
  const up = Math.max(0, y);
  const toSun = Math.max(0, x * SUN_DIR.x + z * SUN_DIR.z) / Math.hypot(SUN_DIR.x, SUN_DIR.z);
  const h = Math.exp(-up * 3.6);
  const warm = h * (0.45 + 0.75 * toSun * toSun);
  out[0] = 0.34 + warm * 1.3;
  out[1] = 0.4 + warm * 0.72;
  out[2] = 0.74 - h * 0.12 + warm * 0.44;
}

export interface Sample {
  gi: [number, number, number];
  sky: number;
  lamp: [number, number, number];
  dir: [number, number, number];
}
const blank = (): Sample => ({ gi: [0, 0, 0], sky: 0, lamp: [0, 0, 0], dir: [0, 0, 0] });

export class LightField {
  private readonly boxes: Box[];
  private near: Box[] = [];
  private nearLamps: Lamp[] = [];
  private cx = 1e9;
  private cy = 0;
  private cz = 0;
  private hitBox: Box | null = null;
  private hitAxis = 0;

  constructor(solids: readonly SolidDef[], readonly lamps: readonly Lamp[]) {
    const c = new THREE.Color();
    this.boxes = solids
      .filter((s) => !s.hidden)
      .map((s) => {
        c.set(ALBEDO[s.tex ?? 'concrete'] ?? '#777');
        return { x0: s.min[0], y0: s.min[1], z0: s.min[2], x1: s.max[0], y1: s.max[1], z1: s.max[2], r: c.r, g: c.g, b: c.b };
      });
  }

  /** Keep only what can matter around a point. Neighbouring samples share the list. */
  private focus(x: number, y: number, z: number): void {
    if (Math.abs(x - this.cx) < 1.5 && Math.abs(y - this.cy) < 1.5 && Math.abs(z - this.cz) < 1.5) return;
    this.cx = x;
    this.cy = y;
    this.cz = z;
    const R = 17;
    this.near = this.boxes.filter((b) => b.x1 > x - R && b.x0 < x + R && b.y1 > y - R && b.y0 < y + R && b.z1 > z - R && b.z0 < z + R);
    this.nearLamps = this.lamps.filter((l) => Math.hypot(l.x - x, l.y - y, l.z - z) < l.range + 3);
  }

  /** Distance to the first box along a ray, or `far`. */
  private trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, any: boolean): number {
    const ix = 1 / (dx || 1e-9);
    const iy = 1 / (dy || 1e-9);
    const iz = 1 / (dz || 1e-9);
    let best = far;
    this.hitBox = null;
    for (const b of this.near) {
      const ax = (b.x0 - ox) * ix;
      const bx = (b.x1 - ox) * ix;
      const ay = (b.y0 - oy) * iy;
      const by = (b.y1 - oy) * iy;
      const az = (b.z0 - oz) * iz;
      const bz = (b.z1 - oz) * iz;
      const nx = ax < bx ? ax : bx;
      const ny = ay < by ? ay : by;
      const nz = az < bz ? az : bz;
      const t0 = nx > ny ? (nx > nz ? nx : nz) : ny > nz ? ny : nz;
      const t1 = Math.min(ax > bx ? ax : bx, ay > by ? ay : by, az > bz ? az : bz);
      if (t1 < t0 || t0 >= best || t0 < 1e-4) continue;
      best = t0;
      this.hitBox = b;
      this.hitAxis = t0 === nx ? 0 : t0 === ny ? 1 : 2;
      if (any) return best;
    }
    return best;
  }

  sample(px: number, py: number, pz: number, nx: number, ny: number, nz: number, rays = HEMI.length): Sample {
    this.focus(px, py, pz);
    const out = blank();
    const ox = px + nx * 0.03;
    const oy = py + ny * 0.03;
    const oz = pz + nz * 0.03;
    // Any basis around the normal will do; a fixed one keeps neighbours consistent.
    const tx = Math.abs(ny) > 0.7 ? 1 : 0;
    const ty = Math.abs(ny) > 0.7 ? 0 : 1;
    let ax = ty * nz;
    let ay = -tx * nz;
    let az = tx * ny - ty * nx;
    const al = Math.hypot(ax, ay, az);
    ax /= al;
    ay /= al;
    az /= al;
    const bx = ny * az - nz * ay;
    const by = nz * ax - nx * az;
    const bz = nx * ay - ny * ax;
    const sky: [number, number, number] = [0, 0, 0];
    const step = HEMI.length / rays;
    for (let i = 0; i < rays; i++) {
      const h = HEMI[Math.floor(i * step)]!;
      const dx = ax * h[0] + nx * h[1] + bx * h[2];
      const dy = ay * h[0] + ny * h[1] + by * h[2];
      const dz = az * h[0] + nz * h[1] + bz * h[2];
      const t = this.trace(ox, oy, oz, dx, dy, dz, 26, false);
      const hit = this.hitBox;
      if (!hit) {
        if (dy > -0.05) {
          skyRadiance(dx, dy, dz, sky);
          out.gi[0] += sky[0];
          out.gi[1] += sky[1];
          out.gi[2] += sky[2];
          out.sky++;
        } else out.gi[0] += 0.05;
        continue;
      }
      // One bounce: what light does the surface we hit send back?
      const axis = this.hitAxis;
      const hx = ox + dx * t;
      const hy = oy + dy * t;
      const hz = oz + dz * t;
      const mx = axis === 0 ? -Math.sign(dx) : 0;
      const my = axis === 1 ? -Math.sign(dy) : 0;
      const mz = axis === 2 ? -Math.sign(dz) : 0;
  let er = 0.75;
      let eg = 0.7;
      let eb = 0.95;
      const sn = mx * SUN_DIR.x + my * SUN_DIR.y + mz * SUN_DIR.z;
      if (sn > 0) {
        this.trace(hx + mx * 0.02, hy + my * 0.02, hz + mz * 0.02, SUN_DIR.x, SUN_DIR.y, SUN_DIR.z, 40, true);
        if (!this.hitBox) {
          er += SUN_COLOR.r * SUN_POWER * sn;
          eg += SUN_COLOR.g * SUN_POWER * sn;
          eb += SUN_COLOR.b * SUN_POWER * sn;
        }
      }
      for (const l of this.nearLamps) {
        const lx = l.x - hx;
        const ly = l.y - hy;
        const lz = l.z - hz;
        const d2 = lx * lx + ly * ly + lz * lz;
        if (d2 > l.range * l.range) continue;
        const d = Math.sqrt(d2);
        const c = (lx * mx + ly * my + lz * mz) / d;
        if (c <= 0) continue;
        const e = (l.power * c * fall(d, l.range)) / (d2 + 0.12);
        er += l.color.r * e;
        eg += l.color.g * e;
        eb += l.color.b * e;
      }
      out.gi[0] += (hit.r * er) / Math.PI;
      out.gi[1] += (hit.g * eg) / Math.PI;
      out.gi[2] += (hit.b * eb) / Math.PI;
    }
    const k = Math.PI / rays;
    out.gi[0] *= k;
    out.gi[1] *= k;
    out.gi[2] *= k;
    out.sky /= rays;
    this.lampLight(ox, oy, oz, nx, ny, nz, out);
    return out;
  }

  private lampLight(ox: number, oy: number, oz: number, nx: number, ny: number, nz: number, out: Sample): void {
    let total = 0;
    for (const l of this.nearLamps) {
      const lx = l.x - ox;
      const ly = l.y - oy;
      const lz = l.z - oz;
      const d2 = lx * lx + ly * ly + lz * lz;
      if (d2 > l.range * l.range) continue;
      const d = Math.sqrt(d2);
      const c = (lx * nx + ly * ny + lz * nz) / d;
      // A lantern is a ball, not a point, so light creeps a little past the horizon.
      const wrap = (c + 0.12) / 1.12;
      if (wrap <= 0) continue;
      if (d > 0.5) {
        this.trace(ox, oy, oz, lx / d, ly / d, lz / d, d - 0.35, true);
        if (this.hitBox) continue;
      }
      const e = (l.power * fall(d, l.range)) / (d2 + 0.12);
      out.lamp[0] += l.color.r * e * wrap;
      out.lamp[1] += l.color.g * e * wrap;
      out.lamp[2] += l.color.b * e * wrap;
      out.dir[0] += (lx / d) * e;
      out.dir[1] += (ly / d) * e;
      out.dir[2] += (lz / d) * e;
      total += e;
    }
    if (total > 0) for (let i = 0; i < 3; i++) out.dir[i]! /= total;
  }

  /** Add light attributes to a geometry whose vertices are in world space (or placed by `m`). Vertices in one `cell` share a sample. */
  bake(geo: THREE.BufferGeometry, m?: THREE.Matrix4, rays = 40, cell = 0.02): THREE.BufferGeometry {
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const N = p.count;
    const gi = new Float32Array(N * 4);
    const lamp = new Float32Array(N * 3);
    const dir = new Float32Array(N * 3);
    const v = new THREE.Vector3();
    const q = new THREE.Vector3();
    const nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    const k = 1 / cell;
    const facets = cell > 0.1 ? 1.5 : 6;
    const seen = new Map<string, Sample>();
    for (let i = 0; i < N; i++) {
      v.fromBufferAttribute(p, i);
      q.fromBufferAttribute(n, i);
      if (m && nm) {
        v.applyMatrix4(m);
        q.applyMatrix3(nm).normalize();
      }
      const key = `${Math.round(v.x * k)},${Math.round(v.y * k)},${Math.round(v.z * k)},${Math.round(q.x * facets)},${Math.round(q.y * facets)},${Math.round(q.z * facets)}`;
      let s = seen.get(key);
      if (!s) seen.set(key, (s = this.sample(v.x, v.y, v.z, q.x, q.y, q.z, rays)));
      gi.set([s.gi[0], s.gi[1], s.gi[2], s.sky], i * 4);
      lamp.set(s.lamp, i * 3);
      dir.set(s.dir, i * 3);
    }
    geo.setAttribute('aGi', new THREE.BufferAttribute(gi, 4));
    geo.setAttribute('aLamp', new THREE.BufferAttribute(lamp, 3));
    geo.setAttribute('aLdir', new THREE.BufferAttribute(dir, 3));
    return geo;
  }

  /** Light arriving at a moving thing from six sides, plus its strongest lamp. */
  probe(at: Vec3, out: ProbeLight): void {
    for (let i = 0; i < 6; i++) {
      const a = AXES[i]!;
      const s = this.sample(at.x, at.y, at.z, a[0], a[1], a[2], 13);
      out.cube[i]!.setRGB(s.gi[0], s.gi[1], s.gi[2]);
      out.sky[i] = s.sky;
    }
    let sum = 0;
    out.keyDir.set(0, 0, 0);
    out.keyColor.setRGB(0, 0, 0);
    for (const l of this.nearLamps) {
      const x = l.x - at.x;
      const y = l.y - at.y;
      const z = l.z - at.z;
      const d = Math.hypot(x, y, z);
      if (d > l.range || d < 0.01) continue;
      this.trace(at.x, at.y, at.z, x / d, y / d, z / d, d - 0.35, true);
      if (this.hitBox) continue;
      const e = (l.power * fall(d, l.range)) / (d * d + 0.4);
      out.keyDir.x += (x / d) * e;
      out.keyDir.y += (y / d) * e;
      out.keyDir.z += (z / d) * e;
      out.keyColor.r += l.color.r * e;
      out.keyColor.g += l.color.g * e;
      out.keyColor.b += l.color.b * e;
      sum += e;
    }
    if (sum > 0) out.keyDir.divideScalar(sum);
  }
}

const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

/** Smooth cut-off so lamps end without a visible edge. */
const fall = (d: number, range: number): number => {
  const k = 1 - (d / range) ** 4;
  return k > 0 ? k * k : 0;
};

export interface ProbeLight {
  cube: THREE.Color[];
  sky: number[];
  keyDir: THREE.Vector3;
  keyColor: THREE.Color;
}
export const newProbe = (): ProbeLight => ({
  cube: AXES.map(() => new THREE.Color()),
  sky: [0, 0, 0, 0, 0, 0],
  keyDir: new THREE.Vector3(),
  keyColor: new THREE.Color(),
});
