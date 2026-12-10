/**
 * Table definition for SPACE CADET — GALACTIC REMASTER.
 * Units: roughly 1 unit = 1 cm on a real machine. x = across (0 left),
 * y = up the table (0 = front). The same data drives physics and rendering.
 */
import {
  World, BALL_RADIUS, type Material, type SegmentCollider, type CircleCollider,
  type Flipper, type LineSensor, type CircleSensor,
} from '../physics/world';

export const TABLE = {
  minX: -1, maxX: 55, minY: -3, maxY: 114,
  width: 54, length: 113,
  centerX: 27, centerY: 55,
};

export const MAT = {
  rail: { restitution: 0.42, friction: 0.12 } as Material,
  rubber: { restitution: 0.72, friction: 0.35 } as Material,
  sling: { restitution: 0.62, friction: 0.3 } as Material,
  bumper: { restitution: 0.55, friction: 0.15 } as Material,
  target: { restitution: 0.42, friction: 0.25 } as Material,
  flipper: { restitution: 0.5, friction: 0.6 } as Material,
  ramp: { restitution: 0.25, friction: 0.08 } as Material,
};

export type WallStyle = 'outer' | 'guide' | 'rubber' | 'ramp' | 'pocket' | 'lane' | 'gate' | 'back';

export interface WallDef {
  pts: [number, number][];
  r: number;
  style: WallStyle;
  layer: number;
  height: number;
}

export interface InsertDef {
  id: string;
  x: number;
  y: number;
  shape: 'circle' | 'arrow' | 'tri' | 'rect' | 'star';
  size: number;
  rot: number; // radians, 0 = pointing +y
  color: string;
}

export interface RampDef {
  id: 'rampL' | 'rampR';
  layer: number;
  name: string;
  color: string;
  width: number;
  pts: { x: number; y: number; h: number }[];
  /** index range rendered as a closed glass tube (the "wormhole tunnel") */
  tube?: [number, number];
}

export const FLIPPER_LEN = 7.8;

function arc(cx: number, cy: number, R: number, a0: number, a1: number, n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
  }
  return out;
}

const ARCH_C: [number, number] = [27, 86];
const ARCH_R = 26.5;
const ORBIT_IN_R = 21.8;

export const walls: WallDef[] = [];
function wall(pts: [number, number][], r: number, style: WallStyle, layer = 0, height = 2.6) {
  walls.push({ pts, r, style, layer, height });
}

// ---- outer cabinet walls -------------------------------------------------
wall(
  [
    [12, 3.5], [0.5, 14], [0.5, 86],
    ...arc(ARCH_C[0], ARCH_C[1], ARCH_R, 180, 0, 36).slice(1),
    [53.5, 2], [49.5, 2],
  ],
  0.5, 'outer', 0, 3.2,
);
// drain trough (under the apron)
wall([[12, 3.5], [10.5, -1.5], [39.5, -1.5], [38, 3.5]], 0.5, 'outer', 0, 2);
// plunger lane divider + right lower slope
wall([[49.5, 2], [49.5, 80]], 0.4, 'guide', 0, 3.0);
wall([[38, 3.5], [49.5, 14]], 0.5, 'outer', 0, 3);

// ---- inlane / outlane guides ------------------------------------------------
wall([[4.5, 39], [4.5, 21.13], [14.95, 15.43]], 0.4, 'guide');
wall([[45.5, 39], [45.5, 21.13], [35.05, 15.43]], 0.4, 'guide');
// inlane funnels under the ramp exits (extend the slingshot tops upward)
wall([[8.6, 32.6], [8.6, 39]], 0.4, 'guide', 0, 2.4);
wall([[41.4, 32.6], [41.4, 39]], 0.4, 'guide', 0, 2.4);

// ---- orbits --------------------------------------------------------------
wall([[5.2, 47], [5.2, 86], ...arc(ARCH_C[0], ARCH_C[1], ORBIT_IN_R, 180, 151, 6).slice(1)], 0.4, 'guide', 0, 2.8);
wall(arc(ARCH_C[0], ARCH_C[1], ORBIT_IN_R, 40, 8, 7), 0.4, 'guide', 0, 2.8);

// ---- top NAV lanes ---------------------------------------------------------
export const LANE_X = [20.15, 25.45, 30.75];
for (const x of [17.5, 22.8, 28.1, 33.4]) wall([[x, 92], [x, 97]], 0.4, 'lane', 0, 2.2);

// ---- slingshots ------------------------------------------------------------
export const SLINGS = [
  { id: 'slingL', a: [8.6, 32] as [number, number], b: [8.6, 24.5] as [number, number], c: [14.0, 21.3] as [number, number] },
  { id: 'slingR', a: [41.4, 32] as [number, number], b: [41.4, 24.5] as [number, number], c: [36.0, 21.3] as [number, number] },
];

// ---- bumpers -------------------------------------------------------------
export const BUMPERS = [
  { id: 'bumper0', x: 20, y: 82, r: 2.6 },
  { id: 'bumper1', x: 30, y: 83, r: 2.6 },
  { id: 'bumper2', x: 25, y: 75, r: 2.6 },
  // the asteroid belt: a second bumper pair on the right, under the ramps
  { id: 'bumper3', x: 42.0, y: 61, r: 2.2 },
  { id: 'bumper4', x: 43.4, y: 71.5, r: 2.2 },
];

// ---- mission select targets, either side of the black hole -----------------------
export const MISSION_TARGETS = [17.4, 32.6].map((x, i) => ({
  id: `missionT${i}`, a: [x - 1.3, 58.4] as [number, number], b: [x + 1.3, 58.4] as [number, number], cx: x, cy: 58.4,
}));

// ---- black hole saucer -------------------------------------------------------
export const BLACK_HOLE = { x: 25, y: 64, r: 1.75, ringR: 6 };

// ---- drop targets (ASTEROID FIELD) ---------------------------------------------
const DB_A: [number, number] = [47.4, 37.5];
const DB_B: [number, number] = [45.6, 49.5];
const dbLen = Math.hypot(DB_B[0] - DB_A[0], DB_B[1] - DB_A[1]);
const dbDir = [(DB_B[0] - DB_A[0]) / dbLen, (DB_B[1] - DB_A[1]) / dbLen];
export const DROP_NORMAL = [-dbDir[1], dbDir[0]].map((v) => v) as [number, number]; // faces left/down
if (DROP_NORMAL[0] > 0) { DROP_NORMAL[0] *= -1; DROP_NORMAL[1] *= -1; }
export const DROPS = [0, 1, 2].map((i) => {
  const t = 2.2 + i * 3.85;
  const cx = DB_A[0] + dbDir[0] * t, cy = DB_A[1] + dbDir[1] * t;
  const hw = 1.55;
  return {
    id: `drop${i}`,
    cx, cy,
    a: [cx - dbDir[0] * hw, cy - dbDir[1] * hw] as [number, number],
    b: [cx + dbDir[0] * hw, cy + dbDir[1] * hw] as [number, number],
    angle: Math.atan2(dbDir[1], dbDir[0]),
  };
});
{
  const off = 1.7;
  const bx = -DROP_NORMAL[0] * off, by = -DROP_NORMAL[1] * off;
  wall([[DB_A[0] + bx - dbDir[0] * 0.5, DB_A[1] + by - dbDir[1] * 0.5], [DB_B[0] + bx + dbDir[0] * 0.5, DB_B[1] + by + dbDir[1] * 0.5]], 0.4, 'back', 0, 2.6);
  wall([[DB_A[0], DB_A[1]], [DB_A[0] + bx, DB_A[1] + by]], 0.45, 'rubber', 0, 2.2);
  wall([[DB_B[0], DB_B[1]], [DB_B[0] + bx, DB_B[1] + by]], 0.45, 'rubber', 0, 2.2);
}

// ---- standup targets (TARGET PRACTICE) + satellite ---------------------------------
export const STANDUPS = [57, 62, 67].map((y, i) => ({
  id: `standup${i}`, a: [6.0, y - 1.3] as [number, number], b: [6.0, y + 1.3] as [number, number], cx: 6.0, cy: y, face: 1,
}));
export const SATELLITE = { id: 'satellite', a: [48.6, 64.2] as [number, number], b: [48.6, 67.8] as [number, number], cx: 48.6, cy: 66, face: -1 };

// ---- spinner (left orbit) --------------------------------------------------
export const SPINNER = { id: 'spinner', ax: 0.9, ay: 60, bx: 4.9, by: 60 };

// ---- one-way plunger gate --------------------------------------------------------
export const GATE = { a: [49.5, 80] as [number, number], b: [53.5, 83] as [number, number] };

// one-way gate at the top of the left orbit: lets orbit shots go up and over,
// stops plunged balls from looping back down the left side
export const ORBIT_GATE = (() => {
  const a = (150 * Math.PI) / 180;
  return {
    a: [ARCH_C[0] + Math.cos(a) * (ORBIT_IN_R + 0.2), ARCH_C[1] + Math.sin(a) * (ORBIT_IN_R + 0.2)] as [number, number],
    b: [ARCH_C[0] + Math.cos(a) * (ARCH_R - 0.3), ARCH_C[1] + Math.sin(a) * (ARCH_R - 0.3)] as [number, number],
    n: [Math.sin(a), -Math.cos(a)] as [number, number],
  };
})();

// ---- plunger -----------------------------------------------------------------
export const PLUNGER = { x0: 50.0, x1: 53.0, restY: 6, pull: 3.6, laneX: 51.45 };

// ---- flippers --------------------------------------------------------------------
export const FLIPPERS = [
  { id: 'flipL', px: 16, py: 14, rest: -0.5, up: 0.5, dir: 1 },
  { id: 'flipR', px: 34, py: 14, rest: Math.PI + 0.5, up: Math.PI - 0.5, dir: -1 },
];

// ---- ramps -----------------------------------------------------------------
export const RAMPS: RampDef[] = [
  {
    id: 'rampL', layer: 1, name: 'HYPERSPACE', color: '#29e3ff', width: 4.3,
    pts: [
      { x: 14.6, y: 48.5, h: 0 },
      { x: 13.4, y: 56, h: 2.0 },
      { x: 12.6, y: 64, h: 4.0 },
      { x: 12.3, y: 74, h: 6.0 },
      { x: 12.6, y: 84, h: 7.5 },
      { x: 14.5, y: 92, h: 8.5 },
      { x: 19, y: 98, h: 9.0 },
      { x: 25, y: 100.5, h: 9.0 },
      { x: 31, y: 100, h: 9.0 },
      { x: 37, y: 97, h: 8.5 },
      { x: 41.5, y: 91, h: 8.0 },
      { x: 44, y: 83, h: 7.2 },
      { x: 45.2, y: 72, h: 6.2 },
      { x: 45.2, y: 60, h: 5.0 },
      { x: 44.6, y: 48, h: 3.8 },
      { x: 43.7, y: 40, h: 2.8 },
      { x: 43.45, y: 34.5, h: 2.0 },
    ],
  },
  {
    id: 'rampR', layer: 2, name: 'WORMHOLE', color: '#ff3df2', width: 4.3,
    pts: [
      { x: 35.4, y: 49, h: 0 },
      { x: 36.6, y: 57, h: 2.2 },
      { x: 37.4, y: 66, h: 4.5 },
      { x: 37.0, y: 76, h: 7.0 },
      { x: 35.5, y: 86, h: 9.5 },
      { x: 31.5, y: 93, h: 11.0 },
      { x: 25, y: 95.6, h: 11.5 },
      { x: 18, y: 94, h: 11.0 },
      { x: 12.5, y: 89, h: 10.0 },
      { x: 9.0, y: 80, h: 9.0 },
      { x: 8.0, y: 68, h: 7.5 },
      { x: 8.0, y: 56, h: 6.0 },
      { x: 7.3, y: 46, h: 4.2 },
      { x: 6.7, y: 40, h: 2.8 },
      { x: 6.55, y: 34.5, h: 2.0 },
    ],
    tube: [4, 8],
  },
];

/** Catmull-Rom smoothing so ramps curve continuously (used by physics AND rendering) */
function smoothRamp(pts: { x: number; y: number; h: number }[], sub = 5) {
  const out: { x: number; y: number; h: number }[] = [];
  const P = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), h: f(p0.h, p1.h, p2.h, p3.h) });
    }
  }
  out.push({ ...pts[pts.length - 1] });
  return out;
}
for (const r of RAMPS) {
  const n0 = r.pts.length;
  r.pts = smoothRamp(r.pts);
  if (r.tube) r.tube = [r.tube[0] * 5, Math.min(r.pts.length - 1, r.tube[1] * 5)];
  void n0;
}

// ---- inserts (playfield lights) ---------------------------------------------
export const RANK_NAMES = [
  'CADET', 'ENSIGN', 'LIEUTENANT', 'CAPTAIN', 'LT COMMANDER',
  'COMMANDER', 'COMMODORE', 'ADMIRAL', 'FLEET ADMIRAL',
];

export const inserts: InsertDef[] = [];
function ins(id: string, x: number, y: number, shape: InsertDef['shape'], size: number, rot: number, color: string) {
  inserts.push({ id, x, y, shape, size, rot, color });
}
// rank ladder up the centre
export const RANK_Y = (i: number) => 24.2 + i * 3.0;
for (let i = 0; i < 9; i++) ins(`rank${i}`, 25, RANK_Y(i), 'circle', 1.05, 0, i < 3 ? '#4cc9ff' : i < 6 ? '#b06bff' : '#ffcf3a');
// mission ring around the black hole
for (let i = 0; i < 9; i++) {
  const a = Math.PI / 2 + (i / 9) * Math.PI * 2;
  ins(`mission${i}`, BLACK_HOLE.x + Math.cos(a) * BLACK_HOLE.ringR, BLACK_HOLE.y + Math.sin(a) * BLACK_HOLE.ringR, 'tri', 0.95, a - Math.PI / 2, '#ff7a2f');
}
ins('shootAgain', 25, 19.6, 'star', 1.5, 0, '#ff3b5c');
ins('arrowRampL', 15.7, 43.5, 'arrow', 1.9, 0.16, RAMPS[0].color);
ins('arrowRampR', 34.6, 44, 'arrow', 1.9, -0.15, RAMPS[1].color);
ins('arrowOrbit', 2.85, 41, 'arrow', 1.6, 0, '#8cff5a');
ins('arrowHole', 25, 56.2, 'arrow', 1.4, 0, '#ff7a2f');
ins('lock0', 21.75, 57.0, 'circle', 0.85, 0, '#5affc8');
ins('lock1', 28.25, 57.0, 'circle', 0.85, 0, '#5affc8');
// mission select lights under the two mission targets
MISSION_TARGETS.forEach((m, i) => ins(`missionTL${i}`, m.cx, 56.4, 'rect', 0.85, 0, '#ffcf3a'));
// outer ring of chasing lights around the black hole (skipping spots covered by bumpers and targets)
for (let i = 0; i < 28; i++) {
  const a = (i / 28) * Math.PI * 2;
  const x = BLACK_HOLE.x + Math.cos(a) * 9.4, y = BLACK_HOLE.y + Math.sin(a) * 9.4;
  const blocked = [...BUMPERS.map((b) => [b.x, b.y, b.r + 1.2]), ...MISSION_TARGETS.map((m) => [m.cx, m.cy, 2.2]), [25, 56.2, 1.8]]
    .some(([bx, by, br]) => Math.hypot(x - bx, y - by) < br);
  if (!blocked) ins(`ring${i}`, x, y, 'circle', 0.42, 0, i % 2 ? '#4cc9ff' : '#ff3df2');
}
// asteroid belt lights around the right bumper pair, and its arrow
for (let i = 0; i < 7; i++) {
  const t = i / 6;
  ins(`belt${i}`, 38.6 + t * 2.4, 56.5 + t * 18.5, 'circle', 0.45, 0, '#ff9a2e');
}
ins('arrowBelt', 39.7, 52.6, 'arrow', 1.3, -0.3, '#ff9a2e');
// chevrons behind the main shot arrows (they chase toward the shot when it is lit)
for (const [id, x, y, rot, col] of [
  ['arrowRampL', 15.7, 43.5, 0.16, RAMPS[0].color], ['arrowRampR', 34.6, 44, -0.15, RAMPS[1].color],
  ['arrowOrbit', 2.85, 41, 0, '#8cff5a'], ['arrowHole', 25, 56.2, 0, '#ff7a2f'],
] as const) {
  for (let k = 1; k <= 2; k++) {
    if (id === 'arrowHole') continue; // the hole arrow has the rank ladder right behind it
    ins(`${id}_${k}`, x + Math.sin(rot) * 2.6 * k, y - Math.cos(rot) * 2.6 * k, 'tri', 0.7 - k * 0.08, rot, col);
  }
}
// bonus multiplier ladder, left of the rank ladder
for (let i = 0; i < 5; i++) ins(`bonusX${i}`, 20.4, 27.0 + i * 2.6, 'circle', 0.7, 0, '#ff9a2e');
ins('extraBall', 19.0, 52.0, 'circle', 1.1, 0, '#ffcf3a');
ins('jackpot', 31.0, 52.0, 'star', 1.3, 0, '#ff3df2');
ins('kickback', 2.6, 22.5, 'arrow', 1.3, 0, '#ffcf3a');
for (let i = 0; i < 3; i++) ins(`lane${i}`, LANE_X[i], 93.2, 'circle', 0.95, 0, '#4cc9ff');
for (let i = 0; i < 4; i++) ins(`mult${i}`, 19.8 + i * 3.5, 89.2, 'circle', 0.8, 0, '#ffcf3a');
DROPS.forEach((d, i) => ins(`dropL${i}`, d.cx + DROP_NORMAL[0] * 2.6, d.cy + DROP_NORMAL[1] * 2.6, 'rect', 0.9, 0, '#ff7a2f'));
STANDUPS.forEach((s, i) => ins(`standupL${i}`, s.cx + 2.6, s.cy, 'rect', 0.9, 0, '#5affc8'));
ins('satelliteL', SATELLITE.cx - 2.8, SATELLITE.cy, 'circle', 1.0, 0, '#8cff5a');
ins('inlaneL', 6.55, 27, 'circle', 0.8, 0, '#4cc9ff');
ins('inlaneR', 43.45, 27, 'circle', 0.8, 0, '#4cc9ff');
ins('outlaneL', 2.6, 27, 'circle', 0.8, 0, '#ff3b5c');
ins('outlaneR', 47.45, 27, 'circle', 0.8, 0, '#ff3b5c');

// ---------------------------------------------------------------------------
// Physics construction
// ---------------------------------------------------------------------------

export interface TableHandles {
  world: World;
  flipL: Flipper;
  flipR: Flipper;
  drops: SegmentCollider[];
  standups: SegmentCollider[];
  satellite: SegmentCollider;
  missionTargets: SegmentCollider[];
  bumpers: CircleCollider[];
  slingKickers: SegmentCollider[];
  gate: SegmentCollider;
  orbitGate: SegmentCollider;
  sensors: Record<string, LineSensor | CircleSensor>;
}

let segId = 0;
let pocketsRecorded = false;
function seg(
  w: World, ax: number, ay: number, bx: number, by: number, r: number, mat: Material, layer: number,
  extra: Partial<SegmentCollider> = {},
): SegmentCollider {
  return w.addCollider({
    kind: 'seg', id: extra.id ?? `s${segId++}`, ax, ay, bx, by, r, layer, mat, enabled: true, cooldown: 0, ...extra,
  } as SegmentCollider);
}

/** offset a polyline sideways by d (positive = left of travel direction) */
export function offsetPath(pts: { x: number; y: number }[], d: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
    let tx = p1.x - p0.x, ty = p1.y - p0.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    out.push([pts[i].x - ty * d, pts[i].y + tx * d]);
  }
  return out;
}

export function buildTable(gravity = 205): TableHandles {
  const world = new World({
    minX: TABLE.minX, minY: TABLE.minY, maxX: TABLE.maxX, maxY: TABLE.maxY,
    gravity, verticalG: 1150,
  });
  const matFor = (s: WallStyle) => (s === 'rubber' ? MAT.rubber : s === 'ramp' ? MAT.ramp : MAT.rail);
  for (const wd of walls) {
    if (wd.style === 'pocket') continue; // added together with their ramp below
    for (let i = 0; i < wd.pts.length - 1; i++) {
      const [ax, ay] = wd.pts[i], [bx, by] = wd.pts[i + 1];
      seg(world, ax, ay, bx, by, wd.r, matFor(wd.style), wd.layer, { tag: wd.style });
    }
  }

  // slingshots
  const slingKickers: SegmentCollider[] = [];
  for (const s of SLINGS) {
    const { a, b, c } = s;
    seg(world, a[0], a[1], b[0], b[1], 0.5, MAT.rubber, 0, { tag: 'slingBody' });
    seg(world, b[0], b[1], c[0], c[1], 0.5, MAT.rubber, 0, { tag: 'slingBody' });
    // kicker rubber, slightly inset from the posts so the posts act as corners
    const dx = c[0] - a[0], dy = c[1] - a[1];
    slingKickers.push(
      seg(world, a[0] + dx * 0.12, a[1] + dy * 0.12, a[0] + dx * 0.88, a[1] + dy * 0.88, 0.5, MAT.sling, 0, {
        id: s.id, tag: 'sling', kick: 120, kickThreshold: 22,
      }),
    );
    for (const p of [a, b, c])
      world.addCollider({ kind: 'circle', id: `post${segId++}`, x: p[0], y: p[1], r: 0.65, layer: 0, mat: MAT.rubber, enabled: true, cooldown: 0, tag: 'post' });
  }

  const bumpers = BUMPERS.map((b) =>
    world.addCollider({
      kind: 'circle', id: b.id, x: b.x, y: b.y, r: b.r, layer: 0, mat: MAT.bumper, enabled: true,
      cooldown: 0, kick: 150, kickThreshold: 1, tag: 'bumper',
    } as CircleCollider),
  );

  const drops = DROPS.map((d) => seg(world, d.a[0], d.a[1], d.b[0], d.b[1], 0.45, MAT.target, 0, { id: d.id, tag: 'drop' }));
  const standups = STANDUPS.map((s) => seg(world, s.a[0], s.a[1], s.b[0], s.b[1], 0.4, MAT.target, 0, { id: s.id, tag: 'standup' }));
  const satellite = seg(world, SATELLITE.a[0], SATELLITE.a[1], SATELLITE.b[0], SATELLITE.b[1], 0.4, MAT.target, 0, { id: 'satellite', tag: 'satellite' });
  const missionTargets = MISSION_TARGETS.map((m) => seg(world, m.a[0], m.a[1], m.b[0], m.b[1], 0.4, MAT.target, 0, { id: m.id, tag: 'missionTarget' }));

  // gate: one-way, opens for balls coming up the plunger lane
  const gdx = GATE.b[0] - GATE.a[0], gdy = GATE.b[1] - GATE.a[1];
  const gl = Math.hypot(gdx, gdy);
  const gate = seg(world, GATE.a[0], GATE.a[1], GATE.b[0], GATE.b[1], 0.3, MAT.rail, 0, {
    id: 'gate', tag: 'gate', oneWay: { nx: -gdy / gl, ny: gdx / gl },
  });

  const orbitGate = seg(world, ORBIT_GATE.a[0], ORBIT_GATE.a[1], ORBIT_GATE.b[0], ORBIT_GATE.b[1], 0.3, MAT.rail, 0, {
    id: 'orbitGate', tag: 'gate', oneWay: { nx: ORBIT_GATE.n[0], ny: ORBIT_GATE.n[1] },
  });

  const flips = FLIPPERS.map((f) =>
    world.addFlipper({
      id: f.id, px: f.px, py: f.py, length: FLIPPER_LEN, r0: 1.15, r1: 0.55,
      restAngle: f.rest, upAngle: f.up, angle: f.rest, prevAngle: f.rest, angVel: 0, dir: f.dir,
      pressed: false, enabled: true, speedUp: 40, speedDown: 20, mat: MAT.flipper,
    }),
  );

  // ramps: layer walls, pockets, entry/exit sensors
  const sensors: TableHandles['sensors'] = {};
  for (const r of RAMPS) {
    world.addRamp({ layer: r.layer, pts: r.pts.map((p) => ({ ...p, s: 0 })) });
    const half = r.width / 2 + 0.3;
    // extend the ramp walls slightly before the entry line
    const p0 = r.pts[0], p1 = r.pts[1];
    const fl = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const fx = (p1.x - p0.x) / fl, fy = (p1.y - p0.y) / fl;
    const ext = [{ x: p0.x - fx * 1.6, y: p0.y - fy * 1.6 }, ...r.pts];
    for (const side of [-1, 1]) {
      const path = offsetPath(ext, side * half);
      for (let i = 0; i < path.length - 1; i++)
        seg(world, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1], 0.3, MAT.ramp, r.layer, { tag: 'rampWall' });
    }
    // playfield pocket: side walls from the mouth to the back plate
    const lx = -fy, ly = fx; // left normal
    const front = 2.4, back = 3.0;
    for (const side of [-1, 1]) {
      const sx = p0.x + lx * half * side, sy = p0.y + ly * half * side;
      // flared funnel at the mouth, then straight sides to the back plate
      const pts: [number, number][] = [
        [sx - fx * front + lx * side * 1.3, sy - fy * front + ly * side * 1.3],
        [sx - fx * 0.4, sy - fy * 0.4],
        [sx + fx * back, sy + fy * back],
      ];
      for (let i = 0; i < 2; i++) seg(world, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0.35, MAT.rail, 0, { tag: 'pocket' });
      if (!pocketsRecorded) walls.push({ pts, r: 0.35, style: 'pocket', layer: 0, height: 2.4 });
    }
    const bx0 = p0.x + fx * back + lx * half, by0 = p0.y + fy * back + ly * half;
    const bx1 = p0.x + fx * back - lx * half, by1 = p0.y + fy * back - ly * half;
    seg(world, bx0, by0, bx1, by1, 0.35, MAT.rail, 0, { tag: 'pocket' });
    if (!pocketsRecorded) walls.push({ pts: [[bx0, by0], [bx1, by1]], r: 0.35, style: 'pocket', layer: 0, height: 2.4 });
    // entry line: forward direction is to the left of a->b
    const d = { x: fy, y: -fx };
    const w = half + 0.2;
    sensors[`${r.id}Enter`] = world.addSensor({
      kind: 'line', id: `${r.id}Enter`, ax: p0.x - d.x * w, ay: p0.y - d.y * w, bx: p0.x + d.x * w, by: p0.y + d.y * w,
      layers: [0, r.layer], enabled: true,
    });
    // exit line at the end of the ramp
    const e1 = r.pts[r.pts.length - 1], e0 = r.pts[r.pts.length - 2];
    const el = Math.hypot(e1.x - e0.x, e1.y - e0.y);
    const ex = (e1.x - e0.x) / el, ey = (e1.y - e0.y) / el;
    const ed = { x: ey, y: -ex };
    const ecx = e1.x - ex * 2.4, ecy = e1.y - ey * 2.4;
    sensors[`${r.id}Exit`] = world.addSensor({
      kind: 'line', id: `${r.id}Exit`, ax: ecx - ed.x * w, ay: ecy - ed.y * w, bx: ecx + ed.x * w, by: ecy + ed.y * w,
      layers: [r.layer], enabled: true,
    });
    // end cap so a ball can never leave the ramp sideways past the end
    const cx = e1.x + ex * 0.6, cy = e1.y + ey * 0.6;
    seg(world, cx - ed.x * half, cy - ed.y * half, cx + ed.x * half, cy + ed.y * half, 0.3, MAT.ramp, r.layer, { tag: 'rampWall' });
  }

  pocketsRecorded = true;
  const circ = (id: string, x: number, y: number, r: number, layer = 0) =>
    (sensors[id] = world.addSensor({ kind: 'circle', id, x, y, r, layer, enabled: true }));
  const line = (id: string, ax: number, ay: number, bx: number, by: number, layers = [0]) =>
    (sensors[id] = world.addSensor({ kind: 'line', id, ax, ay, bx, by, layers, enabled: true }));

  // drain: a ball crossing it heading down is lost
  line('drain', 41, 0.6, 9, 0.6);
  LANE_X.forEach((x, i) => circ(`lane${i}`, x, 94.5, 1.5));
  circ('inlaneL', 6.55, 28, 1.3);
  circ('inlaneR', 43.45, 28, 1.3);
  circ('outlaneL', 2.75, 25, 1.3);
  circ('outlaneR', 47.45, 25, 1.3);
  circ('kickback', 2.75, 17.5, 1.4);
  circ('blackHole', BLACK_HOLE.x, BLACK_HOLE.y, BLACK_HOLE.r);
  circ('shooter', PLUNGER.laneX, 9, 2.2);
  // spinner line across the left orbit (forward = up)
  line('spinner', SPINNER.ax, SPINNER.ay, SPINNER.bx, SPINNER.by);
  // left orbit: forward = up
  line('orbitL', 0.9, 75, 5.0, 75);
  // right channel sensor at 25 degrees: forward (+1) = counter-clockwise (plunge going up)
  {
    const a = (25 * Math.PI) / 180;
    const ix = ARCH_C[0] + Math.cos(a) * (ORBIT_IN_R - 0.3), iy = ARCH_C[1] + Math.sin(a) * (ORBIT_IN_R - 0.3);
    const ox = ARCH_C[0] + Math.cos(a) * (ARCH_R + 0.3), oy = ARCH_C[1] + Math.sin(a) * (ARCH_R + 0.3);
    line('orbitR', ix, iy, ox, oy);
  }
  // top of plunger lane, just past the gate (forward = up)
  line('plungeExit', 49.8, 84.5, 53.2, 84.5);

  world.plunger = { x0: PLUNGER.x0, x1: PLUNGER.x1, y: PLUNGER.restY, restY: PLUNGER.restY, vy: 0 };
  return {
    world,
    flipL: flips[0],
    flipR: flips[1],
    drops,
    standups,
    satellite,
    missionTargets,
    bumpers,
    slingKickers,
    gate,
    orbitGate,
    sensors,
  };
}

export const BALL_R = BALL_RADIUS;
