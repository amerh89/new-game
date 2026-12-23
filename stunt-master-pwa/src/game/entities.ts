import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { JOINTS } from './poses';
import type { Joint, Pose } from './poses';
import { faceTexture, texture } from './textures';
import type { FaceSpec } from './textures';
import type { EnemyKind, PropKind, WeaponKind } from './types';

// ---------------------------------------------------------------- shared material patch
/** Grid used for PS1 vertex snapping. Zero switches it off (Crisp HD). */
export const snapUniform = { value: new THREE.Vector2(284, 160) };

/** Adds the PS1 vertex-snap jitter to a built-in material. */
export function ps1<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = snapUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uSnap;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        if (uSnap.x > 0.0 && gl_Position.w > 0.4) {
          vec2 ndc = gl_Position.xy / gl_Position.w;
          gl_Position.xy = (floor(ndc * uSnap + 0.5) / uSnap) * gl_Position.w;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'ps1';
  return m;
}

// ---------------------------------------------------------------- vertex-coloured parts
type Vec = readonly [number, number, number];
const col = new THREE.Color();
function tint(geo: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  col.set(color);
  for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const at = (g: THREE.BufferGeometry, p: Vec, rot: Vec = [0, 0, 0]): THREE.BufferGeometry => {
  if (rot[0] || rot[1] || rot[2]) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
  g.translate(...p);
  return g;
};
export const box = (c: string, w: number, h: number, d: number, p: Vec = [0, 0, 0], rot?: Vec): THREE.BufferGeometry =>
  at(tint(new THREE.BoxGeometry(w, h, d), c), p, rot);
/** Tapered prism hanging down from its origin, the basic PS1 limb. */
const limb = (c: string, top: number, bottom: number, len: number, y = 0, sides = 6, depth = 1): THREE.BufferGeometry => {
  const g = tint(new THREE.CylinderGeometry(top, bottom, len, sides, 1), c);
  g.scale(1, 1, depth);
  g.translate(0, y - len / 2, 0);
  return g;
};
const cyl = (c: string, rt: number, rb: number, h: number, p: Vec = [0, 0, 0], rot?: Vec, sides = 8): THREE.BufferGeometry =>
  at(tint(new THREE.CylinderGeometry(rt, rb, h, sides, 1), c), p, rot);
const ball = (c: string, r: number, p: Vec = [0, 0, 0], s: Vec = [1, 1, 1], cut?: number): THREE.BufferGeometry => {
  const g = tint(cut ? new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, cut) : new THREE.SphereGeometry(r, 8, 6), c);
  g.scale(...s);
  g.translate(...p);
  return g;
};
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

/** One flat-shaded, vertex-coloured material shared by props and weapons. */
export const partMaterial = ps1(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));

// ---------------------------------------------------------------- characters
export interface Look {
  key: string;
  scale: number;
  bulk: number;
  skin: string;
  hair: string;
  top: string;
  topDark: string;
  trim: string;
  shirt: string;
  pants: string;
  pantsDark: string;
  shoes: string;
  sleeve: 'long' | 'short' | 'none';
  hat?: 'cap' | 'chef' | 'beanie' | 'bandana';
  hatColor?: string;
  apron?: string;
  openJacket?: boolean;
  face: FaceSpec;
}

const HERO: Look = {
  key: 'jack', scale: 1, bulk: 1, skin: '#efb27c', hair: '#241a22', top: '#2458cc', topDark: '#1a3f9c', trim: '#fff3d6', shirt: '#ffd23a',
  pants: '#d9b679', pantsDark: '#b08c54', shoes: '#fffaf0', sleeve: 'long', openJacket: true, face: { skin: '#efb27c' },
};
const LOOKS: Record<EnemyKind, Look[]> = {
  thug: [
    {
      key: 'thugA', scale: 1, bulk: 1.06, skin: '#e0a271', hair: '#3b2417', top: '#7a3f9e', topDark: '#5c2d7c', trim: '#c9a0e0', shirt: '#7a3f9e', pants: '#4c5672', pantsDark: '#38405a',
      shoes: '#2d2630', sleeve: 'long', hat: 'beanie', hatColor: '#31b0a0', face: { skin: '#e0a271', angry: true, stubble: true },
    },
    {
      key: 'thugB', scale: 1, bulk: 1.04, skin: '#c98a5c', hair: '#1d1620', top: '#2f9b7f', topDark: '#1f7560', trim: '#f0e0b0', shirt: '#2f9b7f', pants: '#6a5a4a', pantsDark: '#4e4236',
      shoes: '#e8dfd0', sleeve: 'none', hat: 'bandana', hatColor: '#e23b3b', face: { skin: '#c98a5c', shades: true },
    },
  ],
  thug2: [
    {
      key: 'bruiser', scale: 1.08, bulk: 1.24, skin: '#d99a6a', hair: '#7a4320', top: '#8a5a30', topDark: '#68411f', trim: '#e0b070', shirt: '#eae0cc', pants: '#3f4a63', pantsDark: '#2e374d',
      shoes: '#3a2a22', sleeve: 'none', openJacket: true, face: { skin: '#d99a6a', angry: true, stubble: true, scar: true },
    },
  ],
  redcap: [
    {
      key: 'redcap', scale: 1.02, bulk: 1.08, skin: '#e6aa78', hair: '#2a1a1a', top: '#f2ead8', topDark: '#d2c6ae', trim: '#d8303a', shirt: '#f2ead8', pants: '#3c4668', pantsDark: '#2b3350',
      shoes: '#2a2630', sleeve: 'short', hat: 'cap', hatColor: '#e02830', apron: '#fffaf0', face: { skin: '#e6aa78', angry: true },
    },
  ],
  chef: [
    {
      key: 'chef', scale: 1.32, bulk: 1.42, skin: '#eaa877', hair: '#241818', top: '#fff8ea', topDark: '#dccfb8', trim: '#d8303a', shirt: '#fff8ea', pants: '#2e3452', pantsDark: '#20253e',
      shoes: '#2a2228', sleeve: 'short', hat: 'chef', hatColor: '#fffdf6', apron: '#d8303a', face: { skin: '#eaa877', angry: true, moustache: true },
    },
  ],
};

const UPPER_LEG = 0.42;
const LOWER_LEG = 0.4;
const FOOT = 0.09;
const DEG = Math.PI / 180;

const PROBES: [Joint, [number, number, number]][] = [
  ['aL2', [0, 0, 0]], ['aR2', [0, 0, 0]], ['aL2', [0, -0.27, 0]], ['aR2', [0, -0.27, 0]],
  ['lL2', [0, 0, 0]], ['lR2', [0, 0, 0]], ['lL2', [0, -0.44, 0.14]], ['lR2', [0, -0.44, 0.14]], ['lL2', [0, -0.42, -0.04]], ['lR2', [0, -0.42, -0.04]],
  ['head', [0, 0.16, 0.12]], ['head', [0, 0.18, -0.12]],
];

/** What the modern look supplies in place of the PS1 parts. */
export interface ModernBody {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  inverses(joints: Record<Joint, THREE.Object3D>): THREE.Matrix4[];
  weapon(kind: WeaponKind): THREE.Mesh;
  shoulder: readonly number[];
  /** Called when the character leaves, to stop tracking its light. */
  release(): void;
}

/** An articulated character: hips -> torso -> head / arms, hips -> legs. */
export class Rig {
  readonly root = new THREE.Group();
  private readonly pivot = new THREE.Group();
  readonly joints: Record<Joint, THREE.Group>;
  readonly hand = new THREE.Group();
  private readonly mat: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
  private readonly faceMat: THREE.MeshLambertMaterial | null;
  private readonly cur: Record<Joint, [number, number, number]>;
  private hipY = 0.9;
  private hop = 0;
  private fwd = 0;
  weapon: THREE.Mesh | null = null;
  private skeleton: THREE.Skeleton | null = null;
  weaponKind: WeaponKind | null = null;

  constructor(
    readonly look: Look,
    private readonly modern?: ModernBody,
  ) {
    const j = {} as Record<Joint, THREE.Group>;
    this.cur = {} as Record<Joint, [number, number, number]>;
    for (const n of JOINTS) {
      j[n] = new THREE.Group();
      this.cur[n] = [0, 0, 0];
    }
    this.joints = j;
    if (modern) {
      this.mat = modern.material;
      this.faceMat = null;
      this.connect();
      // The skeleton stays the same; one smooth mesh follows it.
      const skin = new THREE.SkinnedMesh(modern.geometry, modern.material);
      this.skeleton = new THREE.Skeleton(JOINTS.map((n) => j[n]) as unknown as THREE.Bone[], modern.inverses(j));
      skin.bind(this.skeleton, new THREE.Matrix4());
      skin.castShadow = skin.receiveShadow = true;
      skin.frustumCulled = false;
      this.root.add(skin);
      return;
    }
    this.mat = ps1(partMaterial.clone());
    this.faceMat = ps1(new THREE.MeshLambertMaterial({ map: faceTexture(look.key, look.face) }));
    const L = look;
    const b = L.bulk;
    const add = (n: Joint, parts: THREE.BufferGeometry[]): void => {
      const m = new THREE.Mesh(merge(parts), this.mat);
      m.castShadow = true;
      m.receiveShadow = true;
      j[n].add(m);
    };

    // Hips and belt
    add('hips', [
      limb(L.pants, 0.165 * b, 0.15 * b, 0.2, 0.09, 8, 0.78),
      limb(L.openJacket ? '#6a3a1c' : L.pantsDark, 0.172 * b, 0.172 * b, 0.055, 0.11, 8, 0.8),
      box('#f0c04a', 0.07, 0.05, 0.03, [0, 0.083, 0.135 * b]),
    ]);

    // Torso
    const torso: THREE.BufferGeometry[] = [
      limb(L.top, 0.235 * b, 0.165 * b, 0.36, 0.45, 8, 0.66),
      limb(L.top, 0.13 * b, 0.235 * b, 0.08, 0.53, 8, 0.7),
      limb(L.skin, 0.07, 0.08, 0.1, 0.59, 6),
      limb(L.topDark, 0.178 * b, 0.172 * b, 0.05, 0.12, 8, 0.7),
    ];
    if (L.openJacket) {
      torso.push(
        box(L.shirt, 0.13 * b, 0.36, 0.05, [0, 0.29, 0.128 * b], [-0.12, 0, 0]),
        box(L.trim, 0.024, 0.37, 0.055, [0.078 * b, 0.29, 0.132 * b], [-0.12, 0, 0]),
        box(L.trim, 0.024, 0.37, 0.055, [-0.078 * b, 0.29, 0.132 * b], [-0.12, 0, 0]),
        box(L.trim, 0.2 * b, 0.05, 0.16, [0, 0.505, -0.03]),
      );
    } else {
      torso.push(box(L.trim, 0.3 * b, 0.045, 0.02, [0, 0.33, 0.152 * b]));
    }
    if (L.key === 'jack') torso.push(box(L.trim, 0.3, 0.05, 0.02, [0, 0.36, -0.15]), box(L.shirt, 0.14, 0.14, 0.02, [0, 0.26, -0.135]));
    if (L.apron) {
      torso.push(
        box(L.apron, 0.27 * b, 0.32, 0.03, [0, 0.2, 0.15 * b], [-0.1, 0, 0]),
        box(L.trim, 0.27 * b, 0.03, 0.034, [0, 0.35, 0.166 * b], [-0.1, 0, 0]),
        box(L.trim, 0.36 * b, 0.05, 0.27 * b, [0, 0.06, 0]),
      );
    }
    add('torso', torso);
    if (L.apron) add('hips', [box(L.apron, 0.31 * b, 0.34, 0.03, [0, -0.1, 0.145 * b], [-0.08, 0, 0])]);

    // Head: rounded skull, painted face patch, hair or hat
    const head: THREE.BufferGeometry[] = [
      ball(L.skin, 0.155, [0, 0.15, 0], [0.94, 1.12, 1]),
      box(L.skin, 0.04, 0.05, 0.04, [0, 0.125, 0.165]),
      box(L.skin, 0.03, 0.07, 0.05, [0.146, 0.14, 0]),
      box(L.skin, 0.03, 0.07, 0.05, [-0.146, 0.14, 0]),
    ];
    if (L.hat !== 'beanie') {
      head.push(ball(L.hair, 0.17, [0, 0.17, -0.02], [0.98, 1.08, 1.02], 1.35), box(L.hair, 0.27, 0.16, 0.09, [0, 0.13, -0.115]));
    }
    if (!L.hat) {
      head.push(
        box(L.hair, 0.11, 0.06, 0.08, [0.06, 0.29, 0.115], [0.35, 0, -0.25]),
        box(L.hair, 0.12, 0.07, 0.08, [-0.055, 0.295, 0.11], [0.35, 0, 0.2]),
        box(L.hair, 0.2, 0.06, 0.18, [0, 0.335, -0.01]),
      );
    }
    const hc = L.hatColor ?? '#fff';
    if (L.hat === 'cap')
      head.push(ball(hc, 0.182, [0, 0.19, 0], [0.98, 1, 1.04], 1.5), box(hc, 0.23, 0.025, 0.17, [0, 0.215, 0.215], [0.12, 0, 0]), box('#fff3d6', 0.09, 0.07, 0.02, [0, 0.29, 0.155], [-0.45, 0, 0]));
    if (L.hat === 'beanie') head.push(ball(hc, 0.18, [0, 0.17, -0.01], [1, 1.12, 1.04], 1.5), cyl('#1f7f74', 0.182, 0.182, 0.06, [0, 0.19, -0.01]));
    if (L.hat === 'bandana') head.push(cyl(hc, 0.172, 0.172, 0.065, [0, 0.235, 0]), box(hc, 0.06, 0.17, 0.03, [0.05, 0.16, -0.19], [0.4, 0, 0.3]));
    if (L.hat === 'chef') head.push(cyl(hc, 0.165, 0.158, 0.17, [0, 0.33, 0]), ball(hc, 0.2, [0, 0.45, 0], [1.08, 0.62, 1.08]), cyl(L.trim, 0.168, 0.168, 0.04, [0, 0.255, 0]));
    add('head', head);
    const patch = new THREE.SphereGeometry(0.159, 6, 5, Math.PI / 2 - 0.98, 1.96, 0.85, 1.42);
    patch.scale(0.94, 1.12, 1);
    const face = new THREE.Mesh(patch, this.faceMat);
    face.position.set(0, 0.15, 0);
    j.head.add(face);

    // Arms
    const upperC = L.sleeve === 'none' ? L.skin : L.top;
    const lowerC = L.sleeve === 'long' ? L.top : L.skin;
    for (const s of ['aL', 'aR'] as const) {
      const n2 = `${s}2` as Joint;
      add(s, [
        ball(L.sleeve === 'none' ? L.topDark : L.top, 0.088 * b, [0, 0, 0]),
        limb(upperC, 0.076 * b, 0.06 * b, 0.27, 0.0),
      ]);
      const fore = [
        limb(lowerC, 0.063 * b, 0.05 * b, 0.21, 0.015),
        box(L.skin, 0.095 * b, 0.11, 0.1 * b, [0, -0.245, 0.005]),
        box(L.skin, 0.035, 0.07, 0.045, [0, -0.225, 0.06 * b]),
      ];
      if (L.sleeve === 'long') fore.push(limb(L.trim, 0.056 * b, 0.056 * b, 0.03, -0.175));
      add(n2, fore);
    }

    // Legs
    for (const s of ['lL', 'lR'] as const) {
      const n2 = `${s}2` as Joint;
      add(s, [limb(L.pants, 0.105 * b, 0.078 * b, UPPER_LEG + 0.02, 0.02)]);
      add(n2, [
        ball(L.pants, 0.08 * b, [0, 0, 0]),
        limb(L.pantsDark, 0.08 * b, 0.062 * b, LOWER_LEG - 0.03, 0.02),
        limb(L.shoes, 0.058, 0.062, 0.05, -LOWER_LEG + 0.06),
        box(L.shoes, 0.115 * b, 0.075, 0.25, [0, -LOWER_LEG - 0.03, 0.05]),
        box(L.key === 'jack' ? '#d8303a' : '#191420', 0.12 * b, 0.025, 0.26, [0, -LOWER_LEG - 0.075, 0.05]),
      ]);
    }

    this.connect();
  }

  /** Put the joints together into a skeleton. */
  private connect(): void {
    const j = this.joints;
    const b = this.look.bulk;
    this.root.add(this.pivot);
    this.pivot.add(j.hips);
    j.hips.add(j.torso, j.lL, j.lR);
    j.torso.position.y = 0.1;
    j.torso.add(j.head, j.aL, j.aR);
    j.head.position.y = 0.57;
    const [sx, sy] = this.modern ? (this.modern.shoulder as [number, number]) : [0.25, 0.46];
    j.aL.position.set(sx * b, sy, 0);
    j.aR.position.set(-sx * b, sy, 0);
    j.aL.add(j.aL2);
    j.aR.add(j.aR2);
    j.aL2.position.y = j.aR2.position.y = -0.26;
    j.lL.position.set(0.09 * b, -0.03, 0);
    j.lR.position.set(-0.09 * b, -0.03, 0);
    j.lL.add(j.lL2);
    j.lR.add(j.lR2);
    j.lL2.position.y = j.lR2.position.y = -UPPER_LEG;
    j.aR2.add(this.hand);
    this.hand.position.set(0, -0.26, 0.02);
    this.hand.rotation.x = -0.6;
    this.root.scale.setScalar(this.look.scale);
  }

  /** Move the joints toward a pose. `rate` is how snappy the blend is. */
  apply(p: Pose, dt: number, rate = 26): void {
    const k = 1 - Math.exp(-dt * rate);
    for (const n of JOINTS) {
      const t = p[n] ?? [0];
      const c = this.cur[n];
      c[0] += (t[0] - c[0]) * k;
      c[1] += ((t[1] ?? 0) - c[1]) * k;
      c[2] += ((t[2] ?? 0) - c[2]) * k;
      this.joints[n].rotation.set(c[0] * DEG, c[1] * DEG, c[2] * DEG);
    }
    // Plant the lower foot on the ground unless the pose says otherwise.
    const drop = (a: Joint, b: Joint): number => {
      const hip = this.cur.hips;
      const u = (this.cur[a][0] + hip[0]) * DEG;
      const z = Math.cos((this.cur[a][2] + hip[2]) * DEG);
      const l = u + this.cur[b][0] * DEG;
      return (Math.cos(u) * UPPER_LEG + Math.cos(l) * LOWER_LEG) * z + FOOT + Math.max(0, Math.sin(l)) * 0.06;
    };
    const planted = Math.max(drop('lL', 'lL2'), drop('lR', 'lR2')) + 0.03;
    this.hipY += ((p.y ?? planted) - this.hipY) * Math.min(1, k * 1.3);
    this.hop += ((p.hop ?? 0) - this.hop) * Math.min(1, k * 1.4);
    this.fwd += ((p.fwd ?? 0) - this.fwd) * k;
    this.pivot.position.set(0, this.hipY + this.hop, this.fwd);
    this.pivot.rotation.set((p.spin ?? 0) * DEG, (p.yaw ?? 0) * DEG, 0);
  }

  /** White-hot when struck, pulsing orange while telegraphing. */
  glow(r: number, gr: number, b: number): void {
    this.mat.emissive.setRGB(r, gr, b);
    this.faceMat?.emissive.setRGB(r, gr, b);
  }

  hold(kind: WeaponKind | null): void {
    if (kind === this.weaponKind) return;
    if (this.weapon) this.hand.remove(this.weapon);
    this.weapon = null;
    this.weaponKind = kind;
    if (kind) {
      this.weapon = this.modern ? this.modern.weapon(kind) : weaponMesh(kind);
      this.hand.add(this.weapon);
    }
  }

  handPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.hand.getWorldPosition(out);
  }

  private readonly probes = PROBES.map(() => new THREE.Vector3());
  /** World positions of hands, elbows, knees, feet and head, for keeping them out of walls. */
  extremities(): readonly THREE.Vector3[] {
    this.root.updateMatrixWorld(true);
    PROBES.forEach(([joint, at], i) => this.joints[joint].localToWorld(this.probes[i]!.set(...at)));
    return this.probes;
  }

  dispose(): void {
    if (this.modern) {
      this.modern.release();
      this.skeleton?.dispose();
      this.mat.dispose();
      return;
    }
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === this.mat) o.geometry.dispose();
    });
    this.mat.dispose();
    this.faceMat?.dispose();
  }
}

type Dresser = (look: Look) => ModernBody;
export const heroRig = (modern?: Dresser): Rig => new Rig(HERO, modern?.(HERO));
export const enemyRig = (kind: EnemyKind, variant: number, modern?: Dresser): Rig => {
  const looks = LOOKS[kind];
  const look = looks[variant % looks.length]!;
  return new Rig(look, modern?.(look));
};
export const ALL_LOOKS: readonly Look[] = [HERO, ...Object.values(LOOKS).flat()];

// ---------------------------------------------------------------- weapons
const weaponGeo = new Map<WeaponKind, THREE.BufferGeometry>();
/** Weapons are modelled hanging down -Y from the grip. */
function buildWeapon(kind: WeaponKind): THREE.BufferGeometry {
  switch (kind) {
    case 'pan':
      return merge([
        cyl('#5a3420', 0.024, 0.028, 0.26, [0, -0.08, 0]),
        cyl('#3c4252', 0.21, 0.17, 0.06, [0, -0.4, 0], [Math.PI / 2, 0, 0], 10),
        cyl('#70798c', 0.17, 0.17, 0.02, [0, -0.4, 0.034], [Math.PI / 2, 0, 0], 10),
      ]);
    case 'pot':
      return merge([
        cyl('#b9c2cc', 0.2, 0.17, 0.26, [0, -0.3, 0], undefined, 10),
        cyl('#7d8794', 0.21, 0.21, 0.03, [0, -0.17, 0], undefined, 10),
        cyl('#2c3340', 0.17, 0.17, 0.02, [0, -0.152, 0], undefined, 10),
        box('#d8303a', 0.09, 0.03, 0.04, [0.24, -0.22, 0]),
        box('#d8303a', 0.09, 0.03, 0.04, [-0.24, -0.22, 0]),
        box('#e8edf2', 0.03, 0.18, 0.02, [0.1, -0.3, 0.165]),
      ]);
    case 'broom':
      return merge([
        cyl('#c98d48', 0.02, 0.02, 1.25, [0, -0.35, 0], undefined, 6),
        cyl('#d8303a', 0.05, 0.07, 0.1, [0, -1.0, 0], undefined, 6),
        cyl('#f0cf6a', 0.07, 0.17, 0.32, [0, -1.2, 0], undefined, 6),
        cyl('#b98f34', 0.1, 0.1, 0.03, [0, -1.1, 0], undefined, 6),
      ]);
    case 'chair':
      return merge([
        box('#a8332a', 0.44, 0.05, 0.44, [0, -0.45, 0]),
        box('#d9a24a', 0.36, 0.03, 0.36, [0, -0.41, 0]),
        ...([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([x, z]) => box('#7c241e', 0.05, 0.42, 0.05, [x * 0.19, -0.68, z * 0.19])),
        box('#7c241e', 0.05, 0.5, 0.05, [0.19, -0.18, -0.19]),
        box('#7c241e', 0.05, 0.5, 0.05, [-0.19, -0.18, -0.19]),
        box('#a8332a', 0.42, 0.1, 0.04, [0, -0.02, -0.19]),
        box('#a8332a', 0.42, 0.06, 0.04, [0, -0.2, -0.19]),
      ]);
  }
}
export function weaponMesh(kind: WeaponKind): THREE.Mesh {
  let g = weaponGeo.get(kind);
  if (!g) weaponGeo.set(kind, (g = buildWeapon(kind)));
  const m = new THREE.Mesh(g, partMaterial);
  m.castShadow = true;
  return m;
}
/** Offset and tilt that make a weapon rest naturally on the floor. */
export const WEAPON_REST: Record<WeaponKind, { y: number; rx: number; rz: number }> = {
  pan: { y: 0.06, rx: -Math.PI / 2, rz: 0 },
  pot: { y: 0.43, rx: 0, rz: 0 },
  broom: { y: 0.08, rx: -Math.PI / 2 + 0.06, rz: 0 },
  chair: { y: 0.9, rx: 0, rz: 0 },
};

// ---------------------------------------------------------------- breakables
const propMat = new Map<string, THREE.MeshLambertMaterial>();
const mapped = (id: 'crate' | 'barricade' | 'panel'): THREE.MeshLambertMaterial => {
  let m = propMat.get(id);
  if (!m) propMat.set(id, (m = ps1(new THREE.MeshLambertMaterial({ map: texture(id) }))));
  return m;
};
let crateGeo: THREE.BufferGeometry | null = null;
let tableGeo: THREE.BufferGeometry | null = null;

export function propMesh(kind: PropKind): THREE.Object3D {
  const shadow = (m: THREE.Mesh): THREE.Mesh => {
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  switch (kind) {
    case 'crate': {
      crateGeo ??= new THREE.BoxGeometry(1.05, 1.05, 1.05).translate(0, 0.525, 0);
      return shadow(new THREE.Mesh(crateGeo, mapped('crate')));
    }
    case 'panel':
      return shadow(new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.12, 1.86).translate(0, 0.55, 0), mapped('panel')));
    case 'barricade': {
      const g = new THREE.Group();
      const plank = (y: number): THREE.Mesh => {
        const m = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 0.07), mapped('barricade')));
        m.position.set(0, y, 0);
        return m;
      };
      const legs = shadow(
        new THREE.Mesh(
          merge([
            ...[-0.7, 0.7].flatMap((x) => [box('#b9500c', 0.08, 1.08, 0.06, [x, 0.5, 0.12], [-0.22, 0, 0]), box('#b9500c', 0.08, 1.08, 0.06, [x, 0.5, -0.12], [0.22, 0, 0])]),
            cyl('#ffcf3a', 0.08, 0.09, 0.14, [-0.62, 1.12, 0], undefined, 6),
            cyl('#ffcf3a', 0.08, 0.09, 0.14, [0.62, 1.12, 0], undefined, 6),
          ]),
          partMaterial,
        ),
      );
      g.add(plank(0.86), plank(0.42), legs);
      return g;
    }
    case 'table': {
      tableGeo ??= merge([
        box('#c8322e', 1.9, 0.06, 1.25, [0, 0.79, 0]),
        box('#fff0d2', 1.7, 0.03, 1.05, [0, 0.825, 0]),
        box('#a3221f', 1.92, 0.16, 1.27, [0, 0.69, 0]),
        ...([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([x, z]) => box('#6e1f1a', 0.1, 0.68, 0.1, [x * 0.8, 0.34, z * 0.5])),
        cyl('#f3f6f4', 0.17, 0.1, 0.07, [-0.45, 0.875, 0.1]),
        cyl('#e8a04a', 0.14, 0.14, 0.02, [-0.45, 0.905, 0.1]),
        cyl('#3a8f7c', 0.1, 0.08, 0.17, [0.1, 0.92, -0.15]),
        box('#3a8f7c', 0.08, 0.04, 0.03, [0.21, 0.94, -0.15]),
        cyl('#f3f6f4', 0.17, 0.1, 0.07, [0.55, 0.875, 0.15]),
        cyl('#7fae4a', 0.14, 0.14, 0.02, [0.55, 0.905, 0.15]),
        box('#e0a748', 0.02, 0.02, 0.3, [-0.18, 0.85, 0.22], [0, 0.3, 0]),
        box('#e0a748', 0.02, 0.02, 0.3, [-0.13, 0.85, 0.22], [0, 0.2, 0]),
      ]);
      return shadow(new THREE.Mesh(tableGeo, partMaterial));
    }
  }
}

// ---------------------------------------------------------------- pickups
function dragonGeo(gold: boolean): THREE.BufferGeometry {
  const main = gold ? '#ffc62e' : '#e0262c';
  const dark = gold ? '#d8901c' : '#a81420';
  const horn = gold ? '#fff2b0' : '#ffd05a';
  return merge([
    ball(main, 0.2, [0, 0.05, -0.04], [1, 0.92, 1]),
    box(main, 0.25, 0.13, 0.26, [0, 0.03, 0.2]),
    box(dark, 0.22, 0.05, 0.22, [0, -0.09, 0.18], [0.24, 0, 0]),
    box('#fff6e0', 0.2, 0.035, 0.2, [0, -0.045, 0.2]),
    box(dark, 0.05, 0.06, 0.05, [0.075, 0.105, 0.3]),
    box(dark, 0.05, 0.06, 0.05, [-0.075, 0.105, 0.3]),
    ball('#fffbe8', 0.06, [0.11, 0.17, 0.1]),
    ball('#fffbe8', 0.06, [-0.11, 0.17, 0.1]),
    box('#1a1018', 0.04, 0.05, 0.03, [0.12, 0.175, 0.155]),
    box('#1a1018', 0.04, 0.05, 0.03, [-0.12, 0.175, 0.155]),
    cyl(horn, 0.012, 0.045, 0.27, [0.11, 0.31, -0.09], [-0.65, 0, -0.3], 5),
    cyl(horn, 0.012, 0.045, 0.27, [-0.11, 0.31, -0.09], [-0.65, 0, 0.3], 5),
    ...[-0.2, 0, 0.2].map((a) => cyl(horn, 0.005, 0.07, 0.2, [Math.sin(a * 3) * 0.17, 0.12 - Math.abs(a) * 0.4, -0.24], [-1.9, 0, -a * 3], 4)),
    box(horn, 0.02, 0.02, 0.26, [0.2, 0.02, 0.25], [0, 0.7, 0.2]),
    box(horn, 0.02, 0.02, 0.26, [-0.2, 0.02, 0.25], [0, -0.7, -0.2]),
    box(horn, 0.08, 0.14, 0.05, [0, -0.17, 0.12], [0.5, 0, 0]),
  ]);
}
const pickupGeo = new Map<string, THREE.BufferGeometry>();
export const pickupMaterial = ps1(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x553018 }));
export function pickupMesh(kind: 'dragon' | 'gold' | 'takeout'): THREE.Mesh {
  let g = pickupGeo.get(kind);
  if (!g) {
    g =
      kind === 'takeout'
        ? merge([
            tint(new THREE.CylinderGeometry(0.27, 0.2, 0.32, 4, 1).rotateY(Math.PI / 4), '#fffaf0'),
            box('#e6dcc8', 0.3, 0.03, 0.18, [0, 0.17, 0.09], [0.5, 0, 0]),
            box('#e6dcc8', 0.3, 0.03, 0.18, [0, 0.17, -0.09], [-0.5, 0, 0]),
            box('#d8262c', 0.13, 0.13, 0.02, [0, 0, 0.172], [-0.15, 0, 0]),
            box('#d8262c', 0.13, 0.13, 0.02, [0, 0, -0.172], [0.15, 0, 0]),
            box('#b0b8c0', 0.02, 0.17, 0.02, [0.19, 0.22, 0]),
            box('#b0b8c0', 0.02, 0.17, 0.02, [-0.19, 0.22, 0]),
            box('#b0b8c0', 0.4, 0.02, 0.02, [0, 0.31, 0]),
          ])
        : dragonGeo(kind === 'gold');
    pickupGeo.set(kind, g);
  }
  const m = new THREE.Mesh(g, pickupMaterial);
  m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------- dizzy stars
export function starRing(): THREE.Group {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.05 : 0.12;
    const a = (i / 10) * Math.PI * 2;
    if (i) s.lineTo(Math.sin(a) * r, Math.cos(a) * r);
    else s.moveTo(0, r);
  }
  const g = new THREE.ShapeGeometry(s);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe14a, side: THREE.DoubleSide, fog: false });
  const ring = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(g, mat);
    const a = (i / 4) * Math.PI * 2;
    m.position.set(Math.sin(a) * 0.34, Math.sin(a * 2) * 0.05, Math.cos(a) * 0.34);
    m.rotation.y = a;
    ring.add(m);
  }
  return ring;
}
