// Sculpts every character and saves the bodies to src/assets/people.bin.
// Run after changing src/game/modern/people.ts:  node scripts/make-people.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

const root = new URL('..', import.meta.url).pathname;
const TARGET_TRIS = 17000;
const dir = mkdtempSync(join(tmpdir(), 'people-'));
const out = join(dir, 'people.mjs');
const entry = '\0entry';
const bundle = await rolldown({
  input: entry,
  platform: 'node',
  plugins: [{
    name: 'entry',
    resolveId: (id) => (id === entry ? id : id.endsWith('?url') ? { id: '\0url', external: false } : null),
    load: (id) => (id === entry ? `export { sculpt } from '${root}src/game/modern/people.ts'; export { ALL_LOOKS } from '${root}src/game/entities.ts';` : id === '\0url' ? 'export default ""' : null),
  }],
});
await bundle.write({ file: out, format: 'esm' });
const { sculpt, ALL_LOOKS } = await import(pathToFileURL(out).href);
await MeshoptSimplifier.ready;

const head = [];
const chunks = [];
let at = 0;
const push = (a) => {
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  const pad = (4 - (b.length % 4)) % 4;
  chunks.push(b, Buffer.alloc(pad));
  at += b.length + pad;
};
for (const look of ALL_LOOKS) {
  const g = sculpt(look);
  const A = (n) => g.getAttribute(n).array;
  const pos = Float32Array.from(A('position'));
  const nor = A('normal');
  const col = A('color');
  const mat = A('aMat');
  const n = pos.length / 3;
  // Normals and colours count too, so faces, trim and folds survive the slimming.
  const attr = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    attr[i * 6 + k] = nor[i * 3 + k];
    attr[i * 6 + 3 + k] = Math.sqrt(col[i * 3 + k]);
  }
  // Keep the face crisp: its vertices weigh more by being scaled up.
  const scaled = pos.slice();
  const neck = 0.94 + 0.1 + 0.6;
  for (let i = 0; i < n; i++) if (pos[i * 3 + 1] > neck) for (let k = 0; k < 3; k++) scaled[i * 3 + k] = (k === 1 ? neck + (pos[i * 3 + 1] - neck) * 2.1 : pos[i * 3 + k] * 2.1);
  const src = Uint32Array.from(g.index.array);
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(src, scaled, 3, attr, 6, [0.3, 0.3, 0.3, 0.7, 0.7, 0.7], null, TARGET_TRIS * 3, 1, []);
  const map = new Map();
  const order = [];
  const index = Uint16Array.from(idx, (v) => {
    let m = map.get(v);
    if (m === undefined) {
      m = order.length;
      map.set(v, m);
      order.push(v);
    }
    return m;
  });
  if (order.length > 65535) throw new Error('too many vertices');
  const min = [0, 1, 2].map((k) => Math.min(...order.map((v) => pos[v * 3 + k])));
  const size = [0, 1, 2].map((k) => Math.max(...order.map((v) => pos[v * 3 + k])) - min[k]);
  head.push({ key: look.key, verts: order.length, tris: index.length / 3, at, min, size });
  const pick = (T, w, f) => T.from({ length: order.length * w }, (_, i) => f(order[(i / w) | 0], i % w));
  push(pick(Uint16Array, 3, (v, k) => Math.round(((pos[v * 3 + k] - min[k]) / size[k]) * 65535)));
  push(pick(Int8Array, 4, (v, k) => (k < 3 ? Math.round(nor[v * 3 + k] * 127) : 0)));
  push(pick(Uint8Array, 4, (v, k) => (k < 3 ? Math.round(Math.sqrt(Math.max(0, Math.min(1, col[v * 3 + k]))) * 255) : 0)));
  push(pick(Int8Array, 2, (v, k) => Math.round(Math.max(-1, Math.min(1, mat[v * 2 + k])) * 127)));
  push(pick(Uint8Array, 4, (v, k) => A('skinIndex')[v * 4 + k]));
  push(pick(Uint8Array, 4, (v, k) => Math.round(A('skinWeight')[v * 4 + k] * 255)));
  push(index);
  console.log(look.key.padEnd(8), `${src.length / 3} -> ${index.length / 3} triangles, ${order.length} vertices`);
}
// Offsets are measured from the start of the file, so settle the header length first.
let json = JSON.stringify(head);
const len = Math.ceil((json.length + 160) / 4) * 4;
for (const h of head) h.at += 4 + len;
json = JSON.stringify(head).padEnd(len, ' ');
const start = Buffer.alloc(4);
start.writeUInt32LE(len);
writeFileSync(`${root}src/assets/people.bin`, Buffer.concat([start, Buffer.from(json), ...chunks]));
rmSync(dir, { recursive: true, force: true });
console.log('saved', ((4 + len + at) / 1e6).toFixed(2), 'MB');
