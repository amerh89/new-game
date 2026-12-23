import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ALL_LOOKS,
  box,
  enemyRig,
  heroRig,
  merge,
  partMaterial,
  pickupMesh,
  propMesh,
  ps1,
  Rig,
  snapUniform,
  starRing,
  WEAPON_REST,
  weaponMesh,
} from './entities';
import { groundBelow, limbPush } from './physics';
import type { Player } from './player';
import { poses, strikePhase, strikePose } from './poses';
import type { Pose } from './poses';
import { Governor } from './modern/governor';
import { SUN_DIR } from './modern/light';
import { Film } from './modern/post';
import { ModernStage } from './modern/stage';
import {
  arrowTexture,
  doorTexture,
  grateTexture,
  laundryTexture,
  posterTexture,
  signTexture,
  skylineTexture,
  texture,
  textureAspect,
  windowTexture,
} from './textures';
import type { Collider, DecorDef, FxKind, LevelData, SolidDef, TextureId, Tuple3, Vec3 } from './types';
import type { Enemy, World } from './world';

/** 'modern' is the full look; 'ps1' keeps the 1999 picture as an option. */
export type RenderMode = 'modern' | 'ps1';
export const PS1_WIDTH = 568;
export const PS1_HEIGHT = 320;
const MAX_DPR = 1.6;

export interface CameraView {
  pos: Vec3;
  look: Vec3;
  fov: number;
  hide: ReadonlySet<string>;
}

const HAZE = new THREE.Color('#e39a72');

// ---------------------------------------------------------------- particles
const POINT_VERT = `
  attribute float size; attribute vec4 tint; attribute float shape;
  varying vec4 vTint; varying float vShape;
  uniform float uScale;
  void main() {
    vTint = tint; vShape = shape;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max(1.0, size * uScale / max(0.1, -mv.z));
  }`;
const POINT_FRAG = `
  varying vec4 vTint; varying float vShape; uniform float uStyle;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    float a = 1.0;
    if (uStyle > 0.5) {
      vec3 c = vTint.rgb;
      if (vShape < 0.5) { a = 1.0 - smoothstep(0.55, 0.8, r + (vn(p * 3.0 + vTint.rg * 9.0) - 0.5) * 0.5); c *= 0.75; }
      else if (vShape < 1.5) { a = pow(max(0.0, 1.0 - r), 2.2) * 0.8; c *= 1.5; }
      else if (vShape < 2.5) {
        float ang = atan(p.y, p.x);
        float ray = pow(abs(sin(ang * 3.5 + vTint.g * 6.0)), 9.0) * 0.5 + pow(abs(sin(ang * 6.0 + 1.0)), 14.0) * 0.3;
        a = smoothstep(1.0, 0.0, r / (0.26 + ray)); c = mix(c * 2.2, vec3(4.0, 3.4, 2.4), smoothstep(0.22, 0.0, r));
      }
      else if (vShape < 3.5) { a = smoothstep(0.7, 0.9, r) * (1.0 - smoothstep(0.92, 1.0, r)) * 0.7; c *= 2.2; }
      else {
        float n = vn(p * 1.7 + vTint.a * 3.0) * 0.6 + vn(p * 4.1 + 5.0) * 0.4;
        a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9) * 0.55; c *= 0.55;
      }
      a *= vTint.a;
      if (a < 0.004) discard;
      gl_FragColor = vec4(c, a);
      return;
    }
    if (vShape < 0.5) a = 1.0;                                             // chip
    else if (vShape < 1.5) a = pow(max(0.0, 1.0 - r), 1.7);                // glow
    else if (vShape < 2.5) {                                               // comic burst
      float ang = atan(p.y, p.x);
      float edge = 0.52 + 0.42 * abs(fract(ang * 1.2732) * 2.0 - 1.0);
      a = step(r, edge);
      if (r < edge * 0.55) { gl_FragColor = vec4(1.0, 1.0, 0.92, vTint.a); return; }
    } else if (vShape < 3.5) a = smoothstep(0.62, 0.78, r) * (1.0 - smoothstep(0.86, 1.0, r)); // ring
    else a = step(r, 0.9) * (0.65 + 0.35 * step(p.y, 0.1));                // puff
    a *= vTint.a;
    if (a < 0.02) discard;
    gl_FragColor = vec4(vTint.rgb, a);
  }`;

interface Particle {
  life: number;
  max: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  grow: number;
  gravity: number;
  color: THREE.Color;
  shape: number;
  alpha: number;
}

class Points {
  readonly mesh: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly size: Float32Array;
  private readonly tint: Float32Array;
  private readonly shape: Float32Array;
  readonly list: Particle[] = [];

  constructor(
    readonly max: number,
    additive: boolean,
    scale: { value: number },
    style: { value: number },
  ) {
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.tint = new Float32Array(max * 4);
    this.shape = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.geo.setAttribute('tint', new THREE.BufferAttribute(this.tint, 4));
    this.geo.setAttribute('shape', new THREE.BufferAttribute(this.shape, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      uniforms: { uScale: scale, uStyle: style },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Points(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 11 : 10;
  }

  add(p: Particle): void {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push(p);
  }

  update(dt: number): void {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const q = this.list[i]!;
      q.life -= dt;
      if (q.life <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      q.v.y -= q.gravity * dt;
      q.p.addScaledVector(q.v, dt);
      q.size = Math.max(0, q.size + q.grow * dt);
    }
    for (const q of this.list) {
      const k = q.life / q.max;
      this.pos.set([q.p.x, q.p.y, q.p.z], n * 3);
      this.size[n] = q.size;
      this.tint.set([q.color.r, q.color.g, q.color.b, q.alpha * Math.min(1, k * 2)], n * 4);
      this.shape[n] = q.shape;
      n++;
    }
    this.geo.setDrawRange(0, n);
    for (const a of ['position', 'size', 'tint', 'shape']) this.geo.getAttribute(a).needsUpdate = true;
  }
}

// ---------------------------------------------------------------- static level geometry
type Face = 'z' | 'px' | 'nx';
class Batches {
  private map = new Map<string, { tag: string; mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean }>();

  add(key: string, tag: string, mat: () => THREE.Material, geo: THREE.BufferGeometry, cast = false): void {
    const k = `${key}|${tag}|${cast}`;
    let b = this.map.get(k);
    if (!b) this.map.set(k, (b = { tag, mat: mat(), geos: [], cast }));
    b.geos.push(geo);
  }

  build(scene: THREE.Object3D, tags: Map<string, THREE.Object3D[]>): void {
    for (const b of this.map.values()) {
      const m = new THREE.Mesh(mergeGeometries(b.geos), b.mat);
      m.castShadow = b.cast;
      m.receiveShadow = !(b.mat instanceof THREE.MeshBasicMaterial);
      m.matrixAutoUpdate = false;
      scene.add(m);
      if (b.tag) tags.set(b.tag, [...(tags.get(b.tag) ?? []), m]);
    }
  }
}

function solidGeometry(s: SolidDef, part: 'sides' | 'top', id: TextureId): THREE.BufferGeometry {
  const [x0, y0, z0] = s.min;
  const [x1, y1, z1] = s.max;
  const tw = s.tile ?? 2;
  const th = tw / textureAspect(id);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const colr: number[] = [];
  const quad = (v: number[][], n: number[], uvs: number[][], shade: number[]): void => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...v[i]!);
      nor.push(...n);
      uv.push(uvs[i]![0]! / tw, uvs[i]![1]! / th);
      colr.push(shade[i]!, shade[i]!, shade[i]!);
    }
  };
  // Baked grounding: walls get darker toward the floor.
  const lo = y1 - y0 > 1.6 ? 0.66 : 0.8;
  const wall = [lo, lo, 1, 1];
  if (part === 'sides') {
    quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], wall);
    quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]], wall);
    quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]], wall);
    quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], wall);
    if (y0 > 0.5) quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], [0.6, 0.6, 0.6, 0.6]);
  } else {
    quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]], [1, 1, 1, 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  return g;
}

function facing(w: number, h: number, p: Tuple3, face: Face): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  if (face === 'px') g.rotateY(Math.PI / 2);
  if (face === 'nx') g.rotateY(-Math.PI / 2);
  return g.translate(...p);
}

/** Beam of square section between two points. */
function beam(a: Tuple3, b: Tuple3, s: number, color: string): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(from);
  const g = box(color, s, d.length(), s);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  const mid = from.addScaledVector(d, 0.5);
  return g.translate(mid.x, mid.y, mid.z);
}

function lanternGeometry(p: Tuple3, s: number): THREE.BufferGeometry {
  const ring = (c: string, r0: number, r1: number, h: number, y: number): THREE.BufferGeometry => {
    const g = new THREE.CylinderGeometry(r0, r1, h, 8, 1).toNonIndexed();
    g.deleteAttribute('uv');
    const k = new THREE.Color(c);
    const n = g.getAttribute('position').count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [k.r, k.g, k.b]).flat(), 3));
    return g.translate(0, y, 0);
  };
  const g = merge([
    ring('#ff5a32', 0.2, 0.3, 0.13, 0.15),
    ring('#ff8a46', 0.3, 0.3, 0.17, 0),
    ring('#e8352a', 0.3, 0.2, 0.13, -0.15),
    ring('#ffd05a', 0.13, 0.15, 0.06, 0.24),
    ring('#ffd05a', 0.15, 0.13, 0.06, -0.24),
    ring('#e8b03c', 0.03, 0.055, 0.22, -0.38),
    ring('#5a2a20', 0.012, 0.012, 0.3, 0.4),
  ]);
  g.scale(s, s, s);
  return g.translate(...p);
}

// ---------------------------------------------------------------- post pass
const POST_FRAG = `
  uniform sampler2D tScene; uniform vec2 uRes; uniform float uPs1; uniform float uFlash; uniform vec3 uFlashColor; uniform float uFade;
  varying vec2 vUv;
  float bayer(vec2 p) {
    ivec2 i = ivec2(mod(p, 4.0));
    int n = i.x + i.y * 4;
    float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    return m[n] / 16.0 - 0.46875;
  }
  void main() {
    vec3 c = texture2D(tScene, vUv).rgb;
    c = c / (1.0 + max(vec3(0.0), c - 0.8) * 0.45);                         // soft shoulder for lanterns
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 1.14);                                              // a little extra colour
    c = mix(c, vec3(0.30, 0.17, 0.30), 0.07 * (1.0 - l));                   // plum shadows, never black
    vec2 q = vUv - 0.5;
    c *= 1.0 - dot(q, q) * 0.28;
    c = mix(c, uFlashColor, uFlash);
    if (uPs1 > 0.5) {
      vec2 px = floor(vUv * uRes);
      c = floor(clamp(c + bayer(px) / 31.0, 0.0, 1.0) * 31.0 + 0.5) / 31.0; // 15-bit colour, ordered dither
    }
    gl_FragColor = vec4(c * uFade, 1.0);
  }`;

// ---------------------------------------------------------------- renderer
interface Actor {
  rig: Rig;
  shadow: THREE.Mesh;
  run: number;
  stars: THREE.Group | null;
  /** Drawing offset that keeps limbs out of walls. */
  push: { x: number; z: number };
}

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(46, 2, 0.1, 260);
  private target: THREE.WebGLRenderTarget;
  private readonly postScene = new THREE.Scene();
  private readonly postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly post: THREE.ShaderMaterial;
  mode: RenderMode = 'ps1';
  private level: LevelData | null = null;
  private stage: ModernStage | null = null;
  private warm: ModernStage | null = null;
  private built: { level: LevelData; stage: ModernStage; sky: THREE.Texture } | null = null;
  private turn = 0;
  private readonly lastLook = new THREE.Vector3(1e9, 0, 0);
  private readonly film: Film;
  /** Lights and backdrop of the PS1 picture. */
  private readonly classic = new THREE.Group();
  private readonly governor = new Governor();

  private readonly sun = new THREE.DirectionalLight('#ffd2a0', 2.7);
  private readonly lamps: THREE.PointLight[] = [];
  private lampSpots: THREE.Vector3[] = [];
  private readonly pointScale = { value: 300 };
  private readonly pointStyle = { value: 0 };
  private readonly solidFx = new Points(260, false, this.pointScale, this.pointStyle);
  private readonly glowFx = new Points(320, true, this.pointScale, this.pointStyle);
  private readonly tags = new Map<string, THREE.Object3D[]>();
  private readonly staticRoot = new THREE.Group();
  private readonly dynRoot = new THREE.Group();
  private skyline!: THREE.Mesh;
  private walls: Collider[] = [];
  private water: THREE.MeshLambertMaterial | null = null;
  private arrows!: THREE.MeshBasicMaterial;
  private readonly shadowMat = new THREE.MeshBasicMaterial({ color: 0x1c0a18, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  /** Soft contact shadow under the feet for the modern look. */
  private readonly softShadow = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz / 0.46; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vP; void main(){ float r = length(vP); gl_FragColor = vec4(0.02, 0.008, 0.03, 0.6 * pow(max(0.0, 1.0 - r), 1.4)); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  private readonly shadowGeo = new THREE.CircleGeometry(0.46, 12).rotateX(-Math.PI / 2);

  private world: World | null = null;
  private hero: Actor | null = null;
  private readonly foes = new Map<Enemy, Actor>();
  private readonly props = new Map<number, THREE.Object3D>();
  private readonly items = new Map<number, THREE.Mesh>();
  private readonly pickups = new Map<number, THREE.Mesh>();
  private readonly gates = new Map<string, THREE.Mesh>();
  private readonly swings: THREE.Group[] = [];

  private shake = 0;
  private flash = 0;
  private readonly flashColor = new THREE.Color('#fff');
  private time = 0;
  /** 0 black .. 1 fully visible, for scene cuts. */
  fade = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.info.autoReset = false;
    this.target = this.makeTarget(PS1_WIDTH, PS1_HEIGHT, 0);

    this.classic.add(new THREE.HemisphereLight('#ffe0c0', '#8a5a78', 2.1));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -13;
    c.right = c.top = 13;
    c.near = 1;
    c.far = 46;
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.035;
    this.classic.add(this.sun, this.sun.target);
    this.scene.add(this.classic);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#ff9a4a', 0, 10, 1.5);
      this.lamps.push(l);
      this.classic.add(l);
    }
    this.scene.add(this.staticRoot, this.dynRoot, this.solidFx.mesh, this.glowFx.mesh);

    this.film = new Film(this.flashColor);
    this.post = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: this.target.texture },
        uRes: { value: new THREE.Vector2(PS1_WIDTH, PS1_HEIGHT) },
        uPs1: { value: 1 },
        uFlash: { value: 0 },
        uFlashColor: { value: this.flashColor },
        uFade: { value: 1 },
      },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post);
    quad.frustumCulled = false;
    this.postScene.add(quad);
  }

  private makeTarget(w: number, h: number, samples: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: samples ? THREE.LinearFilter : THREE.NearestFilter,
      type: THREE.HalfFloatType,
      samples,
    });
  }

  // ------------------------------------------------------------- sizing
  setMode(mode: RenderMode): void {
    const changed = this.mode !== mode;
    this.mode = mode;
    this.resize();
    if (changed && this.level) {
      this.loadLevel(this.level);
      if (this.world) this.setWorld(this.world);
    }
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const classic = this.mode === 'ps1';
    const outScale = classic ? Math.min(2, window.devicePixelRatio || 1) : Math.min(MAX_DPR, window.devicePixelRatio || 1);
    this.gl.setPixelRatio(1);
    this.gl.setSize(Math.round(w * outScale), Math.round(h * outScale), false);
    const tw = classic ? PS1_WIDTH : Math.round(w * outScale);
    const th = classic ? PS1_HEIGHT : Math.round(h * outScale);
    if (this.target.width !== tw || this.target.height !== th || this.target.samples !== (classic ? 0 : 4)) {
      this.target.dispose();
      this.target = this.makeTarget(tw, th, classic ? 0 : 4);
      this.post.uniforms.tScene!.value = this.target.texture;
    }
    (this.post.uniforms.uRes!.value as THREE.Vector2).set(tw, th);
    this.post.uniforms.uPs1!.value = classic ? 1 : 0;
    if (!classic) {
      this.film.resize(tw, th);
      this.stage?.resize(tw, th);
    }
    snapUniform.value.set(classic ? PS1_WIDTH / 2 : 0, classic ? PS1_HEIGHT / 2 : 0);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Draw into part of the target instead of rebuilding it, so changing sharpness costs nothing. */
  private adapt(dt: number): void {
    if (this.mode !== 'modern') return;
    this.governor.tick(dt);
    const w = Math.round(this.target.width * this.governor.scale);
    const h = Math.round(this.target.height * this.governor.scale);
    this.target.viewport.set(0, 0, w, h);
    this.target.scissor.set(0, 0, w, h);
    this.target.scissorTest = true;
  }

  get speed(): string {
    return this.governor.report();
  }

  get resolution(): string {
    const k = this.mode === 'modern' ? this.governor.scale : 1;
    return `${Math.round(this.target.width * k)}x${Math.round(this.target.height * k)}`;
  }

  // ------------------------------------------------------------- level
  loadLevel(level: LevelData): void {
    this.level = level;
    if (this.stage) this.staticRoot.remove(this.stage.root); // kept, because it takes a moment to build
    this.staticRoot.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) o.geometry.dispose();
    });
    this.staticRoot.clear();
    this.tags.clear();
    this.lampSpots = [];
    this.water = null;
    const modern = this.mode === 'modern';
    this.classic.visible = !modern;
    this.gl.shadowMap.autoUpdate = !modern;
    this.pointStyle.value = modern ? 1 : 0;
    if (modern) {
      this.scene.background = null;
      this.scene.fog = null;
      if (!this.built || this.built.level !== level) {
        const fresh = new ModernStage(this.gl);
        this.built = { level, stage: fresh, sky: fresh.environment() };
        fresh.build(level);
      }
      const st = (this.stage = this.built.stage);
      this.scene.environment = this.built.sky;
      this.staticRoot.add(st.root, st.sun, st.sun.target);
      for (const [k, v] of st.tags) this.tags.set(k, v);
      this.addHalos(st.halos);
      st.resize(this.target.width, this.target.height);
      return;
    }
    this.stage = null;
    this.scene.environment = null;
    this.scene.background = HAZE.clone();
    this.scene.fog = new THREE.Fog(HAZE, 17, 78);
    const batches = new Batches();
    const texMat = (id: TextureId): (() => THREE.Material) => () => ps1(new THREE.MeshLambertMaterial({ map: texture(id), vertexColors: true }));
    for (const s of level.solids) {
      if (s.hidden) continue;
      const side = s.tex ?? 'concrete';
      const top = s.topTex ?? side;
      const small = Math.max(s.max[0] - s.min[0], s.max[2] - s.min[2]) < 12 && s.max[1] - s.min[1] < 4 && s.max[1] > 0.5;
      if (side === 'water') {
        this.water = ps1(new THREE.MeshLambertMaterial({ map: texture('water'), vertexColors: true, emissive: 0x123a3a }));
        const m = new THREE.Mesh(solidGeometry(s, 'top', 'water'), this.water);
        this.staticRoot.add(m);
        continue;
      }
      batches.add(side, s.tag ?? '', texMat(side), solidGeometry(s, 'sides', side), small);
      batches.add(top, s.tag ?? '', texMat(top), solidGeometry(s, 'top', top), small);
    }
    for (const l of level.ladders) {
      const parts = [
        beam([l.x - 0.3, l.y0, l.z], [l.x - 0.3, l.y1 + 0.1, l.z], 0.07, '#d9a23c'),
        beam([l.x + 0.3, l.y0, l.z], [l.x + 0.3, l.y1 + 0.1, l.z], 0.07, '#d9a23c'),
      ];
      for (let y = l.y0 + 0.25; y < l.y1; y += 0.34) parts.push(beam([l.x - 0.3, y, l.z], [l.x + 0.3, y, l.z], 0.055, '#ffcf62'));
      batches.add('parts', '', () => partMaterial, merge(parts), true);
    }
    this.buildDecor(level.decor, batches);
    batches.build(this.staticRoot, this.tags);

    const sky = skylineTexture();
    // A drum around the camera. Four mirrored repeats close up without a seam, and
    // the edge rows stretch above and below the painted band.
    const drum = new THREE.CylinderGeometry(175, 175, 118 * 3, 40, 1, true);
    this.skyline = new THREE.Mesh(drum, new THREE.MeshBasicMaterial({ map: sky, fog: false, depthWrite: false, side: THREE.BackSide }));
    sky.repeat.set(4, 3);
    sky.offset.set(0.675, -1);
    this.skyline.renderOrder = -10;
    this.staticRoot.add(this.skyline);
  }

  private buildDecor(decor: DecorDef[], batches: Batches): void {
    const lit = (map: THREE.Texture, k: number): THREE.Material =>
      ps1(new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: k }));
    this.arrows = new THREE.MeshBasicMaterial({ map: arrowTexture(), transparent: true, alphaTest: 0.4 });
    const glowSpots: { p: Tuple3; size: number; color: string; a: number }[] = [];
    const part = (g: THREE.BufferGeometry, tag: string, cast = true): void => batches.add('parts', tag, () => partMaterial, g, cast);
    const lantern = (p: Tuple3, s: number, tag: string): void => {
      batches.add('lantern', tag, () => new THREE.MeshBasicMaterial({ vertexColors: true }), lanternGeometry(p, s));
      glowSpots.push({ p, size: 2.5 * s, color: '#ff7a30', a: 0.34 });
    };
    for (const d of decor) {
      const p = 'pos' in d ? d.pos : d.from;
      const tag = p[0] > 4.2 && p[0] < 5.05 && p[2] > -30 && d.kind !== 'lanternRow' && d.kind !== 'laundry' ? 'alleyRight' : '';
      switch (d.kind) {
        case 'lantern':
          lantern(d.pos, d.scale ?? 1, tag);
          if (d.light) this.lampSpots.push(new THREE.Vector3(...d.pos));
          break;
        case 'lanternRow': {
          let last: Tuple3 = d.from;
          for (let i = 0; i <= d.count; i++) {
            const t = i / d.count;
            const sag = Math.sin(t * Math.PI) * 0.7;
            const q: Tuple3 = [d.from[0] + (d.to[0] - d.from[0]) * t, d.from[1] + (d.to[1] - d.from[1]) * t - sag, d.from[2] + (d.to[2] - d.from[2]) * t];
            if (i) part(beam(last, q, 0.025, '#4a2430'), tag, false);
            last = q;
            if (i < d.count) {
              const h = (i + 0.5) / d.count;
              const s2 = Math.sin(h * Math.PI) * 0.7;
              lantern([d.from[0] + (d.to[0] - d.from[0]) * h, d.from[1] + (d.to[1] - d.from[1]) * h - s2 - 0.42, d.from[2] + (d.to[2] - d.from[2]) * h], 0.72, tag);
            }
          }
          break;
        }
        case 'arrow': {
          const g = new THREE.PlaneGeometry(1.25, 1.25);
          if (d.dir === 'up') g.rotateZ(Math.PI / 2);
          if (d.dir === 'left') g.rotateZ(Math.PI);
          if (d.face === 'px') g.rotateY(Math.PI / 2);
          if (d.face === 'nx') g.rotateY(-Math.PI / 2);
          batches.add('arrow', tag, () => this.arrows, g.translate(...d.pos));
          break;
        }
        case 'sign': {
          const map = signTexture({ text: d.text, glyphs: d.glyphs, color: d.color, ink: d.ink, w: d.size[0], h: d.size[1], vertical: d.vertical });
          batches.add(`sign${d.text}${d.glyphs}${d.color}`, tag, () => lit(map, d.glow ? 0.62 : 0.1), facing(d.size[0], d.size[1], d.pos, d.face));
          const o = d.face === 'z' ? 0 : 1;
          const dir = d.face === 'nx' ? 1 : -1;
          const w = d.size[0] + 0.12;
          const h = d.size[1] + 0.12;
          part(box('#5a2418', o ? 0.12 : w, h, o ? w : 0.12, [d.pos[0] + (o ? dir * 0.075 : 0), d.pos[1], d.pos[2] - (o ? 0 : 0.075)]), tag, false);
          if (d.glow) glowSpots.push({ p: d.pos, size: Math.max(...d.size) * 1.25, color: d.color, a: 0.16 });
          break;
        }
        case 'window':
          batches.add(`window${d.lit}`, tag, () => lit(windowTexture(d.lit), d.lit ? 0.75 : 0.08), facing(d.size[0], d.size[1], d.pos, d.face));
          if (d.lit) glowSpots.push({ p: d.pos, size: 2.6, color: '#ffa040', a: 0.12 });
          break;
        case 'door':
          batches.add('door', tag, () => lit(doorTexture(), 0.06), facing(d.size[0], d.size[1], d.pos, d.face));
          break;
        case 'poster':
          batches.add(`poster${d.variant}`, tag, () => lit(posterTexture(d.variant), 0.14), facing(0.9, 1.24, d.pos, d.face));
          break;
        case 'grate':
          batches.add('grate', tag, () => lit(grateTexture(), 0.04), new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2).translate(d.pos[0], d.pos[1] + 0.015, d.pos[2]));
          break;
        case 'pipe': {
          const parts = [beam(d.pos, [d.pos[0], d.pos[1] + d.height, d.pos[2]], 0.17, '#8a5a4a')];
          for (let y = 1.2; y < d.height; y += 2.4) parts.push(box('#5f3a34', 0.27, 0.1, 0.27, [d.pos[0], d.pos[1] + y, d.pos[2]]));
          part(merge(parts), tag);
          break;
        }
        case 'post':
          part(beam(d.from, d.to, d.size, { metal: '#7f8894', redLacquer: '#b81f26' }[d.tex as string] ?? '#8a6a4a'), tag);
          break;
        case 'laundry': {
          part(beam(d.from, d.to, 0.02, '#f0e6d8'), tag, false);
          const mid: Tuple3 = [(d.from[0] + d.to[0]) / 2, (d.from[1] + d.to[1]) / 2 - 0.62, (d.from[2] + d.to[2]) / 2];
          const map = laundryTexture();
          batches.add('laundry', tag, () => ps1(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.5 })), new THREE.PlaneGeometry(4.4, 1.3).translate(...mid));
          break;
        }
        case 'shelf': {
          const parts = [box('#8a4a26', d.width, 0.06, 0.3, d.pos), box('#8a4a26', d.width, 0.06, 0.3, [d.pos[0], d.pos[1] + 0.62, d.pos[2]])];
          const cs = ['#f3f0e4', '#3a8f7c', '#d8303a', '#e0a748', '#7f98c0'];
          for (let i = 0; i < d.width * 3; i++) {
            const x = d.pos[0] - d.width / 2 + 0.22 + i * 0.33;
            if (x > d.pos[0] + d.width / 2 - 0.1) break;
            const h = 0.16 + ((i * 7) % 5) * 0.045;
            parts.push(box(cs[i % 5]!, 0.17, h, 0.17, [x, d.pos[1] + 0.03 + h / 2, d.pos[2]]));
            parts.push(box(cs[(i + 2) % 5]!, 0.2, h * 0.8, 0.18, [x, d.pos[1] + 0.65 + h * 0.4, d.pos[2]]));
          }
          part(merge(parts), tag);
          break;
        }
        case 'stove':
          part(
            merge([
              box('#3a4252', 1.5, 0.12, 0.8, [d.pos[0], d.pos[1] + 0.06, d.pos[2]]),
              box('#ff8a2a', 0.42, 0.03, 0.42, [d.pos[0] - 0.36, d.pos[1] + 0.13, d.pos[2]]),
              box('#ff8a2a', 0.42, 0.03, 0.42, [d.pos[0] + 0.36, d.pos[1] + 0.13, d.pos[2]]),
              box('#9aa4b0', 0.5, 0.4, 0.5, [d.pos[0] + 0.36, d.pos[1] + 0.36, d.pos[2]]),
              box('#d5dbe2', 0.54, 0.06, 0.54, [d.pos[0] + 0.36, d.pos[1] + 0.58, d.pos[2]]),
            ]),
            tag,
          );
          glowSpots.push({ p: [d.pos[0] - 0.36, d.pos[1] + 0.2, d.pos[2]], size: 1.5, color: '#ff7a20', a: 0.5 });
          break;
        case 'barrel': {
          const g = new THREE.CylinderGeometry(0.36, 0.36, 1, 10, 1).toNonIndexed();
          g.deleteAttribute('uv');
          const k = new THREE.Color('#2f7f8c');
          g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => [k.r, k.g, k.b]).flat(), 3));
          part(merge([g.translate(0, 0.5, 0), box('#e8a52c', 0.74, 0.1, 0.3, [0, 0.62, 0]), box('#e8a52c', 0.3, 0.1, 0.74, [0, 0.62, 0])]).translate(...d.pos), tag);
          break;
        }
        case 'fan':
          part(
            merge([
              box('#aab2ba', 1.1, 0.95, 0.5, d.pos),
              box('#59616e', 0.76, 0.76, 0.03, [d.pos[0], d.pos[1], d.pos[2] + 0.26]),
              box('#cfd6dc', 0.62, 0.09, 0.03, [d.pos[0], d.pos[1], d.pos[2] + 0.285], [0, 0, 0.7]),
              box('#cfd6dc', 0.62, 0.09, 0.03, [d.pos[0], d.pos[1], d.pos[2] + 0.285], [0, 0, -0.87]),
            ]),
            tag,
          );
          break;
        case 'tank': {
          const [x, y, z] = d.pos;
          const parts: THREE.BufferGeometry[] = [];
          for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) parts.push(box('#5a3a34', 0.2, 3, 0.2, [x + i, y + 1.5, z + j]));
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            parts.push(box(i % 2 ? '#a8663a' : '#96562e', 0.84, 2.6, 0.12, [x + Math.sin(a) * 1.5, y + 4.2, z + Math.cos(a) * 1.5], [0, a, 0]));
          }
          for (let i = 0; i < 4; i++) parts.push(box('#7c2f2a', 3.4 - i * 0.85, 0.32, 3.4 - i * 0.85, [x, y + 5.6 + i * 0.3, z], [0, i * 0.4, 0]));
          part(merge(parts), tag);
          break;
        }
        case 'paifang': {
          const [x, y, z] = d.pos;
          const red = '#c8232c';
          const jade = '#1f8060';
          const gold = '#f2bd4b';
          const parts = [
            box(red, 0.55, 4.2, 0.55, [x, y + 2.1, z - 2.1]),
            box(red, 0.55, 4.2, 0.55, [x, y + 2.1, z + 2.1]),
            box(gold, 0.66, 0.2, 0.66, [x, y + 0.1, z - 2.1]),
            box(gold, 0.66, 0.2, 0.66, [x, y + 0.1, z + 2.1]),
            box(red, 0.4, 0.45, 5.2, [x, y + 3.6, z]),
            box(gold, 0.44, 0.1, 5.2, [x, y + 3.9, z]),
            box(jade, 1.5, 0.16, 6, [x, y + 4.4, z]),
            box(jade, 1.0, 0.24, 5.4, [x, y + 4.6, z]),
            box(jade, 0.5, 0.24, 4.8, [x, y + 4.82, z]),
            box(gold, 0.24, 0.14, 4.6, [x, y + 5.0, z]),
            box(jade, 1.4, 0.14, 0.9, [x, y + 4.62, z - 3.2], [0.5, 0, 0]),
            box(jade, 1.4, 0.14, 0.9, [x, y + 4.62, z + 3.2], [-0.5, 0, 0]),
          ];
          part(merge(parts), tag);
          break;
        }
      }
    }
    this.addHalos(glowSpots);
  }

  /** All soft glows around lamps, in one draw call. */
  private addHalos(glowSpots: { p: Tuple3; size: number; color: string; a: number }[]): void {
    const n = glowSpots.length;
    const g = new THREE.BufferGeometry();
    const c = new THREE.Color();
    g.setAttribute('position', new THREE.Float32BufferAttribute(glowSpots.flatMap((s) => s.p), 3));
    g.setAttribute('size', new THREE.Float32BufferAttribute(glowSpots.map((s) => s.size), 1));
    g.setAttribute('shape', new THREE.Float32BufferAttribute(new Array<number>(n).fill(1), 1));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(glowSpots.flatMap((s) => { c.set(s.color); return [c.r, c.g, c.b, s.a]; }), 4));
    const pts = new THREE.Points(g, this.glowFx.mesh.material);
    pts.renderOrder = 9;
    pts.frustumCulled = false;
    this.staticRoot.add(pts);
  }

  // ------------------------------------------------------------- world binding
  setWorld(w: World): void {
    this.world = w;
    // Buildings, gates and the swinging crate. Furniture is left out: you are meant to hit it.
    const furniture = new Set(w.props.map((p) => p.collider));
    this.walls = w.colliders.filter((c) => !furniture.has(c));
    for (const a of this.foes.values()) this.dropActor(a);
    this.foes.clear();
    this.stage?.untrackAll();
    const st = this.stage;
    if (this.hero) this.dropActor(this.hero);
    this.hero = this.makeActor(heroRig(st ? (l) => st.body(l, w.player.body.pos) : undefined));
    this.dynRoot.clear();
    this.dynRoot.add(this.hero.rig.root, this.hero.shadow);
    this.props.clear();
    this.items.clear();
    this.pickups.clear();
    for (const o of [...this.gates.values(), ...this.swings]) o.traverse((q) => q instanceof THREE.Mesh && q.geometry.dispose());
    this.gates.clear();
    this.swings.length = 0;
    for (const p of w.props) {
      const m = st ? st.propMesh(p.def.kind, st.track(p.pos)) : propMesh(p.def.kind);
      this.props.set(p.id, m);
      this.dynRoot.add(m);
    }
    for (const g of w.gates) {
      const s: SolidDef = { min: g.def.min, max: g.def.max, tile: 1.4 };
      const middle: Vec3 = { x: (s.min[0] + s.max[0]) / 2 - 0.4, y: s.min[1] + 0.6, z: (s.min[2] + s.max[2]) / 2 };
      const m = st
        ? st.gateMesh(s, g.def.tex, st.track(middle))
        : new THREE.Mesh(solidGeometry(s, 'sides', g.def.tex), ps1(new THREE.MeshLambertMaterial({ map: texture(g.def.tex), vertexColors: true })));
      m.castShadow = true;
      this.gates.set(g.def.id, m);
      this.dynRoot.add(m);
      m.userData.open = g.closed ? 0 : 1;
    }
    for (const s of w.swings) {
      const g = new THREE.Group();
      g.position.set(...s.def.pivot);
      const ropes = merge(
        ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([x, z]) =>
          beam([0, 0, 0], [x * s.def.size[0] * 0.46, -s.def.length + s.def.size[1] / 2, z * s.def.size[2] * 0.46], 0.05, '#e8c98a'),
        ),
      );
      const probe = st?.track({ x: s.def.pivot[0], y: s.def.pivot[1] - s.def.length, z: s.def.pivot[2] });
      const ropeMat = st ? new THREE.MeshBasicMaterial({ color: '#6b4c34' }) : partMaterial;
      g.add(new THREE.Mesh(ropes, ropeMat));
      const crate = st && probe ? st.crateMesh(...s.def.size, probe) : new THREE.Mesh(new THREE.BoxGeometry(...s.def.size), ps1(new THREE.MeshLambertMaterial({ map: texture('crate') })));
      crate.castShadow = crate.receiveShadow = true;
      crate.name = 'crate';
      crate.position.y = -s.def.length;
      g.add(crate);
      this.swings.push(g);
      this.dynRoot.add(g);
    }
    this.solidFx.list.length = 0;
    this.glowFx.list.length = 0;
    this.shake = this.flash = 0;
    if (st) this.warmUp(st);
  }

  /**
   * Draw everything once, seen or not, while the loading bar is up. Otherwise each
   * building, character and weapon is sent to the graphics chip the first time it
   * comes into view, which shows as a stutter.
   */
  private warmUp(st: ModernStage): void {
    if (this.warm === st) return;
    this.warm = st;
    const extra = new THREE.Group();
    const at: Vec3 = { x: 0, y: 0, z: 0 };
    const rigs = ALL_LOOKS.map((l) => new Rig(l, st.body(l, at)));
    const probe = st.track(at);
    extra.add(...rigs.map((r) => r.root), ...(['pan', 'pot', 'broom', 'chair'] as const).map((k) => st.weaponMesh(k, probe)), ...(['dragon', 'gold', 'takeout'] as const).map((k) => pickupMesh(k)), starRing());
    this.scene.add(extra);
    const undo: (() => void)[] = [];
    this.scene.traverse((o) => {
      const { visible, frustumCulled } = o;
      undo.push(() => {
        o.visible = visible;
        o.frustumCulled = frustumCulled;
      });
      if (o !== this.classic) o.visible = true;
      o.frustumCulled = false;
    });
    this.gl.shadowMap.needsUpdate = true;
    this.camera.updateMatrixWorld();
    st.reflect(this.scene, this.camera, -50, []);
    this.gl.setRenderTarget(this.target);
    this.gl.render(this.scene, this.camera);
    this.gl.setRenderTarget(null);
    for (const f of undo) f();
    this.scene.remove(extra);
    for (const r of rigs) r.dispose();
    st.untrack(probe);
  }

  private makeActor(rig: Rig): Actor {
    const shadow = new THREE.Mesh(this.shadowGeo, this.stage ? this.softShadow : this.shadowMat);
    shadow.renderOrder = 1;
    return { rig, shadow, run: 0, stars: null, push: { x: 0, z: 0 } };
  }

  private dropActor(a: Actor): void {
    this.dynRoot.remove(a.rig.root, a.shadow);
    if (a.stars) this.dynRoot.remove(a.stars);
    a.rig.dispose();
  }

  // ------------------------------------------------------------- effects
  private burst(sys: Points, n: number, at: Vec3, o: { colors: string[]; speed: number; up?: number; size: number; life: number; gravity?: number; shape?: number; grow?: number; alpha?: number }): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 0.6;
      const s = o.speed * (0.4 + Math.random() * 0.8);
      const life = o.life * (0.6 + Math.random() * 0.6);
      sys.add({
        life, max: life, p: new THREE.Vector3(at.x, at.y, at.z), v: new THREE.Vector3(Math.cos(a) * s, u * s * 0.7 + (o.up ?? 0), Math.sin(a) * s),
        size: o.size * (0.6 + Math.random() * 0.7), grow: o.grow ?? 0, gravity: o.gravity ?? 0, color: new THREE.Color(o.colors[i % o.colors.length]), shape: o.shape ?? 0, alpha: o.alpha ?? 1,
      });
    }
  }
  private pop(sys: Points, at: Vec3, color: string, size: number, life: number, shape: number, grow = 0): void {
    sys.add({ life, max: life, p: new THREE.Vector3(at.x, at.y, at.z), v: new THREE.Vector3(), size, grow, gravity: 0, color: new THREE.Color(color), shape, alpha: 1 });
  }

  effect(kind: FxKind, at: Vec3): void {
    switch (kind) {
      case 'spark':
        this.pop(this.solidFx, at, '#ffc21e', 0.55, 0.1, 2, 3);
        this.burst(this.glowFx, 6, at, { colors: ['#ffe98a', '#ffffff'], speed: 5, size: 0.09, life: 0.22, gravity: 9 });
        break;
      case 'sparkHeavy':
        this.pop(this.solidFx, at, '#ff7a1e', 0.95, 0.14, 2, 5);
        this.pop(this.glowFx, at, '#ff9a40', 2, 0.16, 1, 4);
        this.burst(this.glowFx, 14, at, { colors: ['#ffd84a', '#ff8a2a', '#ffffff'], speed: 8, size: 0.11, life: 0.32, gravity: 12 });
        break;
      case 'counterFlash':
        this.pop(this.solidFx, at, '#35c8ff', 1.3, 0.18, 2, 6);
        this.pop(this.glowFx, at, '#7fe6ff', 1, 0.34, 3, 13);
        this.burst(this.glowFx, 20, at, { colors: ['#ffffff', '#8ff0ff', '#ffe98a'], speed: 10, size: 0.12, life: 0.4, gravity: 6 });
        this.flash = 0.35;
        this.flashColor.set('#eafcff');
        break;
      case 'dust':
        this.burst(this.solidFx, 6, { ...at, y: at.y + 0.1 }, { colors: ['#e8c8a0', '#d0a884'], speed: 1.8, up: 0.8, size: 0.24, life: 0.4, shape: 4, grow: 0.6, alpha: 0.75 });
        break;
      case 'splinter':
        this.burst(this.solidFx, 12, at, { colors: ['#c98d48', '#8a5426', '#e8b870'], speed: 5, up: 3, size: 0.2, life: 0.75, gravity: 18 });
        this.burst(this.solidFx, 4, at, { colors: ['#e8c8a0'], speed: 1.8, size: 0.4, life: 0.4, shape: 4, grow: 1, alpha: 0.7 });
        break;
      case 'sparkle':
        this.pop(this.glowFx, at, '#ff6a3a', 0.6, 0.4, 3, 6);
        this.burst(this.glowFx, 16, at, { colors: ['#ff5a3a', '#ffd84a', '#ffffff'], speed: 3, up: 2, size: 0.13, life: 0.7, gravity: 3 });
        break;
      case 'goldSparkle':
        this.pop(this.glowFx, at, '#ffd84a', 0.8, 0.6, 3, 9);
        this.burst(this.glowFx, 40, at, { colors: ['#ffe98a', '#ffc02a', '#ffffff'], speed: 5, up: 4, size: 0.16, life: 1.2, gravity: 5 });
        this.flash = 0.3;
        this.flashColor.set('#fff2b0');
        break;
      case 'heal':
        this.burst(this.glowFx, 16, at, { colors: ['#8aff9a', '#ffffff', '#ffe98a'], speed: 1.6, up: 2.4, size: 0.14, life: 0.8 });
        break;
      case 'splash':
        this.burst(this.solidFx, 20, at, { colors: ['#8fe0dc', '#ffffff', '#3aa0a0'], speed: 4, up: 6, size: 0.2, life: 0.8, gravity: 18 });
        break;
      case 'telegraph':
        this.pop(this.glowFx, at, '#ff3a1a', 2.6, 0.26, 3, -8.5);
        this.pop(this.glowFx, at, '#ffb03a', 1, 0.22, 1, 2);
        break;
    }
  }
  addShake(a: number): void {
    this.shake = Math.min(0.7, Math.max(this.shake, a));
  }

  // ------------------------------------------------------------- per frame
  render(view: CameraView, alpha: number, dt: number): void {
    this.time += dt;
    this.adapt(dt);
    if (this.world) this.syncWorld(this.world, alpha, dt);
    for (const [tag, list] of this.tags) {
      const show = !view.hide.has(tag);
      for (const o of list) o.visible = show;
    }

    // Camera with decaying shake
    this.shake *= Math.exp(-dt * 9);
    const s = this.shake * 0.5;
    const cam = this.camera;
    cam.position.set(view.pos.x + Math.sin(this.time * 71) * s, view.pos.y + Math.sin(this.time * 93 + 1) * s, view.pos.z);
    cam.lookAt(view.look.x + Math.sin(this.time * 83) * s * 0.5, view.look.y, view.look.z);
    // Narrow windows get a taller field of view so fighters stay in frame.
    const fov = view.fov * Math.min(1.35, Math.max(1, 1.75 / Math.max(0.5, cam.aspect)));
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    if (this.stage) {
      this.renderModern(this.stage, view, dt);
      return;
    }
    this.skyline.position.set(cam.position.x, cam.position.y * 0.72 + 17, cam.position.z);
    this.skyline.rotation.y = cam.position.x * 0.0006;

    // Sun and its shadow frustum follow the action, snapped to whole shadow texels.
    const texel = 26 / 1024;
    const fx = Math.round(view.look.x / texel) * texel;
    const fy = Math.round(view.look.y / texel) * texel;
    const fz = Math.round(view.look.z / texel) * texel;
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx - 7, fy + 17, fz + 10);

    // Three real lights hop between the nearest lanterns.
    const near = this.lampSpots
      .map((p) => ({ p, d: (p.x - view.look.x) ** 2 + (p.y - view.look.y) ** 2 + (p.z - view.look.z) ** 2 }))
      .sort((a, b) => a.d - b.d);
    this.lamps.forEach((l, i) => {
      const n = near[i];
      if (!n || n.d > 420) {
        l.intensity = 0;
        return;
      }
      l.position.copy(n.p);
      l.position.z += 0.7;
      l.position.y -= 0.35;
      const edge = Math.min(1, (420 - n.d) / 180);
      l.intensity = 15 * edge * (0.94 + 0.06 * Math.sin(this.time * 7 + i * 2));
    });

    if (this.water?.map) this.water.map.offset.set(this.time * 0.02, Math.sin(this.time * 0.5) * 0.03);
    const pulse = 0.82 + 0.18 * Math.sin(this.time * 5);
    this.arrows.color.setRGB(pulse, pulse, pulse);
    this.solidFx.update(dt);
    this.glowFx.update(dt);

    this.pointScale.value = this.target.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    this.flash = Math.max(0, this.flash - dt * 2.4);
    this.post.uniforms.uFlash!.value = this.flash;
    this.post.uniforms.uFade!.value = this.fade;

    this.gl.info.reset();
    this.gl.setRenderTarget(this.target);
    this.gl.render(this.scene, cam);
    this.gl.setRenderTarget(null);
    this.gl.render(this.postScene, this.postCam);
  }

  private renderModern(st: ModernStage, view: CameraView, dt: number): void {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const texel = 30 / 2048;
    const snap = (v: number): number => Math.round(v / texel) * texel;
    st.sun.target.position.set(snap(view.look.x), snap(view.look.y), snap(view.look.z));
    st.sun.position.copy(st.sun.target.position).addScaledVector(SUN_DIR, 34);
    // Steam breathes out of grates and pots near the camera.
    for (const v of st.vents) {
      if (Math.hypot(v.x - view.look.x, v.z - view.look.z) < 16 && Math.random() < dt * 5) {
        const life = 2.2 + Math.random();
        this.solidFx.add({
          life, max: life, p: new THREE.Vector3(v.x + (Math.random() - 0.5) * 0.5, v.y, v.z + (Math.random() - 0.5) * 0.5), v: new THREE.Vector3(0.12, 0.55 + Math.random() * 0.3, 0), size: 0.5, grow: 0.75, gravity: -0.05,
          color: new THREE.Color('#ffd8c0'), shape: 4, alpha: 0.2,
        });
      }
    }
    this.solidFx.update(dt);
    this.glowFx.update(dt);
    this.pointScale.value = (this.target.height * this.governor.scale) / (2 * Math.tan((cam.fov * Math.PI) / 360));
    this.flash = Math.max(0, this.flash - dt * 2.4);
    st.update(dt, cam);
    this.gl.info.reset();
    const floor = this.world ? groundBelow(this.walls, view.look.x, view.look.y + 0.5, view.look.z) : 0;
    // Shadows and the mirror take turns, so no single frame carries both.
    const cut = this.lastLook.distanceToSquared(cam.position) > 4;
    this.lastLook.copy(cam.position);
    this.turn ^= 1;
    if (this.governor.lite) st.stillWater();
    else if (cut || this.turn) st.reflect(this.scene, cam, floor ?? 0, [this.solidFx.mesh]);
    this.gl.shadowMap.needsUpdate = cut || !this.turn || this.governor.lite;
    this.gl.setRenderTarget(this.target);
    this.gl.clear();
    this.gl.render(this.scene, cam);
    this.film.render(this.gl, this.target, this.governor.scale, this.time, this.flash, this.fade);
  }

  private syncWorld(w: World, alpha: number, dt: number): void {
    const frozen = w.hitstop > 0;
    const adt = frozen ? dt * 0.15 : dt;
    // --- Jack
    const p = w.player;
    const hero = this.hero!;
    const speed = Math.hypot(p.body.vel.x, p.body.vel.z);
    if (!frozen) hero.run += speed * dt * 1.62;
    hero.rig.apply(this.playerPose(p, hero, speed), adt, p.state === 'move' ? 18 : 34);
    this.place(hero, p.body.prev, p.body.pos, p.yaw, alpha, w);
    this.keepOutOfWalls(hero, dt);
    hero.rig.hold(p.weapon?.kind ?? null);
    const blink = p.invuln > 0 && p.state === 'move' && w.frame % 6 < 2 && p.flash <= 0 && p.invuln > 14;
    hero.rig.root.visible = !blink;
    const hf = p.flash > 0 ? 0.75 : 0;
    const cr = p.counterReady ? 0.5 : 0;
    hero.rig.glow(hf, cr * 0.6 + hf * 0.15, cr + hf * 0.1);

    // --- Enemies
    for (const e of w.enemies) {
      let a = this.foes.get(e);
      if (!a) {
        const st = this.stage;
        a = this.makeActor(enemyRig(e.def.kind, e.id, st ? (l) => st.body(l, e.body.pos) : undefined));
        this.foes.set(e, a);
        this.dynRoot.add(a.rig.root, a.shadow);
      }
      const v = Math.hypot(e.body.vel.x, e.body.vel.z);
      if (!frozen) a.run += v * dt * 1.7;
      a.rig.apply(this.enemyPose(e, a, v), adt, e.state === 'attack' ? 44 : 22);
      this.place(a, e.body.prev, e.body.pos, e.yaw, alpha, w);
      this.keepOutOfWalls(a, dt);
      if (frozen && e.flash > 0) a.rig.root.position.x += Math.sin(this.time * 140) * 0.05;
      a.rig.hold(e.weapon?.kind ?? (e.def.isBoss ? 'pan' : null));
      if (e.def.isBoss && a.rig.weapon) a.rig.weapon.scale.setScalar(1.45);
      a.rig.root.visible = !(e.state === 'ko' && e.t > 38 && e.t % 8 < 4);
      a.shadow.visible = a.rig.root.visible;
      if (e.flash > 0) a.rig.glow(0.9, 0.85, 0.75);
      else if (e.state === 'windup' && e.attack) {
        const k = Math.min(1, e.t / e.attack.windup);
        const f = (0.35 + 0.65 * k) * (0.55 + 0.45 * Math.sin(this.time * (14 + 22 * k)));
        a.rig.glow(f, f * 0.32, 0);
        const h = a.rig.handPosition(new THREE.Vector3());
        if (!frozen) this.pop(this.glowFx, h, '#ff6a1e', 0.55 + k * 0.6, 0.07, 1);
      } else a.rig.glow(0, 0, 0);
      if (e.state === 'dizzy') {
        if (!a.stars) {
          a.stars = starRing();
          this.dynRoot.add(a.stars);
        }
        const r = a.rig.root.position;
        a.stars.visible = true;
        a.stars.position.set(r.x, r.y + 1.95 * e.def.scale, r.z);
        a.stars.rotation.y = this.time * 5;
        a.stars.rotation.x = Math.sin(this.time * 3) * 0.16;
      } else if (a.stars) a.stars.visible = false;
    }
    for (const [e, a] of this.foes) {
      if (!w.enemies.includes(e)) {
        this.dropActor(a);
        this.foes.delete(e);
      }
    }

    // --- Breakables
    for (const q of w.props) {
      const m = this.props.get(q.id)!;
      m.visible = !q.broken;
      const j = q.shake > 0 ? Math.sin(q.shake * 2.4) * 0.05 : 0;
      m.position.set(q.pos.x + j, q.pos.y, q.pos.z);
    }
    // --- Weapons on the floor or in flight
    for (const i of w.items) {
      let m = this.items.get(i.id);
      if (!m) {
        m = this.stage ? this.stage.weaponMesh(i.kind, this.stage.track(i.body.pos)) : weaponMesh(i.kind);
        this.items.set(i.id, m);
        this.dynRoot.add(m);
      }
      m.visible = i.state === 'ground' || i.state === 'flying';
      if (!m.visible) continue;
      const b = i.body;
      const x = b.prev.x + (b.pos.x - b.prev.x) * alpha;
      const y = b.prev.y + (b.pos.y - b.prev.y) * alpha;
      const z = b.prev.z + (b.pos.z - b.prev.z) * alpha;
      const rest = WEAPON_REST[i.kind];
      m.rotation.order = 'YXZ';
      if (i.state === 'ground') {
        m.position.set(x, y + rest.y, z);
        m.rotation.set(rest.rx, i.yaw, rest.rz);
      } else {
        m.position.set(x, y + 0.3, z);
        m.rotation.set(rest.rx + this.time * (i.spin * 0.7), i.yaw, 0);
      }
    }
    // --- Collectibles
    for (const k of w.pickups) {
      let m = this.pickups.get(k.id);
      if (!m) {
        m = pickupMesh(k.kind);
        this.pickups.set(k.id, m);
        this.dynRoot.add(m);
      }
      m.visible = !k.taken;
      if (k.taken) continue;
      const big = k.kind === 'gold' ? 1.7 : k.kind === 'dragon' ? 1.15 : 1.1;
      m.scale.setScalar(big);
      m.position.set(k.pos.x, k.pos.y + Math.sin(this.time * 3 + k.id) * 0.09, k.pos.z);
      m.rotation.y = this.time * 2.2 + k.id;
      if (k.kind !== 'takeout' && Math.random() < dt * 5) {
        this.burst(this.glowFx, 1, m.position, { colors: ['#ffe98a', '#ff8a3a'], speed: 0.8, up: 0.8, size: 0.09, life: 0.6 });
      }
    }
    // --- Gates slide up out of the way
    for (const g of w.gates) {
      const m = this.gates.get(g.def.id)!;
      const want = g.closed ? 0 : 1;
      m.userData.open += (want - m.userData.open) * (1 - Math.exp(-dt * 7));
      m.position.y = m.userData.open * (g.def.max[1] - g.def.min[1] - 0.12);
    }
    w.swings.forEach((s, i) => {
      const g = this.swings[i]!;
      const a = s.prevAngle + (s.angle - s.prevAngle) * alpha;
      g.rotation.z = a;
      g.getObjectByName('crate')!.rotation.z = -a;
    });
  }

  /** Poses reach further than the collision capsule, so slide the figure back until nothing pokes through. */
  private keepOutOfWalls(a: Actor, dt: number): void {
    const root = a.rig.root.position;
    const want = limbPush(a.rig.extremities(), root, this.walls, 0.07 * a.rig.look.scale);
    // Out at once, back in gently, so running along a wall does not jitter.
    const ease = 1 - Math.exp(-dt * 5);
    for (const k of ['x', 'z'] as const) {
      const had = a.push[k];
      const same = Math.sign(want[k]) === Math.sign(had);
      a.push[k] = same && Math.abs(want[k]) >= Math.abs(had) ? want[k] : want[k] !== 0 && !same ? want[k] : had + (want[k] - had) * ease;
      root[k] += a.push[k];
    }
  }

  private place(a: Actor, prev: Vec3, pos: Vec3, yaw: number, alpha: number, w: World): void {
    const x = prev.x + (pos.x - prev.x) * alpha;
    const y = prev.y + (pos.y - prev.y) * alpha;
    const z = prev.z + (pos.z - prev.z) * alpha;
    a.rig.root.position.set(x, y, z);
    a.rig.root.rotation.y = yaw;
    const g = groundBelow(w.colliders, x, y, z);
    a.shadow.visible = g !== null;
    if (g !== null) {
      const h = y - g;
      a.shadow.position.set(x, g + 0.03, z);
      a.shadow.scale.setScalar(Math.max(0.5, 1 - h * 0.09) * a.rig.look.scale);
    }
  }

  private playerPose(p: Player, a: Actor, speed: number): Pose {
    const t = this.time;
    if (p.move && (p.state === 'attack' || p.state === 'counterHit')) return strikePose(p.move.clip, strikePhase(p.move, p.moveFrame));
    switch (p.state) {
      case 'move':
        if (p.strafing && speed > 0.4) return poses.strafe(a.run * 1.6);
        return speed > 0.5 ? poses.run(a.run, Math.min(1, speed / 6), p.weapon !== null) : poses.idle(t, false);
      case 'air':
        return poses.jump(p.body.vel.y);
      case 'jumpKick':
        return poses.jumpKick();
      case 'wallCling':
        return poses.wallCling(t);
      case 'wallRun':
        return p.moveFrame < 14 ? poses.wallRun(p.moveFrame / 14) : strikePose('flipKick', 1 + (p.moveFrame - 14) / 14);
      case 'roll':
        return poses.roll(p.t / 24);
      case 'counter':
        return poses.counter(t);
      case 'grab':
        return poses.grab();
      case 'throw':
        return poses.throw(p.throwKind, Math.min(1, p.t / 22));
      case 'pickup':
        return poses.pickup(p.t / 12);
      case 'tossItem':
        return poses.tossItem(p.t / 20);
      case 'ladder':
        return poses.ladder(p.body.pos.y);
      case 'ledge':
        return poses.ledge();
      case 'climb':
        return poses.climb(p.t / 17);
      case 'hurt':
        return poses.hurt(p.t / 17);
      case 'down':
        return p.body.onGround ? poses.down() : poses.airborne(t);
      case 'getup':
        return poses.getup(p.t / 16);
      case 'dead':
        return p.body.onGround ? poses.down() : poses.airborne(t);
      case 'victory':
        return poses.victory(t);
      default:
        return poses.idle(t, false);
    }
  }

  private enemyPose(e: Enemy, a: Actor, speed: number): Pose {
    const t = this.time + e.id;
    const atk = e.attack;
    switch (e.state) {
      case 'patrol':
      case 'approach':
      case 'seekWeapon':
        return speed > 0.45 ? poses.run(a.run, Math.min(0.75, speed / 6), e.weapon !== null || e.def.isBoss) : poses.idle(t, true);
      case 'windup': {
        const k = Math.min(1, e.t / (atk!.windup * 0.45));
        const q = strikePose(atk!.clip, 0.62 * k);
        return { ...q, fwd: (q.fwd ?? 0) - 0.12 * k + Math.sin(this.time * 60) * 0.012 * k };
      }
      case 'attack':
        return strikePose(atk!.clip, 1 + Math.min(1, e.t / atk!.active));
      case 'recover':
        return strikePose(atk!.clip, 2 + Math.min(1, e.t / e.def.recover));
      case 'pickup':
        return poses.pickup(e.t / 18);
      case 'hitstun':
        return poses.hurt(Math.min(1, e.t / Math.max(1, e.stun)));
      case 'dizzy':
        return poses.dizzy(t);
      case 'held':
        return poses.held(t);
      case 'launched':
        return poses.airborne(t);
      case 'thrown':
        return poses.thrown(e.t / 60);
      case 'down':
      case 'ko':
        return poses.down();
      case 'getup':
        return poses.getup(e.t / 20);
    }
  }

  get drawCalls(): number {
    return this.gl.info.render.calls;
  }
}
