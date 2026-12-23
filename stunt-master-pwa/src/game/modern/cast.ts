import * as THREE from 'three';
import packUrl from '../../assets/people.bin?url';
import { JOINTS } from '../poses';
import type { Joint } from '../poses';

const DEG = Math.PI / 180;
/** The sculpting pose: arms held out so sleeves do not melt into the chest. */
export const ARM_OUT = 52 * DEG;
export const LEG_OUT = 5 * DEG;
/** Shoulder joint, a little narrower than the PS1 body. */
export const SHOULDER: readonly [number, number, number] = [0.198, 0.455, 0];

/** Poses the empty joints into the sculpting pose, to work out how vertices follow them. */
export function bindInverses(joints: Record<Joint, THREE.Object3D>): THREE.Matrix4[] {
  const m = new Map<Joint, THREE.Matrix4>();
  const local = (n: Joint, z = 0): THREE.Matrix4 => new THREE.Matrix4().compose(joints[n].position, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, z)), new THREE.Vector3(1, 1, 1));
  m.set('hips', new THREE.Matrix4().makeTranslation(0, 0.94, 0));
  const put = (n: Joint, parent: Joint, z = 0): void => void m.set(n, m.get(parent)!.clone().multiply(local(n, z)));
  put('torso', 'hips');
  put('head', 'torso');
  put('aL', 'torso', ARM_OUT);
  put('aR', 'torso', -ARM_OUT);
  put('aL2', 'aL');
  put('aR2', 'aR');
  put('lL', 'hips', LEG_OUT);
  put('lR', 'hips', -LEG_OUT);
  put('lL2', 'lL');
  put('lR2', 'lR');
  return JOINTS.map((n) => m.get(n)!.clone().invert());
}


// ---------------------------------------------------------------- finished bodies
interface Entry {
  key: string;
  verts: number;
  tris: number;
  /** Byte offset of this body in the file. */
  at: number;
  min: number[];
  size: number[];
}
const bodies = new Map<string, THREE.BufferGeometry>();

/** Load the sculpted characters. Layout is written by scripts/make-people.mjs. */
export async function loadPeople(): Promise<void> {
  const res = await fetch(packUrl);
  if (!res.ok) throw new Error(`characters: ${res.status}`);
  const buf = await res.arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Entry[];
  for (const e of list) {
    let o = e.at;
    const take = <T>(make: (b: ArrayBuffer, o: number, n: number) => T, bytes: number, count: number): T => {
      const a = make(buf, o, count);
      o += Math.ceil((bytes * count) / 4) * 4;
      return a;
    };
    const u16 = (b: ArrayBuffer, p: number, c: number): Uint16Array<ArrayBuffer> => new Uint16Array(b, p, c);
    const u8 = (b: ArrayBuffer, p: number, c: number): Uint8Array<ArrayBuffer> => new Uint8Array(b, p, c);
    const packed = take(u16, 2, e.verts * 3);
    const pos = new Float32Array(e.verts * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = e.min[i % 3]! + (packed[i]! / 65535) * e.size[i % 3]!;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(take((b, p, c) => new Int8Array(b, p, c), 1, e.verts * 4), 4, true));
    const col = take(u8, 1, e.verts * 4);
    const color = new Float32Array(e.verts * 3);
    // Stored as square roots, which keeps detail in the dark colours.
    for (let i = 0; i < e.verts; i++) for (let k = 0; k < 3; k++) color[i * 3 + k] = (col[i * 4 + k]! / 255) ** 2;
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(take((b, p, c) => new Int8Array(b, p, c), 1, e.verts * 2), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(take(u8, 1, e.verts * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(take(u8, 1, e.verts * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(take(u16, 2, e.tris * 3), 1));
    bodies.set(e.key, g);
  }
}
export const personGeometry = (key: string): THREE.BufferGeometry => bodies.get(key)!;
