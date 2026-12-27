import * as THREE from 'three';
import type { TextureId } from '../types';
import { SUN_DIR } from './light';
import type { ProbeLight } from './light';

// ---------------------------------------------------------------- photo materials
const files = import.meta.glob<string>('../../assets/materials/*.webp', { eager: true, query: '?url', import: 'default' });
const url = (name: string, map: string): string | undefined => files[`../../assets/materials/${name}_${map}.webp`];

export interface PhotoSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  arm: THREE.Texture;
}
const sets = new Map<string, PhotoSet>();

/** Scanned materials from Poly Haven (CC0). See src/assets/materials/SOURCES.md. */
export const PHOTO = [
  'red_brick_03', 'brick_wall_001', 'castle_brick_07', 'brick_pavement_02', 'large_floor_tiles_02', 'factory_brick',
  'weathered_brown_planks', 'raw_plank_wall', 'concrete_floor_worn_001', 'green_metal_rust', 'painted_metal_shutter',
] as const;
export type PhotoId = (typeof PHOTO)[number];

export async function loadPhotos(onProgress: (k: number) => void): Promise<void> {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const total = PHOTO.length * 3;
  const get = async (name: string, map: string, srgb: boolean): Promise<THREE.Texture> => {
    const u = url(name, map);
    if (!u) throw new Error(`missing material ${name}_${map}`);
    const t = await loader.loadAsync(u);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    onProgress(++done / total);
    return t;
  };
  await Promise.all(
    PHOTO.map(async (n) => {
      const [map, normalMap, arm] = await Promise.all([get(n, 'diff', true), get(n, 'nor', false), get(n, 'arm', false)]);
      sets.set(n, { map: map!, normalMap: normalMap!, arm: arm! });
    }),
  );
}
export const photo = (id: PhotoId): PhotoSet => sets.get(id)!;

// ---------------------------------------------------------------- shared uniforms
export const shared = {
  uTime: { value: 0 },
  uSunDir: { value: SUN_DIR },
  uMirror: { value: null as THREE.Texture | null },
  uMirrorMat: { value: new THREE.Matrix4() },
  /** Height of the reflecting floor and how strong it is. */
  uMirrorPlane: { value: new THREE.Vector2(0, 0) },
  uFogWarm: { value: new THREE.Color('#ff9a5c').multiplyScalar(0.95) },
  uFogCool: { value: new THREE.Color('#8a5f86').multiplyScalar(0.62) },
};

/** Cloudy noise, worked out once into a small repeating texture: far cheaper than computing it per pixel. */
function noiseTexture(): THREE.DataTexture {
  const N = 256;
  const units = 16;
  const lattice = (n: number, seed: number): Float32Array => Float32Array.from({ length: n * n }, (_, i) => {
    const v = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
    return v - Math.floor(v);
  });
  const octaves = [1, 2, 4, 8].map((k) => ({ n: units * k, g: lattice(units * k, k) }));
  const at = (o: { n: number; g: Float32Array }, u: number, v: number): number => {
    const x = u * o.n;
    const y = v * o.n;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = (x - i) ** 2 * (3 - 2 * (x - i));
    const fy = (y - j) ** 2 * (3 - 2 * (y - j));
    const q = (a: number, b: number): number => o.g[(a % o.n) + (b % o.n) * o.n]!;
    return (q(i, j) * (1 - fx) + q(i + 1, j) * fx) * (1 - fy) + (q(i, j + 1) * (1 - fx) + q(i + 1, j + 1) * fx) * fy;
  };
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const w = octaves.map((o) => at(o, u, v));
      d.set([(w[0]! * 0.5 + w[1]! * 0.25 + w[2]! * 0.125 + w[3]! * 0.0625) * 255, w[0]! * 255, w[2]! * 255, 255], (x + y * N) * 4);
    }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
Object.assign(shared, { uNoise: { value: noiseTexture() } });

const NOISE = `
uniform sampler2D uNoise;
float vnoise(vec2 p){ return texture2D(uNoise, p * 0.0625).g; }
float fbm(vec2 p){ return texture2D(uNoise, p * 0.0625).r; }`;

const FOG = `
  {
    vec3 toP = vWorld - cameraPosition;
    float dist = length(toP);
    vec3 dirP = toP / dist;
    float sunward = pow(max(dot(dirP, uSunDir) * 0.5 + 0.5, 0.0), 3.0);
    float low = exp(-max(vWorld.y, 0.0) * 0.07);
    float amt = 1.0 - exp(-pow(dist * 0.0155, 1.35) * (0.5 + 0.7 * low));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uFogCool, uFogWarm, sunward * 0.8 + 0.2 * low), clamp(amt, 0.0, 0.93));
  }`;

export interface LitOptions {
  /** Wet ground: puddles, darkening and mirror reflections. */
  wet?: boolean;
  /** Take light from a probe instead of the vertices, for things that move. */
  probe?: ProbeLight;
  /** Large-scale stains and variation that hide texture repeats. */
  weather?: number;
  /** Read roughness and metalness from a vertex attribute. */
  parts?: boolean;
  /** Character shading: soft skin, cloth fuzz and an evening rim light. */
  body?: boolean;
}

/** Wraps a standard material with our stored light, haze and wetness. */
export function lit(m: THREE.MeshStandardMaterial, o: LitOptions = {}): THREE.MeshStandardMaterial {
  const p = o.probe;
  m.defines = {
    ...m.defines,
    ...(o.wet ? { WET: '' } : {}),
    ...(p ? { PROBE: '' } : {}),
    ...(o.parts ? { PARTS: '' } : {}),
    ...(o.body ? { BODY: '' } : {}),
    ...(o.weather ? { WEATHER: o.weather.toFixed(2) } : {}),
  };
  m.fog = false;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    if (p) {
      s.uniforms.uCube = { value: p.cube };
      s.uniforms.uCubeSky = { value: p.sky };
      s.uniforms.uKeyDir = { value: p.keyDir };
      s.uniforms.uKeyColor = { value: p.keyColor };
    }
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorld; varying vec3 vWorldN;
        #ifdef PARTS
        attribute vec2 aMat; varying vec2 vMat;
        #endif
        #ifndef PROBE
        attribute vec4 aGi; attribute vec3 aLamp; attribute vec3 aLdir;
        varying vec4 vGi; varying vec3 vLamp; varying vec3 vLdir;
        #endif`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldN = normalize(mat3(modelMatrix) * objectNormal);
        #ifdef PARTS
        vMat = aMat;
        #endif
        #ifndef PROBE
        vGi = aGi; vLamp = aLamp; vLdir = aLdir;
        #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorld; varying vec3 vWorldN;
        uniform float uTime; uniform vec3 uSunDir; uniform vec3 uFogWarm; uniform vec3 uFogCool;
        #ifdef PARTS
        varying vec2 vMat;
        #endif
        #ifdef WET
        uniform sampler2D uMirror; uniform mat4 uMirrorMat; uniform vec2 uMirrorPlane;
        float gPuddle; float gDamp;
        #endif
        #ifdef PROBE
        uniform vec3 uCube[6]; uniform float uCubeSky[6]; uniform vec3 uKeyDir; uniform vec3 uKeyColor;
        #else
        varying vec4 vGi; varying vec3 vLamp; varying vec3 vLdir;
        #endif
        ${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        #ifdef WEATHER
        {
          vec2 wp = abs(vWorldN.y) > 0.5 ? vWorld.xz : vec2(vWorld.x + vWorld.z, vWorld.y);
          float big = fbm(wp * 0.33);
          float streak = abs(vWorldN.y) > 0.5 ? 0.5 : fbm(vec2(wp.x * 2.2, wp.y * 0.22));
          diffuseColor.rgb *= mix(1.0, 0.74 + big * 0.62 + streak * 0.24, WEATHER);
          float grime = abs(vWorldN.y) > 0.5 ? 0.0 : smoothstep(1.1, 0.0, vWorld.y - floor(vWorld.y / 9.0) * 9.0 + fbm(wp * 1.7) * 0.7 - 0.3);
          diffuseColor.rgb *= 1.0 - 0.3 * grime * WEATHER;
        }
        #endif
        #ifdef WET
        {
          float lum = dot(diffuseColor.rgb, vec3(0.33));
          float n = fbm(vWorld.xz * 0.42 + 3.0);
          gPuddle = smoothstep(0.475, 0.56, n + (0.12 - lum) * 0.35) * step(0.7, vWorldN.y);
          gDamp = clamp(gPuddle + smoothstep(0.25, 0.6, fbm(vWorld.xz * 0.23 + 11.0)) * 0.85, 0.0, 1.0);
          diffuseColor.rgb *= mix(1.12, 0.62, gDamp);
        }
        #endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        #ifdef PARTS
        roughnessFactor = clamp(vMat.x, 0.07, 1.0);
        diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.0));                        // edges can overshoot
        #endif
        #ifdef WET
        roughnessFactor = mix(mix(roughnessFactor, 0.42, gDamp), 0.05, gPuddle);
        #endif`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        #ifdef PARTS
        metalnessFactor = clamp(vMat.y, 0.0, 1.0);
        #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef WET
        {
          vec3 flatN = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec2 rp = vWorld.xz * 5.0;
          vec3 ripple = vec3(vnoise(rp + uTime * 0.5) - 0.5, 0.0, vnoise(rp.yx - uTime * 0.4 + 9.0) - 0.5) * 0.02;
          normal = normalize(mix(normal, flatN + (viewMatrix * vec4(ripple, 0.0)).xyz, gPuddle * 0.97));
        }
        #endif`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `
        vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        vec3 gN = normalize(vWorldN);
        float skyVis;
        vec3 keyL; vec3 keyE;
        #ifdef PROBE
          vec3 n2 = wN * wN;
          ivec3 neg = ivec3(wN.x < 0.0 ? 1 : 0, wN.y < 0.0 ? 1 : 0, wN.z < 0.0 ? 1 : 0);
          irradiance += n2.x * uCube[neg.x] + n2.y * uCube[neg.y + 2] + n2.z * uCube[neg.z + 4];
          irradiance *= 1.25;                                                       // people stand out a little from the street
          skyVis = n2.x * uCubeSky[neg.x] + n2.y * uCubeSky[neg.y + 2] + n2.z * uCubeSky[neg.z + 4];
          keyL = normalize(uKeyDir + vec3(1e-4));
          float kd = length(uKeyDir);
          float kn = dot(keyL, wN);
          keyE = uKeyColor * mix(0.5, clamp((kn + 0.25) / 1.25, 0.0, 1.0), kd);
        #else
          irradiance += max(vGi.rgb, vec3(0.0)) * 1.45 * (0.82 + 0.18 * wN.y / max(0.3, abs(gN.y) + 0.3));
          skyVis = vGi.a;
          float kd = length(vLdir);
          keyL = vLdir / max(kd, 1e-3);
          float g0 = max(dot(keyL, gN), 0.12);
          keyE = max(vLamp, vec3(0.0)) * mix(1.0, clamp(max(dot(keyL, wN), 0.0) / g0, 0.0, 2.4), clamp(kd * 1.1, 0.0, 1.0));
        #endif
        irradiance += keyE;
        #ifdef BODY
        if (vMat.y < -0.5) irradiance = irradiance * vec3(1.22, 1.14, 1.06) + 0.12;                    // warmth under the skin
        #endif
        #if defined( USE_ENVMAP )
          radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * mix(0.12, 1.0, smoothstep(0.0, 0.75, skyVis));
        #endif
        {
          // Highlight from the strongest nearby lamp.
          vec3 vL = normalize((viewMatrix * vec4(keyL, 0.0)).xyz);
          reflectedLight.directSpecular += min(max(keyE, vec3(0.0)) * kd * saturate(dot(vL, geometryNormal)) * BRDF_GGX( vL, geometryViewDir, geometryNormal, material ), vec3(3.0));
        }
        #ifdef BODY
        {
          float ndv = saturate(dot(geometryNormal, geometryViewDir));
          float rim = pow(1.0 - ndv, 3.2);
          float back = saturate(dot(wN, normalize(vec3(uSunDir.x, 0.35, -0.75))) * 0.6 + 0.55);
          reflectedLight.indirectSpecular += rim * back * mix(vec3(0.62, 0.5, 0.95), vec3(1.5, 0.82, 0.45), saturate(wN.x * -0.5 + 0.5)) * (0.25 + 0.75 * skyVis);
        }
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        #ifdef WET
        {
          float on = uMirrorPlane.y * step(abs(vWorld.y - uMirrorPlane.x), 0.06) * step(0.7, vWorldN.y);
          if (on > 0.0) {
            vec4 mp = uMirrorMat * vec4(vWorld, 1.0);
            vec2 muv = mp.xy / mp.w + (wN.xz) * vec2(0.05, 0.09) * (1.0 - gPuddle * 0.6);
            float cosV = saturate(dot(normalize(cameraPosition - vWorld), vec3(0.0, 1.0, 0.0)));
            float fres = 0.05 + 0.95 * pow(1.0 - cosV, 4.0);
            float rough = mix(0.42, 0.0, gPuddle);
            vec3 mir = textureLod(uMirror, muv, 0.6 + rough * 9.0).rgb;
            float k = on * mix(gDamp * 0.3, 1.0, gPuddle) * clamp(fres * 1.9, 0.0, 0.85);
            outgoingLight = mix(outgoingLight - reflectedLight.indirectSpecular * k, mir, k);
          }
        }
        #endif
        #include <opaque_fragment>`,
      )
      .replace('#include <fog_fragment>', FOG);
  };
  const key = `lit${o.wet ? 'W' : ''}${p ? 'P' : ''}${o.parts ? 'M' : ''}${o.body ? 'B' : ''}${o.weather ?? 0}`;
  m.customProgramCacheKey = () => key;
  return m;
}

/** Glow and unlit materials still need the haze. */
export function hazed<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;').replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; uniform vec3 uSunDir; uniform vec3 uFogWarm; uniform vec3 uFogCool;').replace('#include <fog_fragment>', FOG);
  };
  m.customProgramCacheKey = () => 'hazed';
  return m;
}

// ---------------------------------------------------------------- surfaces by texture id
interface Surface {
  photo: PhotoId;
  /** Metres covered by one repeat. */
  size: number;
  tint?: string;
  /** Brightens dark photos. */
  gain?: number;
  bump?: number;
  rough?: number;
  metal?: number;
  wet?: boolean;
  weather?: number;
}
/** Which scanned material stands in for each level texture. Others keep their painted picture. */
export const SURFACES: Partial<Record<TextureId, Surface>> = {
  brick: { photo: 'red_brick_03', size: 2.6, tint: '#ffece4', gain: 1.6, bump: 1.25, weather: 0.9 },
  brickTan: { photo: 'brick_wall_001', size: 2.6, tint: '#fff0e2', gain: 1.35, bump: 1.2, weather: 0.8 },
  brickDark: { photo: 'castle_brick_07', size: 3.2, tint: '#ffe0d4', gain: 1.15, bump: 1.1, weather: 0.9 },
  graffiti: { photo: 'factory_brick', size: 2.4, bump: 1, weather: 0.6 },
  asphalt: { photo: 'brick_pavement_02', size: 2.7, tint: '#ffffff', gain: 1.45, bump: 1.2, wet: true, weather: 0.5 },
  pavement: { photo: 'large_floor_tiles_02', size: 3, tint: '#d8d4d8', bump: 1, wet: true, weather: 0.5 },
  concrete: { photo: 'concrete_floor_worn_001', size: 3, tint: '#fff4ea', bump: 1, weather: 1 },
  roof: { photo: 'concrete_floor_worn_001', size: 4, tint: '#d8c8cc', bump: 1, wet: true, weather: 1 },
  planks: { photo: 'weathered_brown_planks', size: 2, tint: '#ffe8d0', bump: 1.2, weather: 0.4 },
  dumpster: { photo: 'green_metal_rust', size: 2, bump: 1, rough: 0.8, metal: 0.2, weather: 0.8 },
  shutter: { photo: 'painted_metal_shutter', size: 1.6, tint: '#c8ccd2', bump: 1, metal: 0.4, weather: 0.6 },
  metal: { photo: 'painted_metal_shutter', size: 40, tint: '#aeb4bc', bump: 0, rough: 0.6, metal: 0.75, weather: 0.6 },
};
