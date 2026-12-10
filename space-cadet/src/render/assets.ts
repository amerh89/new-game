/**
 * Photographic assets (CC0, Poly Haven): the studio HDRI used for reflections and the
 * walnut used for the cabinet. Loaded once and shared; the table renders with procedural
 * stand-ins until they arrive, so a slow network never blocks the game.
 */
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const BASE = '/textures/';

let hdr: Promise<THREE.DataTexture> | null = null;
/** equirectangular HDR of a dim photo studio with neon tubes */
export function loadRoomHDR(): Promise<THREE.DataTexture> {
  hdr ??= new HDRLoader().loadAsync(`${BASE}room_1k.hdr`).then((t) => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  });
  hdr.catch(() => (hdr = null));
  return hdr;
}

export interface WoodMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

let wood: Promise<WoodMaps> | null = null;
export function loadCabinetWood(anisotropy: number): Promise<WoodMaps> {
  if (!wood) {
    const loader = new THREE.TextureLoader();
    const get = (name: string, srgb: boolean) =>
      loader.loadAsync(`${BASE}cabinet_wood_${name}_1k.jpg`).then((t) => {
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = anisotropy;
        return t;
      });
    wood = Promise.all([get('diff', true), get('nor_gl', false), get('rough', false)]).then(([map, normalMap, roughnessMap]) => ({ map, normalMap, roughnessMap }));
    wood.catch(() => (wood = null));
  }
  return wood;
}
