/**
 * The sculptures themselves. This file is not part of the game download: `node scripts/make-people.mjs`
 * runs it and saves the finished bodies to `src/assets/people.bin`.
 */
import * as THREE from 'three';
import type { Look } from '../entities';
import { JOINTS } from '../poses';
import type { Joint } from '../poses';
import { ARM_OUT, LEG_OUT, SHOULDER } from './cast';
import { Clay, ball, bar, blend, brick, carve, egg, grow, keep, mirror, plane, smin, wrinkle } from './sculpt';
import type { Dist, P3, Paint, Skin } from './sculpt';

const HEAD = 1.27;
/** Sculpting detail: 1 is what the numbers below were tuned at, smaller is finer. */
const FINE = 0.74;

/** Joint positions while sculpting: arms held out so sleeves do not melt into the chest. */
interface Frame {
  b: number;
  hip: number;
  torso: number;
  neck: number;
  shoulder: P3;
  elbow: P3;
  wrist: P3;
  hand: P3;
  thigh: P3;
  knee: P3;
  ankle: P3;
}
function frame(b: number): Frame {
  const hip = 0.94;
  const torso = hip + 0.1;
  const s: P3 = [SHOULDER[0] * b, torso + SHOULDER[1], 0];
  const along = (from: P3, a: number, l: number): P3 => [from[0] + Math.sin(a) * l, from[1] - Math.cos(a) * l, 0];
  const t: P3 = [0.09 * b, hip - 0.03, 0];
  return {
    b, hip, torso, neck: torso + 0.565, shoulder: s, elbow: along(s, ARM_OUT, 0.26), wrist: along(s, ARM_OUT, 0.47), hand: along(s, ARM_OUT, 0.52),
    thigh: t, knee: along(t, LEG_OUT, 0.42), ankle: along(t, LEG_OUT, 0.8),
  };
}

const ID = Object.fromEntries(JOINTS.map((n, i) => [n, i])) as Record<Joint, number>;
const rigid = (n: Joint): Skin => ({ index: [ID[n], 0, 0, 0], weight: [1, 0, 0, 0] });

function weigher(f: Frame): (x: number, y: number, z: number) => Skin {
  const b = f.b;
  const seg: [Joint, Dist, number][] = [
    ['hips', bar([0, f.hip - 0.06, 0], [0, f.hip + 0.05, 0], 0.1 * b), 0],
    ['torso', bar([0, f.torso + 0.1, 0], [0, f.torso + 0.44, 0], 0.13 * b, 0.12 * b), 0],
    ['aL', bar(f.shoulder, f.elbow, 0.05), 1],
    ['aL2', bar(f.elbow, f.hand, 0.045), 1],
    ['lL', bar(f.thigh, f.knee, 0.06), 1],
    ['lL2', bar(f.knee, f.ankle, 0.055), 1],
  ];
  const twin: Partial<Record<Joint, Joint>> = { aL: 'aR', aL2: 'aR2', lL: 'lR', lL2: 'lR2' };
  return (x, y, z) => {
    const ax = Math.abs(x);
    const w = seg.map(([n, d, side]) => {
      const v = 1 / (Math.max(0, d(ax, y, z)) + 0.016) ** 3;
      return [side && x < 0 ? twin[n]! : n, v] as const;
    }).sort((p, q) => q[1] - p[1]).slice(0, 4);
    const t = w.reduce((s, q) => s + q[1], 0);
    return { index: w.map((q) => ID[q[0]]) as Skin['index'], weight: w.map((q) => q[1] / t) as Skin['weight'] };
  };
}

/** Cloth dyes are softened a little; pure screen colours look like plastic under real light. */
const paint = (hex: string, r: number, m = 0): Paint => {
  const c = new THREE.Color(hex);
  if (m === 0) {
    const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    c.lerp(new THREE.Color(l, l, l), 0.2);
  }
  return { c, r, m };
};
const mixed = (a: Paint, b: Paint, k: number): Paint => ({ c: a.c.clone().lerp(b.c, k), r: a.r + (b.r - a.r) * k, m: a.m });
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ramp = (v: number, a: number, b: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function sculpt(L: Look): THREE.BufferGeometry {
  const f = frame(L.bulk);
  const b = L.bulk;
  const clay = new Clay(FINE);
  const body = weigher(f);
  const T = f.torso;
  const H = f.hip;
  const cook = Boolean(L.apron);
  const big = L.key === 'chef';
  const strong = L.key === 'bruiser';
  const folds = (seed: number, amp: number) => (x: number, y: number, z: number): number =>
    amp * (Math.sin(y * 62 + Math.sin(x * 21 + seed) * 2.4 + z * 17) * 0.6 + Math.sin(y * 37 - x * 29 + z * 23 + seed * 2) * 0.6);

  // ------------------------------------------------------------- trousers
  const knee = f.knee;
  const loose = 1.04;
  const cuffY = f.ankle[1] + 0.035;
  const leg = blend(
    0.05,
    bar(f.thigh, knee, 0.098 * b * loose, 0.07 * b * loose),
    bar(knee, [f.ankle[0], f.ankle[1] + 0.02, -0.004], 0.07 * b * loose, 0.061 * b),
    egg([f.thigh[0] * 0.95, f.thigh[1] - 0.12, 0.012], [0.096 * b, 0.17, 0.103 * b]),
    egg([knee[0], knee[1] - 0.14, -0.02], [0.062 * b, 0.12, 0.066 * b]),
  );
  const seat = blend(0.07, egg([0, H + 0.02, -0.006], [0.168 * b, 0.125, 0.125 * b]), mirror(egg([0.066 * b, H - 0.06, -0.045], [0.085 * b, 0.1, 0.085 * b])));
  let trousers: Dist = blend(0.045, mirror(leg), seat);
  trousers = wrinkle(trousers, (x, y, z) => {
    const nearKnee = Math.exp(-(((y - knee[1]) / 0.07) ** 2));
    const nearCuff = Math.exp(-(((y - f.ankle[1] - 0.07) / 0.06) ** 2));
    const nearHip = Math.exp(-(((y - H + 0.08) / 0.05) ** 2));
    return folds(1, 0.0052 * nearKnee + 0.0064 * nearCuff + 0.003 * nearHip + 0.0007)(Math.abs(x), y, z);
  });
  trousers = keep(trousers, plane([0, cuffY, 0], [0, -1, 0]), 0.006);
  trousers = keep(trousers, plane([0, H + 0.1, 0], [0, 1, 0]), 0.006);
  const cloth = paint(L.pants, 0.82);
  const clothDark = paint(L.pantsDark, 0.85);
  const outer = 0.012;
  clay.add(trousers, [-0.32 * b, f.ankle[1] - 0.02, -0.2 * b], [0.32 * b, H + 0.14, 0.2 * b], 0.0215, (x, y, z) => {
    const seam = Math.abs(z + 0.005) < outer && Math.abs(x) > 0.1 * b ? 0.55 : 0;
    const hem = y < cuffY + 0.028 ? 0.5 : 0;
    return mixed(cloth, clothDark, Math.max(seam, hem, ramp(y, H - 0.2, H - 0.3) * 0.2));
  }, body);

  // Belt and buckle
  const waist: Dist = (x, y, z) => {
    const r = Math.hypot(x / (0.158 * b), z / (0.122 * b));
    const ring = Math.abs(r - 1) * 0.125 * b;
    return Math.max(ring - 0.012, Math.abs(y - H - 0.082) - 0.021) - 0.004;
  };
  const hide = paint(L.openJacket ? '#5a2f18' : '#1c1a1e', 0.42);
  if (L.openJacket || cook) clay.add(waist, [-0.24 * b, H + 0.04, -0.19 * b], [0.24 * b, H + 0.13, 0.19 * b], 0.0135, () => hide, () => rigid('hips'));
  if (L.openJacket) clay.add(brick([0, H + 0.082, 0.128 * b], [0.032, 0.024, 0.008], 0.005), [-0.05, H + 0.04, 0.1 * b], [0.05, H + 0.125, 0.16 * b], 0.0075, () => paint('#d8a548', 0.25, 1), () => rigid('hips'));

  // ------------------------------------------------------------- torso
  const belly = big ? egg([0, T + 0.13, 0.05], [0.2 * b, 0.2, 0.175 * b]) : egg([0, T + 0.1, 0.0], [0.142 * b, 0.17, 0.105 * b]);
  const pecs = mirror(egg([0.072 * b, T + 0.355, 0.052 * b], [0.082 * b, 0.066, 0.052 * b]));
  const lats = mirror(egg([0.105 * b, T + 0.3, -0.02], [0.058 * b, 0.14, 0.076 * b]));
  const traps = mirror(bar([0.03, T + 0.55, -0.02], [0.17 * b, T + 0.47, -0.006], 0.046, 0.05 * b));
  const chest = blend(0.055, egg([0, T + 0.33, -0.005], [0.155 * b, 0.165, 0.11 * b]), belly, pecs, lats, traps);
  const armIn = (r0: number, r1: number, r2: number): Dist =>
    mirror(blend(0.035, bar(f.shoulder, f.elbow, r0 * b, r1 * b), bar(f.elbow, f.wrist, r1 * b, r2 * b)));
  const muscle = mirror(blend(0.03,
    ball(f.shoulder, 0.068 * b),
    bar(f.shoulder, f.elbow, 0.055 * b, 0.042 * b),
    egg([(f.shoulder[0] + f.elbow[0]) / 2, (f.shoulder[1] + f.elbow[1]) / 2, 0.014], [0.062 * b, 0.062 * b, 0.05 * b]),
    bar(f.elbow, f.wrist, 0.047 * b, 0.031 * b),
    egg([f.elbow[0] * 0.72 + f.wrist[0] * 0.28, f.elbow[1] * 0.72 + f.wrist[1] * 0.28, 0.006], [0.05 * b, 0.05 * b, 0.046 * b]),
  ));
  const skinTone = paint(L.skin, 0.46, -1);
  const blush = paint('#c4553c', 0.46, -1);
  const lo: P3 = [-0.62 * b - 0.06, H - 0.02, -0.27 * b];
  const hi: P3 = [0.62 * b + 0.06, T + 0.66, 0.29 * b];
  /** How far down the arm: 0 shoulder, 1 elbow, 2 wrist. */
  const armT = (x: number, y: number): number => ((Math.abs(x) - f.shoulder[0]) * Math.sin(ARM_OUT) - (y - f.shoulder[1]) * Math.cos(ARM_OUT)) / 0.26;

  const sleeveEnd = L.sleeve === 'long' ? 1.78 : L.sleeve === 'short' ? 0.72 : -0.02;
  if (L.sleeve !== 'long') {
    // Bare arms
    const arms = keep(muscle, (x, y, z) => -(armT(x, y) - (sleeveEnd - 0.18)) * 0.26 + z * 0, 0.004);
    clay.add(arms, lo, hi, 0.0155, () => skinTone, body);
  }
  const sleeve = armIn(0.072, 0.06, 0.051);
  const cut = (x: number, y: number): number => (armT(x, y) - sleeveEnd) * 0.26;
  const wearFold = (x: number, y: number, z: number): number => {
    const t = armT(x, y);
    const elbow = t > 0.3 ? Math.exp(-(((t - 1) / 0.32) ** 2)) : 0;
    const cuff = t > 1.2 ? Math.exp(-(((t - 1.6) / 0.16) ** 2)) : 0;
    const mid = Math.abs(x) < 0.2 * b ? Math.exp(-(((y - T - 0.12) / 0.07) ** 2)) : 0;
    const pit = Math.exp(-(((t + 0.02) / 0.22) ** 2)) * 0.6;
    return folds(4, 0.0055 * elbow + 0.006 * cuff + 0.0042 * mid + 0.003 * pit + 0.0008)(Math.abs(x) * 0.6, y - Math.abs(x) * 0.7, z);
  };
  const hemY = L.openJacket ? T + 0.035 : H + 0.0;
  const top = paint(L.top, L.openJacket ? 0.5 : 0.85);
  const topDark = paint(L.topDark, 0.8);
  const trim = paint(L.trim, 0.7);
  const shirtPaint = paint(L.shirt, 0.86);

  /** Raised trim that sits on a garment, with clean edges of its own. */
  const applique = (on: Dist, region: Dist, lift: number, p: Paint, a: P3, c: P3, h = 0.0125): void =>
    clay.add((x, y, z) => Math.max(on(x, y, z) - lift, region(x, y, z)), a, c, h, () => p, body);
  if (L.openJacket) {
    // T-shirt underneath
    let tee: Dist = grow(chest, 0.004);
    tee = wrinkle(tee, (x, y, z) => folds(7, 0.003 * Math.exp(-(((y - T - 0.13) / 0.08) ** 2)) + 0.0006)(x, y, z));
    tee = keep(tee, plane([0, H + 0.09, 0], [0, -1, 0]));
    // Only where it can be seen, so it never peeks out at the armpits
    tee = keep(tee, (x, y, z) => Math.min(Math.max(-z, Math.abs(x) - 0.115 * b), y - T - 0.055));
    tee = carve(tee, egg([0, T + 0.6, 0.035], [0.07, 0.085, 0.075]), 0.008);
    clay.add(tee, [-0.24 * b, H + 0.05, -0.17 * b], [0.24 * b, T + 0.62, 0.19 * b], 0.02, (_x, y) => mixed(shirtPaint, paint('#000', 0.9), y < H + 0.13 ? 0.25 : 0), body);
  }
  const shellR = L.openJacket ? 0.026 : 0.012;
  const vest = L.sleeve === 'none';
  let coat: Dist = blend(0.045, grow(chest, shellR), vest ? mirror(ball([f.shoulder[0] - 0.012, f.shoulder[1], 0], 0.068 * b)) : keep(sleeve, (x, y) => cut(x, y), 0.004));
  if (!L.openJacket) coat = blend(0.05, coat, grow(seat, 0.02));
  coat = wrinkle(coat, wearFold);
  coat = keep(coat, plane([0, hemY, 0], [0, -1, 0]), 0.008);
  if (L.openJacket) {
    const gap: Dist = (x, y, z) => Math.max(Math.abs(x) - 0.042 - ramp(y, T + 0.2, T + 0.5) * 0.04 - ramp(y, T + 0.12, T + 0.02) * 0.012, -z + 0.01);
    coat = carve(coat, gap, 0.012);
    // Ribbed hem and cuffs, zip and piping
    const rib = L.key === 'jack' ? trim : topDark;
    const ribs = (x: number, z: number, n: number): number => Math.sin(Math.atan2(x, z) * n) * 0.0012;
    const hem: Dist = carve((x, y, z) => Math.max(chest(x, y, z) - shellR - 0.004 + ribs(x, z, 60), Math.abs(y - hemY - 0.02) - 0.021) - 0.004, gap, 0.006);
    clay.add(hem, [-0.24 * b, hemY - 0.02, -0.19 * b], [0.24 * b, hemY + 0.06, 0.2 * b], 0.0135, () => rib, body);
    if (!vest) {
      const cuff: Dist = (x, y, z) => Math.max(sleeve(x, y, z) - 0.003, Math.abs(armT(x, y) - sleeveEnd + 0.06) * 0.26 - 0.019) - 0.004;
      for (const s of [1, -1]) {
        const c: P3 = [s * (f.wrist[0] - 0.01), f.wrist[1] + 0.01, 0];
        clay.add(cuff, [c[0] - 0.1, c[1] - 0.09, -0.08], [c[0] + 0.1, c[1] + 0.1, 0.08], 0.0115, () => rib, body);
      }
    }
    const edge = (x: number, y: number): number => Math.abs(x) - 0.055 - ramp(y, T + 0.2, T + 0.5) * 0.04 + ramp(y, T + 0.12, T + 0.02) * 0.012;
    applique(coat, (x, y, z) => Math.max(Math.abs(edge(x, y)) - 0.006, 0.02 - z, hemY + 0.04 - y, y - T - 0.52), 0.0035, paint('#b9bdc4', 0.28, 0.9), [-0.13, hemY, 0], [0.13, T + 0.56, 0.22 * b], 0.0115);
    if (L.key === 'jack') {
      const side = (x: number, y: number): number => (Math.abs(x) - f.shoulder[0]) * Math.cos(ARM_OUT) + (y - f.shoulder[1]) * Math.sin(ARM_OUT);
      for (const s of [1, -1])
        applique(coat, (x, y, z) => Math.max(Math.abs(Math.abs(z) - 0.016) - 0.0065, 0.02 - side(x, y), -armT(x, y) * 0.26 - 0.02, (armT(x, y) - sleeveEnd + 0.14) * 0.26, x * s > 0 ? -1 : 1), 0.003, trim, s > 0 ? [0.12, T, -0.05] : [-0.66, T, -0.05], s > 0 ? [0.66, T + 0.6, 0.05] : [-0.12, T + 0.6, 0.05]);
      const back = (x: number, y: number): number => Math.hypot(x, y - T - 0.26);
      applique(coat, (x, y, z) => Math.max(z + 0.02, Math.abs(back(x, y) - 0.062) - 0.006), 0.003, trim, [-0.09, T + 0.17, -0.2], [0.09, T + 0.35, 0]);
      applique(coat, (x, y, z) => Math.max(z + 0.02, back(x, y) - 0.046), 0.003, shirtPaint, [-0.09, T + 0.17, -0.2], [0.09, T + 0.35, 0]);
      applique(coat, (x, y, z) => Math.max(z + 0.02, Math.abs(y - T - 0.385) - 0.009, Math.abs(x) - 0.13), 0.003, trim, [-0.15, T + 0.35, -0.2], [0.15, T + 0.42, 0]);
    }
  }
  coat = carve(coat, egg([0, T + 0.635, 0.018], [0.07, 0.092, 0.08]), 0.01);
  clay.add(coat, lo, hi, 0.0205, (x, y, z) => {
    const t = armT(x, y);
    if (!L.openJacket) {
      if (t > sleeveEnd - 0.1 && L.sleeve !== 'none') return topDark;
      if (cook && z > 0.05 && y > T + 0.2 && Math.abs(Math.abs(x) - 0.05) < 0.0095 && ((y * 100) | 0) % 6 < 2) return paint(L.trim, 0.3);
      if (L.key === 'thugA' && z > 0.02 && Math.abs(x) < 0.09 && y > T + 0.08 && y < T + 0.21) return topDark;
    }
    return mixed(top, topDark, ramp(y, T + 0.08, T - 0.05) * 0.25);
  }, body);

  // Collar
  const collarR = L.openJacket ? 0.08 : 0.072;
  const collar: Dist = (x, y, z) => {
    const cy = T + 0.54 - z * 0.24 + (L.openJacket ? 0.012 : -0.004);
    const r = Math.abs(Math.hypot(x, (z + 0.012) * 0.95) - collarR - (y - cy) * 0.22);
    const open = L.openJacket ? 0.034 - (z - 0.03) * 0.2 - Math.abs(x) : -1;
    return Math.max(r - 0.0105, Math.abs(y - cy) - (L.openJacket ? 0.03 : 0.02), z > 0 ? open : -1) - 0.004;
  };
  clay.add(collar, [-0.13, T + 0.48, -0.13], [0.13, T + 0.63, 0.13], 0.0095, () => (L.key === 'jack' ? trim : topDark), () => rigid('torso'));
  if (L.key === 'thugA') {
    // Hood lying on the back
    const hood = carve(blend(0.04, egg([0, T + 0.5, -0.1], [0.12, 0.07, 0.075]), mirror(bar([0.09, T + 0.53, -0.05], [0.055, T + 0.5, 0.075], 0.035, 0.022))), egg([0, T + 0.56, -0.05], [0.08, 0.06, 0.075]), 0.02);
    clay.add(hood, [-0.18, T + 0.4, -0.2], [0.18, T + 0.6, 0.13], 0.013, () => mixed(top, topDark, 0.3), () => rigid('torso'));
  }

  if (cook) {
    const ap = paint(L.apron!, 0.88);
    const bib: Dist = (x, y, z) => Math.max(chest(x, y, z) - shellR - 0.013, -z + 0.03, Math.abs(x) - (0.115 - ramp(y, T + 0.18, T + 0.4) * 0.03) * b, y - T - 0.4, H + 0.02 - y) - 0.002;
    clay.add(bib, [-0.2 * b, H, 0], [0.2 * b, T + 0.44, 0.28 * b], 0.017, (x, y) => (y > T + 0.375 || Math.abs(Math.abs(x) - 0.105 * b) < 0.008 ? mixed(ap, trim, 0.4) : ap), body);
    const skirt: Dist = (x, y, z) => {
      const flare = (H + 0.08 - y) * 0.12;
      const r = Math.hypot(x / (0.2 * b + flare), (z - (big ? 0.05 : 0)) / (0.165 * b + flare)) - 1;
      const wav = Math.sin(Math.atan2(x, z) * 11) * 0.007 * ramp(y, H + 0.05, H - 0.3);
      return Math.max(r * 0.16 * b + wav, -z - 0.02 + Math.abs(x) * 0.05, y - H - 0.1, H - 0.34 - y) - 0.002;
    };
    clay.add(skirt, [-0.32 * b, H - 0.38, -0.08], [0.32 * b, H + 0.13, 0.32 * b], 0.018, (_x, y) => (y < H - 0.31 ? mixed(ap, trim, 0.4) : ap), (x) => {
      // Follows the hips, with a little pull from each thigh
      const s = clamp01(Math.abs(x) / (0.16 * b)) * 0.45;
      return { index: [ID.hips, x > 0 ? ID.lL : ID.lR, 0, 0], weight: [1 - s, s, 0, 0] };
    });
    const tie: Dist = (x, y, z) => Math.max(Math.abs(Math.hypot(x / (0.205 * b), (z - (big ? 0.03 : 0)) / (0.18 * b)) - 1) * 0.17 * b - 0.007, Math.abs(y - H - 0.09) - 0.014) - 0.003;
    clay.add(tie, [-0.3 * b, H + 0.05, -0.3 * b], [0.3 * b, H + 0.13, 0.32 * b], 0.0125, () => trim, () => rigid('hips'));
  }

  // ------------------------------------------------------------- hands and shoes
  const ax = Math.sin(ARM_OUT);
  const ay = -Math.cos(ARM_OUT);
  /** Point in hand space: along the arm, across the knuckles (toward +Z) and out of the palm. */
  const hp = (l: number, a: number, o: number): P3 => [f.wrist[0] + ax * l + ay * -o, f.wrist[1] + ay * l + ax * o, a];
  const k = 0.88 + 0.14 * b;
  const fist: Dist[] = [bar(hp(-0.06, 0, 0), hp(0.01, 0, 0), 0.028 * b, 0.027 * b), egg(hp(0.045, 0, 0), [0.036 * k, 0.036 * k, 0.041 * k])];
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * 0.0195 * k;
    const kn = hp(0.078 * k - Math.abs(i - 1.3) * 0.003, z, 0.014);
    const mid = hp(0.092 * k - Math.abs(i - 1.3) * 0.003, z, -0.014);
    const tip = hp(0.06 * k, z, -0.029);
    fist.push(bar(hp(0.045, z, 0.012), kn, 0.0115 * k), bar(kn, mid, 0.0118 * k, 0.0108 * k), bar(mid, tip, 0.0106 * k, 0.0098 * k));
  }
  fist.push(bar(hp(0.022, 0.03 * k, -0.004), hp(0.06, 0.042 * k, -0.022), 0.0135 * k, 0.0115 * k), bar(hp(0.06, 0.042 * k, -0.022), hp(0.078, 0.016 * k, -0.037), 0.0112 * k, 0.0098 * k));
  const hand = blend(0.0075, ...fist);
  const wrap = L.key === 'jack' || L.key === 'thugB' || strong;
  for (const s of [1, -1] as const) {
    const box: [P3, P3] = [[Math.min(f.wrist[0] - 0.07, f.wrist[0]), f.wrist[1] - 0.12, -0.065 * k], [f.wrist[0] + 0.13, f.wrist[1] + 0.07, 0.07 * k]];
    const [a, c] = s > 0 ? box : [[-box[1][0], box[0][1], box[0][2]] as P3, [-box[0][0], box[1][1], box[1][2]] as P3];
    clay.add((x, y, z) => hand(x * s, y, z), a, c, 0.0108, (x, y, z) => {
      const l = (Math.abs(x) - f.wrist[0]) * ax + (y - f.wrist[1]) * ay;
      if (wrap && l < 0.052 && l > -0.03) return paint(L.key === 'jack' ? '#d9d2c4' : '#2a2a30', 0.9);
      return mixed(skinTone, blush, l > 0.07 && Math.abs(z) < 0.05 ? 0.16 : 0.03);
    }, () => rigid(s > 0 ? 'aL2' : 'aR2'));

    const fx = f.ankle[0];
    const sole = f.ankle[1] - 0.094;
    const boot = !(L.key === 'jack' || L.key === 'thugB');
    const upper = blend(0.03,
      bar([fx, f.ankle[1] + (boot ? 0.05 : 0.015), -0.012], [fx, sole + 0.045, -0.012], 0.047 * (0.9 + b * 0.1), 0.045),
      egg([fx, sole + 0.045, -0.02], [0.044 * (0.86 + b * 0.14), 0.045, 0.055]),
      bar([fx, sole + 0.05, 0.02], [fx + 0.004, sole + 0.036, 0.115], 0.041, 0.036),
      egg([fx + 0.004, sole + 0.034, 0.125], [0.045 * (0.86 + b * 0.14), 0.034, 0.05]),
    );
    const rubber: Dist = (x, y, z) => {
      const zz = (z - 0.05) / 0.145;
      const w = 0.047 - 0.009 * Math.exp(-(((z - 0.02) / 0.05) ** 2));
      return Math.max((Math.hypot((x - fx - 0.002) / w, zz) - 1) * 0.045, Math.abs(y - sole - 0.012) - 0.013) - 0.004;
    };
    const shoe = blend(0.004, keep(upper, plane([0, sole + 0.004, 0], [0, -1, 0])), rubber);
    const main = paint(L.shoes, boot ? 0.4 : 0.55);
    const soleP = paint(L.key === 'jack' ? '#d8d2c6' : '#17161a', 0.8);
    const accent = paint(L.key === 'jack' ? '#c22a2c' : L.pantsDark, 0.5);
    const lace = paint('#f0ece2', 0.8);
    clay.add((x, y, z) => shoe(x * s, y, z), s > 0 ? [fx - 0.08, sole - 0.015, -0.12] : [-fx - 0.08, sole - 0.015, -0.12], s > 0 ? [fx + 0.085, f.ankle[1] + 0.12, 0.22] : [-fx + 0.085, f.ankle[1] + 0.12, 0.22], 0.0118, (x, y, z) => {
      if (y < sole + 0.026) return y < sole + 0.006 && L.key === 'jack' ? accent : soleP;
      const u = Math.abs(x) - fx;
      if (!boot) {
        if (z > 0.01 && z < 0.09 && Math.abs(u) < 0.02 && y > sole + 0.055) return ((z * 100) | 0) % 2 ? lace : main;
        if (Math.abs(u) > 0.028 && Math.abs(z - 0.02 + (y - sole - 0.05) * 0.9) < 0.013) return accent;
        if (z < -0.045 && y > sole + 0.05) return accent;
      }
      return main;
    }, () => rigid(s > 0 ? 'lL2' : 'lR2'));
  }

  face(L, clay, f, skinTone, blush);
  return clay.build();
}

// ---------------------------------------------------------------- head
function face(L: Look, clay: Clay, f: Frame, skin: Paint, blush: Paint): void {
  const s = HEAD;
  const O: P3 = [0, f.neck - 0.005, 0.004];
  const p = (x: number, y: number, z: number): P3 => [O[0] + x * s, O[1] + y * s, O[2] + z * s];
  const r = (v: number): number => v * s;
  const r3 = (x: number, y: number, z: number): P3 => [x * s, y * s, z * s];
  const heavy = L.key === 'chef' || L.key === 'bruiser';
  const jw = heavy ? 1.14 : 1;

  const skull = egg(p(0, 0.166, -0.012), r3(0.0745, 0.089, 0.094));
  let head: Dist = blend(r(0.034),
    skull,
    egg(p(0, 0.092, 0.028), r3(0.0555 * jw, 0.056, 0.0585)),
    egg(p(0, 0.05, 0.062), r3(0.024 * jw, 0.017, 0.02)),
    mirror(egg(p(0.041 * jw, 0.112, 0.048), r3(0.027, 0.026, 0.03))),
    mirror(egg(p(0.05 * jw, 0.075, 0.012), r3(0.017, 0.024, 0.026))),
  );
  if (L.key === 'chef') head = blend(r(0.03), head, egg(p(0, 0.035, 0.035), r3(0.056, 0.026, 0.045)));
  head = blend(r(0.016), head, mirror(bar(p(0.012, 0.153, 0.081), p(0.05, 0.156, 0.062), r(0.0095), r(0.008))));
  head = carve(head, mirror(egg(p(0.0315, 0.1335, 0.094), r3(0.0205, 0.0155, 0.026))), r(0.01));
  head = blend(r(0.014), head, bar(p(0, 0.147, 0.081), p(0, 0.108, 0.1015), r(0.0072), r(0.0095)));
  head = blend(r(0.008), head, ball(p(0, 0.103, 0.1035), r(heavy ? 0.0135 : 0.0115)), mirror(egg(p(0.0115, 0.0995, 0.0965), r3(heavy ? 0.0095 : 0.0078, 0.0068, 0.0095))));
  head = carve(head, mirror(ball(p(0.0062, 0.093, 0.1015), r(0.0034))), r(0.003));
  // Lids over the eyeballs
  const eye = p(0.0315, 0.1335, 0.0755);
  const lid = egg(eye, r3(0.0188, 0.0182, 0.0184));
  const squint = L.face.angry ? 0.0055 : 0.0074;
  head = blend(r(0.0025), head, mirror(keep(lid, plane([eye[0], eye[1] + r(squint), eye[2]], [L.face.angry ? 0.24 : -0.05, -1, 0.1]), 0.0015)), mirror(keep(lid, plane([eye[0], eye[1] - r(0.0082), eye[2]], [0, 1, 0.1]), 0.0015)));
  // Mouth
  head = blend(r(0.005), head, mirror(bar(p(0, 0.0702, 0.0868), p(0.022, 0.068, 0.081), r(0.0036), r(0.0018))), mirror(bar(p(0, 0.0622, 0.086), p(0.017, 0.0635, 0.082), r(0.0044), r(0.0022))));
  const smile = L.face.angry ? -0.004 : 0.003;
  head = carve(head, blend(r(0.002), mirror(bar(p(0, 0.0665, 0.096), p(0.025, 0.0665 + smile, 0.0865), r(0.0021)))), r(0.004));
  // Ears and neck
  const ear = carve(egg(p(0.0765, 0.128, -0.004), r3(0.0095, 0.0295, 0.0185)), egg(p(0.0855, 0.131, 0.001), r3(0.0065, 0.018, 0.0095)), r(0.004));
  head = blend(r(0.006), head, mirror(ear));
  const neckR = heavy ? 0.062 : 0.05;
  head = blend(r(0.022), head, bar(p(0, -0.085, -0.02), p(0, 0.075, -0.018), r(neckR * 1.04), r(neckR)), mirror(bar(p(0.02, -0.06, 0.028), p(0.05, 0.075, -0.012), r(0.011), r(0.01))));

  const lip = paint('#b56a56', 0.4, -1);
  const stubble = paint('#5a4038', 0.6, -1);
  const local = (x: number, y: number, z: number): P3 => [(x - O[0]) / s, (y - O[1]) / s, (z - O[2]) / s];
  const neckSkin = (y: number): Skin => {
    const w = ramp(y, O[1] - 0.05, O[1] + 0.05);
    return { index: [ID.head, ID.torso, 0, 0], weight: [w, 1 - w, 0, 0] };
  };
  clay.add(head, p(-0.1, -0.09, -0.115), p(0.1, 0.262, 0.125), L.key === 'jack' ? 0.0068 : 0.0088, (x, y, z) => {
    const [u, v, w] = local(x, y, z);
    const a = Math.abs(u);
    let c = skin;
    c = mixed(c, lip, 0.75 * ramp(w, 0.07, 0.08) * ramp(a, 0.026, 0.017) * ramp(Math.abs(v - 0.0662), 0.0115, 0.0065));
    c = mixed(c, blush, 0.22 * Math.exp(-(((a - 0.043) / 0.018) ** 2) - ((v - 0.103) / 0.018) ** 2) * (w > 0.03 ? 1 : 0));
    c = mixed(c, blush, 0.2 * Math.exp(-((a / 0.013) ** 2) - ((v - 0.1) / 0.011) ** 2) * (w > 0.09 ? 1 : 0));
    if (L.face.stubble) c = mixed(c, stubble, 0.42 * ramp(v, 0.096, 0.07) * ramp(v, 0.012, 0.035) * (w > -0.01 ? 1 : 0.4));
    if (L.face.scar && Math.abs(u - 0.046 - (v - 0.11) * 0.25) < 0.0022 && v > 0.08 && v < 0.165 && w > 0) return paint('#f0b8a0', 0.4, -1);
    return c;
  }, (_x, y) => neckSkin(y));

  const headSkin = rigid('head');
  // Eyeballs: rings around the gaze direction, so iris and pupil have clean edges
  const ringsAt = [1.9, 1.4, 0.9, 0.565, 0.56, 0.505, 0.5, 0.235, 0.23, 0];
  for (const side of [1, -1]) {
    const g = new THREE.LatheGeometry(ringsAt.map((a) => new THREE.Vector2(Math.sin(a) * r(0.0162), Math.cos(a) * r(0.0162))), 22);
    g.rotateX(Math.PI / 2);
    g.rotateY(-side * 0.03);
    g.translate(side * eye[0], eye[1], eye[2]);
    g.computeVertexNormals();
    const c = new THREE.Vector3(side * eye[0], eye[1], eye[2]);
    const d = new THREE.Vector3();
    clay.mesh(g, (x, y, z) => {
      const a = d.set(x, y, z).sub(c).normalize().angleTo(new THREE.Vector3(-side * 0.03, 0, 1));
      return a < 0.2325 ? paint('#060507', 0.08) : a < 0.5025 ? paint(L.key === 'jack' ? '#6b3c1a' : '#3d2a1c', 0.1) : a < 0.5625 ? paint('#1a1210', 0.1) : paint('#e9e2d8', 0.18);
    }, headSkin);
  }
  // Brows
  const hairP = paint(L.hair, 0.55);
  const tilt = L.face.angry ? 1 : 0.15;
  const brow = mirror(blend(r(0.004), bar(p(0.0125, 0.1555 - 0.0035 * tilt, 0.0905), p(0.034, 0.163, 0.083), r(0.0046), r(0.0043)), bar(p(0.034, 0.163, 0.083), p(0.053, 0.157 + 0.002 * tilt, 0.063), r(0.0043), r(0.0022))));
  clay.add(brow, p(-0.065, 0.142, 0.05), p(0.065, 0.175, 0.102), 0.0058, () => hairP, () => headSkin);

  // ------------------------------------------------------------- hair, hats and the rest
  const scalp = (g: number): Dist => egg(p(0, 0.168, -0.014), r3(0.0745 + g, 0.09 + g, 0.095 + g));
  const hairline = plane(p(0, 0.2, 0.075), [0, 0.79, -0.6]);
  const covered = L.hat === 'beanie' || L.hat === 'cap' || L.hat === 'chef';
  const clump = (theta: number, phi: number, dir: P3, len: number, w: number, lift: number): Dist => {
    // theta from the crown, phi around it (0 = front)
    const n: P3 = [Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi)];
    const a = p(n[0] * 0.0765, 0.168 + n[1] * 0.092, -0.014 + n[2] * 0.097);
    // Lie along the scalp instead of sticking out of it
    const into = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2];
    const d = [0, 1, 2].map((i) => dir[i]! - n[i]! * into) as [number, number, number];
    const dl = Math.hypot(...d) || 1;
    const t: P3 = [a[0] + r((d[0] / dl) * len + n[0] * lift), a[1] + r((d[1] / dl) * len + n[1] * lift), a[2] + r((d[2] / dl) * len + n[2] * lift)];
    return bar(a, t, r(w), r(w * 0.34));
  };
  const hairShade = (x: number, y: number, z: number): Paint => {
    const v = 0.5 + 0.5 * Math.sin(x * 260 + z * 170 + Math.sin(y * 120) * 1.5);
    return mixed(hairP, paint('#6a5040', 0.42), 0.1 + v * 0.16);
  };
  if (!covered) {
    const cap = carve(scalp(0.0165), hairline, r(0.012));
    const parts: Dist[] = [cap, mirror(bar(p(0.0755, 0.17, 0.018), p(0.0755, 0.112, 0.022), r(0.0105), r(0.005)))];
    const long = L.key === 'bruiser';
    let q = 5;
    const rnd = (): number => ((q = (q * 16807) % 2147483647) / 2147483647);
    for (let ring = 0; ring < 5; ring++) {
      const th = 0.18 + ring * 0.33;
      const count = 4 + ring * 3;
      for (let i = 0; i < count; i++) {
        const ph = (i / count) * Math.PI * 2 + ring * 0.5 + (rnd() - 0.5) * 0.3;
        const front = Math.cos(ph);
        if (front > 0.35 && th > 1.05) continue;
        // Swept back and to one side, dropping at the sides and neck
        const dir: P3 = [Math.sin(ph) * 0.45 + 0.25 + (rnd() - 0.5) * 0.4, front > 0.2 ? 0.35 - ring * 0.12 : -0.25 - ring * 0.17, front > 0.2 ? 0.62 + rnd() * 0.3 : front * 0.7 - 0.1];
        parts.push(clump(th, ph, dir, (front > 0.2 ? 0.055 : 0.045) + rnd() * 0.014 + (long ? 0.02 : 0), 0.021 + rnd() * 0.005, front > 0.2 ? 0.022 : 0.01));
      }
    }
    if (L.hat === 'bandana') parts.push(bar(p(0, 0.14, -0.1), p(0.01, 0.03, -0.115), r(0.026), r(0.01)));
    clay.add(blend(r(0.011), ...parts), p(-0.13, 0.02, -0.145), p(0.135, 0.33, 0.155), 0.0128, hairShade, () => headSkin);
  } else if (L.hat !== 'beanie') {
    const cap = keep(carve(scalp(0.007), hairline, r(0.01)), plane(p(0, 0.19, 0), [0, 1, 0]), 0.004);
    clay.add(blend(r(0.006), cap, mirror(bar(p(0.0755, 0.17, 0.016), p(0.0755, 0.105, 0.02), r(0.01), r(0.005)))), p(-0.1, 0.03, -0.13), p(0.1, 0.22, 0.09), 0.0085, hairShade, () => headSkin);
  }
  const hat = paint(L.hatColor ?? '#fff', 0.85);
  if (L.hat === 'beanie') {
    const knit: Dist = wrinkle(carve(scalp(0.0165), plane(p(0, 0.176, 0.06), [0, 1, -0.22]), 0.006), (x, _y, z) => Math.sin(Math.atan2(x, z) * 34) * 0.0011);
    const roll: Dist = (x, y, z) => Math.max(scalp(0.026)(x, y, z), Math.abs(y - p(0, 0.176, 0)[1] - (z - O[2]) * 0.2) - r(0.0165)) - 0.003;
    clay.add(blend(r(0.004), knit, roll), p(-0.12, 0.13, -0.14), p(0.12, 0.3, 0.13), 0.009, (_x, y, z) => (Math.abs(y - p(0, 0.176, 0)[1] - (z - O[2]) * 0.2) < r(0.02) ? mixed(hat, paint('#000', 0.9), 0.3) : hat), () => headSkin);
  }
  if (L.hat === 'cap') {
    const crown = carve(blend(r(0.02), scalp(0.014), egg(p(0, 0.215, 0.012), r3(0.078, 0.062, 0.088))), plane(p(0, 0.183, 0), [0, 1, 0]), 0.005);
    const brim = (x: number, y: number, z: number): number => {
      const [u, v, w] = local(x, y, z);
      return Math.max(Math.hypot(u / 0.078, (w - 0.07) / 0.092) - 1 > 0 ? (Math.hypot(u / 0.078, (w - 0.07) / 0.092) - 1) * 0.08 : -0.01, Math.abs(v - 0.192 + u * u * 4.5 + (w - 0.08) * 0.12) - 0.0036, 0.05 - w) * s - 0.002;
    };
    clay.add(blend(r(0.004), crown, brim), p(-0.115, 0.13, -0.135), p(0.115, 0.31, 0.18), 0.0085, (x, y, z) => {
      const [u, v, w] = local(x, y, z);
      return w > 0.07 && v > 0.205 && Math.hypot(u, v - 0.232) < 0.021 ? paint('#f2e8d4', 0.8) : w > 0.075 && v < 0.2 ? mixed(hat, paint('#000', 0.8), 0.18) : hat;
    }, () => headSkin);
  }
  if (L.hat === 'bandana') {
    const band: Dist = (x, y, z) => Math.max(scalp(0.0155)(x, y, z), Math.abs(y - p(0, 0.196, 0)[1] - (z - O[2]) * 0.12) - r(0.017)) - 0.002;
    const tails = blend(r(0.006), ball(p(0.004, 0.182, -0.122), r(0.013)), bar(p(0, 0.18, -0.125), p(0.03, 0.11, -0.15), r(0.009), r(0.013)), bar(p(0, 0.18, -0.125), p(-0.018, 0.095, -0.142), r(0.009), r(0.012)));
    clay.add(blend(r(0.004), band, tails), p(-0.115, 0.07, -0.18), p(0.115, 0.24, 0.12), 0.0085, () => hat, () => headSkin);
  }
  if (L.hat === 'chef') {
    const wall: Dist = (x, y, z) => {
      const [u, v, w] = local(x, y, z);
      const a = Math.atan2(u, w + 0.014);
      const puff = ramp(v, 0.245, 0.31);
      const rr = Math.hypot(u, (w + 0.014) * 0.88) - 0.084 - puff * (0.03 + 0.011 * Math.sin(a * 9)) + ramp(v, 0.335, 0.375) * 0.045;
      return Math.max(rr, v - 0.37, 0.195 - v) * s * 0.8 - 0.002;
    };
    clay.add(wall, p(-0.15, 0.18, -0.16), p(0.15, 0.39, 0.14), 0.0115, (x, y, z) => (local(x, y, z)[1] < 0.225 ? paint(L.trim, 0.8) : hat), () => headSkin);
  }
  if (L.face.moustache) {
    const m = mirror(blend(r(0.006), bar(p(0, 0.0825, 0.099), p(0.026, 0.078, 0.092), r(0.0085), r(0.0085)), bar(p(0.026, 0.078, 0.092), p(0.052, 0.09, 0.072), r(0.0078), r(0.0022))));
    clay.add(m, p(-0.065, 0.06, 0.055), p(0.065, 0.105, 0.115), 0.0058, hairShade, () => headSkin);
  }
  if (L.face.shades) {
    const lens = mirror(egg(p(0.032, 0.134, 0.094), r3(0.0235, 0.0165, 0.0075)));
    const frameD = blend(r(0.004), lens, bar(p(-0.012, 0.14, 0.1), p(0.012, 0.14, 0.1), r(0.0026)), mirror(bar(p(0.054, 0.141, 0.088), p(0.079, 0.139, 0), r(0.0026))));
    clay.add(frameD, p(-0.09, 0.11, -0.012), p(0.09, 0.156, 0.108), 0.0056, () => paint('#0a0a0e', 0.08, 0.2), () => headSkin);
  }
}
export { smin };
