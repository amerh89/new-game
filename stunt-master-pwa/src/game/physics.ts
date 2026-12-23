import type { Body, Collider, RampDir, Tuple3, Vec3 } from './types';

export const GRAVITY = 26;
export const STEP_UP = 0.35;
export const COYOTE_TIME = 0.1;
const AIR_STEP = 0.12;
const SNAP_DOWN = 0.3;
/** Being this close to a wall still counts as touching it. */
const WALL_SKIN = 0.04;

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const copy3 = (to: Vec3, from: Vec3): void => {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
};
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const dist2d = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);
export const inBox = (p: Vec3, min: Tuple3, max: Tuple3): boolean =>
  p.x >= min[0] && p.x <= max[0] && p.y >= min[1] && p.y <= max[1] && p.z >= min[2] && p.z <= max[2];

/** Shortest signed difference between two angles. */
export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function makeCollider(min: Tuple3, max: Tuple3, opts: Partial<Collider> = {}): Collider {
  return {
    min: v3(...min),
    max: v3(...max),
    enabled: true,
    oneWay: false,
    wallJump: false,
    ramp: null,
    noLedge: false,
    bounce: 0,
    delta: v3(),
    ...opts,
  };
}

export function makeBody(pos: Tuple3, r: number, h: number): Body {
  return {
    pos: v3(...pos),
    prev: v3(...pos),
    vel: v3(),
    r,
    h,
    onGround: false,
    ground: null,
    wall: null,
    coyote: 0,
    gravityScale: 1,
  };
}

/** Height of a collider's walkable surface at a point (ramps slope, boxes do not). */
export function surfaceY(c: Collider, x: number, z: number): number {
  if (!c.ramp) return c.max.y;
  const t = rampT(c.ramp, c, x, z);
  return c.min.y + (c.max.y - c.min.y) * clamp(t, 0, 1);
}

function rampT(dir: RampDir, c: Collider, x: number, z: number): number {
  const w = c.max.x - c.min.x;
  const d = c.max.z - c.min.z;
  switch (dir) {
    case 'px':
      return (x - c.min.x) / w;
    case 'nx':
      return (c.max.x - x) / w;
    case 'pz':
      return (z - c.min.z) / d;
    case 'nz':
      return (c.max.z - z) / d;
  }
}

/** Does a circle on the XZ plane overlap the collider's footprint? */
export function footprint(c: Collider, x: number, z: number, r: number): boolean {
  const px = clamp(x, c.min.x, c.max.x);
  const pz = clamp(z, c.min.z, c.max.z);
  const dx = x - px;
  const dz = z - pz;
  return dx * dx + dz * dz < r * r || (dx === 0 && dz === 0);
}

/**
 * Push a circle out of a rectangle. Returns the contact normal, or null when apart.
 */
export function resolveCircleRect(
  pos: Vec3,
  r: number,
  c: Collider,
): { nx: number; nz: number; depth: number } | null {
  const px = clamp(pos.x, c.min.x, c.max.x);
  const pz = clamp(pos.z, c.min.z, c.max.z);
  const dx = pos.x - px;
  const dz = pos.z - pz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, nz: dz / d, depth: r - d };
  }
  // Centre is inside the rectangle: leave through the nearest side.
  const left = pos.x - c.min.x;
  const right = c.max.x - pos.x;
  const back = pos.z - c.min.z;
  const front = c.max.z - pos.z;
  const m = Math.min(left, right, back, front);
  if (m === left) return { nx: -1, nz: 0, depth: left + r };
  if (m === right) return { nx: 1, nz: 0, depth: right + r };
  if (m === back) return { nx: 0, nz: -1, depth: back + r };
  return { nx: 0, nz: 1, depth: front + r };
}

/** Is there room for a capsule of this size at this spot? */
export function isClear(colliders: readonly Collider[], x: number, y: number, z: number, r: number, h: number): boolean {
  for (const c of colliders) {
    if (!c.enabled || c.oneWay) continue;
    const top = surfaceY(c, x, z);
    if (y + 0.05 >= top || y + h <= c.min.y) continue;
    if (footprint(c, x, z, r)) return false;
  }
  return true;
}

/** Highest surface at or below y, used for shadows and safe spawns. */
export function groundBelow(colliders: readonly Collider[], x: number, y: number, z: number, r = 0.15): number | null {
  let best: number | null = null;
  for (const c of colliders) {
    if (!c.enabled) continue;
    const top = surfaceY(c, x, z);
    if (top > y + 0.2 || !footprint(c, x, z, r)) continue;
    if (best === null || top > best) best = top;
  }
  return best;
}

/**
 * Integrate one capsule against the world for one fixed step.
 * Horizontal motion is resolved first (walls), then vertical (floors, ceilings).
 */
export function moveBody(body: Body, colliders: readonly Collider[], dt: number): { landed: boolean; impact: number } {
  const { pos, vel } = body;
  copy3(body.prev, pos);
  const wasGrounded = body.onGround;

  // Ride whatever we are standing on.
  if (wasGrounded && body.ground && body.ground.enabled) {
    pos.x += body.ground.delta.x;
    pos.y += body.ground.delta.y;
    pos.z += body.ground.delta.z;
  }

  pos.x += vel.x * dt;
  pos.z += vel.z * dt;

  const step = wasGrounded ? STEP_UP : AIR_STEP;
  body.wall = null;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      if (!c.enabled || c.oneWay) continue;
      if (pos.y + body.h <= c.min.y + 0.001 || pos.y + step >= surfaceY(c, pos.x, pos.z)) continue;
      const hit = resolveCircleRect(pos, body.r + WALL_SKIN, c);
      if (!hit) continue;
      const depth = hit.depth - WALL_SKIN;
      if (depth > 0) {
        pos.x += hit.nx * depth;
        pos.z += hit.nz * depth;
      }
      const into = vel.x * hit.nx + vel.z * hit.nz;
      if (into < 0) {
        vel.x -= into * hit.nx;
        vel.z -= into * hit.nz;
      }
      if (!body.wall || c.wallJump) body.wall = { nx: hit.nx, nz: hit.nz, collider: c };
    }
  }

  const feetBefore = pos.y;
  if (!wasGrounded) vel.y -= GRAVITY * body.gravityScale * dt;
  else if (vel.y <= 0) vel.y = 0;
  vel.y = Math.max(vel.y, -24);
  pos.y += vel.y * dt;

  let landed = false;
  let impact = 0;
  if (vel.y <= 0) {
    let best: Collider | null = null;
    let bestY = -Infinity;
    for (const c of colliders) {
      if (!c.enabled) continue;
      if (!footprint(c, pos.x, pos.z, body.r * 0.6)) continue;
      const top = surfaceY(c, pos.x, pos.z);
      const reachUp = c.oneWay ? 0.06 + Math.max(0, c.delta.y) : step;
      if (feetBefore < top - reachUp) continue;
      if (pos.y > top + (wasGrounded ? SNAP_DOWN : 0)) continue;
      if (top > bestY) {
        bestY = top;
        best = c;
      }
    }
    if (best) {
      pos.y = bestY;
      if (!wasGrounded) {
        landed = true;
        impact = -vel.y;
      }
      vel.y = 0;
      body.onGround = true;
      body.ground = best;
      body.coyote = COYOTE_TIME;
      if (best.bounce > 0 && landed) {
        vel.y = best.bounce;
        body.onGround = false;
        body.ground = null;
        body.coyote = 0;
      }
    } else {
      body.onGround = false;
      body.ground = null;
    }
  } else {
    body.onGround = false;
    body.ground = null;
    const headBefore = feetBefore + body.h;
    for (const c of colliders) {
      if (!c.enabled || c.oneWay) continue;
      if (headBefore > c.min.y + 0.08 || pos.y + body.h < c.min.y) continue;
      if (!footprint(c, pos.x, pos.z, body.r * 0.8)) continue;
      pos.y = c.min.y - body.h;
      vel.y = 0;
    }
  }
  if (!body.onGround) body.coyote = Math.max(0, body.coyote - dt);
  return { landed, impact };
}

/** Velocity for kicking off a wall: away from it and up. */
export function wallJumpVelocity(nx: number, nz: number, away = 6.4, up = 9.2): Vec3 {
  return v3(nx * away, up, nz * away);
}

/** A ledge that hands could reach from this position while facing (dx, dz). */
export function findLedge(
  body: Body,
  colliders: readonly Collider[],
  dx: number,
  dz: number,
): { collider: Collider; x: number; y: number; z: number } | null {
  const reach = body.r + 0.3;
  const hx = body.pos.x + dx * reach;
  const hz = body.pos.z + dz * reach;
  for (const c of colliders) {
    if (!c.enabled || c.noLedge || c.ramp) continue;
    const top = c.max.y;
    const above = top - body.pos.y;
    if (above < 0.75 || above > 2.05) continue;
    if (hx < c.min.x || hx > c.max.x || hz < c.min.z || hz > c.max.z) continue;
    const sx = body.pos.x + dx * (reach + 0.35);
    const sz = body.pos.z + dz * (reach + 0.35);
    if (sx < c.min.x || sx > c.max.x || sz < c.min.z || sz > c.max.z) continue;
    if (!isClear(colliders, sx, top, sz, body.r * 0.8, 1.6)) continue;
    return { collider: c, x: sx, y: top, z: sz };
  }
  return null;
}

/**
 * How far to shift a drawn figure so its hands, feet and head stop at walls.
 * The capsule never enters a wall, but poses reach well outside it.
 * Points are moved back toward the side the body's centre is on.
 */
export function limbPush(points: readonly Vec3[], centre: Vec3, walls: readonly Collider[], r: number, limit = 0.6): { x: number; z: number } {
  let x = 0;
  let z = 0;
  for (const c of walls) {
    if (!c.enabled || c.oneWay || c.ramp) continue;
    if (centre.x < c.min.x - 1.6 || centre.x > c.max.x + 1.6 || centre.z < c.min.z - 1.6 || centre.z > c.max.z + 1.6) continue;
    const sx = centre.x <= c.min.x ? -1 : centre.x >= c.max.x ? 1 : 0;
    const sz = centre.z <= c.min.z ? -1 : centre.z >= c.max.z ? 1 : 0;
    if (!sx && !sz) continue; // standing on it, or under it
    for (const p of points) {
      // Hands and feet may rest on top of a ledge.
      if (p.y > c.max.y - 0.1 || p.y < c.min.y) continue;
      const px = p.x + x;
      const pz = p.z + z;
      if (px + r <= c.min.x || px - r >= c.max.x || pz + r <= c.min.z || pz - r >= c.max.z) continue;
      const dx = sx < 0 ? c.min.x - r - px : sx > 0 ? c.max.x + r - px : Infinity;
      const dz = sz < 0 ? c.min.z - r - pz : sz > 0 ? c.max.z + r - pz : Infinity;
      if (Math.abs(dx) <= Math.abs(dz)) x += dx;
      else z += dz;
    }
  }
  return { x: clamp(x, -limit, limit), z: clamp(z, -limit, limit) };
}
