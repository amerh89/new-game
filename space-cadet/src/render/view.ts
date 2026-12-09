import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  walls, inserts, RAMPS, BUMPERS, SLINGS, FLIPPERS, FLIPPER_LEN, DROPS, STANDUPS, SATELLITE,
  SPINNER, GATE, ORBIT_GATE, PLUNGER, BLACK_HOLE, offsetPath, type WallDef,
} from '../table/layout';
import { BALL_RADIUS, type Ball } from '../physics/world';
import type { Game, GameEvent } from '../game/game';
import { THEMES, BALL_SKINS, type Quality, type CameraMode, type Theme, type BallSkin } from '../game/profile';
import {
  drawPlayfield, canvasTexture, drawBackglass, drawApron, drawBumperCap, drawStripes, drawSky,
  drawRoughness, PF, PF_W, PF_H,
} from './textures';
import { Particles, Rings, Popups } from './particles';

function disposeMaterial(m: THREE.Material) {
  for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
  if (m instanceof THREE.ShaderMaterial)
    for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose();
  m.dispose();
}

const TILT = 0.105;
const UP = new THREE.Vector3(0, 1, 0); // visual playfield incline (rad)
const CX = 27;
const CY = 55;

/** table coords -> table-group local coords */
export function tp(x: number, y: number, h = 0, out = new THREE.Vector3()) {
  return out.set(x - CX, h, CY - y);
}

interface QualityPreset {
  pixelRatio: number;
  shadows: number;
  bloom: boolean;
  samples: number;
  ao: boolean;
  cube: number;
  cubeEvery: number;
  particles: number;
  texRes: number;
  trail: boolean;
}

const PRESETS: Record<Quality, QualityPreset> = {
  low: { pixelRatio: 1, shadows: 0, bloom: false, samples: 0, ao: false, cube: 0, cubeEvery: 0, particles: 300, texRes: 1024, trail: false },
  medium: { pixelRatio: 1.5, shadows: 1024, bloom: true, samples: 2, ao: false, cube: 0, cubeEvery: 0, particles: 700, texRes: 1536, trail: false },
  high: { pixelRatio: 2, shadows: 2048, bloom: true, samples: 4, ao: false, cube: 128, cubeEvery: 2, particles: 1400, texRes: 2048, trail: true },
  ultra: { pixelRatio: 2.5, shadows: 4096, bloom: true, samples: 4, ao: true, cube: 256, cubeEvery: 1, particles: 2400, texRes: 2048, trail: true },
};

/** Drawing-buffer scale: quality cap × dynamic resolution, never above the display. */
export function targetPixelRatio(quality: Quality, dynamicScale: number, deviceRatio = 1) {
  return Math.min(deviceRatio, PRESETS[quality].pixelRatio) * dynamicScale;
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    vignette: { value: 0.9 },
    slowmo: { value: 0 },
    flash: { value: 0 },
    flashColor: { value: new THREE.Color(1, 1, 1) },
    aberration: { value: 0.0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float vignette; uniform float slowmo; uniform float flash; uniform vec3 flashColor; uniform float aberration;
    varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5;
      float ab = aberration + slowmo * 0.004;
      vec4 c;
      c.r = texture2D(tDiffuse, vUv + d * ab).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - d * ab).b;
      c.a = 1.0;
      float lum = dot(c.rgb, vec3(0.299,0.587,0.114));
      c.rgb = mix(c.rgb, vec3(lum) * vec3(0.85,0.95,1.2), slowmo * 0.45);
      float v = smoothstep(0.85, 0.25, length(d) * (1.0 + slowmo * 0.35));
      c.rgb *= mix(1.0, v, vignette);
      c.rgb += flashColor * flash;
      gl_FragColor = c;
    }`,
};

interface BallView {
  mesh: THREE.Mesh;
  h: number;
  quat: THREE.Quaternion;
  shadow: THREE.Mesh;
  glow?: THREE.Mesh;
  fade: number;
}

export class TableView {
  /** The react-three-fiber WebGLRenderer. This view does not own the context. */
  renderer!: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  camera!: THREE.PerspectiveCamera;
  table = new THREE.Group();
  root = new THREE.Group();
  game!: Game;
  theme: Theme = THEMES[0];
  skin: BallSkin = BALL_SKINS[0];
  quality: Quality = 'high';
  preset: QualityPreset = PRESETS.high;
  cameraMode: CameraMode = 'classic';
  composer: EffectComposer | null = null;
  bloom: UnrealBloomPass | null = null;
  grade: ShaderPass | null = null;
  gtao: GTAOPass | null = null;
  particles!: Particles;
  rings = new Rings(18);
  popups = new Popups(10);
  cubeRT: THREE.WebGLCubeRenderTarget | null = null;
  cubeCam: THREE.CubeCamera | null = null;
  envRT: THREE.WebGLRenderTarget | null = null;
  pmrem!: THREE.PMREMGenerator;

  private disposables: { dispose(): void }[] = [];
  private themeObjects = new THREE.Group();
  private balls = new Map<number, BallView>();
  private ballMat!: THREE.MeshPhysicalMaterial;
  private ballGlowMat!: THREE.MeshBasicMaterial;
  private ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 48, 32);
  private flippers: THREE.Group[] = [];
  private bumpers: { group: THREE.Group; cap: THREE.Mesh; capMat: THREE.MeshStandardMaterial; body: THREE.MeshPhysicalMaterial; skirt: THREE.Mesh; ring: THREE.Mesh }[] = [];
  private slingMats: THREE.MeshPhysicalMaterial[] = [];
  private slingRubbers: THREE.Mesh[] = [];
  private drops: { mesh: THREE.Mesh; y: number }[] = [];
  private standups: THREE.Mesh[] = [];
  private standupMats: THREE.MeshStandardMaterial[] = [];
  private satMat!: THREE.MeshStandardMaterial;
  private spinner!: THREE.Object3D;
  private gate!: THREE.Object3D;
  private orbitGate!: THREE.Object3D;
  private plunger!: THREE.Group;
  private plungerSpring!: THREE.Mesh;
  private kickback!: THREE.Mesh;
  private kickbackT = 0;
  private insertMeshes = new Map<string, { mesh: THREE.InstancedMesh; index: number; color: THREE.Color }>();
  private insertInstanced: THREE.InstancedMesh[] = [];
  private rampLedTex: THREE.Texture[] = [];
  private rampLedMats: THREE.MeshBasicMaterial[] = [];
  private tubeRings: THREE.Mesh[] = [];
  private holeMat!: THREE.ShaderMaterial;
  private holeBeam!: THREE.Mesh;
  private neonMats: THREE.MeshBasicMaterial[] = [];
  private keyLight!: THREE.DirectionalLight;
  private flashLight!: THREE.PointLight;
  private themeLights: THREE.PointLight[] = [];
  private hemi!: THREE.HemisphereLight;
  private playfieldMat!: THREE.MeshPhysicalMaterial;
  private backglassMat!: THREE.MeshBasicMaterial;
  private apronMat!: THREE.MeshStandardMaterial;
  private sky!: THREE.Mesh;
  private backbox: THREE.Object3D | null = null;

  // camera state
  private camTarget = new THREE.Vector3();
  private camBasePos = new THREE.Vector3();
  private follow = 0;
  shake = 0;
  private shakeDir = 0;
  slowmoAmt = 0;
  private flash = 0;
  private flashColor = new THREE.Color();
  private frame = 0;
  private width = 1;
  private height = 1;
  safeTop = 0;
  safeBottom = 0;
  dynamicScale = 1;
  private time = 0;
  private rampColors = RAMPS.map((r) => new THREE.Color(r.color));
  private tmpColor = new THREE.Color();

  /**
   * Attach to the renderer, scene and camera owned by a react-three-fiber Canvas.
   * Call build() afterwards. dispose() removes everything this view added.
   */
  mount(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.root.add(this.table);
    this.table.rotation.x = TILT;
    scene.add(this.root);
    scene.add(this.themeObjects);
    scene.fog = new THREE.FogExp2(0x020308, 0.0025);
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
  }

  // ---------------------------------------------------------------------------
  // building
  // ---------------------------------------------------------------------------

  build(theme: Theme, quality: Quality, skin: BallSkin) {
    this.theme = theme;
    this.skin = skin;
    this.quality = quality;
    this.preset = PRESETS[quality];
    this.buildLights();
    this.buildEnvironment();
    this.buildPlayfield();
    this.buildWalls();
    this.buildCabinet();
    this.buildBumpers();
    this.buildSlings();
    this.buildFlippers();
    this.buildTargets();
    this.buildRamps();
    this.buildBlackHole();
    this.buildMechanics();
    this.buildInserts();
    this.buildBallMaterial();
    this.particles = new Particles(this.preset.particles, this.renderer.getPixelRatio());
    this.table.add(this.particles.points, this.rings.group, this.popups.group);
    this.applyQuality(quality, true);
  }

  private std(params: THREE.MeshStandardMaterialParameters) {
    const m = new THREE.MeshStandardMaterial(params);
    this.disposables.push(m);
    return m;
  }
  private phys(params: THREE.MeshPhysicalMaterialParameters) {
    const m = new THREE.MeshPhysicalMaterial(params);
    this.disposables.push(m);
    return m;
  }

  private buildLights() {
    this.hemi = new THREE.HemisphereLight(0x8fa8ff, 0x0a0710, 0.55);
    this.scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-18, 90, 45);
    key.target.position.set(0, 0, -4);
    key.castShadow = true;
    const sc = key.shadow.camera;
    sc.left = -40;
    sc.right = 40;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 10;
    sc.far = 220;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.04;
    key.shadow.radius = 3;
    this.table.add(key, key.target);
    this.keyLight = key;
    const fill = new THREE.DirectionalLight(0xbfd0ff, 0.45);
    fill.position.set(30, 40, 60);
    this.table.add(fill);

    const positions: [number, number, number][] = [[6, 30, 14], [48, 30, 14], [25, 86, 16], [25, 62, 10]];
    for (const p of positions) {
      const l = new THREE.PointLight(0xffffff, 60, 55, 1.6);
      tp(p[0], p[1], p[2], l.position);
      this.table.add(l);
      this.themeLights.push(l);
    }
    this.flashLight = new THREE.PointLight(0xffffff, 0, 30, 1.5);
    this.table.add(this.flashLight);
  }

  private buildEnvironment() {
    // sky dome
    const skyTex = canvasTexture(drawSky(this.theme), true, 1);
    skyTex.mapping = THREE.EquirectangularReflectionMapping;
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), skyMat);
    this.scene.add(this.sky);
    this.rebuildEnvMap();
  }

  /** neon "studio" environment used for all PBR reflections */
  private rebuildEnvMap() {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x030409);
    const box = new THREE.Mesh(new THREE.BoxGeometry(100, 60, 100), new THREE.MeshBasicMaterial({ color: 0x06070d, side: THREE.BackSide }));
    env.add(box);
    const panel = (w: number, h: number, color: THREE.ColorRepresentation, intensity: number, pos: [number, number, number], rot: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.rotation.set(...rot);
      env.add(m);
    };
    panel(40, 18, 0xffffff, 1.3, [0, 29, 0], [Math.PI / 2, 0, 0]);
    panel(70, 3, this.theme.primary, 2.2, [-48, 6, 0], [0, Math.PI / 2, 0]);
    panel(70, 3, this.theme.accent, 2.2, [48, 6, 0], [0, -Math.PI / 2, 0]);
    panel(60, 4, this.theme.secondary, 2, [0, 10, -48], [0, 0, 0]);
    panel(30, 2, 0xffe6c0, 1.2, [0, 4, 48], [0, Math.PI, 0]);
    panel(8, 30, 0xffffff, 1, [-30, 12, -30], [0, Math.PI / 4, 0]);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(env, 0.02);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.75;
    env.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }

  private buildPlayfield() {
    // playfield board with a real hole cut for the black hole
    const shape = new THREE.Shape();
    shape.moveTo(PF.x0 - CX, PF.y0 - CY);
    shape.lineTo(PF.x1 - CX, PF.y0 - CY);
    shape.lineTo(PF.x1 - CX, PF.y1 - CY);
    shape.lineTo(PF.x0 - CX, PF.y1 - CY);
    shape.closePath();
    const hole = new THREE.Path();
    hole.absarc(BLACK_HOLE.x - CX, BLACK_HOLE.y - CY, BLACK_HOLE.r + 0.35, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geo = new THREE.ShapeGeometry(shape, 48);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + CX - PF.x0) / PF_W, (pos.getY(i) + CY - PF.y0) / PF_H);
    }
    geo.rotateX(-Math.PI / 2);
    const map = canvasTexture(drawPlayfield(this.theme, this.preset.texRes), true, this.renderer.capabilities.getMaxAnisotropy());
    const rough = canvasTexture(drawRoughness(512), false, 4);
    rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
    rough.repeat.set(4, 8);
    this.playfieldMat = this.phys({
      map, roughness: 0.5, roughnessMap: rough, metalness: 0.1, clearcoat: 0.55, clearcoatRoughness: 0.12,
      envMapIntensity: 0.45,
    });
    const pf = new THREE.Mesh(geo, this.playfieldMat);
    pf.receiveShadow = true;
    this.table.add(pf);
    // underside base so the hole and drop slots have depth
    const under = new THREE.Mesh(new THREE.PlaneGeometry(PF_W, PF_H), this.std({ color: 0x050507, roughness: 1 }));
    under.rotation.x = -Math.PI / 2;
    under.position.set((PF.x0 + PF.x1) / 2 - CX, -3.2, CY - (PF.y0 + PF.y1) / 2);
    this.table.add(under);
  }

  private wallGeometry(wd: WallDef, extraR = 0, h0 = 0, h1 = wd.height) {
    const geos: THREE.BufferGeometry[] = [];
    const r = wd.r + extraR;
    for (let i = 0; i < wd.pts.length - 1; i++) {
      const [ax, ay] = wd.pts[i], [bx, by] = wd.pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-4) continue;
      const g = new THREE.BoxGeometry(len, h1 - h0, r * 2);
      g.rotateY(Math.atan2(by - ay, bx - ax));
      const m = tp((ax + bx) / 2, (ay + by) / 2, (h0 + h1) / 2);
      g.translate(m.x, m.y, m.z);
      geos.push(g);
    }
    for (const [x, y] of wd.pts) {
      const c = new THREE.CylinderGeometry(r, r, h1 - h0, 14);
      const m = tp(x, y, (h0 + h1) / 2);
      c.translate(m.x, m.y, m.z);
      geos.push(c.index ? c.toNonIndexed() : c);
    }
    return geos.map((g) => (g.index ? g.toNonIndexed() : g));
  }

  private buildWalls() {
    const chrome = this.std({ color: 0xd6dde8, metalness: 1, roughness: 0.16 });
    const outer = this.phys({ color: 0x141a2a, metalness: 0.7, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 });
    const rubber = this.std({ color: 0x111114, metalness: 0, roughness: 0.75 });
    const groups: Record<string, THREE.BufferGeometry[]> = { chrome: [], outer: [], rubber: [], neon: [] };
    for (const wd of walls) {
      if (wd.layer !== 0) continue;
      const key = wd.style === 'outer' ? 'outer' : wd.style === 'rubber' ? 'rubber' : 'chrome';
      groups[key].push(...this.wallGeometry(wd));
      if (wd.style === 'outer' || wd.style === 'guide') {
        groups.neon.push(...this.wallGeometry({ ...wd, r: Math.max(0.12, wd.r * 0.35) }, 0, wd.height, wd.height + 0.16));
      }
    }
    const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, shadows = true) => {
      if (!geos.length) return;
      const merged = mergeGeometries(geos, false)!;
      merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      this.table.add(mesh);
      geos.forEach((g) => g.dispose());
      return mesh;
    };
    add(groups.chrome, chrome);
    add(groups.outer, outer);
    add(groups.rubber, rubber);
    const neonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.theme.primary).multiplyScalar(2.2) });
    this.neonMats.push(neonMat);
    add(groups.neon, neonMat, false);

    // posts around slings and drop bank
    const postGeo = new THREE.CylinderGeometry(0.42, 0.42, 2.2, 16);
    const ringGeo = new THREE.TorusGeometry(0.62, 0.22, 10, 24);
    ringGeo.rotateX(Math.PI / 2);
    const capGeo = new THREE.CylinderGeometry(0.5, 0.42, 0.35, 16);
    const postMat = chrome;
    const ringMat = this.std({ color: 0xf2f2f2, roughness: 0.55 });
    const capMat = this.std({ color: 0xffffff, emissive: new THREE.Color(this.theme.accent), emissiveIntensity: 0.8, roughness: 0.3 });
    const posts: [number, number][] = [];
    for (const s of SLINGS) posts.push(s.a, s.b, s.c);
    for (const [x, y] of posts) {
      const g = new THREE.Group();
      tp(x, y, 0, g.position);
      const p = new THREE.Mesh(postGeo, postMat);
      p.position.y = 1.1;
      const r = new THREE.Mesh(ringGeo, ringMat);
      r.position.y = 0.9;
      const c = new THREE.Mesh(capGeo, capMat);
      c.position.y = 2.3;
      p.castShadow = r.castShadow = true;
      g.add(p, r, c);
      this.table.add(g);
    }
  }

  private buildCabinet() {
    const body = this.phys({ color: 0x0c0f18, metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
    const trim = this.std({ color: 0xcfd6e4, metalness: 1, roughness: 0.12 });
    const railGeo = new THREE.BoxGeometry(3.2, 5.5, 128);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, body);
      rail.position.set(side * (CX + 2.6), 1.2, CY - 55);
      rail.castShadow = rail.receiveShadow = true;
      this.table.add(rail);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 128), trim);
      cap.position.set(side * (CX + 2.6), 4.1, CY - 55);
      this.table.add(cap);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.25, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.theme.secondary).multiplyScalar(2.5) }));
      this.neonMats.push(led.material as THREE.MeshBasicMaterial);
      led.position.set(side * (CX + 0.95), 3.6, CY - 55);
      this.table.add(led);
    }
    // lockdown bar + front
    const front = new THREE.Mesh(new THREE.BoxGeometry(62, 5.5, 4), body);
    tp(27, -7, 1.2, front.position);
    this.table.add(front);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 60, 24), this.std({ color: 0x5a6070, metalness: 1, roughness: 0.38, envMapIntensity: 0.5 }));
    bar.rotation.z = Math.PI / 2;
    tp(27, -7.5, 4.4, bar.position);
    this.table.add(bar);
    // back panel + backbox
    const back = new THREE.Mesh(new THREE.BoxGeometry(62, 6, 3), body);
    tp(27, 115.5, 1.5, back.position);
    this.table.add(back);
    const backbox = new THREE.Group();
    tp(27, 120, 0, backbox.position);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(64, 42, 8), body);
    bb.position.set(0, 24, 0);
    backbox.add(bb);
    const glassTex = canvasTexture(drawBackglass(this.theme), true, 4);
    this.backglassMat = new THREE.MeshBasicMaterial({ map: glassTex, color: new THREE.Color(1.4, 1.4, 1.4) });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(58, 36.25), this.backglassMat);
    glass.position.set(0, 24, 4.05);
    backbox.add(glass);
    backbox.rotation.x = -TILT; // stands upright in world space
    this.table.add(backbox);
    this.backbox = backbox;
    backbox.visible = this.cameraMode === 'modern';
    // apron
    const ap = new THREE.Shape();
    const pts: [number, number][] = [[6, -3], [44, -3], [44, 4], [39, 4.6], [11, 4.6], [6, 4]];
    pts.forEach(([x, y], i) => (i ? ap.lineTo(x - CX, y - CY) : ap.moveTo(x - CX, y - CY)));
    const apGeo = new THREE.ExtrudeGeometry(ap, { depth: 1.3, bevelEnabled: true, bevelSize: 0.2, bevelThickness: 0.2, bevelSegments: 2 });
    apGeo.rotateX(-Math.PI / 2);
    const apTex = canvasTexture(drawApron(this.theme), true, 8);
    this.apronMat = this.std({ color: 0xffffff, metalness: 0.4, roughness: 0.4, map: apTex });
    // planar UVs for the apron top
    const p = apGeo.attributes.position as THREE.BufferAttribute;
    const uv = apGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + CX, y = CY - p.getZ(i);
      uv.setXY(i, (x - 6) / 38, (y + 3) / 7.6);
    }
    const apron = new THREE.Mesh(apGeo, this.apronMat);
    apron.castShadow = apron.receiveShadow = true;
    this.table.add(apron);
  }

  private buildBumpers() {
    const baseGeo = new THREE.CylinderGeometry(3.0, 3.1, 0.35, 32);
    const skirtGeo = new THREE.CylinderGeometry(2.75, 2.75, 0.55, 32, 1, true);
    const bodyGeo = new THREE.CylinderGeometry(2.35, 2.5, 1.7, 32);
    const capGeo = new THREE.CylinderGeometry(2.75, 2.6, 0.55, 40);
    const ringGeo = new THREE.TorusGeometry(2.62, 0.14, 10, 48);
    ringGeo.rotateX(Math.PI / 2);
    const metal = this.std({ color: 0xdfe6f0, metalness: 1, roughness: 0.2 });
    const white = this.phys({ color: 0xf4f6fa, roughness: 0.35, clearcoat: 0.6 });
    BUMPERS.forEach((b, i) => {
      const color = [this.theme.primary, this.theme.accent, this.theme.secondary][i];
      const group = new THREE.Group();
      tp(b.x, b.y, 0, group.position);
      const base = new THREE.Mesh(baseGeo, white);
      base.position.y = 0.18;
      const skirt = new THREE.Mesh(skirtGeo, metal);
      skirt.position.y = 0.6;
      const bodyMat = this.phys({
        color, roughness: 0.15, metalness: 0, transmission: 0, transparent: true, opacity: 0.88,
        emissive: new THREE.Color(color), emissiveIntensity: 0.6, clearcoat: 1,
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 1.25;
      const capTex = canvasTexture(drawBumperCap(color), true, 4);
      const capMat = this.std({ map: capTex, emissive: new THREE.Color(color), emissiveMap: capTex, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.1 });
      const cap = new THREE.Mesh(capGeo, [this.std({ color: 0xffffff, roughness: 0.3 }), capMat, capMat]);
      cap.position.y = 2.35;
      const ring = new THREE.Mesh(ringGeo, metal);
      ring.position.y = 0.95;
      for (const m of [base, skirt, body, cap]) m.castShadow = true;
      group.add(base, skirt, body, cap, ring);
      this.table.add(group);
      this.bumpers.push({ group, cap, capMat, body: bodyMat, skirt, ring });
    });
  }

  private extrude(pts: [number, number][], depth: number, bevel = 0.15) {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x - CX, y - CY) : s.moveTo(x - CX, y - CY)));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 12 });
    g.rotateX(-Math.PI / 2);
    return g;
  }

  private buildSlings() {
    SLINGS.forEach((s, i) => {
      const { a, b, c } = s;
      // inset triangle
      const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
      const inset = (p: [number, number]) => [p[0] + (cx - p[0]) * 0.18, p[1] + (cy - p[1]) * 0.18] as [number, number];
      const mat = this.phys({
        color: this.theme.accent, transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1,
        emissive: new THREE.Color(this.theme.accent), emissiveIntensity: 0.5, side: THREE.DoubleSide,
      });
      const body = new THREE.Mesh(this.extrude([inset(a), inset(b), inset(c)], 1.7, 0.2), mat);
      body.castShadow = true;
      this.table.add(body);
      this.slingMats.push(mat);
      const top = new THREE.Mesh(this.extrude([inset(a), inset(b), inset(c)], 0.12, 0), this.std({ color: 0xf0f4ff, roughness: 0.3, metalness: 0.2 }));
      top.position.y = 2.0;
      this.table.add(top);
      // rubber band on the kicking face
      const dx = c[0] - a[0], dy = c[1] - a[1];
      const len = Math.hypot(dx, dy);
      const rub = new THREE.Mesh(new THREE.BoxGeometry(len, 1.0, 0.5), this.std({ color: 0x0d0d10, roughness: 0.8 }));
      tp((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 0.9, rub.position);
      rub.rotation.y = Math.atan2(dy, dx);
      rub.castShadow = true;
      rub.userData.normal = new THREE.Vector3(-dy / len, 0, -dx / len).multiplyScalar(i === 0 ? 1 : -1);
      rub.userData.base = rub.position.clone();
      this.table.add(rub);
      this.slingRubbers.push(rub);
    });
  }

  private buildFlippers() {
    FLIPPERS.forEach((f, i) => {
      const r0 = 1.15, r1 = 0.55, L = FLIPPER_LEN;
      const al = Math.acos((r0 - r1) / L);
      const mk = (grow: number) => {
        const s = new THREE.Shape();
        const R0 = r0 + grow, R1 = r1 + grow;
        s.moveTo(R0 * Math.cos(al), R0 * Math.sin(al));
        s.lineTo(L + R1 * Math.cos(al), R1 * Math.sin(al));
        s.absarc(L, 0, R1, al, -al, true);
        s.lineTo(R0 * Math.cos(al), -R0 * Math.sin(al));
        s.absarc(0, 0, R0, -al, al - Math.PI * 2, true);
        return s;
      };
      const bodyGeo = new THREE.ExtrudeGeometry(mk(-0.12), { depth: 1.5, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3, curveSegments: 24 });
      bodyGeo.rotateX(-Math.PI / 2);
      const rubGeo = new THREE.ExtrudeGeometry(mk(0.0), { depth: 0.75, bevelEnabled: false, curveSegments: 24 });
      rubGeo.rotateX(-Math.PI / 2);
      const body = new THREE.Mesh(bodyGeo, this.phys({ color: 0xf6f8fc, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }));
      body.position.y = 0.15;
      const rub = new THREE.Mesh(rubGeo, this.std({ color: i === 0 ? 0xff2d55 : 0x29a8ff, roughness: 0.6, emissive: new THREE.Color(i === 0 ? 0xff2d55 : 0x29a8ff), emissiveIntensity: 0.25 }));
      rub.position.y = 0.55;
      const stripe = new THREE.Mesh(this.extrudeLocal(mk(-0.62), 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.theme.primary).multiplyScalar(2) }));
      this.neonMats.push(stripe.material as THREE.MeshBasicMaterial);
      stripe.position.y = 1.82;
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.2, 16), this.std({ color: 0xd0d8e6, metalness: 1, roughness: 0.15 }));
      axle.position.y = 1.0;
      body.castShadow = rub.castShadow = true;
      const g = new THREE.Group();
      g.add(body, rub, stripe, axle);
      tp(f.px, f.py, 0, g.position);
      g.rotation.y = f.rest;
      this.table.add(g);
      this.flippers.push(g);
    });
  }

  private extrudeLocal(shape: THREE.Shape, depth: number) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
    g.rotateX(-Math.PI / 2);
    return g;
  }

  private buildTargets() {
    const dropGeo = new THREE.BoxGeometry(3.0, 2.3, 0.5);
    DROPS.forEach((d) => {
      const face = this.std({ color: 0xff7a2f, emissive: new THREE.Color(0xff5a10), emissiveIntensity: 0.6, roughness: 0.4 });
      const side = this.std({ color: 0x2a2a30, roughness: 0.5 });
      const m = new THREE.Mesh(dropGeo, [side, side, side, side, face, face]);
      tp(d.cx, d.cy, 1.15, m.position);
      m.rotation.y = d.angle;
      m.castShadow = true;
      this.table.add(m);
      this.drops.push({ mesh: m, y: 1.15 });
    });
    const sGeo = new THREE.BoxGeometry(0.5, 1.9, 2.6);
    STANDUPS.forEach(() => {
      const mat = this.std({ color: 0x5affc8, emissive: new THREE.Color(0x2affb0), emissiveIntensity: 0.5, roughness: 0.4 });
      this.standupMats.push(mat);
    });
    STANDUPS.forEach((s, i) => {
      const m = new THREE.Mesh(sGeo, this.standupMats[i]);
      tp(s.cx, s.cy, 1.25, m.position);
      m.castShadow = true;
      this.table.add(m);
      this.standups.push(m);
    });
    this.satMat = this.std({ color: 0x8cff5a, emissive: new THREE.Color(0x6aff2a), emissiveIntensity: 0.5, roughness: 0.4 });
    const sat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.9, 3.4), this.satMat);
    tp(SATELLITE.cx, SATELLITE.cy, 1.25, sat.position);
    sat.castShadow = true;
    this.table.add(sat);
    // little satellite dish model on top of the satellite target
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), this.std({ color: 0xdde4ef, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }));
    tp(SATELLITE.cx + 0.8, SATELLITE.cy, 2.6, dish.position);
    dish.rotation.z = Math.PI / 2 + 0.5;
    this.table.add(dish);
  }

  private buildRamps() {
    const chrome = this.std({ color: 0xe0e6f0, metalness: 1, roughness: 0.12 });
    const stripes = drawStripes();
    for (const r of RAMPS) {
      const color = new THREE.Color(r.color);
      // include the lead-in before the entry line
      const p0 = r.pts[0], p1 = r.pts[1];
      const fl = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const pts = [{ x: p0.x - ((p1.x - p0.x) / fl) * 1.6, y: p0.y - ((p1.y - p0.y) / fl) * 1.6, h: 0 }, ...r.pts];
      const half = r.width / 2 + 0.15;
      const L = offsetPath(pts, half), R = offsetPath(pts, -half);
      const n = pts.length;
      // floor + walls as one indexed ribbon set
      const floorPos: number[] = [], floorUv: number[] = [], idx: number[] = [];
      let s = 0;
      for (let i = 0; i < n; i++) {
        if (i) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        const h = pts[i].h - 0.02;
        const l = tp(L[i][0], L[i][1], h), rr = tp(R[i][0], R[i][1], h);
        floorPos.push(l.x, l.y, l.z, rr.x, rr.y, rr.z);
        floorUv.push(s / 6, 0, s / 6, 1);
        if (i < n - 1) {
          const a = i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const floorGeo = new THREE.BufferGeometry();
      floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(floorPos, 3));
      floorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(floorUv, 2));
      floorGeo.setIndex(idx);
      floorGeo.computeVertexNormals();
      const acrylic = this.phys({
        color, transparent: true, opacity: 0.24, roughness: 0.08, metalness: 0.0, clearcoat: 0.6,
        emissive: color, emissiveIntensity: 0.1, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 0.5,
      });
      const floor = new THREE.Mesh(floorGeo, acrylic);
      floor.renderOrder = 2;
      this.table.add(floor);

      const wallRibbon = (side: [number, number][], h0: number, h1: number) => {
        const p: number[] = [], id: number[] = [];
        for (let i = 0; i < n; i++) {
          const a = tp(side[i][0], side[i][1], pts[i].h + h0), b = tp(side[i][0], side[i][1], pts[i].h + h1);
          p.push(a.x, a.y, a.z, b.x, b.y, b.z);
          if (i < n - 1) {
            const k = i * 2;
            id.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setIndex(id);
        g.computeVertexNormals();
        return g;
      };
      for (const side of [L, R]) {
        const wall = new THREE.Mesh(wallRibbon(side, 0, 1.9), acrylic);
        wall.renderOrder = 2;
        this.table.add(wall);
        // chrome rail on top
        const curve = new THREE.CatmullRomCurve3(side.map(([x, y], i) => tp(x, y, pts[i].h + 1.95)));
        const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 3, 0.16, 8, false), chrome);
        rail.castShadow = true;
        this.table.add(rail);
        // LED strip along the floor edge (chasing lights)
        const tex = new THREE.CanvasTexture(stripes);
        tex.wrapS = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        this.rampLedTex.push(tex);
        const ledMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.6), map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        this.rampLedMats.push(ledMat);
        const led = new THREE.Mesh(wallRibbon(side, 0.05, 0.4), ledMat);
        const uvs: number[] = [];
        let ss = 0;
        for (let i = 0; i < n; i++) {
          if (i) ss += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          uvs.push(ss / 5, 0, ss / 5, 1);
        }
        led.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        led.renderOrder = 3;
        led.userData.ramp = r.id;
        this.table.add(led);
      }
      // support posts
      for (let i = 6; i < n - 2; i += 9) {
        if (pts[i].h < 2.5) continue;
        for (const side of [L, R]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, pts[i].h, 8), chrome);
          tp(side[i][0], side[i][1], pts[i].h / 2, post.position);
          post.castShadow = true;
          this.table.add(post);
        }
      }
      // entrance flap
      const flap = new THREE.Mesh(new THREE.BoxGeometry(r.width + 0.6, 0.12, 2.4), chrome);
      const dir = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      tp(p0.x - ((p1.x - p0.x) / fl) * 1.0, p0.y - ((p1.y - p0.y) / fl) * 1.0, 0.06, flap.position);
      flap.rotation.y = dir - Math.PI / 2;
      this.table.add(flap);
      // wormhole glass tunnel with energy rings
      if (r.tube) {
        const [t0, t1] = r.tube;
        const tc = new THREE.CatmullRomCurve3(r.pts.slice(t0, t1 + 1).map((p) => tp(p.x, p.y, p.h + 1.3)));
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(tc, 80, 2.55, 24, false),
          this.phys({ color, transparent: true, opacity: 0.22, roughness: 0.03, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false, emissive: color, emissiveIntensity: 0.12 }),
        );
        tube.renderOrder = 4;
        this.table.add(tube);
        const ringGeo = new THREE.TorusGeometry(2.6, 0.12, 8, 40);
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          const p = tc.getPointAt(t), tan = tc.getTangentAt(t);
          const ringMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.position.copy(p);
          ring.lookAt(p.clone().add(tan));
          ring.userData.phase = t;
          this.table.add(ring);
          this.tubeRings.push(ring);
        }
      }
    }
  }

  private buildBlackHole() {
    const { x, y } = BLACK_HOLE;
    // well
    const well = new THREE.Mesh(new THREE.CylinderGeometry(BLACK_HOLE.r + 0.35, BLACK_HOLE.r * 0.7, 3, 32, 1, true), this.std({ color: 0x0a0612, metalness: 0.8, roughness: 0.3, side: THREE.BackSide }));
    tp(x, y, -1.5, well.position);
    this.table.add(well);
    const glowBottom = new THREE.Mesh(new THREE.CircleGeometry(BLACK_HOLE.r, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7a3aff).multiplyScalar(3) }));
    glowBottom.rotation.x = -Math.PI / 2;
    tp(x, y, -2.9, glowBottom.position);
    this.table.add(glowBottom);
    // metal lip
    const lip = new THREE.Mesh(new THREE.TorusGeometry(BLACK_HOLE.r + 0.4, 0.18, 10, 40), this.std({ color: 0xdfe6f0, metalness: 1, roughness: 0.15 }));
    lip.rotation.x = Math.PI / 2;
    tp(x, y, 0.05, lip.position);
    this.table.add(lip);
    // animated accretion disc
    this.holeMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, intensity: { value: 1 }, colA: { value: new THREE.Color(0x8a4dff) }, colB: { value: new THREE.Color(this.theme.accent) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float time; uniform float intensity; uniform vec3 colA; uniform vec3 colB; varying vec2 vUv;
        void main(){
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = atan(p.y, p.x);
          float spiral = sin(a * 3.0 + log(r + 0.001) * 9.0 + time * 3.5) * 0.5 + 0.5;
          float ring = smoothstep(0.28, 0.36, r) * smoothstep(1.0, 0.5, r);
          float inner = smoothstep(0.42, 0.3, abs(r - 0.38) * 3.0);
          vec3 col = mix(colA, colB, spiral) * (spiral * 0.8 + 0.2) * ring + vec3(1.0, 0.9, 1.0) * inner * 0.6;
          float alpha = ring * (0.35 + spiral * 0.65);
          gl_FragColor = vec4(col * intensity * 2.0, alpha * min(1.0, intensity));
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), this.holeMat);
    disc.rotation.x = -Math.PI / 2;
    tp(x, y, 0.06, disc.position);
    disc.renderOrder = 5;
    this.table.add(disc);
    // vertical beam when the hole is "ready"
    const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb06bff).multiplyScalar(2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.holeBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 10, 24, 1, true), beamMat);
    tp(x, y, 5, this.holeBeam.position);
    this.holeBeam.renderOrder = 6;
    this.table.add(this.holeBeam);
  }

  private buildMechanics() {
    const chrome = this.std({ color: 0xdde4ee, metalness: 1, roughness: 0.15 });
    // spinner
    {
      const g = new THREE.Group();
      tp((SPINNER.ax + SPINNER.bx) / 2, SPINNER.ay, 2.6, g.position);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 0.12), this.std({ color: 0xe8edf5, metalness: 0.9, roughness: 0.2, emissive: new THREE.Color(this.theme.primary), emissiveIntensity: 0.2 }));
      plate.position.y = -0.95;
      plate.castShadow = true;
      g.add(plate);
      this.table.add(g);
      this.spinner = g;
      for (const x of [SPINNER.ax - 0.2, SPINNER.bx + 0.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 2.8, 8), chrome);
        tp(x, SPINNER.ay, 1.4, post.position);
        this.table.add(post);
      }
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 6), chrome);
      wire.rotation.z = Math.PI / 2;
      tp((SPINNER.ax + SPINNER.bx) / 2, SPINNER.ay, 2.65, wire.position);
      this.table.add(wire);
    }
    const mkGate = (a: [number, number], b: [number, number]) => {
      const g = new THREE.Group();
      tp((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 2.2, g.position);
      const inner = new THREE.Group();
      inner.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
      g.add(inner);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(len * 0.9, 1.9, 0.1), chrome);
      plate.position.y = -0.95;
      const pivot = new THREE.Group();
      pivot.add(plate);
      inner.add(pivot);
      this.table.add(g);
      return pivot;
    };
    this.gate = mkGate(GATE.a, GATE.b);
    this.orbitGate = mkGate(ORBIT_GATE.a, ORBIT_GATE.b);
    // plunger
    {
      const g = new THREE.Group();
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 9, 16), chrome);
      rod.rotation.x = Math.PI / 2;
      rod.position.z = 4.5;
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.8, 20), this.std({ color: 0x15151a, roughness: 0.6 }));
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.4;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(1.4, 20, 14), this.phys({ color: this.theme.accent, roughness: 0.1, clearcoat: 1, emissive: new THREE.Color(this.theme.accent), emissiveIntensity: 0.4 }));
      knob.position.z = 9.6;
      g.add(rod, tip, knob);
      this.plunger = g;
      this.table.add(g);
      // spring
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 200; i++) {
        const t = i / 200;
        pts.push(new THREE.Vector3(Math.cos(t * Math.PI * 2 * 9) * 0.75, Math.sin(t * Math.PI * 2 * 9) * 0.75, t));
      }
      const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.09, 6), chrome);
      this.plungerSpring = spring;
      this.table.add(spring);
    }
    // kickback piston
    this.kickback = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.0, 16), this.std({ color: 0xffcf3a, metalness: 0.7, roughness: 0.3, emissive: new THREE.Color(0xffb000), emissiveIntensity: 0.4 }));
    tp(2.75, 14.8, 0.5, this.kickback.position);
    this.table.add(this.kickback);
  }

  private buildInserts() {
    const shapes = new Map<string, typeof inserts>();
    for (const ins of inserts) {
      if (!shapes.has(ins.shape)) shapes.set(ins.shape, []);
      shapes.get(ins.shape)!.push(ins);
    }
    const unit = (shape: string) => {
      const s = new THREE.Shape();
      switch (shape) {
        case 'circle':
          s.absarc(0, 0, 1, 0, Math.PI * 2, false);
          break;
        case 'arrow':
          s.moveTo(0, 1.25);
          s.lineTo(0.95, -0.2);
          s.lineTo(0.4, -0.2);
          s.lineTo(0.4, -1.1);
          s.lineTo(-0.4, -1.1);
          s.lineTo(-0.4, -0.2);
          s.lineTo(-0.95, -0.2);
          s.closePath();
          break;
        case 'tri':
          s.moveTo(0, 1.05);
          s.lineTo(-0.95, -0.7);
          s.lineTo(0.95, -0.7);
          s.closePath();
          break;
        case 'rect':
          s.moveTo(-1.2, -0.6);
          s.lineTo(1.2, -0.6);
          s.lineTo(1.2, 0.6);
          s.lineTo(-1.2, 0.6);
          s.closePath();
          break;
        case 'star':
          for (let i = 0; i < 10; i++) {
            const r = i % 2 ? 0.45 : 1;
            const a = Math.PI / 2 + (i * Math.PI) / 5;
            if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          s.closePath();
          break;
      }
      const g = new THREE.ShapeGeometry(s, 24);
      g.rotateX(-Math.PI / 2);
      return g;
    };
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const v = new THREE.Vector3();
    for (const [shape, list] of shapes) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = new THREE.InstancedMesh(unit(shape), mat, list.length);
      mesh.renderOrder = 1;
      list.forEach((ins, i) => {
        q.setFromAxisAngle(up, ins.rot);
        tp(ins.x, ins.y, 0.04, v);
        m4.compose(v, q, new THREE.Vector3(ins.size * 0.92, 1, ins.size * 0.92));
        mesh.setMatrixAt(i, m4);
        mesh.setColorAt(i, new THREE.Color(0, 0, 0));
        this.insertMeshes.set(ins.id, { mesh, index: i, color: new THREE.Color(ins.color) });
      });
      mesh.instanceMatrix.needsUpdate = true;
      this.table.add(mesh);
      this.insertInstanced.push(mesh);
    }
  }

  private buildBallMaterial() {
    const s = this.skin;
    this.ballMat?.dispose();
    this.ballMat = new THREE.MeshPhysicalMaterial({
      color: s.color, metalness: s.metalness, roughness: s.roughness, clearcoat: s.metalness < 0.9 ? 1 : 0,
      clearcoatRoughness: 0.02, envMapIntensity: 1.25,
      emissive: s.emissive ? new THREE.Color(s.emissive) : new THREE.Color(0), emissiveIntensity: s.emissiveIntensity ?? 0,
      transparent: !!s.glass, opacity: s.glass ? 0.55 : 1,
    });
    if (this.cubeRT) this.ballMat.envMap = this.cubeRT.texture;
    this.ballGlowMat?.dispose();
    this.ballGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(s.emissive ?? '#000').multiplyScalar(3) });
    for (const bv of this.balls.values()) {
      bv.mesh.material = this.ballMat;
      if (bv.glow) bv.glow.visible = !!s.glass || !!s.emissive;
      if (bv.glow) bv.glow.material = this.ballGlowMat;
    }
  }

  setBallSkin(skin: BallSkin) {
    this.skin = skin;
    this.buildBallMaterial();
  }

  /** theme changes repaint art and recolor lights (rebuild the visual table) */
  setTheme(theme: Theme) {
    if (theme.id === this.theme.id) return;
    this.theme = theme;
    this.rebuildAll();
  }

  private rebuildAll() {
    // dispose and rebuild everything visual for simplicity and correctness
    const q = this.quality;
    this.table.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Sprite) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m: THREE.Material) => disposeMaterial(m));
      }
    });
    this.disposables = [];
    this.scene.remove(this.hemi);
    this.scene.remove(this.sky);
    this.sky.geometry.dispose();
    (this.sky.material as THREE.MeshBasicMaterial).map?.dispose();
    this.table.clear();
    this.balls.clear();
    this.flippers = [];
    this.bumpers = [];
    this.slingMats = [];
    this.slingRubbers = [];
    this.drops = [];
    this.standups = [];
    this.standupMats = [];
    this.insertMeshes.clear();
    this.insertInstanced = [];
    this.rampLedTex = [];
    this.rampLedMats = [];
    this.tubeRings = [];
    this.neonMats = [];
    this.themeLights = [];
    this.rings = new Rings(18);
    this.popups = new Popups(10);
    this.build(this.theme, q, this.skin);
  }

  // ---------------------------------------------------------------------------
  // quality / camera
  // ---------------------------------------------------------------------------

  applyQuality(q: Quality, force = false) {
    if (q === this.quality && !force) return;
    const texChanged = PRESETS[q].texRes !== this.preset.texRes || PRESETS[q].particles !== this.preset.particles;
    this.quality = q;
    this.preset = PRESETS[q];
    if (texChanged && !force) {
      this.rebuildAll();
      return;
    }
    const p = this.preset;
    const shadows = p.shadows > 0;
    this.renderer.shadowMap.enabled = shadows;
    this.keyLight.castShadow = shadows;
    this.keyLight.shadow.map?.dispose();
    this.keyLight.shadow.map = null;
    if (shadows) this.keyLight.shadow.mapSize.set(p.shadows, p.shadows);
    this.renderer.shadowMap.needsUpdate = true;
    // reflection probe for the ball
    this.cubeRT?.dispose();
    if (this.cubeCam) this.scene.remove(this.cubeCam);
    this.cubeRT = null;
    this.cubeCam = null;
    if (p.cube) {
      this.cubeRT = new THREE.WebGLCubeRenderTarget(p.cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.cubeCam = new THREE.CubeCamera(0.8, 400, this.cubeRT);
      this.scene.add(this.cubeCam);
    }
    if (this.ballMat) {
      this.ballMat.envMap = this.cubeRT ? this.cubeRT.texture : null;
      this.ballMat.needsUpdate = true;
    }
    this.for3dMaterials((m) => (m.needsUpdate = true));
    this.setupComposer();
    this.resize(this.width, this.height);
  }

  private for3dMaterials(fn: (m: THREE.Material) => void) {
    this.table.traverse((o) => {
      if (o instanceof THREE.Mesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(fn);
    });
  }

  private setupComposer() {
    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
    }
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    this.grade = null;
    this.gtao = null;
    const p = this.preset;
    if (!p.bloom) return;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: p.samples });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (p.ao) {
      this.gtao = new GTAOPass(this.scene, this.camera, 1, 1);
      this.gtao.output = GTAOPass.OUTPUT.Default;
      this.gtao.blendIntensity = 0.85;
      this.gtao.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.5, thickness: 2, scale: 1.2, samples: 16 });
      composer.addPass(this.gtao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 1.0);
    composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  setCameraMode(m: CameraMode) {
    this.cameraMode = m;
    if (this.backbox) this.backbox.visible = m === 'modern';
    this.fitCamera();
  }

  resize(w: number, h: number, deviceRatio = window.devicePixelRatio || 1) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const pr = targetPixelRatio(this.quality, this.dynamicScale, deviceRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, false);
    this.particles?.setPixelRatio(pr * (this.height / 900));
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(this.width, this.height);
      if (this.bloom) this.bloom.resolution.set(this.width * pr * 0.5, this.height * pr * 0.5);
    }
    this.camera.aspect = this.width / this.height;
    this.fitCamera();
  }

  /** place the camera so the whole playable table is always visible */
  fitCamera() {
    const cam = this.camera;
    const classic = this.cameraMode === 'classic';
    cam.fov = classic ? 30 : 46;
    cam.aspect = this.width / this.height;
    const pitch = THREE.MathUtils.degToRad(classic ? 63 : 41);
    const pts: THREE.Vector3[] = [];
    const ys = [-8, 116];
    const xs = [-3.5, 57.5];
    for (const x of xs) for (const y of ys) for (const h of [0, classic ? 4 : 6]) pts.push(this.table.localToWorld(tp(x, y, h)));
    const target = this.table.localToWorld(tp(27, 54, 0));
    this.table.updateMatrixWorld(true);
    const dir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)).applyAxisAngle(new THREE.Vector3(1, 0, 0), TILT).normalize();
    const mt = this.safeTop / this.height * 2;
    const mb = this.safeBottom / this.height * 2;
    const margin = classic ? 0.02 : 0.05;
    const v = new THREE.Vector3();
    const fits = (d: number, t: THREE.Vector3) => {
      cam.position.copy(t).addScaledVector(dir, d);
      cam.lookAt(t);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      let minY = 9, maxY = -9, maxX = 0;
      for (const p of pts) {
        v.copy(p).project(cam);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
        maxX = Math.max(maxX, Math.abs(v.x));
      }
      return { ok: maxX < 1 - margin && maxY < 1 - margin - mt && minY > -1 + margin + mb, minY, maxY };
    };
    const t = target.clone();
    let d = 0;
    for (let pass = 0; pass < 3; pass++) {
      let lo = 20, hi = 900;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid, t).ok) hi = mid;
        else lo = mid;
      }
      d = hi;
      const r = fits(d, t);
      // re-center vertically within the safe area
      const want = (mb - mt) / 2;
      const center = (r.minY + r.maxY) / 2;
      const shift = (center - want) * 0.5;
      const upTable = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), TILT);
      t.addScaledVector(upTable, shift * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.0);
    }
    fits(d, t);
    this.camTarget.copy(t);
    this.camBasePos.copy(cam.position);
  }

  // ---------------------------------------------------------------------------
  // per-frame
  // ---------------------------------------------------------------------------

  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private axis = new THREE.Vector3();

  update(game: Game, alpha: number, dt: number, rdt: number) {
    this.game = game;
    this.time += rdt;
    const t = this.time;
    const w = game.world;

    // balls
    const seen = new Set<number>();
    let mainBall: BallView | null = null;
    let mainB: Ball | null = null;
    for (const b of w.balls) {
      if (!b.active) continue;
      seen.add(b.id);
      let bv = this.balls.get(b.id);
      if (!bv) {
        const mesh = new THREE.Mesh(this.ballGeo, this.ballMat);
        mesh.castShadow = true;
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }));
        shadow.rotation.x = -Math.PI / 2;
        shadow.renderOrder = 1;
        bv = { mesh, h: 0, quat: new THREE.Quaternion(), shadow, fade: 0 };
        if (this.skin.glass || this.skin.emissive) {
          const glow = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS * 0.45, 16, 12), this.ballGlowMat);
          mesh.add(glow);
          bv.glow = glow;
        }
        this.table.add(mesh, shadow);
        this.balls.set(b.id, bv);
      }
      const x = b.px + (b.x - b.px) * alpha;
      const y = b.py + (b.y - b.py) * alpha;
      const target = b.layer > 0 ? w.rampInfo(b).h : 0;
      // ramps: follow exactly while on them; fall smoothly when dropping off
      if (target >= bv.h || b.layer > 0) bv.h = target;
      else bv.h = Math.max(target, bv.h - dt * 40);
      const sinkY = -b.sink * 2.4;
      tp(x, y, bv.h + BALL_RADIUS + sinkY, bv.mesh.position);
      // rolling
      const sp = Math.hypot(b.vx, b.vy);
      if (!b.captured && sp > 0.1) {
        this.axis.set(-b.vy, 0, -b.vx).normalize();
        this.q.setFromAxisAngle(this.axis, (sp * dt) / BALL_RADIUS);
        bv.quat.premultiply(this.q);
        this.q.setFromAxisAngle(UP, b.spin * dt);
        bv.quat.premultiply(this.q);
        bv.mesh.quaternion.copy(bv.quat);
      }
      // contact shadow (helps grounding, esp. without shadow maps)
      tp(x + 0.4, y - 0.3, (bv.h > 0.05 ? bv.h : 0) + 0.03, bv.shadow.position);
      bv.shadow.visible = b.sink < 0.3;
      (bv.shadow.material as THREE.MeshBasicMaterial).opacity = this.preset.shadows ? 0.25 : 0.5;
      bv.fade = Math.min(1, bv.fade + rdt * 6);
      bv.mesh.scale.setScalar(0.6 + 0.4 * bv.fade);
      if (!mainBall || b.y > (mainB?.y ?? 0)) {
        mainBall = bv;
        mainB = b;
      }
      // speed trail
      if (this.preset.trail && sp > 260 && !b.captured) {
        const c = this.tmpColor.set(this.skin.emissive ?? this.theme.primary).multiplyScalar(0.35);
        this.particles.emit(bv.mesh.position, this.v.set(0, 0, 0), c, 0.25, 1.4, 0, 0);
      }
    }
    for (const [id, bv] of this.balls) {
      if (!seen.has(id)) {
        this.table.remove(bv.mesh, bv.shadow);
        bv.shadow.geometry.dispose();
        (bv.shadow.material as THREE.Material).dispose();
        this.balls.delete(id);
      }
    }
    // reflection probe follows the highest ball
    if (this.cubeCam && mainBall) {
      this.frame++;
      if (this.frame % this.preset.cubeEvery === 0) {
        mainBall.mesh.getWorldPosition(this.cubeCam.position);
        for (const bv of this.balls.values()) bv.mesh.visible = false;
        this.cubeCam.update(this.renderer, this.scene);
        for (const bv of this.balls.values()) bv.mesh.visible = true;
      }
    }

    // flippers
    [game.t.flipL, game.t.flipR].forEach((f, i) => {
      this.flippers[i].rotation.y = f.prevAngle + (f.angle - f.prevAngle) * alpha;
    });

    // bumpers
    this.bumpers.forEach((b, i) => {
      const fl = game.bumperFlash[i];
      b.capMat.emissiveIntensity = 0.5 + fl * 5 + 0.15 * Math.sin(t * 3 + i);
      b.body.emissiveIntensity = 0.45 + fl * 4;
      b.skirt.position.y = 0.6 - fl * 0.35;
      b.cap.position.y = 2.35 - fl * 0.25;
      b.ring.position.y = 0.95 - fl * 0.5;
    });
    this.slingMats.forEach((m, i) => (m.emissiveIntensity = 0.45 + game.slingFlash[i] * 4));
    this.slingRubbers.forEach((r, i) => {
      const k = game.slingFlash[i];
      r.position.copy(r.userData.base).addScaledVector(r.userData.normal, k * 0.6);
    });

    // targets
    this.drops.forEach((d, i) => {
      const want = game.drops[i] ? -1.4 : 1.15;
      d.y += (want - d.y) * Math.min(1, rdt * (game.drops[i] ? 22 : 9));
      d.mesh.position.y = d.y;
      d.mesh.visible = d.y > -1.3;
    });
    this.standupMats.forEach((m, i) => {
      const fl = game.targetFlash[`standup${i}`] ?? 0;
      m.emissiveIntensity = (game.standups[i] ? 1.6 : 0.35) + fl * 4;
      this.standups[i].position.x = tp(STANDUPS[i].cx, 0).x - fl * 0.25;
    });
    this.satMat.emissiveIntensity = 0.4 + (game.targetFlash['satellite'] ?? 0) * 5;
    this.spinner.rotation.x = game.spinner.angle;
    this.gate.rotation.x = -game.gateAngle;
    this.orbitGate.rotation.x = game.orbitGateAngle;

    // plunger
    if (w.plunger) {
      const py = w.plunger.y;
      tp(PLUNGER.laneX, py - 0.4, 1.3, this.plunger.position);
      const top = py - 1.2, bottom = -2.5;
      tp(PLUNGER.laneX, top, 1.3, this.plungerSpring.position);
      this.plungerSpring.rotation.y = 0;
      this.plungerSpring.scale.set(1, 1, top - bottom);
    }
    // kickback piston
    if (this.kickbackT > 0) this.kickbackT -= rdt;
    this.kickback.position.z = tp(0, 14.8 + Math.max(0, this.kickbackT) * 6).z;
    (this.kickback.material as THREE.MeshStandardMaterial).emissiveIntensity = game.kickbackLit ? 1.2 + 0.5 * Math.sin(t * 6) : 0.1;

    // inserts
    const L = game.computeLights(t);
    const c = new THREE.Color();
    for (const [id, im] of this.insertMeshes) {
      const k = L[id] ?? 0;
      c.copy(im.color).multiplyScalar(k * 2.4 + 0.02);
      im.mesh.setColorAt(im.index, c);
    }
    for (const m of this.insertInstanced) if (m.instanceColor) m.instanceColor.needsUpdate = true;

    // ramps
    const speed = game.multiball ? 3 : 1.2;
    this.rampLedTex.forEach((tex) => (tex.offset.x -= rdt * speed));
    this.rampLedMats.forEach((m, i) => {
      const id = i < 2 ? 'rampL' : 'rampR';
      const lit = game.jackpotsLit[id as 'rampL'] || (L[id === 'rampL' ? 'arrowRampL' : 'arrowRampR'] ?? 0) > 0.5;
      m.color.copy(this.rampColors[i < 2 ? 0 : 1]).multiplyScalar(1.4 + game.rampFlash[id as 'rampL'] * 5 + (lit ? 1.8 : 0));
    });
    this.tubeRings.forEach((r) => {
      const ph = (r.userData.phase as number) * 6 - t * 4;
      const k = 0.5 + 0.5 * Math.sin(ph);
      (r.material as THREE.MeshBasicMaterial).color.copy(this.rampColors[1]).multiplyScalar(0.6 + k * 2.2 + game.rampFlash.rampR * 4);
    });

    // black hole
    this.holeMat.uniforms.time.value = t * (game.holeBall ? 3 : 1);
    const holeActive = (L['arrowHole'] ?? 0) > 0.5 || game.holeBall;
    this.holeMat.uniforms.intensity.value = THREE.MathUtils.lerp(this.holeMat.uniforms.intensity.value, holeActive ? 1.15 : 0.6, Math.min(1, rdt * 4));
    const beam = this.holeBeam.material as THREE.MeshBasicMaterial;
    beam.opacity = THREE.MathUtils.lerp(beam.opacity, game.missionReady && !game.mission && game.phase === 'playing' ? 0.16 + 0.08 * Math.sin(t * 4) : game.holeBall ? 0.35 : 0, Math.min(1, rdt * 5));
    this.holeBeam.rotation.y += rdt * 0.6;

    // neon pulse with promotion glow & multiball
    const pulse = 1 + game.promotionGlow * 0.7 + (game.multiball ? 0.3 * Math.sin(t * 10) : 0);
    this.neonMats.forEach((m, i) => {
      m.color.set(i === 0 ? this.theme.primary : this.theme.secondary).multiplyScalar(2.2 * pulse * (game.tilted ? 0.15 : 1));
    });
    this.themeLights.forEach((l, i) => {
      const col = [this.theme.primary, this.theme.accent, this.theme.secondary, '#b06bff'][i];
      l.color.set(col);
      l.intensity = (game.tilted ? 8 : 55) * (1 + 0.15 * Math.sin(t * 2 + i * 1.7)) * (game.multiball ? 1.3 : 1);
    });
    this.flashLight.intensity *= Math.exp(-rdt * 9);

    // fx
    this.particles.update(rdt);
    this.rings.update(rdt);
    this.popups.update(rdt);

    // nudge displacement
    this.root.position.set(game.nudgeOffset.x * 0.04, 0, game.nudgeOffset.y * 0.03);

    // camera
    const cam = this.camera;
    cam.position.copy(this.camBasePos);
    if (this.cameraMode === 'modern' && mainB) {
      const fx = (mainB.x - 27) * 0.06;
      this.follow += (fx - this.follow) * Math.min(1, rdt * 2);
      cam.position.x += this.follow;
      cam.position.y += Math.sin(t * 0.4) * 0.3;
    }
    if (this.shake > 0.001) {
      const s = this.shake;
      cam.position.x += (Math.random() - 0.5) * s * 1.2 + this.shakeDir * s * 0.6;
      cam.position.y += (Math.random() - 0.5) * s * 0.8;
      this.shake *= Math.exp(-rdt * 9);
    }
    cam.lookAt(this.camTarget.x + (this.cameraMode === 'modern' ? this.follow * 0.6 : 0), this.camTarget.y, this.camTarget.z);

    // post uniforms
    this.flash *= Math.exp(-rdt * 6);
    if (this.grade) {
      const u = this.grade.uniforms;
      u.slowmo.value = this.slowmoAmt;
      u.flash.value = this.flash;
      u.flashColor.value.copy(this.flashColor);
      u.vignette.value = 0.75;
    }
    if (this.bloom) this.bloom.strength = 0.7 + this.flash * 0.8 + (game.multiball ? 0.1 : 0);
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  // ---------------------------------------------------------------------------
  // events
  // ---------------------------------------------------------------------------

  private col = new THREE.Color();
  onEvent(e: GameEvent) {
    switch (e.type) {
      case 'fx': {
        const p = tp(e.x, e.y, (e.h ?? 0) + 1.2);
        const color = this.col.set(e.color ?? '#ffffff');
        const pw = e.power ?? 1;
        switch (e.kind) {
          case 'bumper':
            this.particles.burst(p, color, 26, 34, 0.55, 0.7, 0.5);
            this.particles.burst(p, new THREE.Color(1, 1, 1), 8, 50, 0.25, 0.5, 0.6);
            this.rings.spawn(tp(e.x, e.y, 0.2), color, 5, 0.4);
            this.flashAt(p, color, 120);
            break;
          case 'sling':
            this.particles.burst(p, color, 18, 30, 0.45, 0.55, 0.3);
            this.flashAt(p, color, 70);
            break;
          case 'spark':
            this.particles.burst(p, color, Math.round(6 + 10 * pw), 26 * (0.6 + pw), 0.35, 0.35, 0.3, 60);
            break;
          case 'drop':
            this.particles.burst(p, color, 30, 22, 0.8, 0.8, 0.6, 20);
            break;
          case 'hole':
            for (let i = 0; i < 40; i++) {
              const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 3;
              const s = tp(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, 0.6);
              this.particles.emit(s, this.v.copy(p).sub(s).multiplyScalar(2.2), color, 0.5, 0.7, 0, 0);
            }
            this.flashAt(p, color, 90);
            break;
          case 'jackpot':
            this.particles.burst(p, color, 80, 70, 1.0, 0.7, 0.7);
            this.particles.burst(p, new THREE.Color(1, 0.9, 0.5), 36, 50, 0.9, 0.6, 0.8);
            this.rings.spawn(tp(e.x, e.y, 0.2), color, 25, 1.0);
            this.rings.spawn(tp(e.x, e.y, 0.2), new THREE.Color(1, 1, 1), 14, 0.7);
            this.flashAt(p, color, 300);
            this.flash = 0.18;
            this.flashColor.copy(color);
            break;
          case 'kickback':
            this.particles.burst(p, color, 30, 40, 0.5, 0.7, 0.8);
            this.kickbackT = 0.25;
            break;
          case 'ramp':
            this.particles.burst(p, color, 50, 40, 0.8, 0.8, 0.7);
            this.rings.spawn(tp(e.x, e.y, 0.2), color, 9, 0.6);
            this.flashAt(p, color, 120);
            break;
          case 'launch':
            this.particles.burst(tp(e.x, e.y, 1), color.set(this.theme.primary), Math.round(20 * pw) + 6, 30, 0.5, 0.6, 0.6);
            break;
          case 'shockwave':
            this.rings.spawn(tp(e.x, e.y, 0.2), color, 12, 0.7);
            this.particles.burst(p, color, 30, 36, 0.6, 0.6, 0.4);
            break;
          case 'promotion': {
            // higher ranks get a bigger, longer celebration
            const k = Math.min(3.5, pw);
            this.particles.burst(p, color, Math.round(60 * k), 80 + 15 * k, 0.9 + 0.1 * k, 0.6, 0.8, 20);
            this.particles.burst(p, new THREE.Color(1, 0.85, 0.3), Math.round(30 * k), 70, 1.0, 0.5, 0.9, 20);
            for (let i = 0; i < Math.round(k); i++) this.rings.spawn(tp(e.x, e.y, 0.2), (i % 2 ? new THREE.Color(1, 0.85, 0.3) : color.clone()).multiplyScalar(0.5), 26 + i * 12, 0.9 + i * 0.25);
            if (k > 2) {
              // fireworks across the table for senior ranks
              for (const [fx, fy] of [[10, 80], [40, 80], [12, 35], [38, 35], [25, 95]] as [number, number][])
                this.particles.burst(tp(fx, fy, 4), new THREE.Color().setHSL(Math.random(), 1, 0.6), 28, 40, 1.0, 0.6, 0.9, 15);
            }
            this.flash = 0.12 + 0.03 * k;
            this.flashColor.copy(color);
            break;
          }
          case 'drain':
            this.particles.burst(p, color, 24, 20, 0.6, 0.6, 0.6);
            break;
          case 'lane':
            this.particles.burst(p, color, 12, 18, 0.4, 0.5, 0.6);
            break;
        }
        break;
      }
      case 'score':
        if (e.amount >= 25_000 || e.label) {
          const big = e.amount >= 500_000;
          this.popups.spawn(tp(e.x, e.y, 2), e.label ? `${e.label} ${e.amount.toLocaleString('en-US')}` : `+${e.amount.toLocaleString('en-US')}`, big ? '#ffcf3a' : this.theme.primary, big);
        }
        break;
      case 'shake':
        this.shake = Math.max(this.shake, e.amount);
        this.shakeDir = e.dir ?? 0;
        break;
      case 'ballLost':
        this.flash = 0.25;
        this.flashColor.set('#ff1030');
        break;
    }
  }

  private flashAt(p: THREE.Vector3, color: THREE.Color, intensity: number) {
    this.flashLight.position.copy(p);
    this.flashLight.position.y += 2;
    this.flashLight.color.copy(color);
    this.flashLight.intensity = Math.max(this.flashLight.intensity, intensity);
  }

  /** project a table point to screen pixels (for DOM overlays) */
  project(x: number, y: number, h = 0) {
    const v = this.table.localToWorld(tp(x, y, h)).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height };
  }

  dispose() {
    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      this.composer.dispose();
      this.composer = null;
    }
    const dump = (obj: THREE.Object3D | null | undefined) => {
      obj?.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Sprite) {
          o.geometry?.dispose();
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          mats.forEach((m) => disposeMaterial(m));
        }
      });
    };
    dump(this.root);
    dump(this.sky);
    if (this.cubeCam) this.scene?.remove(this.cubeCam);
    this.cubeRT?.dispose();
    this.cubeRT = null;
    this.cubeCam = null;
    this.envRT?.dispose();
    this.envRT = null;
    this.pmrem?.dispose();
    this.scene?.remove(this.root);
    this.scene?.remove(this.themeObjects);
    if (this.hemi) this.scene?.remove(this.hemi);
    if (this.sky) this.scene?.remove(this.sky);
    if (this.scene) {
      this.scene.fog = null;
      this.scene.environment = null;
    }
    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];
  }
}
