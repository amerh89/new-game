/**
 * The 3D parts of "Ember Throne": the red dragon coiled on its gold (the bash
 * toy, with the mouth scoop under its head), the castle tower that locks balls,
 * and the dragon-egg bumper caps. Everything is built from simple shapes and
 * wrapped in the scale, gold and stone pictures painted for this table.
 */
import * as THREE from 'three';

const CX = 27;
const CY = 55;
/** table coords -> table-group local coords (same as view.ts) */
const tp = (x: number, y: number, h = 0, out = new THREE.Vector3()) => out.set(x - CX, h, CY - y);

const loader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null;
const cache = new Map<string, THREE.Texture>();
/** a picture from /textures, loaded once; the material shows it as soon as it arrives */
export function emberTexture(name: string, repeat: [number, number] = [1, 1], srgb = true, aniso = 8): THREE.Texture {
  const key = `${name}:${repeat.join(',')}:${srgb}`;
  let t = cache.get(key);
  if (!t) {
    t = loader ? loader.load(`/textures/ember_${name}.jpg`) : new THREE.Texture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(key, t);
  }
  return t;
}

/** a tube along a curve whose radius changes along its length */
function taperedTube(curve: THREE.Curve<THREE.Vector3>, segs: number, radial: number, radius: (u: number) => number) {
  const geo = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const c = curve.getPointAt(u);
    const r = radius(u);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      p.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export interface DragonHandles {
  group: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Object3D;
  mouth: THREE.MeshBasicMaterial;
  eyes: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  body: THREE.MeshPhysicalMaterial;
}

/**
 * The dragon: a gold mound, a scaled body coiled around it, a neck rising at the
 * front and a horned head looking down at its mouth scoop.
 * (x, y) is the centre of the hoard; mouth is the scoop in front of it.
 */
export function buildDragon(x: number, y: number, mouth: { x: number; y: number }, disposables: { dispose(): void }[]): DragonHandles {
  const group = new THREE.Group();
  const scales = emberTexture('scales', [10, 1.5]);
  const body = new THREE.MeshPhysicalMaterial({
    map: scales, color: 0xffffff, roughness: 0.42, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.3,
    // the scales glow a little by themselves, so the dragon reads in the dark cave
    emissive: new THREE.Color(0xffffff), emissiveMap: scales, emissiveIntensity: 1.05, envMapIntensity: 0.9,
  });
  const headScales = emberTexture('scales', [2, 2]);
  const headMat = body.clone();
  headMat.map = headScales;
  headMat.emissiveMap = headScales;
  const horn = new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 0.5, metalness: 0.1 });
  const hornTip = new THREE.MeshStandardMaterial({ color: 0xe9cf9a, roughness: 0.35, metalness: 0.2 });
  const tooth = new THREE.MeshStandardMaterial({ color: 0xf4ead2, roughness: 0.3 });
  disposables.push(body, headMat, horn, hornTip, tooth);

  // ---- the gold: a mound of coins with gems on it ----
  const goldTex = emberTexture('gold', [3, 2]);
  const goldMat = new THREE.MeshStandardMaterial({
    map: goldTex, color: 0xffffff, metalness: 0.25, roughness: 0.35, emissive: new THREE.Color(0xffffff), emissiveMap: goldTex, emissiveIntensity: 1.5,
  });
  disposables.push(goldMat);
  const mound = new THREE.Mesh(
    new THREE.LatheGeometry([[0, 3.1], [0.8, 2.9], [1.6, 2.25], [2.3, 1.3], [2.8, 0.5], [3.1, 0.05], [3.15, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 40),
    goldMat,
  );
  tp(x, y, 0, mound.position);
  mound.castShadow = mound.receiveShadow = true;
  group.add(mound);
  {
    // loose coins on and around the mound
    const coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.07, 14);
    const coinMat = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.25, emissive: new THREE.Color(0x6a3a00), emissiveIntensity: 0.5 });
    disposables.push(coinMat);
    const N = 70;
    const coins = new THREE.InstancedMesh(coinGeo, coinMat, N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    let seed = 11;
    const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 3.9;
      const h = r < 3.1 ? Math.max(0, 3.1 * (1 - (r / 3.15) ** 1.6)) : 0;
      tp(x + Math.cos(a) * r, y + Math.sin(a) * r, h + 0.04, p);
      e.set((R() - 0.5) * 1.2, R() * 6, (R() - 0.5) * 1.2);
      q.setFromEuler(e);
      m.compose(p, q, s);
      coins.setMatrixAt(i, m);
    }
    coins.castShadow = true;
    group.add(coins);
    const gemGeo = new THREE.OctahedronGeometry(0.32, 0);
    const ruby = new THREE.MeshPhysicalMaterial({ color: 0xff1a2a, roughness: 0.05, transmission: 0.2, emissive: new THREE.Color(0x8a0010), emissiveIntensity: 0.6, clearcoat: 1 });
    const emerald = new THREE.MeshPhysicalMaterial({ color: 0x18ff6a, roughness: 0.05, transmission: 0.2, emissive: new THREE.Color(0x006a20), emissiveIntensity: 0.6, clearcoat: 1 });
    disposables.push(ruby, emerald);
    for (let i = 0; i < 9; i++) {
      const a = R() * Math.PI * 2, r = 0.6 + R() * 2.6;
      const h = Math.max(0, 3.1 * (1 - (r / 3.15) ** 1.6));
      const gem = new THREE.Mesh(gemGeo, i % 2 ? ruby : emerald);
      tp(x + Math.cos(a) * r, y + Math.sin(a) * r, h + 0.15, gem.position);
      gem.rotation.set(R(), R(), R());
      gem.scale.setScalar(0.8 + R() * 0.6);
      group.add(gem);
    }
  }

  // ---- the body, coiled around the gold ----
  // it starts at the front right (where the neck rises), goes round the back and
  // ends in a thin tail at the front left
  const coilPts: THREE.Vector3[] = [];
  const a0 = -70, sweep = 300;
  for (let k = 0; k <= 20; k++) {
    const t = k / 20;
    const a = ((a0 + sweep * t) * Math.PI) / 180;
    const r = 3.3 + t * 0.15;
    const h = 1.25 + Math.sin(t * Math.PI) * 0.7 - t * 0.75;
    coilPts.push(tp(x + Math.cos(a) * r, y + Math.sin(a) * r, h));
  }
  // the tail tip curls outward a little
  {
    const a = ((a0 + sweep + 18) * Math.PI) / 180;
    coilPts.push(tp(x + Math.cos(a) * 3.55, y + Math.sin(a) * 3.55, 0.35));
  }
  const coil = new THREE.CatmullRomCurve3(coilPts);
  const bodyMesh = new THREE.Mesh(taperedTube(coil, 120, 14, (u) => 0.72 * (1 - u) ** 0.8 + 0.12), body);
  bodyMesh.castShadow = true;
  group.add(bodyMesh);
  // spikes down the back, gold-tipped
  {
    const spikeGeo = new THREE.ConeGeometry(0.2, 0.75, 8);
    spikeGeo.translate(0, 0.37, 0);
    for (let k = 1; k < 24; k++) {
      const u = k / 26;
      const p = coil.getPointAt(u);
      const r = 0.72 * (1 - u) ** 0.8 + 0.12;
      const sp = new THREE.Mesh(spikeGeo, k % 3 ? horn : hornTip);
      sp.position.copy(p).add(new THREE.Vector3(0, r * 0.85, 0));
      sp.scale.setScalar(0.5 + (1 - u) * 0.9);
      const tan = coil.getTangentAt(u);
      sp.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      sp.rotateX(-0.45);
      sp.castShadow = true;
      group.add(sp);
    }
  }

  // ---- the neck, rising from the front of the coil ----
  const start = coilPts[0];
  const headBase = tp(mouth.x, mouth.y + 4.6, 7.0);
  const neck = new THREE.CatmullRomCurve3([
    start.clone().add(new THREE.Vector3(0, -0.1, 0.05)),
    tp(x + 1.0, y - 3.4, 3.4),
    tp(x + 0.5, y - 2.6, 5.8),
    headBase.clone().add(new THREE.Vector3(0, 0.1, -0.5)),
    headBase,
  ]);
  const neckMesh = new THREE.Mesh(taperedTube(neck, 60, 14, (u) => 1.05 - u * 0.3), body);
  neckMesh.castShadow = true;
  group.add(neckMesh);
  {
    // spikes along the back of the neck
    const spikeGeo = new THREE.ConeGeometry(0.16, 0.6, 8);
    spikeGeo.translate(0, 0.3, 0);
    for (let k = 1; k < 7; k++) {
      const u = k / 7.5;
      const p = neck.getPointAt(u);
      const sp = new THREE.Mesh(spikeGeo, horn);
      sp.position.copy(p).add(new THREE.Vector3(0, 0.7, -0.45));
      sp.rotation.x = -0.8;
      sp.scale.setScalar(1.5);
      group.add(sp);
    }
  }

  // ---- the head, looking down at its mouth ----
  const head = new THREE.Group();
  head.position.copy(headBase);
  head.userData.baseY = headBase.y;
  // point the snout at the scoop
  const toMouth = tp(mouth.x, mouth.y, 0.6).sub(headBase);
  head.rotation.y = Math.atan2(toMouth.x, toMouth.z);
  head.rotation.x = Math.atan2(-toMouth.y, Math.hypot(toMouth.x, toMouth.z)) * 0.55;
  head.scale.setScalar(2.35);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), headMat);
  skull.scale.set(0.95, 0.78, 1.15);
  skull.castShadow = true;
  head.add(skull);
  // upper jaw / snout
  const snoutGeo = new THREE.CylinderGeometry(0.42, 0.78, 1.9, 16);
  snoutGeo.rotateX(Math.PI / 2);
  const snout = new THREE.Mesh(snoutGeo, headMat);
  snout.position.set(0, 0.05, 1.45);
  snout.scale.set(1, 0.72, 1);
  snout.castShadow = true;
  head.add(snout);
  // brow ridges
  for (const sx of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.9), headMat);
    brow.position.set(sx * 0.45, 0.62, 0.55);
    brow.rotation.set(-0.25, sx * 0.25, sx * -0.25);
    head.add(brow);
  }
  // lower jaw, hinged at the back so it can open wider when the scoop takes a ball
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.35, 0.3);
  const jawGeo = new THREE.CylinderGeometry(0.32, 0.62, 1.8, 14);
  jawGeo.rotateX(Math.PI / 2);
  jawGeo.translate(0, -0.05, 1.0);
  const jawMesh = new THREE.Mesh(jawGeo, headMat);
  jawMesh.scale.set(1, 0.55, 1);
  jaw.add(jawMesh);
  jaw.rotation.x = 0.55;
  head.add(jaw);
  // teeth along both jaws
  const toothGeo = new THREE.ConeGeometry(0.07, 0.3, 6);
  for (let k = 0; k < 5; k++) {
    for (const sx of [-1, 1]) {
      const t1 = new THREE.Mesh(toothGeo, tooth);
      t1.position.set(sx * (0.36 - k * 0.04), -0.22, 0.95 + k * 0.38);
      t1.rotation.x = Math.PI;
      head.add(t1);
      const t2 = new THREE.Mesh(toothGeo, tooth);
      t2.position.set(sx * (0.3 - k * 0.035), 0.12, 0.75 + k * 0.33);
      jaw.add(t2);
    }
  }
  // the fire in its mouth
  const mouthMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a1a').multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  disposables.push(mouthMat);
  const fire = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), mouthMat);
  fire.position.set(0, -0.32, 1.25);
  fire.scale.set(0.9, 0.55, 1.6);
  head.add(fire);
  const light = new THREE.PointLight(0xff7a20, 24, 18, 1.5);
  light.position.set(0, -0.8, 1.8);
  head.add(light);
  // eyes
  const eyes = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd23a').multiplyScalar(2), toneMapped: false });
  disposables.push(eyes);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), eyes);
    eye.position.set(sx * 0.52, 0.36, 0.78);
    eye.scale.set(1, 0.6, 1.2);
    head.add(eye);
    // nostrils glow faintly
    const nos = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mouthMat);
    nos.position.set(sx * 0.2, 0.22, 2.35);
    head.add(nos);
  }
  // horns: a big pair sweeping back, a small pair under them
  const hornGeo = new THREE.ConeGeometry(0.24, 2.6, 10);
  hornGeo.translate(0, 1.3, 0);
  const smallHorn = new THREE.ConeGeometry(0.13, 1.0, 8);
  smallHorn.translate(0, 0.5, 0);
  for (const sx of [-1, 1]) {
    const h1 = new THREE.Mesh(hornGeo, horn);
    h1.position.set(sx * 0.45, 0.55, -0.35);
    h1.rotation.set(-1.25, 0, sx * -0.75);
    h1.castShadow = true;
    head.add(h1);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 8).translate(0, 0.27, 0), hornTip);
    tip.position.set(0, 2.05, 0);
    h1.add(tip);
    const h2 = new THREE.Mesh(smallHorn, horn);
    h2.position.set(sx * 0.75, 0.1, -0.2);
    h2.rotation.set(-1.4, 0, sx * -1.0);
    head.add(h2);
    // spikes framing the jaw
    for (let k = 0; k < 3; k++) {
      const sp = new THREE.Mesh(smallHorn, horn);
      sp.position.set(sx * 0.8, -0.3 - k * 0.08, 0.2 - k * 0.35);
      sp.rotation.set(-1.6, 0, sx * -1.3);
      sp.scale.setScalar(0.7 - k * 0.12);
      head.add(sp);
    }
  }
  group.add(head);

  // front claws resting on the gold
  {
    const clawGeo = new THREE.ConeGeometry(0.09, 0.45, 6);
    for (const sx of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), body);
      foot.scale.set(1, 0.6, 1.3);
      tp(x + sx * 1.35, y - 3.15, 0.55, foot.position);
      group.add(foot);
      for (let k = -1; k <= 1; k++) {
        const c = new THREE.Mesh(clawGeo, hornTip);
        tp(x + sx * 1.35 + k * 0.22, y - 3.65, 0.4, c.position);
        c.rotation.x = Math.PI / 2 + 0.4;
        group.add(c);
      }
    }
  }

  // warm light from above, as if from the lava cave's glow, so the dragon stands out
  const over = new THREE.PointLight(0xffb070, 70, 26, 1.4);
  tp(x, y - 2, 12, over.position);
  group.add(over);

  return { group, head, jaw, mouth: mouthMat, eyes, light, body };
}

export interface TowerHandles {
  group: THREE.Group;
  windows: THREE.MeshBasicMaterial;
  flame: THREE.MeshBasicMaterial;
  flameMesh: THREE.Mesh;
  light: THREE.PointLight;
}

/** the castle tower behind the lock: round stone, battlements, lit windows and a fire on top */
export function buildTower(x: number, y: number, disposables: { dispose(): void }[]): TowerHandles {
  const group = new THREE.Group();
  tp(x, y, 0, group.position);
  const stoneTex = emberTexture('castle', [3, 3]);
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0xd8cec4, roughness: 0.85, metalness: 0, emissive: new THREE.Color(0xffffff), emissiveMap: stoneTex, emissiveIntensity: 0.8 });
  const darkStone = new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x7a706a, roughness: 0.9 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 1, roughness: 0.28 });
  disposables.push(stone, darkStone, gold);
  const H = 9.5, R = 2.7;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.94, R, H, 32), stone);
  shaft.position.y = H / 2;
  shaft.castShadow = shaft.receiveShadow = true;
  group.add(shaft);
  // a wider footing
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.25, R + 0.45, 0.8, 32), darkStone);
  foot.position.y = 0.4;
  group.add(foot);
  // battlements: a corbelled ring and eight merlons
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.35, R * 0.94, 0.7, 32), stone);
  ring.position.y = H + 0.3;
  ring.castShadow = true;
  group.add(ring);
  const merlonGeo = new THREE.BoxGeometry(0.85, 0.9, 0.5);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const m = new THREE.Mesh(merlonGeo, stone);
    m.position.set(Math.cos(a) * (R + 0.12), H + 1.1, Math.sin(a) * (R + 0.12));
    m.rotation.y = -a + Math.PI / 2;
    m.castShadow = true;
    group.add(m);
  }
  // gold bands
  for (const hy of [0.85, H - 0.1]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(R * (hy > 1 ? 0.95 : 1.01), 0.09, 8, 40), gold);
    band.rotation.x = Math.PI / 2;
    band.position.y = hy;
    group.add(band);
  }
  // lit windows facing the player (and a few round the sides)
  const windows = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb04a').multiplyScalar(1.8), toneMapped: false });
  disposables.push(windows);
  const winShape = new THREE.Shape();
  winShape.moveTo(-0.24, 0);
  winShape.lineTo(0.24, 0);
  winShape.lineTo(0.24, 0.55);
  winShape.absarc(0, 0.55, 0.24, 0, Math.PI, false);
  winShape.closePath();
  const winGeo = new THREE.ShapeGeometry(winShape, 8);
  for (const [a, hy] of [[0, 2.6], [0, 4.6], [0.7, 3.6], [-0.7, 3.6], [0.35, 5.8], [-0.4, 1.8]] as const) {
    const w = new THREE.Mesh(winGeo, windows);
    const ang = Math.PI / 2 - a; // 0 = facing +z (toward the player)
    const rr = R * (1 - (hy / H) * 0.06) + 0.02;
    w.position.set(Math.cos(ang) * rr, hy, Math.sin(ang) * rr);
    w.rotation.y = a;
    group.add(w);
  }
  // the gate at the foot, where the locked balls go in
  {
    const gate = new THREE.Shape();
    gate.moveTo(-0.75, 0);
    gate.lineTo(0.75, 0);
    gate.lineTo(0.75, 1.0);
    gate.absarc(0, 1.0, 0.75, 0, Math.PI, false);
    gate.closePath();
    const g = new THREE.Mesh(new THREE.ShapeGeometry(gate, 12), new THREE.MeshBasicMaterial({ color: 0x0a0402 }));
    disposables.push(g.material as THREE.Material);
    g.position.set(-0.4, 0.1, R + 0.03);
    g.rotation.y = -0.2;
    group.add(g);
  }
  // the fire on top
  const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a2a').multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  disposables.push(flame);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 0.5, 20), gold);
  bowl.position.y = H + 0.95;
  group.add(bowl);
  const flameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.0, 16, 1, true), flame);
  flameMesh.position.y = H + 2.1;
  group.add(flameMesh);
  const light = new THREE.PointLight(0xff8a2a, 14, 16, 1.6);
  light.position.y = H + 2.2;
  group.add(light);
  // a red banner on a pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), gold);
  pole.position.set(R - 0.5, H + 1.6, -0.8);
  group.add(pole);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), new THREE.MeshStandardMaterial({ color: 0xc0141a, roughness: 0.6, side: THREE.DoubleSide, emissive: new THREE.Color(0x400000) }));
  disposables.push(banner.material as THREE.Material);
  banner.position.set(R - 0.5 + 0.66, H + 2.45, -0.8);
  group.add(banner);
  return { group, windows, flame, flameMesh, light };
}

/** an egg-shaped bumper cap: profile from base (y = 0) to tip */
export function eggGeometry(r: number, h: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    // a classic egg: wider low down, pointed at the top
    const yy = t * h;
    const rr = r * Math.sin(Math.PI * t) ** 0.75 * (1 - 0.22 * t);
    pts.push(new THREE.Vector2(Math.max(0.001, rr), yy));
  }
  pts[0].x = 0.001;
  pts[24].x = 0.001;
  return new THREE.LatheGeometry(pts, 36);
}

// ---- painted pieces ---------------------------------------------------------
// From the game's near top-down camera, simple 3D shapes read poorly, so the
// dragon, tower and eggs are painted pictures (seen from above) laid on the table
// or held just above it, with glow added on top for life.

/** a cut-out picture (PNG with a see-through background) from /textures, loaded once */
export function emberPicture(file: string): THREE.Texture {
  const key = `pic:${file}`;
  let t = cache.get(key);
  if (!t) {
    t = loader ? loader.load(`/textures/${file}`) : new THREE.Texture();
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    cache.set(key, t);
  }
  return t;
}

/** a flat picture lying on the table at height h, w wide and d deep (table units) */
export function picturePlane(file: string, w: number, d: number, disposables: { dispose(): void }[]) {
  // no fog: from the far-away classic camera the scene fog would dull the painting to a dark smudge
  const mat = new THREE.MeshBasicMaterial({ map: emberPicture(file), transparent: true, depthWrite: false, alphaTest: 0.02, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const geo = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  disposables.push(mat, geo);
  return { mesh: new THREE.Mesh(geo, mat), mat };
}

/** a soft round glow, added on top of whatever is under it */
function glowDisc(r: number, color: number, disposables: { dispose(): void }[]) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const geo = new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2);
  disposables.push(mat, geo, tex);
  return { mesh: new THREE.Mesh(geo, mat), mat };
}

export interface PaintedDragonHandles {
  group: THREE.Group;
  picture: THREE.MeshBasicMaterial;
  pictureMesh: THREE.Mesh;
  mouth: THREE.MeshBasicMaterial;
  mouthMesh: THREE.Mesh;
  breath: THREE.MeshBasicMaterial;
  breathMesh: THREE.Mesh;
  eyes: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
}

/**
 * The dragon is painted into the playfield (see ember-art.ts); this adds what
 * moves: fire glowing in its mouth, its eyes, and a light that warms the gold.
 */
export function buildPaintedDragon(
  centre: [number, number], art: { h: number; aspect: number; mouth: readonly [number, number]; eyes: readonly (readonly [number, number])[] },
  disposables: { dispose(): void }[],
): PaintedDragonHandles {
  const group = new THREE.Group();
  const w = art.h * art.aspect;
  const at = (u: number, v: number): [number, number] => [centre[0] + (u - 0.5) * w, centre[1] + (0.5 - v) * art.h];
  // the painted dragon coiled on its gold, lying just above the rock
  const pic = picturePlane('ember_dragon.png', w, art.h, disposables);
  tp(centre[0], centre[1], 0.08, pic.mesh.position);
  pic.mesh.renderOrder = 2;
  group.add(pic.mesh);
  const [mx, my] = at(art.mouth[0], art.mouth[1]);
  // fire breath: a long flare that bursts out of the mouth toward the flippers
  const breath = glowDisc(1, 0xff6a10, disposables);
  breath.mesh.scale.set(2.6, 1, 7);
  tp(mx, my - 5.5, 0.3, breath.mesh.position);
  breath.mesh.renderOrder = 7;
  breath.mat.opacity = 0;
  group.add(breath.mesh);
  const mouth = glowDisc(2.6, 0xff7a1a, disposables);
  tp(mx, my, 0.25, mouth.mesh.position);
  mouth.mesh.renderOrder = 7;
  group.add(mouth.mesh);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  disposables.push(eyeMat);
  for (const [u, v] of art.eyes) {
    const e = glowDisc(0.75, 0xffd23a, disposables);
    e.mesh.material = eyeMat;
    eyeMat.map = e.mat.map;
    const [ex, ey] = at(u, v);
    tp(ex, ey, 0.22, e.mesh.position);
    e.mesh.renderOrder = 7;
    group.add(e.mesh);
  }
  const light = new THREE.PointLight(0xff8a2a, 20, 14, 1.6);
  tp(mx, my + 2, 3, light.position);
  group.add(light);
  return { group, picture: pic.mat, pictureMesh: pic.mesh, mouth: mouth.mat, mouthMesh: mouth.mesh, breath: breath.mat, breathMesh: breath.mesh, eyes: eyeMat, light };
}

export interface PaintedTowerHandles {
  group: THREE.Group;
  picture: THREE.MeshBasicMaterial;
  flame: THREE.MeshBasicMaterial;
  flameMesh: THREE.Mesh;
  light: THREE.PointLight;
}

/** the castle tower: a painted tower held above the table, with a fire burning in it */
export function buildPaintedTower(x: number, y: number, size: number, disposables: { dispose(): void }[]): PaintedTowerHandles {
  const group = new THREE.Group();
  const aspect = 412 / 520;
  const shadow = glowDisc(size * 0.55, 0x000000, disposables);
  shadow.mat.blending = THREE.NormalBlending;
  shadow.mat.color.set(0x000000);
  shadow.mat.opacity = 0.75;
  tp(x + 0.6, y - 0.8, 0.06, shadow.mesh.position);
  group.add(shadow.mesh);
  const pic = picturePlane('ember_tower_top.png', size * aspect, size, disposables);
  tp(x, y, 6.6, pic.mesh.position);
  pic.mesh.renderOrder = 8;
  group.add(pic.mesh);
  // the brazier sits a little above the middle of the picture
  const flame = glowDisc(1.6, 0xff8a2a, disposables);
  tp(x - 0.01 * size, y + 0.014 * size, 6.7, flame.mesh.position);
  flame.mesh.renderOrder = 9;
  group.add(flame.mesh);
  const light = new THREE.PointLight(0xffa040, 14, 16, 1.5);
  tp(x, y - 2, 8, light.position);
  group.add(light);
  return { group, picture: pic.mat, flame: flame.mat, flameMesh: flame.mesh, light };
}
