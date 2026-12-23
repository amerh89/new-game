import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look, ModernBody } from '../entities';
import { texture, textureAspect } from '../textures';
import type { LevelData, SolidDef, TextureId, Tuple3, Vec3, WeaponKind } from '../types';
import { buildDecor, cityBlocks, clothRoof, dressAlley } from './dress';
import type { Bin } from './dress';
import { GOLD, IRON, LACQUER, STEEL, WOOD, ZINC, chamfer, join, lathe, part, place, rod, slab, stuff, tube } from './geo';
import type { V3 } from './geo';
import { LightField, SUN_COLOR, SUN_POWER, newProbe } from './light';
import type { Lamp, ProbeLight } from './light';
import { SURFACES, hazed, lit, photo, shared } from './materials';
import type { LitOptions } from './materials';
import { SHOULDER, bindInverses, personGeometry } from './cast';
import { cityBand, graffitiOver, litPane, posterPicture } from './pictures';

const SKY_FRAG = `
  varying vec3 vDir; uniform vec3 uSunDir; uniform float uTime;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.0, k = 0.5; for (int i = 0; i < 5; i++) { a += vn(p) * k; p = p * 2.07 + 3.1; k *= 0.5; } return a; }
  void main(){
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    // The brightest part of the sky sits behind the city, where the camera looks.
    vec3 glowDir = normalize(vec3(0.32, 0.05, -1.0));
    float toGlow = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(glowDir.x, 0.0, glowDir.z))), 0.0);
    vec3 c = mix(vec3(0.62, 0.27, 0.32), vec3(0.075, 0.085, 0.26), smoothstep(0.0, 0.62, up));
    c = mix(c, vec3(0.32, 0.15, 0.34), smoothstep(0.5, 0.16, up) * 0.55);
    c += vec3(1.5, 0.62, 0.24) * exp(-up * 8.0) * (0.25 + 0.95 * pow(toGlow, 3.0));
    float s = max(dot(d, glowDir), 0.0);
    c += vec3(1.0, 0.55, 0.25) * pow(s, 24.0) * 0.9;
    vec2 q = d.xz / (up + 0.16);
    float cl = smoothstep(0.42, 0.86, fbm(vec2(q.x * 0.55, q.y * 1.5) + vec2(uTime * 0.004, 0.0)));
    float lit = fbm(vec2(q.x * 0.55 + 0.12, q.y * 1.5 - 0.22));
    vec3 cc = mix(vec3(1.75, 0.66, 0.36), vec3(0.30, 0.17, 0.36), smoothstep(0.3, 0.75, lit + up * 0.5));
    c = mix(c, cc, cl * 0.72 * smoothstep(0.0, 0.1, up));
    c = mix(c, vec3(0.105, 0.032, 0.1), smoothstep(0.0, -0.05, d.y));                // haze below the rooftops
    c += step(0.9975, h21(floor(d.xz / (d.y + 0.3) * 190.0))) * smoothstep(0.35, 0.8, up) * (1.0 - cl) * 0.8;
    gl_FragColor = vec4(c, 1.0);
  }`;

const LANTERN_FRAG = `
  varying vec3 vN; varying vec3 vV; varying float vY; varying vec3 vWorld;
  uniform vec3 uSunDir; uniform vec3 uFogWarm; uniform vec3 uFogCool; uniform float uTime;
  void main(){
    float ndv = max(dot(normalize(vN), normalize(vV)), 0.0);
    float flick = 0.94 + 0.06 * sin(uTime * 5.0 + vWorld.x * 7.0 + vWorld.z * 3.0);
    vec3 c = mix(vec3(0.55, 0.018, 0.012), vec3(2.5, 0.62, 0.13), pow(ndv, 1.5));
    c += vec3(2.6, 1.6, 0.7) * pow(ndv, 9.0) * smoothstep(0.35, 0.0, abs(vY));
    c *= flick;
    gl_FragColor = vec4(c, 1.0);
    float dist = length(vWorld - cameraPosition);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uFogCool, uFogWarm, 0.4), clamp(1.0 - exp(-pow(dist * 0.012, 1.35)), 0.0, 0.8));
  }`;

type Pile = { parts: THREE.BufferGeometry[]; tag: string };

export class ModernStage {
  readonly root = new THREE.Group();
  readonly tags = new Map<string, THREE.Object3D[]>();
  readonly halos: { p: Tuple3; size: number; color: string; a: number }[] = [];
  readonly vents: Vec3[] = [];
  light!: LightField;
  readonly sun = new THREE.DirectionalLight(SUN_COLOR, SUN_POWER);
  private readonly ground: THREE.Mesh[] = [];
  private readonly mirror: THREE.WebGLRenderTarget;
  private readonly mirrorCam = new THREE.PerspectiveCamera();
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly band: THREE.Mesh;
  private readonly probes = new Set<{ probe: ProbeLight; at: Vec3; last: number; next: ProbeLight; wait: number }>();
  private readonly surf = new Map<TextureId, THREE.MeshStandardMaterial>();

  constructor(private readonly gl: THREE.WebGLRenderer) {
    this.mirror = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    shared.uMirror.value = this.mirror.texture;

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(230, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SKY_FRAG, uniforms: shared as unknown as Record<string, THREE.IUniform>, side: THREE.BackSide, depthWrite: false,
      }),
    );
    this.sky.renderOrder = -20;
    this.sky.frustumCulled = false;
    const band = cityBand();
    band.repeat.set(4, 1);
    this.band = new THREE.Mesh(
      new THREE.CylinderGeometry(190, 190, 74, 48, 1, true),
      new THREE.MeshBasicMaterial({ map: band, side: THREE.BackSide, transparent: true, depthWrite: false, color: new THREE.Color(1.05, 0.8, 0.86) }),
    );
    this.band.renderOrder = -19;
    this.band.frustumCulled = false;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -15;
    c.right = c.top = 15;
    c.near = 1;
    c.far = 70;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3.2;
  }

  /** Reflections on wet, metal and glossy things come from this small picture of the sky and lanterns. */
  environment(): THREE.Texture {
    const s = new THREE.Scene();
    const dome = this.sky.clone();
    dome.scale.setScalar(0.3);
    s.add(dome);
    const card = (color: string, k: number, w: number, h: number, p: V3): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...p);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    card('#4a2c28', 0.5, 50, 16, [-22, 0, 0]);
    card('#4a2c28', 0.6, 50, 16, [22, 0, 0]);
    card('#2a1c22', 0.5, 60, 60, [0, -10, 0]);
    for (let i = 0; i < 7; i++) card('#ff7a30', 9, 1.6, 1.8, [-15 + i * 5, 7 + (i % 3) * 2, -14 + (i % 2) * 26]);
    card('#ffb060', 3.5, 4, 5, [-19, 5, -8]);
    card('#ffb060', 3.5, 4, 5, [19, 6, 6]);
    const gen = new THREE.PMREMGenerator(this.gl);
    const t = gen.fromScene(s, 0.02).texture;
    gen.dispose();
    return t;
  }

  // ------------------------------------------------------------- surfaces
  private uvScale(id: TextureId, s: SolidDef): [number, number] {
    const k = SURFACES[id];
    if (k) return [k.size, k.size];
    const w = s.tile ?? 2;
    return [w, w / textureAspect(id)];
  }

  /** The material that stands in for a level texture. */
  private surface(id: TextureId, probe?: ProbeLight): THREE.MeshStandardMaterial {
    const hit = probe ? undefined : this.surf.get(id);
    if (hit) return hit;
    const k = SURFACES[id];
    const o: LitOptions = { weather: k?.weather ?? 0.3, wet: !probe && (k?.wet ?? false), ...(probe ? { probe } : {}) };
    let m: THREE.MeshStandardMaterial;
    if (k) {
      const p = photo(k.photo);
      m = new THREE.MeshStandardMaterial({
        map: id === 'graffiti' ? graffitiOver(p.map) : p.map, normalMap: p.normalMap, roughnessMap: p.arm, aoMap: p.arm, color: k.tint ?? '#fff', roughness: k.rough ?? 1, metalness: k.metal ?? 0,
      });
      m.color.multiplyScalar(k.gain ?? 1);
      m.normalScale.setScalar(k.bump ?? 1);
    } else {
      const smooth = texture(id).clone();
      smooth.magFilter = THREE.LinearFilter;
      smooth.minFilter = THREE.LinearMipmapLinearFilter;
      smooth.generateMipmaps = true;
      smooth.anisotropy = 8;
      smooth.needsUpdate = true;
      const glossy = id === 'tileFloor' || id === 'tileWall' || id === 'kitchenWall';
      m = new THREE.MeshStandardMaterial({ map: smooth, bumpMap: smooth, bumpScale: glossy ? 0.8 : 1.4, roughness: glossy ? 0.3 : 0.75 });
    }
    lit(m, o);
    if (!probe) this.surf.set(id, m);
    return m;
  }

  /** Box faces cut into cells, so stored light has somewhere to live. */
  private solidFaces(s: SolidDef, sides: boolean, id: TextureId, cell: number): THREE.BufferGeometry {
    const [x0, y0, z0] = s.min;
    const [x1, y1, z1] = s.max;
    const [tw, th] = this.uvScale(id, s);
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const face = (o: V3, u: V3, v: V3, n: V3, lu: number, lv: number, uvOf: (p: V3) => [number, number]): void => {
      const nu = Math.max(1, Math.round(lu / cell));
      const nv = Math.max(1, Math.round(lv / cell));
      const base = pos.length / 3;
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const a = (i / nu) * lu;
          const b = (j / nv) * lv;
          const p: V3 = [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b];
          pos.push(...p);
          nor.push(...n);
          const [s0, t0] = uvOf(p);
          uv.push(s0 / tw, t0 / th);
        }
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = base + j * (nu + 1) + i;
          idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1);
        }
    };
    const X = x1 - x0;
    const Y = y1 - y0;
    const Z = z1 - z0;
    if (sides) {
      face([x0, y0, z1], [1, 0, 0], [0, 1, 0], [0, 0, 1], X, Y, (p) => [p[0], p[1]]);
      face([x1, y0, z0], [-1, 0, 0], [0, 1, 0], [0, 0, -1], X, Y, (p) => [-p[0], p[1]]);
      face([x1, y0, z1], [0, 0, -1], [0, 1, 0], [1, 0, 0], Z, Y, (p) => [-p[2], p[1]]);
      face([x0, y0, z0], [0, 0, 1], [0, 1, 0], [-1, 0, 0], Z, Y, (p) => [p[2], p[1]]);
      if (y0 > 0.5) face([x0, y0, z0], [1, 0, 0], [0, 0, 1], [0, -1, 0], X, Z, (p) => [p[0], p[2]]);
    } else face([x0, y1, z1], [1, 0, 0], [0, 0, -1], [0, 1, 0], X, Z, (p) => [p[0], -p[2]]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }

  // ------------------------------------------------------------- build
  build(level: LevelData): void {
    const lamps: Lamp[] = [];
    const piles = { solid: new Map<string, Pile>(), glow: new Map<string, Pile>(), lantern: new Map<string, Pile>(), pane: new Map<string, Pile>(), picture: new Map<string, Pile>() };
    // Scenery is kept in blocks of street, so whatever is out of view is skipped.
    const push = (m: Map<string, Pile>, key: string, tag: string, g: THREE.BufferGeometry): void => {
      const a = g.getAttribute('position');
      const k = `${key}|${tag}|${Math.floor(a.getX(0) / 20)},${Math.floor(a.getZ(0) / 15)}`;
      let p = m.get(k);
      if (!p) m.set(k, (p = { parts: [], tag }));
      p.parts.push(g);
    };
    const bin: Bin = {
      solid: (g, tag = '') => push(piles.solid, 'parts', tag, g),
      glow: (g, tag = '') => push(piles.glow, 'glow', tag, g),
      lantern: (g, tag = '') => push(piles.lantern, 'lantern', tag, g),
      pane: (g, on, tag = '') => {
        if (on) {
          const q = g.getAttribute('uv');
          const p = g.getAttribute('position');
          const n = Math.abs(Math.round(p.getX(0) * 7 + p.getZ(0) * 3 + p.getY(0) * 5)) % 4;
          for (let i = 0; i < q.count; i++) q.setX(i, (q.getX(i) + n) / 4);
        }
        push(piles.pane, on ? 'lit' : 'dark', tag, g);
      },
      picture: (g, key, tag = '') => push(piles.picture, key, tag, g),
      halo: (p, size, color, a) => this.halos.push({ p: [...p], size, color, a }),
      lamp: (l) => lamps.push(l),
      steam: (p) => this.vents.push({ x: p[0], y: p[1], z: p[2] }),
    };
    buildDecor(bin, level.decor);
    dressAlley(bin);
    cityBlocks(bin);
    for (const l of level.ladders) {
      const g = [-0.3, 0.3].map((o) => rod(stuff('#b8862c', 0.45, 0.5), [l.x + o, l.y0, l.z], [l.x + o, l.y1 + 0.1, l.z], 0.035, 10));
      for (let y = l.y0 + 0.25; y < l.y1; y += 0.34) g.push(rod(stuff('#c89a3c', 0.4, 0.5), [l.x - 0.3, y, l.z], [l.x + 0.3, y, l.z], 0.022, 8));
      bin.solid(join(g));
    }

    // The restaurant had no ceiling in the PS1 picture. Real light needs one.
    const solids: SolidDef[] = [
      ...level.solids,
      { min: [52, 6.8, -42.6], max: [78.2, 7.1, -30], tex: 'planks', topTex: 'roof', ghost: true },
    ];
    for (let x = 54; x < 78; x += 3) bin.solid(slab(WOOD, 0.2, 0.26, 12, [x, 6.68, -36.2], undefined, 0.03));

    const surfaces = new Map<string, Pile & { id: TextureId }>();
    for (const s of solids) {
      if (s.hidden) continue;
      const side = s.tex ?? 'concrete';
      const top = s.topTex ?? side;
      if (side === 'awning' || side === 'awningGreen') {
        this.awning(bin, s, side === 'awning' ? '#a3262a' : '#1f6a4c');
        continue;
      }
      if (side === 'crate') {
        const w = s.max[0] - s.min[0];
        const c = crateGeometry(w, s.max[1] - s.min[1], s.max[2] - s.min[2]);
        push(piles.picture, 'crate', s.tag ?? '', c.translate((s.min[0] + s.max[0]) / 2, s.min[1], (s.min[2] + s.max[2]) / 2));
        continue;
      }
      const cell = s.ghost ? 1.4 : 0.6;
      const add = (id: TextureId, sides: boolean): void => {
        const k = `${id}|${s.tag ?? ''}|${sides ? 's' : 't'}|${Math.floor(s.min[0] / 24)}`;
        let p = surfaces.get(k);
        if (!p) surfaces.set(k, (p = { parts: [], tag: s.tag ?? '', id }));
        p.parts.push(this.solidFaces(s, sides, id, cell));
      };
      add(side, true);
      add(top, false);
    }

    this.light = new LightField(solids, lamps);
    const put = (g: THREE.BufferGeometry, m: THREE.Material, tag: string, cast: boolean, receive = true): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = cast;
      o.receiveShadow = receive;
      o.matrixAutoUpdate = false;
      this.root.add(o);
      if (tag) this.tags.set(tag, [...(this.tags.get(tag) ?? []), o]);
      return o;
    };
    for (const p of surfaces.values()) {
      const o = put(this.light.bake(mergeGeometries(p.parts)), this.surface(p.id), p.tag, p.id !== 'water');
      if (SURFACES[p.id]?.wet) this.ground.push(o);
    }
    const parts = lit(new THREE.MeshStandardMaterial({ vertexColors: true }), { parts: true });
    for (const p of piles.solid.values()) put(this.light.bake(mergeGeometries(p.parts), undefined, 13, 0.22), parts, p.tag, true);
    const glow = hazed(new THREE.MeshBasicMaterial({ vertexColors: true }));
    for (const p of piles.glow.values()) put(mergeGeometries(p.parts), glow, p.tag, false, false);
    const paper = new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY; varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = normal; vV = cameraPosition - w.xyz; vY = normal.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: LANTERN_FRAG, uniforms: shared as unknown as Record<string, THREE.IUniform>,
    });
    for (const p of piles.lantern.values()) put(mergeGeometries(p.parts), paper, p.tag, false, false);
    const warm = hazed(new THREE.MeshBasicMaterial({ map: litPane(), color: new THREE.Color(1.75, 1.5, 1.35) }));
    const glass = lit(new THREE.MeshStandardMaterial({ color: '#141824', roughness: 0.08, metalness: 0.3 }));
    for (const [k, p] of piles.pane) {
      const g = mergeGeometries(p.parts);
      if (k.startsWith('lit')) put(g, warm, p.tag, false, false);
      else put(this.light.bake(g, undefined, 13), glass, p.tag, false);
    }
    for (const [k, p] of piles.picture) {
      const key = k.split('|')[0]!;
      const m = key === 'crate' ? crateMaterial() : lit(new THREE.MeshStandardMaterial({ map: posterPicture(Number(key.slice(6))), roughness: 0.85 }), { weather: 0.4 });
      put(this.light.bake(mergeGeometries(p.parts), undefined, 20), m, p.tag, key === 'crate');
    }
    this.root.add(this.sky, this.band);
  }

  private awning(b: Bin, s: SolidDef, color: string): void {
    const w = s.max[0] - s.min[0];
    const d = s.max[2] - s.min[2];
    const top = s.max[1] + 0.012;
    const cx = (s.min[0] + s.max[0]) / 2;
    const cz = (s.min[2] + s.max[2]) / 2;
    // Flat on top, because Jack stands on it; the cloth hangs over the open edges.
    const along = d > w;
    const m = new THREE.Matrix4().makeRotationY(along ? Math.PI / 2 : 0).setPosition(along ? s.min[0] : cx, top, along ? cz : s.min[2]);
    clothRoof(b, along ? d : w, along ? w : d, color, m, s.tag ?? '', 0.02, 0.34);
    b.solid(join([
      slab(IRON, w - 0.1, 0.05, 0.05, [cx, top - 0.14, s.max[2] - 0.06]), slab(IRON, w - 0.1, 0.05, 0.05, [cx, top - 0.14, s.min[2] + 0.06]),
      slab(IRON, 0.05, 0.05, d - 0.1, [s.min[0] + 0.06, top - 0.14, cz]), slab(IRON, 0.05, 0.05, d - 0.1, [s.max[0] - 0.06, top - 0.14, cz]),
    ]), s.tag ?? '');
  }

  // ------------------------------------------------------------- moving things
  /** Registers something that moves; its light is refreshed a few times a second. */
  track(at: Vec3): ProbeLight {
    const probe = newProbe();
    this.light.probe(at, probe);
    const e = { probe, at, last: NaN, next: newProbe(), wait: this.probes.size % 8 };
    this.light.probe(at, e.next);
    this.probes.add(e);
    return probe;
  }
  untrackAll(): void {
    this.probes.clear();
  }
  untrack(p: ProbeLight): void {
    for (const e of this.probes) if (e.probe === p) this.probes.delete(e);
  }

  private follow(dt: number): void {
    const k = 1 - Math.exp(-dt * 9);
    for (const e of this.probes) {
      if (--e.wait < 0) {
        e.wait = 7;
        const now = e.at.x + e.at.y * 3 + e.at.z * 7;
        if (!(Math.abs(now - e.last) < 0.05)) {
          e.last = now;
          this.light.probe({ x: e.at.x, y: e.at.y + 0.9, z: e.at.z }, e.next);
        }
      }
      for (let i = 0; i < 6; i++) {
        e.probe.cube[i]!.lerp(e.next.cube[i]!, k);
        e.probe.sky[i]! += (e.next.sky[i]! - e.probe.sky[i]!) * k;
      }
      e.probe.keyColor.lerp(e.next.keyColor, k);
      e.probe.keyDir.lerp(e.next.keyDir, k);
    }
  }

  /** Smooth sculpted body for a character standing at `at`. */
  body(look: Look, at: Vec3): ModernBody {
    const probe = this.track(at);
    return {
      geometry: personGeometry(look.key),
      material: lit(new THREE.MeshStandardMaterial({ vertexColors: true }), { parts: true, body: true, probe }),
      inverses: bindInverses,
      shoulder: SHOULDER,
      weapon: (kind) => this.weaponMesh(kind, probe),
      release: () => this.untrack(probe),
    };
  }

  propMesh(kind: 'crate' | 'panel' | 'barricade' | 'table', probe: ProbeLight): THREE.Object3D {
    const mk = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      return o;
    };
    if (kind === 'crate') return mk(once('crate', () => crateGeometry(1.05, 1.05, 1.05)), crateMaterial(probe));
    if (kind === 'panel') return mk(once('panel', () => crateGeometry(0.22, 1.12, 1.86)), crateMaterial(probe));
    const m = this.partsMaterial(probe);
    if (kind === 'barricade') return mk(once('barricade', barricade), m);
    return mk(once('table', table), m);
  }
  partsMaterial(probe: ProbeLight): THREE.MeshStandardMaterial {
    return lit(new THREE.MeshStandardMaterial({ vertexColors: true }), { parts: true, probe });
  }
  weaponMesh(kind: WeaponKind, probe: ProbeLight): THREE.Mesh {
    const m = new THREE.Mesh(once(`w${kind}`, () => weapon(kind)), this.partsMaterial(probe));
    m.castShadow = true;
    return m;
  }
  gateMesh(s: SolidDef, id: TextureId, probe: ProbeLight): THREE.Mesh {
    const g = this.solidFaces(s, true, id, 4);
    const m = new THREE.Mesh(g, this.surface(id, probe));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  crateMesh(w: number, h: number, d: number, probe: ProbeLight): THREE.Mesh {
    const m = new THREE.Mesh(crateGeometry(w, h, d).translate(0, -h / 2, 0), crateMaterial(probe));
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // ------------------------------------------------------------- each frame
  update(dt: number, cam: THREE.Camera): void {
    shared.uTime.value += dt;
    this.follow(dt);
    this.sky.position.copy(cam.position);
    this.sky.updateMatrixWorld();
    this.band.position.set(cam.position.x, cam.position.y * 0.75 + 24, cam.position.z);
    this.band.updateMatrixWorld();
  }

  /** Draw the scene upside down into the mirror that wet ground looks into. */
  reflect(scene: THREE.Scene, cam: THREE.PerspectiveCamera, planeY: number, hide: THREE.Object3D[]): void {
    const v = this.mirrorCam;
    const p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    if (p.y <= planeY + 0.1) {
      shared.uMirrorPlane.value.y = 0;
      return;
    }
    shared.uMirrorPlane.value.set(planeY, 1);
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const look = p.clone().add(dir);
    v.position.set(p.x, 2 * planeY - p.y, p.z);
    v.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    v.up.y *= -1;
    v.lookAt(look.x, 2 * planeY - look.y, look.z);
    v.near = cam.near;
    v.far = cam.far;
    v.updateMatrixWorld();
    v.projectionMatrix.copy(cam.projectionMatrix);
    shared.uMirrorMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // Tilt the near plane onto the ground, so nothing below it shows.
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY).applyMatrix4(v.matrixWorldInverse);
    const c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    const e = v.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(c.x) + e[8]!) / e[0]!, (Math.sign(c.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
    c.multiplyScalar(2 / c.dot(q));
    e[2] = c.x;
    e[6] = c.y;
    e[10] = c.z + 1 - 0.003;
    e[14] = c.w;
    const was = [...this.ground, ...hide].map((o) => [o, o.visible] as const);
    for (const [o] of was) o.visible = false;
    const auto = this.gl.shadowMap.autoUpdate;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.setRenderTarget(this.mirror);
    this.gl.clear();
    this.gl.render(scene, v);
    this.gl.shadowMap.autoUpdate = auto;
    for (const [o, on] of was) o.visible = on;
  }

  /** Skip the mirror: puddles then reflect the stored sky picture instead. */
  stillWater(): void {
    shared.uMirrorPlane.value.y = 0;
  }

  resize(w: number, h: number): void {
    this.mirror.setSize(Math.round(w * 0.5), Math.round(h * 0.5));
  }
}

// ---------------------------------------------------------------- shared shapes
const shapes = new Map<string, THREE.BufferGeometry>();
const once = (k: string, f: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let g = shapes.get(k);
  if (!g) shapes.set(k, (g = f()));
  return g;
};

function crateMaterial(probe?: ProbeLight): THREE.MeshStandardMaterial {
  const p = photo('raw_plank_wall');
  const m = new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.normalMap, roughnessMap: p.arm, color: '#d8a878', vertexColors: true });
  m.normalScale.setScalar(1.3);
  return lit(m, probe ? { probe } : {});
}

/** Slatted wooden crate, base at y = 0. */
export function crateGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  let n = 0;
  const board = (x: number, y: number, z: number, p: V3, shade: number, vertical = false, rot?: V3): void => {
    const g = chamfer(x, y, z, 0.012);
    const uv = g.getAttribute('uv');
    const off = (n++ * 0.37) % 1;
    // Grain runs along the board
    for (let i = 0; i < uv.count; i++) vertical ? uv.setXY(i, uv.getY(i) * 0.5 + off, uv.getX(i) * 0.5 + off * 3) : uv.setXY(i, uv.getX(i) * 0.5 + off, uv.getY(i) * 0.5 + off * 3);
    const c = new Float32Array(g.getAttribute('position').count * 3).fill(shade);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    out.push(place(g, p, rot));
  };
  const t = Math.min(0.05, w * 0.2);
  const f = Math.min(0.13, h * 0.16);
  board(w - t * 1.6, h - 0.02, d - t * 1.6, [0, h / 2, 0], 0.42);
  const rows = Math.max(3, Math.round(h / 0.2));
  const rh = h / rows;
  for (let i = 0; i < rows; i++) {
    const s = 0.72 + ((i * 7 + 3) % 5) * 0.06;
    for (const k of [1, -1]) {
      if (w > 0.4) board(w - t * 0.8, rh - 0.014, t * 0.5, [0, (i + 0.5) * rh, k * (d / 2 - t * 0.72)], s);
      board(t * 0.5, rh - 0.014, d - t * 0.8, [k * (w / 2 - t * 0.72), (i + 0.5) * rh, 0], s + 0.04);
    }
  }
  const lids = Math.max(1, Math.round(w / 0.21));
  for (let i = 0; i < lids; i++) board(w / lids - 0.014, t * 0.6, d - 0.01, [-w / 2 + ((i + 0.5) * w) / lids, h - t * 0.32, 0], 0.85 + (i % 3) * 0.06, true);
  for (const k of [1, -1]) {
    for (const y of [f / 2, h - f / 2]) {
      if (w > 0.4) board(w, f, t * 0.55, [0, y, k * (d / 2 - t * 0.1)], 1);
      board(t * 0.55, f, d, [k * (w / 2 - t * 0.1), y, 0], 1);
    }
    for (const j of [1, -1]) {
      if (w > 0.4) board(f, h - f * 2, t * 0.55, [j * (w / 2 - f / 2), h / 2, k * (d / 2 - t * 0.1)], 0.94, true);
      board(t * 0.55, h - f * 2, f, [k * (w / 2 - t * 0.1), h / 2, j * (d / 2 - f / 2)], 0.94, true);
    }
    const L = Math.hypot(h - f * 2, (w > 0.4 ? w : d) - f * 2);
    const a = Math.atan2(h - f * 2, (w > 0.4 ? w : d) - f * 2);
    if (w > 0.4) board(L, f * 0.85, t * 0.4, [0, h / 2, k * (d / 2 - t * 0.2)], 0.98, false, [0, 0, a * k]);
    board(t * 0.4, f * 0.85, Math.hypot(h - f * 2, d - f * 2), [k * (w / 2 - t * 0.2), h / 2, 0], 0.98, false, [Math.atan2(h - f * 2, d - f * 2) * k, 0, 0]);
  }
  return mergeGeometries(out);
}

function barricade(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  for (const y of [0.86, 0.42]) {
    // Slanted stripes, built as thin plates on a board
    g.push(slab(stuff('#e8e2d6', 0.45), 1.7, 0.28, 0.05, [0, y, 0], undefined, 0.012));
    for (let i = 0; i < 6; i++) {
      for (const s of [1, -1]) {
        const p = new THREE.PlaneGeometry(0.15, 0.27);
        const q = p.getAttribute('position');
        for (let k = 0; k < 4; k++) q.setX(k, q.getX(k) + q.getY(k) * 0.55 * s);
        if (s < 0) p.rotateY(Math.PI);
        g.push(place(part(p, stuff('#e0560f', 0.4)), [-0.7 + i * 0.28, y, s * 0.0265]));
      }
    }
  }
  for (const x of [-0.7, 0.7]) {
    for (const s of [1, -1]) g.push(slab(stuff('#3a3a40', 0.5, 0.6), 0.05, 1.1, 0.05, [x, 0.52, s * 0.13], [-0.24 * s, 0, 0]));
    g.push(slab(stuff('#e0560f', 0.5), 0.12, 0.05, 0.12, [x * 0.9, 1.04, 0]));
    g.push(lathe(stuff('#ffb020', 0.2), [[0, 0], [0.075, 0], [0.085, 0.02], [0.085, 0.1], [0.05, 0.14], [0, 0.15]], 18, [x * 0.9, 1.06, 0]));
  }
  return join(g);
}

function table(): THREE.BufferGeometry {
  const china = stuff('#e8ece8', 0.18);
  const g = [
    slab(LACQUER, 1.9, 0.07, 1.25, [0, 0.79, 0], undefined, 0.025),
    slab(stuff('#e8d8b8', 0.8), 1.66, 0.012, 1.02, [0, 0.83, 0]),
    slab(stuff('#6a1014', 0.35), 1.7, 0.13, 1.06, [0, 0.69, 0]),
  ];
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) g.push(lathe(LACQUER, [[0, 0], [0.045, 0], [0.05, 0.05], [0.036, 0.12], [0.05, 0.6], [0.06, 0.68], [0, 0.68]], 14, [x * 0.8, 0, z * 0.5]));
  const bowl = (x: number, z: number, food: string): void => {
    g.push(lathe(china, [[0.06, 0], [0.07, 0.015], [0.15, 0.06], [0.17, 0.085], [0.16, 0.085], [0.13, 0.055], [0, 0.05]], 24, [x, 0.836, z]));
    g.push(place(part(new THREE.SphereGeometry(0.13, 16, 8).scale(1, 0.35, 1), stuff(food, 0.5)), [x, 0.895, z]));
  };
  bowl(-0.45, 0.1, '#c87a2c');
  bowl(0.55, 0.15, '#5f8a3a');
  const pot = stuff('#1f6a5c', 0.15);
  g.push(lathe(pot, [[0, 0], [0.07, 0], [0.11, 0.06], [0.1, 0.12], [0.06, 0.15], [0.03, 0.165], [0.018, 0.19], [0, 0.19]], 22, [0.1, 0.836, -0.15]));
  g.push(tube(pot, [[0.19, 0.89, -0.15], [0.26, 0.92, -0.15], [0.29, 0.98, -0.15]], 0.016, 8, true));
  g.push(place(part(new THREE.TorusGeometry(0.05, 0.01, 8, 16, Math.PI), pot), [0.1, 1.0, -0.15]));
  for (const x of [-0.18, -0.15]) g.push(rod(WOOD, [x, 0.845, 0.1], [x + 0.05, 0.845, 0.36], 0.005, 5));
  return join(g);
}

function weapon(kind: WeaponKind): THREE.BufferGeometry {
  switch (kind) {
    case 'pan':
      return join([
        lathe(WOOD, [[0, 0.05], [0.017, 0.045], [0.02, -0.06], [0.014, -0.16], [0, -0.16]], 12),
        rod(STEEL, [0, -0.15, 0], [0, -0.22, 0], 0.012, 8),
        place(join([lathe(stuff('#24262c', 0.3, 0.75), [[0, -0.02], [0.17, -0.02], [0.21, 0.03], [0.218, 0.032], [0.18, -0.03], [0, -0.035]], 30)]), [0, -0.4, 0], [Math.PI / 2, 0, 0]),
      ]);
    case 'pot':
      return join([
        lathe(STEEL, [[0, -0.43], [0.17, -0.43], [0.185, -0.41], [0.19, -0.18], [0.205, -0.165], [0.19, -0.17], [0.175, -0.4], [0, -0.41]], 30),
        ...[1, -1].map((s) => place(part(new THREE.TorusGeometry(0.045, 0.011, 8, 16, Math.PI), stuff('#a01c20', 0.4)), [s * 0.19, -0.23, 0], [0, 0, (-s * Math.PI) / 2])),
      ]);
    case 'broom':
      return join([
        rod(stuff('#a87440', 0.6), [0, 0.28, 0], [0, -0.98, 0], 0.017, 10),
        lathe(LACQUER, [[0.02, 0.05], [0.05, 0.02], [0.065, -0.06]], 14, [0, -1, 0]),
        ...Array.from({ length: 26 }, (_, i) => {
          const a = i * 2.4;
          const r = 0.04 + (i % 5) * 0.012;
          return rod(stuff(i % 2 ? '#c9a24a' : '#b0883a', 0.9), [Math.cos(a) * r, -1.05, Math.sin(a) * r], [Math.cos(a) * r * 2.1, -1.36 - (i % 3) * 0.02, Math.sin(a) * r * 2.1], 0.011, 4);
        }),
        place(part(new THREE.TorusGeometry(0.095, 0.006, 5, 20), GOLD), [0, -1.14, 0], [Math.PI / 2, 0, 0]),
      ]);
    case 'chair': {
      const g = [slab(LACQUER, 0.44, 0.045, 0.44, [0, -0.45, 0], undefined, 0.016), slab(stuff('#b8863c', 0.8), 0.36, 0.03, 0.36, [0, -0.42, 0], undefined, 0.012)];
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) g.push(rod(LACQUER, [x * 0.19, -0.9, z * 0.19], [x * 0.18, -0.46, z * 0.18], 0.02, 10));
      for (const x of [-1, 1]) g.push(rod(LACQUER, [x * 0.18, -0.46, -0.18], [x * 0.17, 0.06, -0.23], 0.019, 10));
      g.push(tube(LACQUER, [[-0.21, 0.05, -0.24], [0, 0.09, -0.25], [0.21, 0.05, -0.24]], 0.024, 10, true), slab(LACQUER, 0.11, 0.42, 0.018, [0, -0.2, -0.21], [0.09, 0, 0]));
      for (const z of [-0.18, 0.18]) g.push(rod(LACQUER, [-0.18, -0.75, z], [0.18, -0.75, z], 0.012, 8));
      return join(g);
    }
  }
}
export { ZINC };
