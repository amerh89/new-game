/**
 * Pinball physics engine.
 *
 * The playfield is simulated as a 2D inclined plane (x across, y up the table)
 * with "layers" for raised ramps. Each layer has its own colliders, so a ball on
 * a ramp ignores the playfield parts underneath it, exactly like a real ramp.
 *
 * Stability / anti-tunnelling guarantees:
 *  - fixed outer timestep (default 1/240 s), independent of render rate
 *  - adaptive substeps: relative motion per substep never exceeds 35% of the
 *    ball radius (ball speed + fastest moving flipper tip are both counted)
 *  - every wall is a capsule (segment + thickness), so contact normals are
 *    always well defined, including at corners and end caps
 *  - a swept segment test catches anything the substep bound could miss
 *  - hard speed cap well below what the substep bound can handle
 */

export const BALL_RADIUS = 1.3;
export const MAX_BALL_SPEED = 620;
const INV_INERTIA = 1 / 0.4; // solid sphere: I = 2/5 m r^2  (m = 1, scaled by r^2 at use)

export type Vec = { x: number; y: number };

export interface Material {
  restitution: number;
  friction: number;
}

export interface SegmentCollider {
  kind: 'seg';
  id: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
  layer: number;
  mat: Material;
  enabled: boolean;
  /** extra outward speed added on hit (slingshots, kickers) */
  kick?: number;
  /** minimum normal impact speed for the kicker to fire */
  kickThreshold?: number;
  /** one-way: ball may pass when its centre is on the negative side of (pnx,pny) */
  oneWay?: { nx: number; ny: number };
  tag?: string;
  cooldown: number;
}

export interface CircleCollider {
  kind: 'circle';
  id: string;
  x: number;
  y: number;
  r: number;
  layer: number;
  mat: Material;
  enabled: boolean;
  kick?: number;
  kickThreshold?: number;
  tag?: string;
  cooldown: number;
}

export type Collider = SegmentCollider | CircleCollider;

export interface Flipper {
  id: string;
  px: number;
  py: number;
  length: number;
  r0: number;
  r1: number;
  restAngle: number;
  upAngle: number;
  angle: number;
  prevAngle: number;
  angVel: number;
  /** +1 if pressing rotates counter-clockwise (left flipper), -1 otherwise */
  dir: number;
  pressed: boolean;
  enabled: boolean;
  speedUp: number;
  speedDown: number;
  mat: Material;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  px: number; // previous fixed-step position (for render interpolation)
  py: number;
  spin: number; // angular velocity about table normal (rad/s)
  layer: number;
  active: boolean;
  /** captured by a saucer / plunger hold: physics ignores it */
  captured: boolean;
  /** visual height override offset (sinking into holes) */
  sink: number;
  /** accumulated rolling rotation for rendering */
  rollX: number;
  rollY: number;
  sensorsInside: Set<string>;
  lastContactSpeed: number;
  onSurface: boolean;
  stillTime: number;
  /** position at the last sensor check */
  sx: number;
  sy: number;
}

export interface CircleSensor {
  kind: 'circle';
  id: string;
  x: number;
  y: number;
  r: number;
  layer: number;
  enabled: boolean;
}

export interface LineSensor {
  kind: 'line';
  id: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** layers this line watches (ramp entries watch two) */
  layers: number[];
  enabled: boolean;
}

export type Sensor = CircleSensor | LineSensor;

export interface RampPath {
  layer: number;
  /** centre-line samples with elevation h */
  pts: { x: number; y: number; h: number; s: number }[];
}

export interface HitEvent {
  ball: Ball;
  collider: Collider;
  speed: number;
  nx: number;
  ny: number;
  kicked: boolean;
}

export interface FlipperHitEvent {
  ball: Ball;
  flipper: Flipper;
  speed: number;
}

export interface SensorEvent {
  ball: Ball;
  sensor: Sensor;
  /** for line sensors: +1 crossing toward the left normal of a->b, -1 otherwise */
  dir: number;
  speed: number;
}

export interface WorldListener {
  onHit?(e: HitEvent): void;
  onFlipperHit?(e: FlipperHitEvent): void;
  onSensor?(e: SensorEvent): void;
  onBallBall?(a: Ball, b: Ball, speed: number): void;
}

const CELL = 4;

class Grid {
  private cells = new Map<number, Collider[]>();
  constructor(private minX: number, private minY: number, private cols: number, private rows: number) {}
  private key(cx: number, cy: number) {
    return cy * this.cols + cx;
  }
  insert(c: Collider) {
    let x0: number, y0: number, x1: number, y1: number;
    const pad = c.r + BALL_RADIUS + 0.5;
    if (c.kind === 'seg') {
      x0 = Math.min(c.ax, c.bx) - pad;
      x1 = Math.max(c.ax, c.bx) + pad;
      y0 = Math.min(c.ay, c.by) - pad;
      y1 = Math.max(c.ay, c.by) + pad;
    } else {
      x0 = c.x - pad;
      x1 = c.x + pad;
      y0 = c.y - pad;
      y1 = c.y + pad;
    }
    const cx0 = Math.max(0, Math.floor((x0 - this.minX) / CELL));
    const cx1 = Math.min(this.cols - 1, Math.floor((x1 - this.minX) / CELL));
    const cy0 = Math.max(0, Math.floor((y0 - this.minY) / CELL));
    const cy1 = Math.min(this.rows - 1, Math.floor((y1 - this.minY) / CELL));
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = this.key(cx, cy);
        let arr = this.cells.get(k);
        if (!arr) this.cells.set(k, (arr = []));
        if (c.kind === 'seg' && !this.segTouchesCell(c, cx, cy, pad)) continue;
        arr.push(c);
      }
  }
  private segTouchesCell(c: SegmentCollider, cx: number, cy: number, pad: number) {
    // distance from cell centre to segment <= half-diagonal + pad
    const mx = this.minX + (cx + 0.5) * CELL;
    const my = this.minY + (cy + 0.5) * CELL;
    const d = distPointSeg(mx, my, c.ax, c.ay, c.bx, c.by);
    return d <= CELL * 0.7072 + pad;
  }
  query(x: number, y: number): Collider[] | undefined {
    const cx = Math.floor((x - this.minX) / CELL);
    const cy = Math.floor((y - this.minY) / CELL);
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return undefined;
    return this.cells.get(this.key(cx, cy));
  }
}

export function distPointSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax,
    dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t - px,
    qy = ay + dy * t - py;
  return Math.sqrt(qx * qx + qy * qy);
}

/** proper segment intersection test (used as a tunnelling safety net) */
function segsIntersect(
  p1x: number, p1y: number, p2x: number, p2y: number,
  q1x: number, q1y: number, q2x: number, q2y: number,
) {
  const d1 = (q2x - q1x) * (p1y - q1y) - (q2y - q1y) * (p1x - q1x);
  const d2 = (q2x - q1x) * (p2y - q1y) - (q2y - q1y) * (p2x - q1x);
  const d3 = (p2x - p1x) * (q1y - p1y) - (p2y - p1y) * (q1x - p1x);
  const d4 = (p2x - p1x) * (q2y - p1y) - (p2y - p1y) * (q2x - p1x);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

export interface WorldOptions {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  gravity: number;
  /** gravity component along ramp slopes (true vertical g, scaled) */
  verticalG: number;
}

let nextBallId = 1;

export class World {
  colliders: Collider[] = [];
  flippers: Flipper[] = [];
  sensors: Sensor[] = [];
  ramps = new Map<number, RampPath>();
  balls: Ball[] = [];
  /** shooter-lane plunger: a moving floor that launches the ball */
  plunger: { x0: number; x1: number; y: number; restY: number; vy: number } | null = null;
  gravity: number;
  verticalG: number;
  listener: WorldListener = {};
  /** extra impulse applied to balls this step (nudge) */
  private grids = new Map<number, Grid>();
  private opts: WorldOptions;
  time = 0;
  /** diagnostics */
  stats = { substeps: 0, tunnelCatches: 0 };

  constructor(opts: WorldOptions) {
    this.opts = opts;
    this.gravity = opts.gravity;
    this.verticalG = opts.verticalG;
  }

  addCollider<T extends Collider>(c: T): T {
    this.colliders.push(c);
    let g = this.grids.get(c.layer);
    if (!g) {
      const o = this.opts;
      g = new Grid(o.minX, o.minY, Math.ceil((o.maxX - o.minX) / CELL) + 1, Math.ceil((o.maxY - o.minY) / CELL) + 1);
      this.grids.set(c.layer, g);
    }
    g.insert(c);
    return c;
  }

  addFlipper(f: Flipper) {
    this.flippers.push(f);
    return f;
  }

  addSensor<T extends Sensor>(s: T): T {
    this.sensors.push(s);
    return s;
  }

  addRamp(r: RampPath) {
    let s = 0;
    for (let i = 0; i < r.pts.length; i++) {
      if (i > 0) s += Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].y - r.pts[i - 1].y);
      r.pts[i].s = s;
    }
    this.ramps.set(r.layer, r);
  }

  createBall(x: number, y: number, layer = 0): Ball {
    const b: Ball = {
      id: nextBallId++,
      x, y, vx: 0, vy: 0, px: x, py: y,
      spin: 0, layer, active: true, captured: false, sink: 0,
      rollX: 0, rollY: 0, sensorsInside: new Set(),
      lastContactSpeed: 0, onSurface: true, stillTime: 0, sx: x, sy: y,
    };
    this.balls.push(b);
    return b;
  }

  /** move a ball without generating sweep/sensor artefacts (feeds, ejects) */
  placeBall(b: Ball, x: number, y: number) {
    b.x = b.px = b.sx = x;
    b.y = b.py = b.sy = y;
  }

  removeBall(b: Ball) {
    b.active = false;
    const i = this.balls.indexOf(b);
    if (i >= 0) this.balls.splice(i, 1);
  }

  /** elevation of a ball above the playfield (0 on the playfield) */
  rampInfo(b: Ball): { h: number; tx: number; ty: number; slope: number } {
    const r = this.ramps.get(b.layer);
    if (!r) return { h: 0, tx: 0, ty: 1, slope: 0 };
    let best = Infinity,
      bi = 0,
      bt = 0;
    const p = r.pts;
    for (let i = 0; i < p.length - 1; i++) {
      const ax = p[i].x, ay = p[i].y, bx = p[i + 1].x, by = p[i + 1].y;
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy;
      let t = ((b.x - ax) * dx + (b.y - ay) * dy) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - b.x, qy = ay + dy * t - b.y;
      const d = qx * qx + qy * qy;
      if (d < best) {
        best = d;
        bi = i;
        bt = t;
      }
    }
    const a = p[bi], c = p[bi + 1];
    const len = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    return {
      h: a.h + (c.h - a.h) * bt,
      tx: (c.x - a.x) / len,
      ty: (c.y - a.y) / len,
      slope: (c.h - a.h) / len,
    };
  }

  flipperTip(f: Flipper, angle = f.angle): Vec {
    return { x: f.px + Math.cos(angle) * f.length, y: f.py + Math.sin(angle) * f.length };
  }

  /** advance one fixed step */
  step(dt: number) {
    this.time += dt;
    for (const b of this.balls) {
      b.px = b.x;
      b.py = b.y;
    }
    // flipper target speeds
    let maxTip = 0;
    for (const f of this.flippers) {
      f.prevAngle = f.angle;
      const target = f.pressed && f.enabled ? f.upAngle : f.restAngle;
      const diff = target - f.angle;
      const speed = f.pressed && f.enabled ? f.speedUp : f.speedDown;
      if (Math.abs(diff) < 1e-6) f.angVel = 0;
      else f.angVel = Math.sign(diff) * speed;
      if (f.angVel !== 0) maxTip = Math.max(maxTip, Math.abs(f.angVel) * (f.length + f.r1));
    }
    let maxSpeed = 0;
    for (const b of this.balls) {
      if (!b.active || b.captured) continue;
      maxSpeed = Math.max(maxSpeed, Math.hypot(b.vx, b.vy));
    }
    if (this.plunger) maxTip = Math.max(maxTip, Math.abs(this.plunger.vy));
    const rel = (maxSpeed + maxTip + 40) * dt;
    const n = Math.min(24, Math.max(1, Math.ceil(rel / (BALL_RADIUS * 0.35))));
    const h = dt / n;
    this.stats.substeps = n;
    for (let i = 0; i < n; i++) this.substep(h);

    for (const c of this.colliders) if (c.cooldown > 0) c.cooldown -= dt;
  }

  private substep(h: number) {
    // move flippers
    for (const f of this.flippers) {
      if (f.angVel === 0) continue;
      const target = f.pressed && f.enabled ? f.upAngle : f.restAngle;
      let a = f.angle + f.angVel * h;
      if ((f.angVel > 0 && a > target) || (f.angVel < 0 && a < target)) {
        a = target;
      }
      f.angle = a;
    }
    const pl = this.plunger;
    if (pl && pl.vy !== 0) {
      pl.y += pl.vy * h;
      if (pl.vy > 0 && pl.y >= pl.restY + 0.9) {
        // spring overshoot past the rest position, then settle back
        pl.y = pl.restY + 0.9;
        pl.vy = -25;
      } else if (pl.vy < 0 && pl.y <= pl.restY) {
        pl.y = pl.restY;
        pl.vy = 0;
      }
    }
    const balls = this.balls;
    for (const b of balls) {
      if (!b.active || b.captured) continue;
      const sx = b.x,
        sy = b.y;
      // forces
      let ax = 0,
        ay = -this.gravity;
      if (b.layer > 0) {
        const ri = this.rampInfo(b);
        const k = ri.slope;
        const g = (this.verticalG * k) / Math.sqrt(1 + k * k);
        ax -= g * ri.tx;
        ay -= g * ri.ty;
      }
      b.vx += ax * h;
      b.vy += ay * h;
      // rolling resistance + air drag
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 0) {
        const decel = 4 + sp * 0.012;
        const ns = Math.max(0, sp - decel * h);
        const f = ns / sp;
        b.vx *= f;
        b.vy *= f;
      }
      if (sp > MAX_BALL_SPEED) {
        const f = MAX_BALL_SPEED / sp;
        b.vx *= f;
        b.vy *= f;
      }
      b.spin *= Math.exp(-1.2 * h);
      b.x += b.vx * h;
      b.y += b.vy * h;

      this.collideStatic(b, sx, sy);
      if (pl && b.layer === 0 && b.x > pl.x0 - 0.3 && b.x < pl.x1 + 0.3 && b.y - BALL_RADIUS < pl.y && b.y > pl.y - 4) {
        b.y = pl.y + BALL_RADIUS;
        const pv = Math.max(0, pl.vy);
        const impact = pv - b.vy;
        if (b.vy < pv) b.vy = pv;
        if (impact > 30) b.lastContactSpeed = Math.max(b.lastContactSpeed, impact);
      }
      for (const f of this.flippers) this.collideFlipper(b, f, h);
      this.sweepCheck(b, sx, sy);
    }
    // ball-ball
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (!a.active || a.captured) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const c = balls[j];
        if (!c.active || c.captured || c.layer !== a.layer) continue;
        this.collideBalls(a, c);
      }
    }
    for (const b of balls) {
      if (!b.active || b.captured) continue;
      this.checkSensors(b);
    }
  }

  private collideStatic(b: Ball, sx: number, sy: number) {
    const g = this.grids.get(b.layer);
    if (!g) return;
    // two iterations to resolve corners cleanly
    for (let iter = 0; iter < 2; iter++) {
      const list = g.query(b.x, b.y);
      if (!list) continue;
      for (const c of list) {
        if (!c.enabled) continue;
        if (c.kind === 'seg') this.collideSeg(b, c, sx, sy);
        else this.collideCircle(b, c);
      }
    }
  }

  private resolve(
    b: Ball, nx: number, ny: number, pen: number,
    mat: Material, cvx: number, cvy: number,
  ): number {
    b.x += nx * pen;
    b.y += ny * pen;
    const rvx = b.vx - cvx,
      rvy = b.vy - cvy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    const impact = -vn;
    // restitution falls off for gentle contacts so balls can settle and roll
    const e = impact < 12 ? 0 : impact < 40 ? mat.restitution * ((impact - 12) / 28) : mat.restitution;
    const jn = -(1 + e) * vn;
    b.vx += nx * jn;
    b.vy += ny * jn;
    // friction & spin coupling at contact
    const tx = -ny,
      ty = nx;
    const vt = (b.vx - cvx) * tx + (b.vy - cvy) * ty - b.spin * BALL_RADIUS;
    let jt = -vt / (1 + INV_INERTIA);
    const maxJt = mat.friction * jn;
    if (jt > maxJt) jt = maxJt;
    else if (jt < -maxJt) jt = -maxJt;
    b.vx += tx * jt;
    b.vy += ty * jt;
    // d(vt_rel) = jt * (1 + INV_INERTIA)  =>  spin changes by -jt * INV_INERTIA / r
    b.spin -= (jt * INV_INERTIA) / BALL_RADIUS;
    return impact;
  }

  private collideSeg(b: Ball, c: SegmentCollider, sx: number, sy: number) {
    const dx = c.bx - c.ax,
      dy = c.by - c.ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((b.x - c.ax) * dx + (b.y - c.ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = c.ax + dx * t,
      qy = c.ay + dy * t;
    let nx = b.x - qx,
      ny = b.y - qy;
    const d2 = nx * nx + ny * ny;
    const rr = c.r + BALL_RADIUS;
    if (d2 >= rr * rr) return;
    if (c.oneWay) {
      // side of the gate line the ball centre was on at the start of the substep
      const side = (sx - c.ax) * c.oneWay.nx + (sy - c.ay) * c.oneWay.ny;
      if (side < 0) return; // approaching from the open side: gate swings
    }
    let d = Math.sqrt(d2);
    if (d < 1e-6) {
      // degenerate: use segment normal facing the previous position
      nx = -dy;
      ny = dx;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      if ((sx - qx) * nx + (sy - qy) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      d = 0;
    } else {
      nx /= d;
      ny /= d;
    }
    const impact = this.resolve(b, nx, ny, rr - d, c.mat, 0, 0);
    this.afterHit(b, c, nx, ny, impact);
  }

  private collideCircle(b: Ball, c: CircleCollider) {
    let nx = b.x - c.x,
      ny = b.y - c.y;
    const d2 = nx * nx + ny * ny;
    const rr = c.r + BALL_RADIUS;
    if (d2 >= rr * rr) return;
    let d = Math.sqrt(d2);
    if (d < 1e-6) {
      nx = 0;
      ny = -1;
      d = 0;
    } else {
      nx /= d;
      ny /= d;
    }
    const impact = this.resolve(b, nx, ny, rr - d, c.mat, 0, 0);
    this.afterHit(b, c, nx, ny, impact);
  }

  private afterHit(b: Ball, c: Collider, nx: number, ny: number, impact: number) {
    if (impact <= 0) return;
    b.lastContactSpeed = Math.max(b.lastContactSpeed, impact);
    let kicked = false;
    if (c.kick && c.cooldown <= 0 && impact >= (c.kickThreshold ?? 0)) {
      const vn = b.vx * nx + b.vy * ny;
      const add = Math.max(c.kick - vn, c.kick * 0.35);
      b.vx += nx * add;
      b.vy += ny * add;
      c.cooldown = 0.12;
      kicked = true;
    }
    this.listener.onHit?.({ ball: b, collider: c, speed: impact, nx, ny, kicked });
  }

  private collideFlipper(b: Ball, f: Flipper, h: number) {
    if (b.layer !== 0) return;
    const ca = Math.cos(f.angle),
      sa = Math.sin(f.angle);
    const ex = ca * f.length,
      ey = sa * f.length;
    const rx = b.x - f.px,
      ry = b.y - f.py;
    let t = (rx * ex + ry * ey) / (f.length * f.length);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = f.px + ex * t,
      qy = f.py + ey * t;
    let nx = b.x - qx,
      ny = b.y - qy;
    const fr = f.r0 + (f.r1 - f.r0) * t;
    const rr = fr + BALL_RADIUS;
    const d2 = nx * nx + ny * ny;
    if (d2 >= rr * rr) return;
    let d = Math.sqrt(d2);
    if (d < 1e-6) {
      nx = -sa * f.dir;
      ny = ca * f.dir;
      d = 0;
    } else {
      nx /= d;
      ny /= d;
    }
    // surface velocity of the flipper at the contact point
    const cx = qx + nx * fr - f.px,
      cy = qy + ny * fr - f.py;
    const w = f.angVel;
    const cvx = -w * cy,
      cvy = w * cx;
    const impact = this.resolve(b, nx, ny, rr - d, f.mat, cvx, cvy);
    void h;
    if (impact > 0) this.listener.onFlipperHit?.({ ball: b, flipper: f, speed: impact });
  }

  private collideBalls(a: Ball, c: Ball) {
    const dx = c.x - a.x,
      dy = c.y - a.y;
    const d2 = dx * dx + dy * dy;
    const rr = BALL_RADIUS * 2;
    if (d2 >= rr * rr || d2 < 1e-9) return;
    const d = Math.sqrt(d2);
    const nx = dx / d,
      ny = dy / d;
    const pen = (rr - d) / 2;
    a.x -= nx * pen;
    a.y -= ny * pen;
    c.x += nx * pen;
    c.y += ny * pen;
    const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
    if (vn >= 0) return;
    const j = (-(1 + 0.92) * vn) / 2;
    a.vx -= nx * j;
    a.vy -= ny * j;
    c.vx += nx * j;
    c.vy += ny * j;
    this.listener.onBallBall?.(a, c, -vn);
  }

  /**
   * Safety net: if the ball centre's path in this substep crossed the core
   * line of any solid wall, put it back on the side it came from.
   */
  private sweepCheck(b: Ball, sx: number, sy: number) {
    const g = this.grids.get(b.layer);
    if (!g) return;
    const mx = (sx + b.x) / 2,
      my = (sy + b.y) / 2;
    const list = g.query(mx, my);
    if (!list) return;
    for (const c of list) {
      if (!c.enabled || c.kind !== 'seg' || c.oneWay) continue;
      if (segsIntersect(sx, sy, b.x, b.y, c.ax, c.ay, c.bx, c.by)) {
        this.stats.tunnelCatches++;
        // reflect velocity about the wall and restore to start position
        let nx = -(c.by - c.ay),
          ny = c.bx - c.ax;
        const l = Math.hypot(nx, ny) || 1;
        nx /= l;
        ny /= l;
        if ((sx - c.ax) * nx + (sy - c.ay) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        b.x = sx;
        b.y = sy;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 1.5 * vn * nx;
          b.vy -= 1.5 * vn * ny;
        }
      }
    }
    // flippers: never allow the ball centre to cross a flipper's core line
    if (b.layer === 0) {
      for (const f of this.flippers) {
        const t1 = this.flipperTip(f);
        if (segsIntersect(sx, sy, b.x, b.y, f.px, f.py, t1.x, t1.y)) {
          this.stats.tunnelCatches++;
          b.x = sx;
          b.y = sy;
          const ca = Math.cos(f.angle), sa = Math.sin(f.angle);
          let nx = -sa, ny = ca;
          if ((sx - f.px) * nx + (sy - f.py) * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            b.vx -= 1.4 * vn * nx;
            b.vy -= 1.4 * vn * ny;
          }
        }
      }
    }
  }

  private checkSensors(b: Ball) {
    for (const s of this.sensors) {
      if (!s.enabled) continue;
      if (s.kind === 'circle') {
        if (s.layer !== b.layer) {
          b.sensorsInside.delete(s.id);
          continue;
        }
        const inside = (b.x - s.x) ** 2 + (b.y - s.y) ** 2 < s.r * s.r;
        const was = b.sensorsInside.has(s.id);
        if (inside && !was) {
          b.sensorsInside.add(s.id);
          this.listener.onSensor?.({ ball: b, sensor: s, dir: 1, speed: Math.hypot(b.vx, b.vy) });
        } else if (!inside && was) b.sensorsInside.delete(s.id);
      } else {
        if (!s.layers.includes(b.layer)) continue;
        // crossing test using the motion since the last sensor check
        const lx = b.sx,
          ly = b.sy;
        const dx = s.bx - s.ax,
          dy = s.by - s.ay;
        const s0 = dx * (ly - s.ay) - dy * (lx - s.ax);
        const s1 = dx * (b.y - s.ay) - dy * (b.x - s.ax);
        if ((s0 < 0 && s1 >= 0) || (s0 > 0 && s1 <= 0)) {
          // within segment extent?
          const l2 = dx * dx + dy * dy;
          const t = ((b.x - s.ax) * dx + (b.y - s.ay) * dy) / l2;
          if (t >= -0.05 && t <= 1.05)
            this.listener.onSensor?.({ ball: b, sensor: s, dir: s1 > 0 ? 1 : -1, speed: Math.hypot(b.vx, b.vy) });
        }
      }
    }
    b.sx = b.x;
    b.sy = b.y;
  }
}
