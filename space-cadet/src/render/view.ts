import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  walls, inserts, RAMPS, BUMPERS, SLINGS, FLIPPERS, FLIPPER_LEN, DROPS, STANDUPS, SATELLITE, MISSION_TARGETS,
  SPINNER, GATE, ORBIT_GATE, PLUNGER, BLACK_HOLE, offsetPath, currentTable, SATELLITE_ACROSS, SCOOP, type WallDef,
  PORTAL, MINI_FLIPPER, BASH_TOY, CAPTIVE,
} from '../table/layout';
import { BALL_RADIUS, type Ball } from '../physics/world';
import type { Game, GameEvent } from '../game/game';
import { THEMES, BALL_SKINS, type Quality, type CameraMode, type Theme, type BallSkin } from '../game/profile';
import {
  drawPlayfield, canvasTexture, drawBackglass, drawApron, drawBumperCap, drawStripes, drawChevrons, drawSky,
  drawRoughness, drawWood, drawBrushed, drawGlassSheen, PF, PF_W, PF_H,
} from './textures';
import { drawNeonChase, drawLedDot, drawStreetPulse, drawSoftGlow, drawSpill } from './neon-art';
import { drawClockFace, drawGearCap } from './clock-art';
import { loadEmberArt, emberArtReady, drawShieldFace, DRAGON_ART, dragonArtCentre } from './ember-art';
import { emberTexture, buildPaintedDragon, buildPaintedTower, picturePlane, type PaintedDragonHandles, type PaintedTowerHandles } from './ember-parts';
import { Particles, Rings, Popups } from './particles';
import { loadRoomHDR, loadCabinetWood } from './assets';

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
  medium: { pixelRatio: 3, shadows: 1024, bloom: true, samples: 2, ao: false, cube: 0, cubeEvery: 0, particles: 700, texRes: 2048, trail: false },
  high: { pixelRatio: 3, shadows: 2048, bloom: true, samples: 4, ao: false, cube: 128, cubeEvery: 2, particles: 1400, texRes: 2560, trail: true },
  ultra: { pixelRatio: 3, shadows: 4096, bloom: true, samples: 4, ao: true, cube: 256, cubeEvery: 1, particles: 2400, texRes: 3072, trail: true },
};

/** Drawing-buffer scale: quality cap × dynamic resolution, never above the display. */
export function targetPixelRatio(quality: Quality, dynamicScale: number, deviceRatio = 1) {
  return Math.min(deviceRatio, PRESETS[quality].pixelRatio) * dynamicScale;
}

/** brightness of the lamps under the side plastics (general illumination) */
const GI_LEVEL = 27;
/** how much the playfield artwork glows by itself */
const PLAYFIELD_GLOW = 0.8;
/** the neon table's glow: strong and wide, catching only the brightest lights (tubes, LEDs, flippers) */
const NEON_BLOOM = { strength: 0.85, radius: 0.55, threshold: 0.9 };
/** the neon table's floor art (lit streets and LED billboards) glows a little more */
const NEON_PLAYFIELD_GLOW = 1.0;
/** how much an unlit insert lamp still shows its colour */
const INSERT_OFF = 0.12;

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
  private disposed = false;
  private themeObjects = new THREE.Group();
  private balls = new Map<number, BallView>();
  private ballMat!: THREE.MeshPhysicalMaterial;
  private ballGlowMat!: THREE.MeshBasicMaterial;
  private ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 48, 32);
  private flippers: THREE.Group[] = [];
  private bumpers: { group: THREE.Group; cap: THREE.Mesh; capMat: THREE.MeshStandardMaterial; body: THREE.MeshPhysicalMaterial; lamp: THREE.MeshBasicMaterial; color: THREE.Color; skirt: THREE.Mesh; ring: THREE.Mesh; egg?: THREE.MeshBasicMaterial }[] = [];
  private slingMats: THREE.MeshPhysicalMaterial[] = [];
  private slingRubbers: THREE.Object3D[] = [];
  private drops: { mesh: THREE.Mesh; y: number }[] = [];
  private standups: THREE.Mesh[] = [];
  private standupMats: THREE.MeshStandardMaterial[] = [];
  private missionTargets: { mesh: THREE.Mesh; mat: THREE.MeshPhysicalMaterial }[] = [];
  private satMat!: THREE.MeshStandardMaterial;
  /** the glowing core behind the reactor target (tables with the target lying across the playfield) */
  private reactorCore: THREE.MeshBasicMaterial | null = null;
  private reactorRing: THREE.Mesh | null = null;
  /** the mystery scoop's glowing well and rim (tables that have one) */
  private scoopGlow: THREE.MeshBasicMaterial | null = null;
  /** clockwork parts: the portal, the Chrono Engine's hands and gears, the captive ball */
  private portalGlow: THREE.MeshBasicMaterial | null = null;
  private portalRim: THREE.MeshBasicMaterial | null = null;
  private portalFrame: THREE.Group | null = null;
  private engineHands: THREE.Object3D[] = [];
  private engineGears: { m: THREE.Object3D; speed: number }[] = [];
  private engineGlow: THREE.MeshBasicMaterial | null = null;
  private engineTop: THREE.Group | null = null;
  private captiveMesh: THREE.Mesh | null = null;
  private crystalMat: THREE.MeshBasicMaterial | null = null;
  private scoopRim: THREE.MeshBasicMaterial | null = null;
  /** ember parts: the dragon on its gold and the castle tower */
  private dragon: PaintedDragonHandles | null = null;
  private tower: PaintedTowerHandles | null = null;
  private dragonHeld = false;
  private dragonBreath = 0;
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
  /** glowing chevron lanes laid flat on each ramp floor: the lit-ramp signal seen from above */
  private rampLanes: { id: 'rampL' | 'rampR'; mat: THREE.MeshBasicMaterial; tex: THREE.Texture }[] = [];
  private wormholeGlow?: THREE.MeshBasicMaterial;
  /** neon city table: glowing tubes along the walls (empty on the other tables) */
  private neonTubes: { mat: THREE.MeshBasicMaterial; tex: THREE.Texture; phase: number }[] = [];
  /** neon city table: glowing lights laid on the floor (LED strips, street lines, rings) */
  private neonFloor: { mat: THREE.MeshBasicMaterial; color: THREE.Color; tex?: THREE.Texture; speed: number; phase: number; base: number; kind: 'steady' | 'pulse' }[] = [];
  /** neon city table: the glowing edge and stripe of each flipper */
  private neonFlippers: { band: THREE.MeshBasicMaterial; stripe: THREE.MeshBasicMaterial; pool: THREE.MeshBasicMaterial }[] = [];
  /** neon city table: the ramp rails, made of glowing neon tube */
  private neonRails: { mat: THREE.MeshBasicMaterial; halo: THREE.MeshBasicMaterial; id: 'rampL' | 'rampR'; color: THREE.Color }[] = [];
  /** neon city table: soft pools of coloured light on the floor that flare when their part is hit */
  private neonPools: { mat: THREE.MeshBasicMaterial; color: THREE.Color; base: number; phase: number; hit: 'bumper' | 'sling' | 'none'; i: number }[] = [];
  private holeMat!: THREE.ShaderMaterial;
  private holeBeam!: THREE.Mesh;
  private keyLight!: THREE.DirectionalLight;
  private flashLight!: THREE.PointLight;
  private themeLights: THREE.PointLight[] = [];
  private hemi!: THREE.HemisphereLight;
  private playfieldMat!: THREE.MeshPhysicalMaterial;
  private backglassMat!: THREE.MeshBasicMaterial;
  private apronMat!: THREE.MeshPhysicalMaterial;
  private sky!: THREE.Mesh;
  private backbox: THREE.Object3D | null = null;

  // camera state
  private camTarget = new THREE.Vector3();
  private camBasePos = new THREE.Vector3();
  private follow = 0;
  shake = 0;
  private shakeDir = 0;
  /** player setting: screen shake on hits */
  shakeEnabled = true;
  private shakeOff = new THREE.Vector3();
  private camRight = new THREE.Vector3();
  private camUp = new THREE.Vector3();
  slowmoAmt = 0;
  private flash = 0;
  private flashColor = new THREE.Color();
  private frame = 0;
  private width = 1;
  private height = 1;
  safeTop = 0;
  safeRight = 0;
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
    renderer.toneMappingExposure = 1.4;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.root.add(this.table);
    this.table.rotation.x = TILT;
    scene.add(this.root);
    scene.add(this.themeObjects);
    scene.fog = new THREE.FogExp2(0x050302, 0.0025);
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
    if (currentTable.id === 'neon') {
      this.buildNeonTubes();
      this.buildNeonFloor();
    }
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
    // arcade room: warm overhead light, dark floor bounce
    this.hemi = new THREE.HemisphereLight(0xfff0dc, 0x140e0a, 0.65);
    this.scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xfff4e6, 2.1);
    key.position.set(-14, 95, 30);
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
    key.shadow.radius = 4;
    this.table.add(key, key.target);
    this.keyLight = key;
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.35);
    fill.position.set(30, 40, 60);
    this.table.add(fill);

    // GI: warm incandescent bulbs hidden under the side plastics and the top arch
    const positions: [number, number, number][] = [[-1, 30, 12], [55, 30, 12], [-1, 80, 12], [55, 80, 12], [25, 118, 16]];
    for (const p of positions) {
      const l = new THREE.PointLight(0xffd7a0, GI_LEVEL, 60, 1.5);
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
    loadRoomHDR()
      .then((tex) => {
        if (this.disposed || !this.renderer) return;
        const rt = this.pmrem.fromEquirectangular(tex);
        this.envRT?.dispose();
        this.envRT = rt;
        this.scene.environment = rt.texture;
        this.scene.environmentIntensity = 0.85;
        // turn the studio so its neon tubes and window line up with the player's view
        this.scene.environmentRotation.set(0, Math.PI * 0.62, 0);
      })
      .catch(() => {
        /* keep the procedural room */
      });
  }

  /** arcade-room environment used for all PBR reflections: ceiling tubes, other machines' glow */
  private rebuildEnvMap() {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x050403);
    const box = new THREE.Mesh(new THREE.BoxGeometry(100, 60, 100), new THREE.MeshBasicMaterial({ color: 0x0b0907, side: THREE.BackSide }));
    env.add(box);
    const panel = (w: number, h: number, color: THREE.ColorRepresentation, intensity: number, pos: [number, number, number], rot: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.rotation.set(...rot);
      env.add(m);
    };
    // fluorescent ceiling tubes
    for (const x of [-24, 24]) panel(2.5, 46, 0xfff3e2, 1.8, [x, 29, -4], [Math.PI / 2, 0, 0]);
    // warm softbox above the player
    panel(30, 8, 0xffe2b8, 0.7, [0, 22, 40], [Math.PI / 3, Math.PI, 0]);
    // other machines down the row (colored glow, low)
    panel(16, 10, this.theme.primary, 1.1, [-49, 8, -20], [0, Math.PI / 2, 0]);
    panel(16, 10, this.theme.accent, 0.9, [49, 8, 10], [0, -Math.PI / 2, 0]);
    panel(22, 8, 0xff7a3a, 0.7, [-49, 7, 22], [0, Math.PI / 2, 0]);
    panel(26, 9, this.theme.secondary, 0.8, [10, 9, -49], [0, 0, 0]);
    // floor bounce
    panel(100, 100, 0x2a1c12, 0.35, [0, -29, 0], [-Math.PI / 2, 0, 0]);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(env, 0.015);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.9;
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
    if (SCOOP) {
      const sh = new THREE.Path();
      sh.absarc(SCOOP.x - CX, SCOOP.y - CY, SCOOP.r + 0.35, 0, Math.PI * 2, true);
      shape.holes.push(sh);
    }
    if (PORTAL) {
      const ph = new THREE.Path();
      ph.absarc(PORTAL.x - CX, PORTAL.y - CY, PORTAL.r + 0.35, 0, Math.PI * 2, true);
      shape.holes.push(ph);
    }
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
      map, roughness: 0.6, roughnessMap: rough, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.1,
      envMapIntensity: 0.35,
      // the artwork glows a little by itself, like a playfield lit from all around,
      // so the dark themes don't sink into black away from the lights
      emissive: new THREE.Color(0xffffff), emissiveMap: map, emissiveIntensity: currentTable.id === 'neon' ? NEON_PLAYFIELD_GLOW : currentTable.id === 'clockwork' ? PLAYFIELD_GLOW * 1.45 : currentTable.id === 'ember' ? PLAYFIELD_GLOW * 1.15 : PLAYFIELD_GLOW,
    });
    const pf = new THREE.Mesh(geo, this.playfieldMat);
    pf.receiveShadow = true;
    this.table.add(pf);
    // the ember table's painted rock and gold arrive in the background; repaint when they do
    if (currentTable.id === 'ember' && !emberArtReady()) loadEmberArt().then(() => this.refreshEmberArt());
    // the playfield glass: invisible except for soft reflected light streaks
    const sheen = new THREE.Mesh(
      new THREE.PlaneGeometry(PF_W + 2, PF_H + 6),
      new THREE.MeshBasicMaterial({ map: canvasTexture(drawGlassSheen(), true, 4), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    sheen.rotation.x = -Math.PI / 2;
    sheen.position.set((PF.x0 + PF.x1) / 2 - CX, 9.5, CY - (PF.y0 + PF.y1) / 2);
    sheen.renderOrder = 20;
    this.table.add(sheen);
    // underside base so the hole and drop slots have depth
    const under = new THREE.Mesh(new THREE.PlaneGeometry(PF_W, PF_H), this.std({ color: 0x050507, roughness: 1 }));
    under.rotation.x = -Math.PI / 2;
    under.position.set((PF.x0 + PF.x1) / 2 - CX, -3.2, CY - (PF.y0 + PF.y1) / 2);
    this.table.add(under);
  }

  /** repaint the playfield and backglass once the ember table's pictures have loaded */
  private refreshEmberArt() {
    if (this.disposed || currentTable.id !== 'ember' || !this.playfieldMat) return;
    const old = this.playfieldMat.map;
    const map = canvasTexture(drawPlayfield(this.theme, this.preset.texRes), true, this.renderer.capabilities.getMaxAnisotropy());
    this.playfieldMat.map = map;
    this.playfieldMat.emissiveMap = map;
    this.playfieldMat.needsUpdate = true;
    old?.dispose();
    if (this.backglassMat) {
      const oldG = this.backglassMat.map;
      this.backglassMat.map = canvasTexture(drawBackglass(this.theme), true, 4);
      this.backglassMat.needsUpdate = true;
      oldG?.dispose();
    }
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
    const clock = currentTable.id === 'clockwork';
    const ember = currentTable.id === 'ember';
    // the clockwork table's rails are brass and its side boards dark varnished wood;
    // the ember table's rails are old gold and its boards dark red-brown wood
    const chrome = clock
      ? this.std({ color: 0xd8a84e, metalness: 1, roughness: 0.22 })
      : ember
        ? this.std({ color: 0xc8923a, metalness: 1, roughness: 0.26 })
        : this.std({ color: 0xd9dde3, metalness: 1, roughness: 0.14 });
    // outer side boards: black satin-painted wood, like the inside walls of a real cabinet
    const outer = this.phys({ color: clock ? 0x4a2a14 : ember ? 0x3a160a : 0x151210, metalness: 0, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25 });
    // classic white rubber
    const rubber = this.std({ color: 0xeeeae2, metalness: 0, roughness: 0.62 });
    const groups: Record<string, THREE.BufferGeometry[]> = { chrome: [], outer: [], rubber: [] };
    const overDragon = (wd: (typeof walls)[number]) =>
      currentTable.id === 'ember' && !!BASH_TOY && wd.pts.every(([px, py]) => Math.hypot(px - BASH_TOY!.x, py - BASH_TOY!.y) < 8);
    for (const wd of walls) {
      if (wd.layer !== 0 || overDragon(wd)) continue;
      const key = wd.style === 'outer' ? 'outer' : wd.style === 'rubber' ? 'rubber' : 'chrome';
      groups[key].push(...this.wallGeometry(wd));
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

    // posts around slings: steel post, white rubber ring, translucent plastic star-post cap
    const postGeo = new THREE.CylinderGeometry(0.42, 0.42, 2.2, 16);
    const ringGeo = new THREE.TorusGeometry(0.62, 0.22, 12, 28);
    ringGeo.rotateX(Math.PI / 2);
    const capGeo = new THREE.CylinderGeometry(0.55, 0.45, 0.45, 20);
    const capMat = this.phys({
      color: this.theme.accent, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.85,
      emissive: new THREE.Color(this.theme.accent), emissiveIntensity: 0.18,
    });
    const posts: [number, number][] = [];
    for (const s of SLINGS) posts.push(s.a, s.b, s.c);
    for (const [x, y] of posts) {
      const g = new THREE.Group();
      tp(x, y, 0, g.position);
      const p = new THREE.Mesh(postGeo, chrome);
      p.position.y = 1.1;
      const r = new THREE.Mesh(ringGeo, rubber);
      r.position.y = 0.9;
      const c = new THREE.Mesh(capGeo, capMat);
      c.position.y = 2.35;
      p.castShadow = r.castShadow = c.castShadow = true;
      g.add(p, r, c);
      this.table.add(g);
    }
  }

  /**
   * Neon city table: a glowing tube runs along the top of every cabinet wall and
   * guide rail, so the whole table is outlined in neon. Each tube is coloured
   * along its length and carries a slow-running band of brighter light.
   */
  private buildNeonTubes() {
    const palette = ['#18f0ff', '#9b4dff', '#ff2bd6'].map((h) => new THREE.Color(h));
    const along = (t: number, offset: number) => {
      // smooth cycle cyan -> purple -> pink -> cyan along the tube
      const u = (((t + offset) % 1) + 1) % 1 * palette.length;
      const a = palette[Math.floor(u) % palette.length], b = palette[(Math.floor(u) + 1) % palette.length];
      return a.clone().lerp(b, u - Math.floor(u));
    };
    let n = 0;
    const spillTex = canvasTexture(drawSpill(), true, 1);
    for (const wd of walls) {
      // every wall on the playfield floor gets a tube: cabinet, rails, lane dividers, sling rubbers
      if (wd.layer !== 0 || wd.style === 'pocket' || wd.style === 'gate' || wd.style === 'ramp') continue;
      if (wd.pts.length < 2) continue;
      // on the ember table the painted dragon covers its own rails: they still stop the ball, they just aren't drawn
      if (currentTable.id === 'ember' && BASH_TOY && wd.pts.every(([px, py]) => Math.hypot(px - BASH_TOY!.x, py - BASH_TOY!.y) < 8)) continue;
      const h = wd.height + 0.25;
      const path = new THREE.CurvePath<THREE.Vector3>();
      let len = 0;
      for (let i = 1; i < wd.pts.length; i++) {
        const a = tp(wd.pts[i - 1][0], wd.pts[i - 1][1], h), b = tp(wd.pts[i][0], wd.pts[i][1], h);
        if (a.distanceTo(b) < 1e-3) continue;
        path.add(new THREE.LineCurve3(a, b));
        len += a.distanceTo(b);
      }
      if (!path.curves.length) continue;
      const segs = Math.max(8, Math.round(len * 2));
      const big = wd.style === 'outer' || wd.style === 'guide';
      const radius = big ? 0.5 : 0.38;
      const geo = new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, segs, radius, 8, false);
      // colour each ring of vertices by how far along the tube it is
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const colors = new Float32Array(uv.count * 3);
      for (let i = 0; i < uv.count; i++) {
        const c = along(uv.getX(i) * (len / 90), n * 0.37);
        colors.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const tex = canvasTexture(drawNeonChase(), true, 1);
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.set(Math.max(1, Math.round(len / 14)), 1);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: tex, vertexColors: true, toneMapped: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 2;
      this.table.add(mesh);
      this.neonTubes.push({ mat, tex, phase: n * 1.7 });
      // the tube lights the floor beside it: a soft coloured band, brightest under the tube
      {
        const pts = wd.pts.map(([x, y]) => ({ x, y }));
        const half = big ? 2.8 : 2.0;
        const A = offsetPath(pts, half), B = offsetPath(pts, -half);
        const pos: number[] = [], uvs: number[] = [], cols: number[] = [], idx: number[] = [];
        let run = 0;
        for (let i = 0; i < pts.length; i++) {
          if (i) run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          const a = tp(A[i][0], A[i][1], 0.045 + n * 0.0003), b = tp(B[i][0], B[i][1], 0.045 + n * 0.0003);
          pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
          uvs.push(0, 0, 0, 1);
          const c = along(run / 90, n * 0.37);
          cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
          if (i < pts.length - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        sg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        sg.setIndex(idx);
        const smat = new THREE.MeshBasicMaterial({
          color: 0xffffff, map: spillTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
          depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        });
        this.disposables.push(smat);
        const spill = new THREE.Mesh(sg, smat);
        spill.renderOrder = 1;
        this.table.add(spill);
        this.neonFloor.push({ mat: smat, color: new THREE.Color(1, 1, 1), speed: 0, phase: n * 1.7, base: big ? 0.55 : 0.45, kind: 'steady' });
      }
      n++;
    }
  }

  /**
   * Neon city table: lights on the playfield floor, so the inside of the table
   * glows and not only its edges. Glowing street lines cross the floor with a
   * light pulse running along each, LED strips run up the lanes, and neon rings
   * circle the vault, the bumpers and the targets.
   */
  private buildNeonFloor() {
    const C = { cyan: '#18f0ff', pink: '#ff2bd6', purple: '#9b4dff', yellow: '#ffe14d', green: '#39ff88', red: '#ff3355' };
    const flat = (mat: THREE.MeshBasicMaterial, geo: THREE.BufferGeometry, x: number, y: number, h: number, rot = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rot;
      tp(x, y, h, m.position);
      m.renderOrder = 3;
      this.table.add(m);
      return m;
    };
    const glowMat = (color: string, map?: THREE.Texture) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color), map, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      });
      this.disposables.push(mat);
      return mat;
    };
    let n = 0;
    // a strip from (x0,y0) to (x1,y1) laid on the floor, textured along its length
    const strip = (x0: number, y0: number, x1: number, y1: number, width: number, color: string, draw: () => HTMLCanvasElement,
      tile: number, speed: number, base: number, kind: 'steady' | 'pulse') => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const tex = canvasTexture(draw(), true, 4);
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.set(Math.max(1, Math.round(len / tile)), 1);
      const mat = glowMat(color, tex);
      // the plane runs along x; turn it to point from start to end (table y is -z in 3D)
      flat(mat, new THREE.PlaneGeometry(len, width), (x0 + x1) / 2, (y0 + y1) / 2, 0.05 + n * 0.0005, Math.atan2(y1 - y0, x1 - x0));
      this.neonFloor.push({ mat, color: new THREE.Color(color), tex, speed, phase: n * 1.3, base, kind });
      n++;
    };
    const ring = (x: number, y: number, r: number, w: number, color: string, base: number, kind: 'steady' | 'pulse') => {
      const mat = glowMat(color);
      flat(mat, new THREE.RingGeometry(r - w / 2, r + w / 2, 64), x, y, 0.06 + n * 0.0005);
      this.neonFloor.push({ mat, color: new THREE.Color(color), speed: 0, phase: n * 1.3, base, kind });
      n++;
    };

    // glowing streets across the open floor, each with a pulse of light running along it
    const streets: [number, number, number, number, string][] = [
      [7, 34, 7, 88, C.purple], [15, 22, 15, 100, C.cyan], [35, 22, 35, 100, C.pink], [43, 34, 43, 88, C.purple],
      [4, 46, 46, 46, C.cyan], [4, 58, 46, 58, C.purple], [4, 90, 46, 90, C.pink],
    ];
    for (const [x0, y0, x1, y1, col] of streets) strip(x0, y0, x1, y1, 1.1, col, drawStreetPulse, 26, 0.35, 0.9, 'steady');
    // LED strips up the inlanes and outlanes, and beside the belt of lights
    const leds: [number, number, number, number, string][] = [
      [2.75, 15, 2.75, 31, C.red], [47.45, 15, 47.45, 31, C.red],
      [6.55, 24, 6.55, 31, C.cyan], [43.45, 24, 43.45, 31, C.cyan],
      [currentTable.belt.from[0] - 1.2, currentTable.belt.from[1], currentTable.belt.to[0] - 1.2, currentTable.belt.to[1], C.yellow],
      [10.5, 4, 2, 12, C.pink], [39.5, 4, 48, 12, C.pink],
    ];
    for (const [x0, y0, x1, y1, col] of leds) strip(x0, y0, x1, y1, 0.9, col, drawLedDot, 0.9, 1.4, 1.2, 'steady');
    // rings: the vault, every bumper, the mission targets and the antenna
    ring(BLACK_HOLE.x, BLACK_HOLE.y, BLACK_HOLE.ringR, 0.45, C.pink, 1.3, 'pulse');
    ring(BLACK_HOLE.x, BLACK_HOLE.y, BLACK_HOLE.ringR - 1.6, 0.3, C.cyan, 1.1, 'pulse');
    BUMPERS.forEach((b, i) => ring(b.x, b.y, b.r + 1.3, 0.35, [C.cyan, C.pink, C.yellow, C.green, C.green][i] ?? C.cyan, 1.2, 'pulse'));
    MISSION_TARGETS.forEach((m) => ring(m.cx, m.cy, 2.1, 0.25, C.yellow, 1, 'pulse'));
    ring(SATELLITE.cx, SATELLITE.cy, 2.4, 0.25, C.yellow, 1, 'pulse');
    for (const st of STANDUPS) ring(st.cx, st.cy, 1.6, 0.22, C.green, 1, 'pulse');
    for (const d of DROPS) ring(d.cx, d.cy, 1.7, 0.22, C.pink, 1, 'pulse');

    // soft pools of coloured light on the floor around the glowing parts
    const glowTex = canvasTexture(drawSoftGlow(), true, 1);
    const pool = (x: number, y: number, size: number, color: string, base: number, hit: 'bumper' | 'sling' | 'none', i = 0) => {
      const mat = glowMat(color, glowTex);
      flat(mat, new THREE.PlaneGeometry(size, size), x, y, 0.03 + n * 0.0003);
      this.neonPools.push({ mat, color: new THREE.Color(color), base, phase: n * 1.1, hit, i });
      n++;
    };
    BUMPERS.forEach((b, i) => pool(b.x, b.y, b.r * 6.5, [C.cyan, C.pink, C.yellow, C.green, C.green][i] ?? C.cyan, 0.55, 'bumper', i));
    pool(BLACK_HOLE.x, BLACK_HOLE.y, BLACK_HOLE.ringR * 3.4, C.pink, 0.5, 'none');
    SLINGS.forEach((sl, i) => {
      const cx = (sl.a[0] + sl.b[0] + sl.c[0]) / 3, cy = (sl.a[1] + sl.b[1] + sl.c[1]) / 3;
      pool(cx, cy, 11, i ? C.pink : C.cyan, 0.4, 'sling', i);
    });
  }

  private buildCabinet() {
    const woodTex = canvasTexture(drawWood(512), true, 8);
    woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
    woodTex.repeat.set(1, 6);
    const body = this.phys({ map: woodTex, color: 0x6b5a4c, metalness: 0, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.12 });
    // photographed walnut replaces the drawn grain once loaded
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    loadCabinetWood(aniso)
      .then((w) => {
        if (this.disposed) return;
        const maps = [w.map, w.normalMap, w.roughnessMap].map((t) => {
          const c = t.clone();
          c.repeat.set(6, 1);
          return c;
        });
        body.map?.dispose();
        body.map = maps[0];
        body.normalMap = maps[1];
        body.normalScale.set(0.6, 0.6);
        body.roughnessMap = maps[2];
        body.roughness = 1;
        body.color.set(0xffffff);
        body.needsUpdate = true;
      })
      .catch(() => {
        /* keep the drawn grain */
      });
    const brushed = canvasTexture(drawBrushed(256), false, 8);
    brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
    brushed.repeat.set(1, 12);
    const steel = this.std({ color: 0xa9aeb5, metalness: 1, roughness: 0.35, roughnessMap: brushed });
    const railGeo = new THREE.BoxGeometry(3.2, 5.5, 128);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, body);
      rail.position.set(side * (CX + 2.6), 1.2, CY - 55);
      rail.castShadow = rail.receiveShadow = true;
      this.table.add(rail);
      // stainless side rail with a rolled inner edge
      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.4, 128), steel);
      cap.position.set(side * (CX + 2.6), 4.15, CY - 55);
      cap.castShadow = true;
      this.table.add(cap);
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 128, 12), steel);
      lip.rotation.x = Math.PI / 2;
      lip.position.set(side * (CX + 0.85), 4.05, CY - 55);
      this.table.add(lip);
    }
    // front + polished lockdown bar
    const front = new THREE.Mesh(new THREE.BoxGeometry(62, 5.5, 4), body);
    tp(27, -7, 1.2, front.position);
    this.table.add(front);
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(1.0, 58, 8, 24), this.std({ color: 0x7d838b, metalness: 1, roughness: 0.34, envMapIntensity: 0.6 }));
    bar.rotation.z = Math.PI / 2;
    tp(27, -7.5, 4.5, bar.position);
    bar.castShadow = true;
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
    this.backglassMat = new THREE.MeshBasicMaterial({ map: glassTex, color: new THREE.Color(1.05, 1.05, 1.05) });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(58, 36.25), this.backglassMat);
    glass.position.set(0, 24, 4.05);
    backbox.add(glass);
    // glass pane in front of the art (reflections), held by a steel trim
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(58, 36.25), this.phys({ color: 0x000000, transparent: true, opacity: 0.18, roughness: 0.02, metalness: 0, envMapIntensity: 1.5, depthWrite: false }));
    pane.position.set(0, 24, 4.4);
    backbox.add(pane);
    const trimMat = this.std({ color: 0xb8bdc4, metalness: 1, roughness: 0.25 });
    for (const [w, h, x, y] of [[60.5, 1.2, 0, 42.7], [60.5, 1.2, 0, 5.3], [1.2, 38.6, -29.65, 24], [1.2, 38.6, 29.65, 24]] as const) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.8), trimMat);
      t.position.set(x, y, 4.5);
      backbox.add(t);
    }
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
    this.apronMat = this.phys({ color: 0xffffff, metalness: 0.35, roughness: 0.35, map: apTex, clearcoat: 0.6, clearcoatRoughness: 0.15 });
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
    // a pop bumper: black base, steel skirt, translucent lit body, domed printed cap
    const baseGeo = new THREE.CylinderGeometry(3.0, 3.1, 0.3, 40);
    const skirtGeo = new THREE.CylinderGeometry(2.55, 2.95, 0.42, 40, 1, true);
    const bodyGeo = new THREE.CylinderGeometry(2.3, 2.42, 1.5, 40, 1, true);
    const lampGeo = new THREE.CylinderGeometry(1.5, 1.5, 1.1, 24);
    const capGeo = new THREE.LatheGeometry(
      [[0, 0], [2.62, 0], [2.78, 0.1], [2.76, 0.3], [2.5, 0.46], [1.8, 0.58], [0.9, 0.64], [0, 0.66]].map(([x, y]) => new THREE.Vector2(x, y)),
      48,
    );
    // print the cap artwork straight down onto the dome
    {
      const p = capGeo.attributes.position as THREE.BufferAttribute;
      const uv = capGeo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 5.6 + 0.5, -p.getZ(i) / 5.6 + 0.5);
    }
    const ringGeo = new THREE.TorusGeometry(2.62, 0.12, 10, 48);
    ringGeo.rotateX(Math.PI / 2);
    const metal = this.std({ color: 0xdfe6f0, metalness: 1, roughness: 0.2 });
    const satin = this.std({ color: 0xb8bec8, metalness: 1, roughness: 0.32, side: THREE.DoubleSide });
    const black = this.phys({ color: 0x111114, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const rodGeo = new THREE.CylinderGeometry(0.1, 0.1, 1.4, 8);
    const screwGeo = new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    BUMPERS.forEach((b, i) => {
      let eggMat: THREE.MeshBasicMaterial | undefined;
      const color = currentTable.id === 'clockwork' ? '#ffb347' : currentTable.id === 'ember' ? '#ff6a1a' : [this.theme.primary, this.theme.accent, this.theme.secondary, '#ff9a2e', '#ff9a2e'][i];
      const group = new THREE.Group();
      tp(b.x, b.y, 0, group.position);
      if (b.r < 2.5) group.scale.setScalar(b.r / 2.6);
      const base = new THREE.Mesh(baseGeo, black);
      base.position.y = 0.15;
      const skirt = new THREE.Mesh(skirtGeo, satin);
      skirt.position.y = 0.55;
      const bodyMat = this.phys({
        color, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.62, side: THREE.DoubleSide,
        emissive: new THREE.Color(color), emissiveIntensity: 0.45, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false,
      });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 1.3;
      // the lamp inside the body, seen through the coloured plastic
      const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.9) });
      this.disposables.push(lampMat);
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.y = 1.25;
      const capTex = canvasTexture(currentTable.id === 'clockwork' ? drawGearCap() : drawBumperCap(color), true, 8);
      const capMat = this.phys({ map: capTex, emissive: new THREE.Color(0xffffff), emissiveMap: capTex, emissiveIntensity: 0.6, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06 });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 2.05;
      const ring = new THREE.Mesh(ringGeo, metal);
      ring.position.y = 0.95;
      // the three steel rods that pull the ring down, and screws in the cap
      const rods = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.5;
        const rod = new THREE.Mesh(rodGeo, metal);
        rod.position.set(Math.cos(a) * 2.62, 1.55, Math.sin(a) * 2.62);
        rod.castShadow = true;
        rods.add(rod);
        const screw = new THREE.Mesh(screwGeo, metal);
        screw.position.set(Math.cos(a + 1.05) * 2.2, 0.5, Math.sin(a + 1.05) * 2.2);
        cap.add(screw);
      }
      ring.add(rods);
      rods.position.y = -0.95;
      for (const m of [base, skirt, cap]) m.castShadow = true;
      group.add(base, skirt, lamp, body, cap, ring);
      if (currentTable.id === 'clockwork') {
        // a brass gear around the foot of each bumper
        group.add(this.gearMesh(3.55, 3.05, 14, 0.45, this.std({ color: 0xc99a3e, metalness: 1, roughness: 0.3 }), 0.95));
      }
      if (currentTable.id === 'ember') {
        // a painted dragon egg in its nest, seen from above, riding on the bumper cap so it bobs when hit
        body.visible = false;
        lamp.visible = false;
        ring.visible = false;
        skirt.visible = false;
        base.visible = false;
        capMat.visible = false;
        cap.children.forEach((ch) => (ch.visible = false));
        const egg = picturePlane('ember_egg_top.png', 8.8, 9.3, this.disposables);
        egg.mesh.position.y = 0.1;
        egg.mesh.renderOrder = 4;
        cap.add(egg.mesh);
        eggMat = egg.mat;
      }
      if (currentTable.id === 'neon') {
        // a neon tube around the foot of each bumper, and a brighter lit body
        bodyMat.emissiveIntensity = 1.1;
        const neonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.8), toneMapped: false });
        this.disposables.push(neonMat);
        const neon = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.2, 10, 56).rotateX(Math.PI / 2), neonMat);
        neon.position.y = 0.32;
        group.add(neon);
      }
      this.table.add(group);
      this.bumpers.push({ group, cap, capMat, body: bodyMat, lamp: lampMat, color: new THREE.Color(color), skirt, ring, egg: eggMat });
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
    const ember = currentTable.id === 'ember';
    const white = ember
      ? this.std({ color: 0x3a2a22, roughness: 0.9, map: emberTexture('basalt', [0.25, 0.25]) })
      : this.phys({ color: 0xf1efea, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const plastic = ember ? '#3a0e06' : this.theme.accent;
    const rubber = ember ? this.std({ color: 0xd9a84e, metalness: 0.9, roughness: 0.3, emissive: new THREE.Color(0x6a4008), emissiveIntensity: 0.6 }) : this.std({ color: 0xeeeae2, roughness: 0.62 });
    const gold = ember ? this.std({ color: 0xffc85a, metalness: 1, roughness: 0.22, emissive: new THREE.Color(0xa87018), emissiveIntensity: 0.8 }) : null;
    SLINGS.forEach((s, i) => {
      const { a, b, c } = s;
      const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
      const inset = (p: [number, number], k: number) => [p[0] + (cx - p[0]) * k, p[1] + (cy - p[1]) * k] as [number, number];
      const body = new THREE.Mesh(this.extrude([inset(a, 0.18), inset(b, 0.18), inset(c, 0.18)], 1.7, 0.2), white);
      body.castShadow = body.receiveShadow = true;
      this.table.add(body);
      // translucent coloured plastic cover, lit from below when the sling fires
      const mat = this.phys({
        color: plastic, transparent: true, opacity: 0.78, roughness: 0.08, clearcoat: 1,
        emissive: new THREE.Color(plastic), emissiveIntensity: 0.15,
      });
      const top = new THREE.Mesh(this.extrude([inset(a, 0.05), inset(b, 0.05), inset(c, 0.05)], 0.18, 0.05), mat);
      top.position.y = 2.05;
      top.castShadow = true;
      this.table.add(top);
      this.slingMats.push(mat);
      if (ember && gold) {
        // the painting's slingshots: black stone edged in gold, with a glowing ember star in the middle
        mat.opacity = 1;
        mat.transparent = false;
        mat.emissive.set('#ff4a10');
        const tri = [inset(a, 0.08), inset(b, 0.08), inset(c, 0.08)];
        for (let k = 0; k < 3; k++) {
          const p0 = tp(tri[k][0], tri[k][1], 2.3), p1 = tp(tri[(k + 1) % 3][0], tri[(k + 1) % 3][1], 2.3);
          const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, p0.distanceTo(p1), 8), gold);
          edge.position.copy(p0).add(p1).multiplyScalar(0.5);
          edge.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
          this.table.add(edge);
        }
        const star = document.createElement('canvas');
        star.width = star.height = 64;
        const sg = star.getContext('2d')!;
        const gr = sg.createRadialGradient(32, 32, 0, 32, 32, 30);
        gr.addColorStop(0, 'rgba(255,240,180,1)');
        gr.addColorStop(0.3, 'rgba(255,140,40,0.9)');
        gr.addColorStop(1, 'rgba(255,60,0,0)');
        sg.fillStyle = gr;
        sg.beginPath();
        for (let q = 0; q < 10; q++) {
          const rr = q % 2 ? 11 : 30, an = (q / 10) * Math.PI * 2 - Math.PI / 2;
          sg.lineTo(32 + Math.cos(an) * rr, 32 + Math.sin(an) * rr);
        }
        sg.fill();
        const stex = new THREE.CanvasTexture(star);
        const smat = new THREE.MeshBasicMaterial({ map: stex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
        this.disposables.push(stex, smat);
        const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), smat);
        tp(cx, cy, 2.3, sm.position);
        sm.renderOrder = 6;
        this.table.add(sm);
      }
      // rubber band on the kicking face
      const dx = c[0] - a[0], dy = c[1] - a[1];
      const len = Math.hypot(dx, dy);
      const rub = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, len, 6, 12), rubber);
      rub.rotation.z = Math.PI / 2;
      const holder = new THREE.Group();
      holder.add(rub);
      tp((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 0.9, holder.position);
      holder.rotation.y = Math.atan2(dy, dx);
      rub.castShadow = true;
      holder.userData.normal = new THREE.Vector3(-dy / len, 0, -dx / len).multiplyScalar(i === 0 ? 1 : -1);
      holder.userData.base = holder.position.clone();
      this.table.add(holder);
      this.slingRubbers.push(holder);
    });
  }

  private buildFlippers() {
    FLIPPERS.forEach((f) => {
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
      // rounded white plastic bat with a red rubber band around its edge
      const bodyGeo = new THREE.ExtrudeGeometry(mk(-0.28), { depth: 1.3, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 5, curveSegments: 32 });
      bodyGeo.rotateX(-Math.PI / 2);
      const band = mk(-0.05);
      band.holes.push(mk(-0.32));
      const rubGeo = new THREE.ExtrudeGeometry(band, { depth: 0.5, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.12, bevelSegments: 4, curveSegments: 32 });
      rubGeo.rotateX(-Math.PI / 2);
      const emberBat = currentTable.id === 'ember';
      // ember: a cream-and-gold bat like the painting's, edged in old gold
      const body = new THREE.Mesh(bodyGeo, this.phys(emberBat
        ? { color: 0xe8d4a8, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color(0x3a2008), emissiveIntensity: 0.6 }
        : { color: 0xf6f4ee, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 }));
      body.position.y = 0.3;
      const rub = new THREE.Mesh(rubGeo, this.phys(emberBat
        ? { color: 0x7a1a0c, roughness: 0.4, emissive: new THREE.Color(0x5a1004), emissiveIntensity: 0.6 }
        : { color: 0xa8101a, roughness: 0.55, sheen: 0.6, sheenColor: new THREE.Color(0xff6a6a), sheenRoughness: 0.5 }));
      rub.position.y = 0.66;
      // printed stripe with a thin pinline
      const pinline = new THREE.Mesh(this.extrudeLocal(mk(-0.62), 0.02), this.std({ color: 0x15151c, roughness: 0.4 }));
      pinline.position.y = 1.86;
      const stripe = new THREE.Mesh(this.extrudeLocal(mk(-0.72), 0.02), this.std(currentTable.id === 'ember'
        ? { color: 0xd9a84e, metalness: 1, roughness: 0.25, emissive: new THREE.Color(0x8a5a10), emissiveIntensity: 0.8 }
        : { color: this.theme.secondary, roughness: 0.35 }));
      stripe.position.y = 1.87;
      // chrome pivot: washer and domed nut
      const chrome = this.std({ color: 0xd8dee8, metalness: 1, roughness: 0.12 });
      const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.08, 24), chrome);
      washer.position.y = 1.9;
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), chrome);
      nut.position.y = 1.93;
      body.castShadow = rub.castShadow = true;
      let neonPool: THREE.Mesh | null = null;
      if (currentTable.id === 'neon') {
        // neon flippers: a dark glossy bat with a glowing neon band and stripe
        const band = new THREE.MeshBasicMaterial({ color: new THREE.Color('#18f0ff').multiplyScalar(1.6), toneMapped: false });
        const glowStripe = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2bd6').multiplyScalar(1.4), toneMapped: false });
        this.disposables.push(band, glowStripe);
        (rub as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material = band;
        (stripe as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material = glowStripe;
        body.material = this.phys({ color: 0x1a1030, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, emissive: new THREE.Color('#9b4dff'), emissiveIntensity: 0.7 });
        const pool = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#18f0ff'), map: canvasTexture(drawSoftGlow(), true, 1), transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        });
        this.disposables.push(pool);
        const pm = new THREE.Mesh(new THREE.PlaneGeometry(L + 6, 7), pool);
        pm.rotation.x = -Math.PI / 2;
        pm.position.set(L / 2, 0.04, 0);
        pm.renderOrder = 3;
        neonPool = pm;
        this.neonFlippers.push({ band, stripe: glowStripe, pool });
      }
      const g = new THREE.Group();
      g.add(body, rub, pinline, stripe, washer, nut);
      if (neonPool) g.add(neonPool);
      tp(f.px, f.py, 0, g.position);
      g.rotation.y = f.rest;
      this.table.add(g);
      this.flippers.push(g);
    });
    if (MINI_FLIPPER) {
      // the upper mini-flipper: the same bat, scaled down
      const g = this.flippers[0].clone();
      g.scale.setScalar(MINI_FLIPPER.len / FLIPPER_LEN);
      tp(MINI_FLIPPER.px, MINI_FLIPPER.py, 0, g.position);
      g.rotation.y = MINI_FLIPPER.rest;
      this.table.add(g);
      this.flippers.push(g);
    }
  }

  private extrudeLocal(shape: THREE.Shape, depth: number) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
    g.rotateX(-Math.PI / 2);
    return g;
  }

  private buildTargets() {
    const dw = Math.hypot(DROPS[0].b[0] - DROPS[0].a[0], DROPS[0].b[1] - DROPS[0].a[1]) - 0.1;
    const dropGeo = new THREE.BoxGeometry(dw, 2.3, 0.5);
    DROPS.forEach((d, i) => {
      const letter = currentTable.bankLetters?.drops[i];
      const face = this.phys({ color: currentTable.colors.drop, emissive: new THREE.Color(currentTable.colors.drop), emissiveIntensity: 0.3, roughness: 0.3, clearcoat: 0.8 });
      if (letter && currentTable.id === 'ember') {
        // a red heraldic shield with a gold letter (F-I-R-E)
        const tex = canvasTexture(drawShieldFace(letter), true, 4);
        this.disposables.push(tex);
        face.map = tex;
        face.emissiveMap = tex;
        face.color = new THREE.Color(0xffffff);
        face.emissive = new THREE.Color(0xffffff);
        face.emissiveIntensity = 0.35;
      } else if (letter) {
        // a big letter printed on the target face (T-I-M-E on Clockwork)
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 96;
        const g = c.getContext('2d')!;
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, 128, 96);
        g.font = "900 82px Orbitron, 'Segoe UI', sans-serif";
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#10141c';
        g.fillText(letter, 64, 52);
        const tex = canvasTexture(c, true, 4);
        this.disposables.push(tex);
        face.map = tex;
        face.emissiveMap = tex;
      }
      const side = this.std({ color: 0x2a2a30, roughness: 0.5 });
      const m = new THREE.Mesh(dropGeo, [side, side, side, side, face, face]);
      tp(d.cx, d.cy, 1.15, m.position);
      m.rotation.y = d.angle;
      m.castShadow = true;
      this.table.add(m);
      this.drops.push({ mesh: m, y: 1.15 });
    });
    if (currentTable.id === 'ember' && DROPS.length > 1) {
      // a painted red-and-gold shield on the floor in front of each F-I-R-E target, with its letter
      const a = DROPS[0], b = DROPS[DROPS.length - 1];
      const sh = (Math.hypot(b.cx - a.cx, b.cy - a.cy) / (DROPS.length - 1)) * 1.5;
      DROPS.forEach((d, i) => {
        const p = picturePlane('ember_shield_art.png', sh * (238 / 300), sh, this.disposables);
        tp(d.cx - 3.8, d.cy, 0.1 + i * 0.01, p.mesh.position);
        p.mesh.renderOrder = 3;
        this.table.add(p.mesh);
        const l = currentTable.bankLetters?.drops[i];
        if (l) {
          const c = document.createElement('canvas');
          c.width = c.height = 96;
          const g = c.getContext('2d')!;
          g.font = "900 64px Georgia, 'Times New Roman', serif";
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.lineWidth = 9;
          g.strokeStyle = 'rgba(60,8,4,0.95)';
          g.strokeText(l, 48, 52);
          g.fillStyle = '#fff1c2';
          g.fillText(l, 48, 52);
          const tex = new THREE.CanvasTexture(c);
          tex.colorSpace = THREE.SRGBColorSpace;
          const lm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
          this.disposables.push(tex, lm);
          const lt = new THREE.Mesh(new THREE.PlaneGeometry(sh * 0.62, sh * 0.62).rotateX(-Math.PI / 2), lm);
          tp(d.cx - 3.8, d.cy + sh * 0.02, 0.16 + i * 0.01, lt.position);
          lt.renderOrder = 4;
          this.table.add(lt);
        }
      });
    }
    const sGeo = new THREE.BoxGeometry(0.5, 1.9, 2.6);
    STANDUPS.forEach(() => {
      const mat = this.std({ color: currentTable.colors.standup, emissive: new THREE.Color(currentTable.colors.standup), emissiveIntensity: 0.15, roughness: 0.3 });
      this.standupMats.push(mat);
    });
    const placedGeo = new THREE.BoxGeometry(2.6, 1.9, 0.5);
    STANDUPS.forEach((s, i) => {
      const m = new THREE.Mesh(s.faceAngle !== undefined ? placedGeo : sGeo, this.standupMats[i]);
      tp(s.cx, s.cy, 1.25, m.position);
      // on the dragon's hoard the targets are low gold plates, so the painting shows around them
      // on the ember table these targets are the dragon's own body: they score, but nothing is drawn over the painting
      if (currentTable.id === 'ember') m.visible = false;
      if (s.faceAngle !== undefined) m.rotation.y = s.faceAngle - Math.PI / 2;
      m.castShadow = true;
      this.table.add(m);
      this.standups.push(m);
    });
    // mission select targets: gold faces either side of the black hole
    MISSION_TARGETS.forEach((t) => {
      const mat = this.phys({ color: 0xffcf3a, emissive: new THREE.Color(0xffb000), emissiveIntensity: 0.15, roughness: 0.25, clearcoat: 0.8 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 0.5), mat);
      tp(t.cx, t.cy, 1.25, m.position);
      if (currentTable.id === 'ember') m.visible = false;
      if (t.faceAngle !== undefined) m.rotation.y = t.faceAngle - Math.PI / 2;
      m.castShadow = true;
      this.table.add(m);
      this.missionTargets.push({ mesh: m, mat });
    });
    this.satMat = this.std({ color: currentTable.colors.satellite, emissive: new THREE.Color(currentTable.colors.satellite), emissiveIntensity: 0.15, roughness: 0.3 });
    const sat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.9, 3.4), this.satMat);
    tp(SATELLITE.cx, SATELLITE.cy, 1.25, sat.position);
    if (BASH_TOY) sat.visible = false;
    if (SATELLITE_ACROSS) sat.rotation.y = Math.PI / 2;
    sat.castShadow = true;
    this.table.add(sat);
    if (SATELLITE_ACROSS) {
      // the reactor: a glowing core held in a steel cradle just behind the target
      const cx = SATELLITE.cx, cy = SATELLITE.cy + 2.3;
      const steel = this.std({ color: 0xc9d3e0, metalness: 1, roughness: 0.22 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.7, 32), this.std({ color: 0x1b2a40, metalness: 0.7, roughness: 0.35 }));
      tp(cx, cy, 0.35, base.position);
      base.castShadow = true;
      this.table.add(base);
      this.reactorCore = new THREE.MeshBasicMaterial({ color: new THREE.Color(currentTable.colors.satellite).multiplyScalar(1.6), toneMapped: false });
      this.disposables.push(this.reactorCore);
      const core = new THREE.Mesh(new THREE.SphereGeometry(1.05, 28, 18), this.reactorCore);
      tp(cx, cy, 1.75, core.position);
      this.table.add(core);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.16, 10, 40), steel);
      tp(cx, cy, 1.75, ring.position);
      ring.rotation.x = 0.9;
      this.table.add(ring);
      this.reactorRing = ring;
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.12, 10, 44), steel);
      ring2.rotation.x = Math.PI / 2;
      tp(cx, cy, 0.8, ring2.position);
      this.table.add(ring2);
      // a halo of light on the floor around the reactor
      const haloMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(currentTable.colors.satellite).multiplyScalar(0.5), map: canvasTexture(drawSoftGlow(), true, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      this.disposables.push(haloMat);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), haloMat);
      halo.rotation.x = -Math.PI / 2;
      tp(cx, cy - 0.6, 0.04, halo.position);
      halo.renderOrder = 4;
      this.table.add(halo);
    } else if (currentTable.id === 'abyss') {
      // an open clam holding a glowing pearl on top of the pearl target
      const shell = this.phys({ color: 0xe9d6ff, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1, side: THREE.DoubleSide, sheen: 0.8, sheenColor: new THREE.Color(0xffc6f0) });
      const half = new THREE.SphereGeometry(1.25, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2.2);
      const lower = new THREE.Mesh(half, shell);
      tp(SATELLITE.cx + 0.6, SATELLITE.cy, 2.25, lower.position);
      lower.rotation.x = Math.PI;
      lower.scale.set(1, 0.45, 1);
      this.table.add(lower);
      const upper = new THREE.Mesh(half, shell);
      tp(SATELLITE.cx + 1.1, SATELLITE.cy, 2.55, upper.position);
      upper.rotation.z = 0.9;
      upper.scale.set(1, 0.45, 1);
      this.table.add(upper);
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), this.phys({ color: 0xfff6fb, roughness: 0.12, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, emissive: new THREE.Color(0xffd8f4), emissiveIntensity: 0.35 }));
      tp(SATELLITE.cx + 0.5, SATELLITE.cy, 2.6, pearl.position);
      this.table.add(pearl);
    } else if (!BASH_TOY) {
      // little satellite dish model on top of the satellite target
      const dish = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), this.std({ color: 0xdde4ef, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }));
      tp(SATELLITE.cx + 0.8, SATELLITE.cy, 2.6, dish.position);
      dish.rotation.z = Math.PI / 2 + 0.5;
      this.table.add(dish);
    }
  }

  /**
   * An open wireform ramp, like the copper rails in the Clockwork drawing: two
   * rails the ball rides on, two guard rails on each side, and rings that tie
   * them together. Everything under it stays in view.
   */
  private buildWireRamp(pts: { x: number; y: number; h: number }[], half: number, color: THREE.Color) {
    const ember = currentTable.id === 'ember';
    // copper and brass on Clockwork; bright and old gold on the ember table's tower rail
    const copper = this.std({ color: ember ? 0xffc85a : 0xc8743c, metalness: 1, roughness: ember ? 0.2 : 0.28, envMapIntensity: 1.1, ...(ember ? { emissive: new THREE.Color(0xc88a20), emissiveIntensity: 0.9 } : {}) });
    const brass = this.std({ color: ember ? 0xffe08a : 0xd9a84e, metalness: 1, roughness: 0.22, envMapIntensity: 1.1, ...(ember ? { emissive: new THREE.Color(0xd8a030), emissiveIntensity: 1.0 } : {}) });
    const n = pts.length;
    const tube = (off: number, dh: number, r: number, mat: THREE.Material) => {
      const side = offsetPath(pts, off);
      const curve = new THREE.CatmullRomCurve3(side.map(([x, y], i) => tp(x, y, pts[i].h + dh)));
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 3, r, 8, false), mat);
      m.castShadow = true;
      this.table.add(m);
    };
    // the two rails the ball rolls on, then the guard rails up each side
    tube(half - 1.15, 0.0, 0.2, copper);
    tube(-(half - 1.15), 0.0, 0.2, copper);
    for (const sgn of [1, -1]) {
      tube(sgn * half, 0.95, 0.17, copper);
      tube(sgn * half, 1.9, 0.19, brass);
    }
    // rings tying the rails together every couple of units
    const L = offsetPath(pts, half), R = offsetPath(pts, -half);
    let acc = 0;
    for (let i = 1; i < n - 1; i++) {
      acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (acc < 2.6) continue;
      acc = 0;
      const curve = new THREE.CatmullRomCurve3([
        tp(L[i][0], L[i][1], pts[i].h + 1.9), tp(L[i][0], L[i][1], pts[i].h + 0.4),
        tp((L[i][0] + R[i][0]) / 2, (L[i][1] + R[i][1]) / 2, pts[i].h - 0.25),
        tp(R[i][0], R[i][1], pts[i].h + 0.4), tp(R[i][0], R[i][1], pts[i].h + 1.9),
      ]);
      const ring = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.11, 6, false), brass);
      this.table.add(ring);
    }
    void color;
  }

  private buildRamps() {
    // satin steel: reads as a rail, not a white neon line
    const chrome = this.std({ color: 0x8e97a6, metalness: 1, roughness: 0.38, envMapIntensity: 0.55 });
    const stripes = drawStripes();
    const chevrons = drawChevrons();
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
      // clear acrylic with a light tint: mostly see-through, with reflections on top
      const acrylic = this.std({
        // near-black diffuse: clear plastic shows what's under it and catches only highlights
        color: color.clone().multiplyScalar(0.12), transparent: true, opacity: 0.3, roughness: 0.04, metalness: 0.0,
        side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.4,
      });
      const wr = currentTable.wireRamps;
      const wire = wr === true || (Array.isArray(wr) && wr.includes(r.id));
      const stone = !!currentTable.stoneRamps?.includes(r.id);
      // a stone ramp: an opaque paved floor and thick stone walls (the ember table's dragon tail)
      const stoneMat = stone
        ? this.std({ map: emberTexture('stone2', [0.35, 0.45]), color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide, emissive: new THREE.Color(0xffffff), emissiveMap: emberTexture('stone2', [0.35, 0.45]), emissiveIntensity: 0.5 })
        : null;
      if (stone && stoneMat) {
        const floor = new THREE.Mesh(floorGeo, stoneMat);
        floor.castShadow = floor.receiveShadow = true;
        this.table.add(floor);
      } else if (!wire) {
        const floor = new THREE.Mesh(floorGeo, acrylic);
        floor.renderOrder = 2;
        this.table.add(floor);
      } else {
        floorGeo.dispose();
        this.buildWireRamp(pts, half, color);
      }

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
      for (const side of wire ? [] : [L, R]) {
        const wall = new THREE.Mesh(wallRibbon(side, stone ? -0.9 : 0, 1.9), stone ? this.std({ color: 0xb8a898, roughness: 0.9, side: THREE.DoubleSide, map: emberTexture('castle', [6, 0.5]), emissive: new THREE.Color(0x2a1408), emissiveIntensity: 1 }) : acrylic);
        if (stone) {
          // wall uvs run along the ramp so the stone blocks follow it
          const uvs: number[] = [];
          let su = 0;
          for (let i = 0; i < n; i++) {
            if (i) su += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            uvs.push(su / 8, 0, su / 8, 1);
          }
          wall.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          wall.geometry.computeVertexNormals();
          wall.castShadow = true;
        } else wall.renderOrder = 2;
        this.table.add(wall);
        // chrome rail on top
        const curve = new THREE.CatmullRomCurve3(side.map(([x, y], i) => tp(x, y, pts[i].h + 1.95)));
        if (currentTable.id === 'neon') {
          // the neon table's ramps are outlined in glowing tube, with a soft halo around it
          const railMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.2), toneMapped: false });
          const halo = new THREE.MeshBasicMaterial({
            color: color.clone().multiplyScalar(0.22), transparent: true, blending: THREE.AdditiveBlending,
            depthWrite: false, toneMapped: false,
          });
          this.disposables.push(railMat, halo);
          const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 3, 0.3, 8, false), railMat);
          rail.renderOrder = 3;
          this.table.add(rail);
          const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 3, 0.85, 8, false), halo);
          glow.renderOrder = 4;
          this.table.add(glow);
          this.neonRails.push({ mat: railMat, halo, id: r.id as 'rampL' | 'rampR', color: color.clone() });
        } else {
          const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, n * 3, stone ? 0.2 : 0.16, 8, false), stone ? this.std({ color: 0xd9a84e, metalness: 1, roughness: 0.25 }) : chrome);
          rail.castShadow = true;
          this.table.add(rail);
        }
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
      // light lane: chevrons on the floor itself, facing the camera, so a lit ramp is
      // obvious from the usual high viewpoint (the edge strips are seen almost side-on)
      {
        const lh = r.width / 2 - 0.35;
        const LL = offsetPath(pts, lh), LR = offsetPath(pts, -lh);
        const lp: number[] = [], luv: number[] = [], li: number[] = [];
        let ls = 0;
        for (let i = 0; i < n; i++) {
          if (i) ls += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          const h = pts[i].h + 0.05;
          const a = tp(LL[i][0], LL[i][1], h), b = tp(LR[i][0], LR[i][1], h);
          lp.push(a.x, a.y, a.z, b.x, b.y, b.z);
          luv.push(ls / 3.2, 0, ls / 3.2, 1);
          if (i < n - 1) {
            const k = i * 2;
            li.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
          }
        }
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
        lg.setAttribute('uv', new THREE.Float32BufferAttribute(luv, 2));
        lg.setIndex(li);
        const ltex = new THREE.CanvasTexture(chevrons);
        ltex.wrapS = THREE.RepeatWrapping;
        ltex.colorSpace = THREE.SRGBColorSpace;
        const lmat = new THREE.MeshBasicMaterial({
          color: color.clone().multiplyScalar(0.12), map: ltex, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        });
        const lane = new THREE.Mesh(lg, lmat);
        lane.renderOrder = 3;
        this.table.add(lane);
        this.rampLanes.push({ id: r.id as 'rampL' | 'rampR', mat: lmat, tex: ltex });
      }
      // support posts
      const stonePost = stone ? this.std({ color: 0x6a5a4c, roughness: 0.9, map: emberTexture('castle', [1, 2]) }) : null;
      const postMat = stonePost ?? (currentTable.id === 'neon'
        ? this.std({ color: 0x1a1430, metalness: 0.6, roughness: 0.4, emissive: color.clone(), emissiveIntensity: 0.25 })
        : this.std({ color: 0x5c626b, metalness: 0.9, roughness: 0.45 }));
      for (let i = 8; i < n - 2; i += 16) {
        if (pts[i].h < 2.5) continue;
        for (const side of [L, R]) {
          // never stand a post inside a bumper or the saucer
          if (BUMPERS.some((b) => Math.hypot(side[i][0] - b.x, side[i][1] - b.y) < b.r + 0.6)) continue;
          if (Math.hypot(side[i][0] - BLACK_HOLE.x, side[i][1] - BLACK_HOLE.y) < BLACK_HOLE.r + 1) continue;
          const post = new THREE.Mesh(stone ? new THREE.BoxGeometry(0.5, pts[i].h, 0.5) : new THREE.CylinderGeometry(0.12, 0.12, pts[i].h, 8), postMat);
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
      // wormhole: a clear glass tunnel held by steel collars, with a glowing double spiral inside
      if (r.tube) {
        const [t0, t1] = r.tube;
        const tc = new THREE.CatmullRomCurve3(r.pts.slice(t0, t1 + 1).map((p) => tp(p.x, p.y, p.h + 1.3)));
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(tc, 80, 2.55, 32, false),
          this.std({ color: color.clone().multiplyScalar(0.05), transparent: true, opacity: 0.16, roughness: 0.02, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 }),
        );
        tube.renderOrder = 4;
        this.table.add(tube);
        const steel = this.std({ color: 0xc4cad3, metalness: 1, roughness: 0.22, side: THREE.DoubleSide });
        const collarGeo = new THREE.CylinderGeometry(2.72, 2.72, 0.7, 40, 1, true);
        const bandGeo = new THREE.TorusGeometry(2.6, 0.08, 8, 48);
        for (const t of [0, 0.5, 1]) {
          const p = tc.getPointAt(t), tan = tc.getTangentAt(t);
          if (t === 0.5) {
            const band = new THREE.Mesh(bandGeo, steel);
            band.position.copy(p);
            band.lookAt(p.clone().add(tan));
            this.table.add(band);
            continue;
          }
          const collar = new THREE.Mesh(collarGeo, steel);
          collar.position.copy(p);
          collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
          collar.castShadow = true;
          this.table.add(collar);
        }
        // two light strands wound around the inside of the glass
        const N = 240;
        const frames = tc.computeFrenetFrames(N, false);
        const tex = new THREE.CanvasTexture(stripes);
        tex.wrapS = THREE.RepeatWrapping;
        tex.repeat.set(26, 1);
        tex.colorSpace = THREE.SRGBColorSpace;
        this.rampLedTex.push(tex);
        this.wormholeGlow = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(0.55), map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        for (const phase of [0, Math.PI]) {
          const hp: THREE.Vector3[] = [];
          for (let i = 0; i <= N; i++) {
            const a = phase + (i / N) * Math.PI * 2 * 5;
            hp.push(tc.getPointAt(i / N).add(frames.normals[i].clone().multiplyScalar(Math.cos(a) * 2.35)).add(frames.binormals[i].clone().multiplyScalar(Math.sin(a) * 2.35)));
          }
          const strand = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), N * 2, 0.075, 5, false), this.wormholeGlow);
          strand.renderOrder = 5;
          this.table.add(strand);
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
    const glowBottom = new THREE.Mesh(new THREE.CircleGeometry(BLACK_HOLE.r, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(currentTable.colors.holeGlow).multiplyScalar(3) }));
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
      uniforms: { time: { value: 0 }, intensity: { value: 1 }, colA: { value: new THREE.Color(currentTable.id === 'abyss' ? 0x1f8cff : currentTable.id === 'neon' ? 0xff2bd6 : currentTable.id === 'clockwork' ? 0xd94fb0 : currentTable.id === 'ember' ? 0xff3010 : 0x8a4dff) }, colB: { value: new THREE.Color(currentTable.id === 'clockwork' ? '#ffb347' : currentTable.id === 'ember' ? '#ffc24a' : this.theme.accent) } },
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
    // the clockwork Alchemist sits by the wall, so its swirl is smaller
    const discSize = currentTable.id === 'clockwork' ? 7.5 : currentTable.id === 'ember' ? 6 : 14;
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(discSize, discSize), this.holeMat);
    disc.rotation.x = -Math.PI / 2;
    tp(x, y, 0.06, disc.position);
    disc.renderOrder = 5;
    this.table.add(disc);
    // vertical beam when the hole is "ready"
    const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(currentTable.id === 'abyss' ? 0x5fd8ff : currentTable.id === 'neon' ? 0xff5ce0 : currentTable.id === 'clockwork' ? 0xffc06b : currentTable.id === 'ember' ? 0xff8a2a : 0xb06bff).multiplyScalar(2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.holeBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 10, 24, 1, true), beamMat);
    tp(x, y, 5, this.holeBeam.position);
    this.holeBeam.renderOrder = 6;
    this.table.add(this.holeBeam);
    if (currentTable.id === 'ember') {
      // the hole is the dragon's painted mouth: no lip, swirl, beam or glow of its own
      for (const m of [lip, disc, this.holeBeam, glowBottom]) m.visible = false;
    }
    if (SCOOP) this.buildScoop();
    if (PORTAL) this.buildPortal();
    if (BASH_TOY && currentTable.id === 'ember') {
      // the dragon itself is painted into the playfield; this adds its glowing mouth and eyes
      this.dragon = buildPaintedDragon(dragonArtCentre(), DRAGON_ART, this.disposables);
      this.table.add(this.dragon.group);
    } else if (BASH_TOY) this.buildChronoEngine();
    if (CAPTIVE) this.buildCaptive();
  }

  /** the mystery scoop: a smaller steel-lipped well with a glowing bottom and a lit rim */
  /** a flat gear: n teeth between radius rIn and rOut, with a hole of radius hole (fraction of rIn) */
  private gearMesh(rOut: number, rIn: number, n: number, depth: number, mat: THREE.Material, hole = 0.55) {
    const sh = new THREE.Shape();
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, step = (Math.PI * 2) / n;
      const pts: [number, number][] = [
        [rIn, a0], [rOut, a0 + step * 0.12], [rOut, a0 + step * 0.42], [rIn, a0 + step * 0.54],
      ];
      pts.forEach(([r, a], q) => {
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (k === 0 && q === 0) sh.moveTo(x, y);
        else sh.lineTo(x, y);
      });
    }
    sh.closePath();
    const h = new THREE.Path();
    h.absarc(0, 0, rIn * hole, 0, Math.PI * 2, true);
    sh.holes.push(h);
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 24 });
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    return m;
  }

  /** the Time Portal: a hole with a glowing brass ring standing up behind it */
  private buildPortal() {
    if (!PORTAL) return;
    const { x, y, r } = PORTAL;
    const color = new THREE.Color(currentTable.colors.lock);
    const well = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.35, r * 0.7, 3, 28, 1, true), this.std({ color: 0x0a0806, metalness: 0.8, roughness: 0.3, side: THREE.BackSide }));
    tp(x, y, -1.5, well.position);
    this.table.add(well);
    this.portalGlow = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2) });
    this.disposables.push(this.portalGlow);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(r, 28), this.portalGlow);
    bottom.rotation.x = -Math.PI / 2;
    tp(x, y, -2.9, bottom.position);
    this.table.add(bottom);
    const brass = this.std({ color: 0xd2a04a, metalness: 1, roughness: 0.22 });
    const lip = new THREE.Mesh(new THREE.TorusGeometry(r + 0.4, 0.2, 10, 36), brass);
    lip.rotation.x = Math.PI / 2;
    tp(x, y, 0.05, lip.position);
    this.table.add(lip);
    this.portalRim = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.disposables.push(this.portalRim);
    const rim = new THREE.Mesh(new THREE.RingGeometry(r + 0.6, r + 1.1, 40), this.portalRim);
    rim.rotation.x = -Math.PI / 2;
    tp(x, y, 0.07, rim.position);
    rim.renderOrder = 5;
    this.table.add(rim);
    if (currentTable.id === 'ember') {
      // the castle tower stands behind the lock
      this.tower = buildPaintedTower(x + 2.2, y + 5.4, 13, this.disposables);
      this.table.add(this.tower.group);
      return;
    }
    // the portal frame: a brass gear ring standing up behind the hole, glowing inside
    const frame = new THREE.Group();
    tp(x + 1.2, y + 1.6, 2.6, frame.position);
    frame.rotation.y = -0.6;
    const ring = this.gearMesh(2.9, 2.45, 18, 0.5, brass, 0.82);
    ring.rotation.x = Math.PI / 2;
    frame.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2.0, 40), new THREE.MeshBasicMaterial({
      color: color.clone().multiplyScalar(0.9), map: canvasTexture(drawSoftGlow(), true, 1), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    }));
    this.disposables.push(disc.material as THREE.Material);
    disc.position.z = 0.25;
    frame.add(disc);
    const legMat = this.std({ color: 0x6b4a22, metalness: 0.8, roughness: 0.4 });
    for (const lx of [-1.9, 1.9]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 2.6, 8), legMat);
      leg.position.set(lx, -1.6, 0);
      frame.add(leg);
    }
    this.table.add(frame);
    this.portalFrame = frame;
  }

  /** the Chrono Engine: a big brass clock with turning gears and hands */
  private buildChronoEngine() {
    if (!BASH_TOY) return;
    const { x, y, r } = BASH_TOY;
    const brass = this.std({ color: 0xc9963c, metalness: 1, roughness: 0.26, envMapIntensity: 1.1 });
    const copper = this.std({ color: 0xb8683a, metalness: 1, roughness: 0.3 });
    const dark = this.std({ color: 0x2a1c10, metalness: 0.6, roughness: 0.45 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.1, r + 0.3, 1.0, 48), dark);
    tp(x, y, 0.5, base.position);
    base.castShadow = true;
    this.table.add(base);
    // big gears under the clock, turning slowly
    const g1 = this.gearMesh(r + 0.75, r + 0.2, 22, 0.5, brass, 0.6);
    tp(x, y, 1.0, g1.position);
    this.table.add(g1);
    this.engineGears.push({ m: g1, speed: 0.35 });
    const g2 = this.gearMesh(1.6, 1.25, 10, 0.45, copper, 0.4);
    tp(x - r * 0.9, y + r * 0.85, 2.15, g2.position);
    this.table.add(g2);
    this.engineGears.push({ m: g2, speed: -1.1 });
    const g3 = this.gearMesh(1.35, 1.05, 9, 0.45, copper, 0.4);
    tp(x + r * 0.95, y + r * 0.8, 2.15, g3.position);
    this.table.add(g3);
    this.engineGears.push({ m: g3, speed: 1.3 });
    // the clock body and face
    const top = new THREE.Group();
    tp(x, y, 0, top.position);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.2, r - 0.05, 1.6, 48), brass);
    drum.position.y = 1.9;
    drum.castShadow = true;
    top.add(drum);
    const faceTex = canvasTexture(drawClockFace(), true, 8);
    this.disposables.push(faceTex);
    this.engineGlow = new THREE.MeshBasicMaterial({ color: 0xffffff, map: faceTex });
    this.disposables.push(this.engineGlow);
    const face = new THREE.Mesh(new THREE.CircleGeometry(r - 0.55, 48), this.engineGlow);
    face.rotation.x = -Math.PI / 2;
    face.position.y = 2.72;
    top.add(face);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(r - 0.45, 0.24, 12, 56), brass);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.y = 2.74;
    top.add(bezel);
    // hands: hour and minute, black steel
    const handMat = this.std({ color: 0x14100c, metalness: 0.7, roughness: 0.35 });
    for (const [len, w] of [[r * 0.5, 0.32], [r * 0.78, 0.2]] as const) {
      const pivot = new THREE.Group();
      pivot.position.y = 2.8;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, len), handMat);
      hand.position.z = -len / 2;
      pivot.add(hand);
      top.add(pivot);
      this.engineHands.push(pivot);
    }
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), brass);
    nut.position.y = 2.82;
    top.add(nut);
    this.table.add(top);
    this.engineTop = top;
  }

  /** the Time Crystal: a steel captive ball, and a glowing crystal at the top of its lane */
  private buildCaptive() {
    if (!CAPTIVE) return;
    const { x, y } = CAPTIVE;
    const steel = this.phys({ color: 0xe9eef5, metalness: 1, roughness: 0.08, clearcoat: 1 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 28, 18), steel);
    tp(x, y, BALL_RADIUS, ball.position);
    ball.castShadow = true;
    this.table.add(ball);
    this.captiveMesh = ball;
    this.crystalMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8fe6ff').multiplyScalar(1.2), toneMapped: false });
    this.disposables.push(this.crystalMat);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), this.crystalMat);
    crystal.scale.set(0.8, 1.5, 0.8);
    tp(x, y + 4.4, 1.5, crystal.position);
    this.table.add(crystal);
  }

  private buildScoop() {
    if (!SCOOP) return;
    const { x, y, r } = SCOOP;
    const well = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.35, r * 0.7, 3, 28, 1, true), this.std({ color: 0x050a14, metalness: 0.8, roughness: 0.3, side: THREE.BackSide }));
    tp(x, y, -1.5, well.position);
    this.table.add(well);
    this.scoopGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(currentTable.colors.ringA).multiplyScalar(2) });
    this.disposables.push(this.scoopGlow);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(r, 28), this.scoopGlow);
    bottom.rotation.x = -Math.PI / 2;
    tp(x, y, -2.9, bottom.position);
    this.table.add(bottom);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(r + 0.4, 0.17, 10, 36), this.std({ color: 0xdfe6f0, metalness: 1, roughness: 0.15 }));
    lip.rotation.x = Math.PI / 2;
    tp(x, y, 0.05, lip.position);
    this.table.add(lip);
    this.scoopRim = new THREE.MeshBasicMaterial({ color: new THREE.Color(currentTable.colors.ringA), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.disposables.push(this.scoopRim);
    const rim = new THREE.Mesh(new THREE.RingGeometry(r + 0.6, r + 1.0, 40), this.scoopRim);
    rim.rotation.x = -Math.PI / 2;
    tp(x, y, 0.07, rim.position);
    rim.renderOrder = 5;
    this.table.add(rim);
  }

  private buildMechanics() {
    const chrome = this.std({ color: 0xdde4ee, metalness: 1, roughness: 0.15 });
    // spinner
    {
      const g = new THREE.Group();
      tp((SPINNER.ax + SPINNER.bx) / 2, SPINNER.ay, 2.6, g.position);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 0.12), this.std({ color: 0xe8edf5, metalness: 1, roughness: 0.18 }));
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
      const knob = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 16), this.phys({ color: this.theme.accent, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9, emissive: new THREE.Color(this.theme.accent), emissiveIntensity: 0.12 }));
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
    // on the dark lava table a plain steel ball gets a faint glow of its own so it stays easy to follow
    if (currentTable.id === 'ember' && !s.emissive) {
      this.ballMat.emissive = new THREE.Color(0xc8c0b4);
      this.ballMat.emissiveIntensity = 0.7;
    }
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

  /** The table changed (layout, names, art): rebuild every visual from the new layout. */
  setTable(theme: Theme) {
    this.theme = theme;
    this.rampColors = RAMPS.map((r) => new THREE.Color(r.color));
    this.wormholeGlow = undefined;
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
    // the far-away classic camera looks through a lot of fog; the ember table's painted art needs less of it
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = currentTable.id === 'ember' ? 0.0009 : 0.0025;
    if (this.ballMat) this.buildBallMaterial();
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
    this.missionTargets = [];
    this.insertMeshes.clear();
    this.insertInstanced = [];
    this.rampLedTex = [];
    this.rampLedMats = [];
    this.rampLanes = [];
    this.neonTubes = [];
    this.neonFloor = [];
    this.neonFlippers = [];
    this.neonRails = [];
    this.neonPools = [];
    this.themeLights = [];
    this.dragon = null;
    this.tower = null;
    this.portalGlow = null;
    this.portalRim = null;
    this.portalFrame = null;
    this.engineTop = null;
    this.engineGears = [];
    this.engineHands = [];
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
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.3, 1.0);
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
    this.particles?.setViewport(this.height * pr);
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
    // classic: a flat, almost 2D view from far away with a long lens, like the old desktop pinball games
    cam.fov = classic ? 12 : 46;
    // fit into the area left of any side panel, then shift the picture into that area
    const fitW = Math.max(1, this.width - this.safeRight);
    cam.aspect = fitW / this.height;
    cam.clearViewOffset();
    const pts: THREE.Vector3[] = [];
    const ys = classic ? [-5, 115] : [-8, 116];
    const xs = classic ? [-1.5, 55.5] : [-3.5, 57.5];
    for (const x of xs) for (const y of ys) for (const h of [0, classic ? 4 : 6]) pts.push(this.table.localToWorld(tp(x, y, h)));
    // perspective view on tall screens: frame the whole machine, backbox included, so it sits centred
    if (!classic && this.height > this.width) for (const x of [-2, 56]) pts.push(this.table.localToWorld(tp(x, 120, 42)));
    const target = this.table.localToWorld(tp(27, 54, 0));
    this.table.updateMatrixWorld(true);
    const mt = this.safeTop / this.height * 2;
    const mb = this.safeBottom / this.height * 2;
    const margin = classic ? 0.005 : 0.05;
    const v = new THREE.Vector3();
    const dir = new THREE.Vector3();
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
    const solve = (pitchDeg: number) => {
      const pitch = THREE.MathUtils.degToRad(pitchDeg);
      dir.set(0, Math.sin(pitch), Math.cos(pitch)).applyAxisAngle(new THREE.Vector3(1, 0, 0), TILT).normalize();
      const t = target.clone();
      let d = 0;
      for (let pass = 0; pass < 8; pass++) {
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
      const r = fits(d, t);
      return { d, t, usage: (r.maxY - r.minY) / (2 - 2 * margin - mt - mb) };
    };
    // classic: start flat; on tall screens where the width is the limit, tilt up until the table also fills the height
    let pitchDeg = classic ? 40 : 41;
    let sol = solve(pitchDeg);
    while (classic && sol.usage < 0.985 && pitchDeg < 64) sol = solve((pitchDeg += 1));
    const { d, t } = sol;
    fits(d, t);
    if (this.safeRight > 0) {
      cam.aspect = this.width / this.height;
      cam.setViewOffset(this.width, this.height, this.safeRight / 2, 0, this.width, this.height);
      cam.updateProjectionMatrix();
    }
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
    [game.t.flipL, game.t.flipR, game.t.flipU].forEach((f, i) => {
      if (f && this.flippers[i]) this.flippers[i].rotation.y = f.prevAngle + (f.angle - f.prevAngle) * alpha;
    });

    // bumpers
    this.bumpers.forEach((b, i) => {
      const fl = game.bumperFlash[i];
      b.capMat.emissiveIntensity = 0.6 + fl * 3.5;
      if (b.egg) b.egg.color.setScalar(1.05 + fl * 1.6);
      b.body.emissiveIntensity = 0.45 + fl * 2.5;
      b.lamp.color.copy(b.color).multiplyScalar(0.9 + fl * 4);
      b.skirt.position.y = 0.55 - fl * 0.3;
      b.cap.position.y = 2.05 - fl * 0.2;
      b.ring.position.y = 0.95 - fl * 0.5;
    });
    this.slingMats.forEach((m, i) => (m.emissiveIntensity = 0.35 + game.slingFlash[i] * 3));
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
    this.missionTargets.forEach((mt, i) => {
      const fl = game.targetFlash[`missionT${i}`] ?? 0;
      mt.mat.emissiveIntensity = (game.missionReady && !game.mission ? 0.5 + 0.4 * Math.sin(t * 6 + i * Math.PI) : 0.3) + fl * 3;
      const mt0 = MISSION_TARGETS[i];
      if (mt0.faceAngle !== undefined) {
        const p = tp(mt0.cx - Math.cos(mt0.faceAngle) * fl * 0.25, mt0.cy - Math.sin(mt0.faceAngle) * fl * 0.25);
        mt.mesh.position.x = p.x;
        mt.mesh.position.z = p.z;
      } else mt.mesh.position.z = tp(0, mt0.cy + fl * 0.25).z;
    });
    this.standupMats.forEach((m, i) => {
      const fl = game.targetFlash[`standup${i}`] ?? 0;
      m.emissiveIntensity = (game.standups[i] ? 1.3 : 0.3) + fl * 3;
      const st = STANDUPS[i];
      if (st.faceAngle !== undefined) {
        const p = tp(st.cx - Math.cos(st.faceAngle) * fl * 0.25, st.cy - Math.sin(st.faceAngle) * fl * 0.25);
        this.standups[i].position.x = p.x;
        this.standups[i].position.z = p.z;
      } else this.standups[i].position.x = tp(st.cx, 0).x - fl * 0.25;
    });
    this.satMat.emissiveIntensity = 0.35 + (game.targetFlash['satellite'] ?? 0) * 4;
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
      // unlit inserts still show their coloured plastic; lit ones glow hard
      c.copy(im.color).multiplyScalar(k * 2.8 + INSERT_OFF);
      im.mesh.setColorAt(im.index, c);
    }
    for (const m of this.insertInstanced) if (m.instanceColor) m.instanceColor.needsUpdate = true;

    // ramps
    // a lit ramp chases fast and pulses bright; the other one idles dim
    const rampLit = (id: 'rampL' | 'rampR') =>
      game.jackpotsLit[id] || game.isRampLit(id) || (L[id === 'rampL' ? 'arrowRampL' : 'arrowRampR'] ?? 0) > 0.5;
    const pulse = 0.75 + 0.25 * Math.sin(t * 7);
    this.rampLedTex.forEach((tex, i) => {
      const id = i < 2 ? 'rampL' : 'rampR';
      const speed = game.multiball ? 3 : rampLit(id) ? 2.6 : 0.8;
      tex.offset.x -= rdt * speed;
    });
    this.rampLedMats.forEach((m, i) => {
      const id = i < 2 ? 'rampL' : 'rampR';
      const lit = rampLit(id);
      m.color.copy(this.rampColors[i < 2 ? 0 : 1]).multiplyScalar(0.35 + game.rampFlash[id] * 5 + (lit ? 2.2 * pulse : 0));
    });
    for (const lane of this.rampLanes) {
      const lit = rampLit(lane.id);
      lane.tex.offset.x -= rdt * (game.multiball ? 2.4 : lit ? 1.6 : 0.4);
      // unlit: barely there; lit: bright pulsing chevrons; a shot flashes the whole lane
      const k = currentTable.id === 'ember' ? (lit ? 0.45 + 0.35 * pulse : 0) : lit ? 1.5 + 1.1 * pulse : 0.12;
      lane.mat.color.copy(this.rampColors[lane.id === 'rampL' ? 0 : 1]).multiplyScalar(k + game.rampFlash[lane.id] * 3);
    }
    // neon floor lights: LED strips and street pulses run along; rings breathe
    for (const nf of this.neonFloor) {
      if (nf.tex) nf.tex.offset.x -= rdt * nf.speed * (game.multiball ? 3 : 1);
      let k = nf.base * (nf.kind === 'pulse' ? 0.8 + 0.35 * Math.sin(t * 3 + nf.phase) : 1) + game.promotionGlow * 0.6;
      if (game.multiball) k *= 1.3 + 0.3 * Math.sin(t * 9 + nf.phase);
      if (game.tilted) k = Math.sin(t * 31 + nf.phase * 2) > 0.7 ? 0.6 : 0.05;
      nf.mat.color.copy(nf.color).multiplyScalar(k);
    }
    // neon flippers flare when flipped
    [game.t.flipL, game.t.flipR].forEach((f, i) => {
      const nf = this.neonFlippers[i];
      if (!nf) return;
      const up = Math.min(1, Math.abs(f.angle - f.restAngle) / 0.6);
      const k = game.tilted ? 0.15 : 2.6 + up * 2.4 + (game.multiball ? 0.5 * Math.sin(t * 9 + i) : 0);
      nf.band.color.set('#18f0ff').multiplyScalar(k);
      nf.stripe.color.set('#ff2bd6').multiplyScalar(k * 0.9);
      nf.pool.color.set('#18f0ff').multiplyScalar(game.tilted ? 0.05 : 0.5 + up * 0.7);
    });
    // floor light pools: a slow breath, flaring when their bumper or slingshot is hit
    for (const np of this.neonPools) {
      const fl = np.hit === 'bumper' ? game.bumperFlash[np.i] ?? 0 : np.hit === 'sling' ? game.slingFlash[np.i] ?? 0 : 0;
      let k = np.base * (0.85 + 0.15 * Math.sin(t * 2.2 + np.phase)) + fl * 1.6 + game.promotionGlow * 0.4;
      if (game.multiball) k *= 1.35;
      if (game.tilted) k = 0.04;
      np.mat.color.copy(np.color).multiplyScalar(k);
    }
    // neon ramp rails: steady glow, pulsing when the ramp is lit, flashing on a shot
    for (const nr of this.neonRails) {
      let k = 1.8 + (rampLit(nr.id) ? 1.4 * pulse : 0) + game.rampFlash[nr.id] * 4 + (game.multiball ? 0.6 : 0);
      if (game.tilted) k = Math.sin(t * 37 + (nr.id === 'rampL' ? 0 : 2)) > 0.6 ? 0.9 : 0.08;
      nr.mat.color.copy(nr.color).multiplyScalar(k);
      nr.halo.color.copy(nr.color).multiplyScalar(k * 0.12);
    }
    // neon tubes: a steady hum, faster and brighter in multiball, flickering on tilt
    for (const nt of this.neonTubes) {
      nt.tex.offset.x -= rdt * (game.multiball ? 0.9 : 0.25);
      let k = 2.1 + 0.2 * Math.sin(t * 2 + nt.phase) + game.promotionGlow * 0.8;
      if (game.multiball) k += 0.6 + 0.4 * Math.sin(t * 9 + nt.phase);
      if (game.tilted) k = Math.sin(t * 37 + nt.phase * 3) > 0.6 ? 0.9 : 0.08;
      nt.mat.color.setScalar(k);
    }
    if (this.wormholeGlow) {
      const lit = rampLit('rampR');
      this.wormholeGlow.color.copy(this.rampColors[1]).multiplyScalar(0.55 + game.rampFlash.rampR * 6 + (lit ? 1.6 * pulse : 0));
    }
    // black hole
    this.holeMat.uniforms.time.value = t * (game.holeBall ? 3 : 1);
    const holeActive = (L['arrowHole'] ?? 0) > 0.5 || game.holeBall;
    this.holeMat.uniforms.intensity.value = THREE.MathUtils.lerp(this.holeMat.uniforms.intensity.value, holeActive ? 1.15 : 0.6, Math.min(1, rdt * 4));
    const beam = this.holeBeam.material as THREE.MeshBasicMaterial;
    beam.opacity = THREE.MathUtils.lerp(beam.opacity, game.missionReady && !game.mission && game.phase === 'playing' ? 0.16 + 0.08 * Math.sin(t * 4) : game.holeBall ? 0.35 : 0, Math.min(1, rdt * 5));
    this.holeBeam.rotation.y += rdt * 0.6;
    // reactor core pulses, and flares when the target is hit
    if (this.reactorCore) {
      const fl = game.targetFlash['satellite'] ?? 0;
      const k = (0.9 + 0.35 * Math.sin(t * 3.2)) * (game.tilted ? 0.15 : 1) + fl * 3;
      this.reactorCore.color.set(currentTable.colors.satellite).multiplyScalar(k * 1.4);
      if (this.reactorRing) this.reactorRing.rotation.z += rdt * (0.8 + fl * 8);
    }
    // mystery scoop glows brighter while it holds a ball
    if (this.scoopGlow && this.scoopRim) {
      const busy = game.scoopBall ? 1 : 0;
      this.scoopGlow.color.set(currentTable.colors.ringA).multiplyScalar(1.2 + busy * 2 + game.scoopFlash * 3 + 0.4 * Math.sin(t * 4));
      this.scoopRim.opacity = 0.45 + 0.25 * Math.sin(t * 3) + busy * 0.3 + game.scoopFlash * 0.5;
    }
    // the Time Portal glows when the lock or the super jackpot is lit, and spins while it holds a ball
    if (this.portalGlow && this.portalRim) {
      const lit = game.lockLit || game.superJackpotLit ? 1 : 0;
      const busy = game.portalBall ? 1 : 0;
      this.portalGlow.color.set(currentTable.colors.lock).multiplyScalar(1 + lit * 1.5 + busy * 2 + game.portalFlash * 3 + 0.4 * Math.sin(t * 5));
      this.portalRim.opacity = 0.35 + lit * 0.4 * (0.6 + 0.4 * Math.sin(t * 6)) + busy * 0.3 + game.portalFlash * 0.5;
      if (this.portalFrame) this.portalFrame.children[0].rotation.y += rdt * (0.3 + lit * 1.5 + busy * 5);
      if (this.tower) {
        // the tower's windows and its fire burn brighter when the lock is lit or holds a ball
        const k = game.tilted ? 0.2 : 1 + lit * 0.8 * (0.6 + 0.4 * Math.sin(t * 6)) + busy * 1.2 + game.portalFlash * 2;
        this.tower.picture.color.setScalar(game.tilted ? 0.4 : 1.05 + busy * 0.25 + game.portalFlash * 0.6);
        this.tower.flame.color.set('#ff8a2a').multiplyScalar((0.9 + 0.25 * Math.sin(t * 13) + 0.15 * Math.sin(t * 29)) * k);
        const fs = 0.9 + 0.12 * Math.sin(t * 11) + 0.08 * Math.sin(t * 23) + lit * 0.3;
        this.tower.flameMesh.scale.set(fs, 1, fs);
        this.tower.light.intensity = 10 + 6 * k + 2 * Math.sin(t * 17);
      }
    }
    // the dragon breathes: its mouth glows, brighter when the mouth is lit or holds a ball;
    // a hit makes it flinch, and its jaw opens wide while it holds a ball
    if (this.dragon) {
      // the dragon comes alive without anything drawn around it: the fire in its throat burns hotter when the
      // mouth is lit and roars while it holds a ball, its eyes flare when it is hit, and the whole painting
      // flushes bright when it spits the ball back out
      const d = this.dragon;
      const fl = game.targetFlash['satellite'] ?? 0;
      const holeLit = (L['arrowHole'] ?? 0) > 0.5;
      const holding = !!game.holeBall;
      if (this.dragonHeld && !holding) this.dragonBreath = 1;
      this.dragonHeld = holding;
      this.dragonBreath = Math.max(0, this.dragonBreath - rdt * 1.6);
      const br = this.dragonBreath;
      const k = game.tilted ? 0.05 : 0.35 + 0.12 * Math.sin(t * 2.3) + (holeLit ? 0.35 + 0.2 * Math.sin(t * 7) : 0) + (holding ? 0.9 + 0.3 * Math.sin(t * 19) : 0) + fl * 0.6 + br * 0.9;
      d.mouth.color.set('#ff7a1a').multiplyScalar(k);
      d.eyes.color.set('#ffd23a').multiplyScalar(game.tilted ? 0.1 : 0.45 + 0.15 * Math.sin(t * 1.7) + fl * 2 + (holding ? 1 : 0) + br * 1.2);
      d.picture.color.setScalar(game.tilted ? 0.45 : 1 + fl * 0.3 + br * 0.3);
    }
    // the Chrono Engine's gears turn and its hands sweep; a hit makes the gears spin up
    if (this.engineTop) {
      const fl = game.targetFlash['satellite'] ?? 0;
      for (const g of this.engineGears) g.m.rotation.y += rdt * g.speed * (1 + fl * 6 + (game.multiball ? 1.5 : 0));
      if (this.engineHands[0]) this.engineHands[0].rotation.y = -t * 0.05 - (game.rank / 9) * Math.PI * 2;
      if (this.engineHands[1]) this.engineHands[1].rotation.y = -t * 0.6;
      this.engineTop.position.y = fl * 0.25 * Math.sin(t * 60);
      if (this.engineGlow) this.engineGlow.color.setScalar(game.tilted ? 0.35 : 0.9 + fl * 0.6);
    }
    if (this.captiveMesh && CAPTIVE) {
      const p = tp(CAPTIVE.x, CAPTIVE.y + game.captiveKick * 3.2, BALL_RADIUS);
      this.captiveMesh.position.copy(p);
      if (this.crystalMat) this.crystalMat.color.set('#8fe6ff').multiplyScalar(0.9 + (game.targetFlash['captive'] ?? 0) * 2.5 + 0.25 * Math.sin(t * 3));
    }

    this.themeLights.forEach((l, i) => {
      // GI flickers off on tilt; during multiball it pulses with the theme colour
      l.color.set(0xffd7a0);
      if (game.multiball) l.color.lerp(this.tmpColor.set(i % 2 ? this.theme.primary : this.theme.accent), 0.35 + 0.25 * Math.sin(t * 6 + i));
      l.intensity = (game.tilted ? 2 : GI_LEVEL) * (1 + game.promotionGlow * 0.4);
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
    // shake moves the whole picture (camera and its aim together) across the screen
    this.shakeOff.set(0, 0, 0);
    if (this.shake > 0.001) {
      const s = this.shake;
      cam.matrixWorld.extractBasis(this.camRight, this.camUp, this.v);
      this.shakeOff
        .addScaledVector(this.camRight, (Math.random() - 0.5) * s * 1.6 + this.shakeDir * s * 0.6)
        .addScaledVector(this.camUp, (Math.random() - 0.5) * s * 1.2);
      cam.position.add(this.shakeOff);
      this.shake *= Math.exp(-rdt * 10);
    }
    cam.lookAt(
      this.camTarget.x + (this.cameraMode === 'modern' ? this.follow * 0.6 : 0) + this.shakeOff.x,
      this.camTarget.y + this.shakeOff.y,
      this.camTarget.z + this.shakeOff.z,
    );

    // post uniforms
    this.flash *= Math.exp(-rdt * 6);
    if (this.grade) {
      const u = this.grade.uniforms;
      u.slowmo.value = this.slowmoAmt;
      u.flash.value = this.flash;
      u.flashColor.value.copy(this.flashColor);
      u.vignette.value = 0.3;
    }
    if (this.bloom) {
      if (currentTable.id === 'neon') {
        this.bloom.strength = NEON_BLOOM.strength + this.flash * 0.6 + (game.multiball ? 0.2 : 0);
        this.bloom.radius = NEON_BLOOM.radius;
        this.bloom.threshold = NEON_BLOOM.threshold;
      } else {
        this.bloom.strength = 0.28 + this.flash * 0.6 + (game.multiball ? 0.08 : 0);
        this.bloom.radius = 0.3;
        this.bloom.threshold = 1.0;
      }
    }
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
        // on the ember table nothing rings, flashes or circles over the painted dragon
        const onDragon = !!this.dragon && Math.hypot(e.x - dragonArtCentre()[0], e.y - dragonArtCentre()[1]) < DRAGON_ART.h * 0.55;
        switch (e.kind) {
          case 'bumper':
            this.particles.burst(p, color, 26, 34, 0.55, 0.7, 0.5);
            this.particles.burst(p, new THREE.Color(1, 1, 1), 8, 50, 0.25, 0.5, 0.6);
            if (!onDragon) this.rings.spawn(tp(e.x, e.y, 0.2), color, 5, 0.4);
            if (!onDragon) this.flashAt(p, color, 120);
            this.kick(0.5);
            break;
          case 'sling':
            this.particles.burst(p, color, 18, 30, 0.45, 0.55, 0.3);
            if (!onDragon) this.flashAt(p, color, 70);
            this.kick(0.35);
            break;
          case 'spark':
            this.particles.burst(p, color, Math.round(6 + 10 * pw), 26 * (0.6 + pw), 0.35, 0.35, 0.3, 60);
            break;
          case 'drop':
            this.particles.burst(p, color, 30, 22, 0.8, 0.8, 0.6, 20);
            this.kick(0.4);
            break;
          case 'hole':
            if (onDragon) {
              // the dragon swallows the ball: a puff of sparks from its mouth, nothing ringed around it
              this.particles.burst(p, this.col.set('#ff8a2a'), 26, 18, 0.5, 0.6, 0.5, 30);
              break;
            }
            for (let i = 0; i < 40; i++) {
              const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 3;
              const s = tp(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, 0.6);
              this.particles.emit(s, this.v.copy(p).sub(s).multiplyScalar(2.2), color, 0.5, 0.7, 0, 0);
            }
            if (!onDragon) this.flashAt(p, color, 90);
            break;
          case 'jackpot':
            this.particles.burst(p, color, 80, 70, 1.0, 0.7, 0.7);
            this.particles.burst(p, new THREE.Color(1, 0.9, 0.5), 36, 50, 0.9, 0.6, 0.8);
            if (!onDragon) this.rings.spawn(tp(e.x, e.y, 0.2), color, 25, 1.0);
            if (!onDragon) this.rings.spawn(tp(e.x, e.y, 0.2), new THREE.Color(1, 1, 1), 14, 0.7);
            if (!onDragon) this.flashAt(p, color, 300);
            this.kick(1.3);
            this.flash = 0.18;
            this.flashColor.copy(color);
            break;
          case 'kickback':
            this.particles.burst(p, color, 30, 40, 0.5, 0.7, 0.8);
            this.kickbackT = 0.25;
            break;
          case 'ramp':
            this.particles.burst(p, color, 50, 40, 0.8, 0.8, 0.7);
            if (!onDragon) this.rings.spawn(tp(e.x, e.y, 0.2), color, 9, 0.6);
            if (!onDragon) this.flashAt(p, color, 120);
            this.kick(0.6);
            break;
          case 'launch':
            this.particles.burst(tp(e.x, e.y, 1), color.set(this.theme.primary), Math.round(20 * pw) + 6, 30, 0.5, 0.6, 0.6);
            break;
          case 'shockwave':
            if (!onDragon) this.rings.spawn(tp(e.x, e.y, 0.2), color, 12, 0.7);
            this.particles.burst(p, color, 30, 36, 0.6, 0.6, 0.4);
            this.kick(0.6);
            break;
          case 'promotion': {
            // higher ranks get a bigger, longer celebration
            const k = Math.min(3.5, pw);
            this.particles.burst(p, color, Math.round(60 * k), 80 + 15 * k, 0.9 + 0.1 * k, 0.6, 0.8, 20);
            this.particles.burst(p, new THREE.Color(1, 0.85, 0.3), Math.round(30 * k), 70, 1.0, 0.5, 0.9, 20);
            for (let i = 0; i < Math.round(k); i++) if (!onDragon) this.rings.spawn(tp(e.x, e.y, 0.2), (i % 2 ? new THREE.Color(1, 0.85, 0.3) : color.clone()).multiplyScalar(0.5), 26 + i * 12, 0.9 + i * 0.25);
            if (k > 2) {
              // fireworks across the table for senior ranks
              for (const [fx, fy] of [[10, 80], [40, 80], [12, 35], [38, 35], [25, 95]] as [number, number][])
                this.particles.burst(tp(fx, fy, 4), new THREE.Color().setHSL(Math.random(), 1, 0.6), 28, 40, 1.0, 0.6, 0.9, 15);
            }
            this.flash = 0.12 + 0.03 * k;
            this.kick(1.0);
            this.flashColor.copy(color);
            break;
          }
          case 'drain':
            this.particles.burst(p, color, 24, 20, 0.6, 0.6, 0.6);
            this.kick(0.8);
            break;
          case 'lane':
            this.particles.burst(p, color, 12, 18, 0.4, 0.5, 0.6);
            break;
        }
        break;
      }
      case 'score':
        // on the ember table nothing is written over the dragon: its scores show only in the score display
        if ((e.amount >= 25_000 || e.label) && !(this.dragon && Math.hypot(e.x - dragonArtCentre()[0], e.y - dragonArtCentre()[1]) < DRAGON_ART.h * 0.7)) {
          const big = e.amount >= 500_000;
          this.popups.spawn(tp(e.x, e.y, 2), e.label ? `${e.label} ${e.amount.toLocaleString('en-US')}` : `+${e.amount.toLocaleString('en-US')}`, big ? '#ffcf3a' : this.theme.primary, big);
        }
        break;
      case 'shake':
        this.kick(e.amount, e.dir ?? 0);
        break;
      case 'ballLost':
        this.flash = 0.25;
        this.flashColor.set('#ff1030');
        break;
    }
  }

  /** start a screen shake (strength in table units of picture movement) */
  private kick(amount: number, dir = 0) {
    if (!this.shakeEnabled) return;
    if (amount >= this.shake) this.shakeDir = dir;
    this.shake = Math.max(this.shake, amount);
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
    this.disposed = true;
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
