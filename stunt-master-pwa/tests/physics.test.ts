import { describe, expect, it } from 'vitest';
import { findLedge, limbPush, makeBody, makeCollider, moveBody, resolveCircleRect, surfaceY, v3, wallJumpVelocity } from '../src/game/physics';
import type { Collider, SolidDef } from '../src/game/types';
import { TICK } from '../src/game/types';
import { arena, cmd } from './arena';

const floor = makeCollider([-20, -1, -20], [20, 0, 20]);
const wall = makeCollider([2, 0, -5], [3, 6, 5]);

describe('AABB resolution', () => {
  it('pushes a circle out along the contact normal', () => {
    const p = v3(1.8, 0, 0);
    const hit = resolveCircleRect(p, 0.4, wall)!;
    expect(hit.nx).toBe(-1);
    expect(hit.nz).toBe(0);
    expect(hit.depth).toBeCloseTo(0.2);
    expect(resolveCircleRect(v3(1, 0, 0), 0.4, wall)).toBeNull();
  });
  it('rounds corners instead of snagging', () => {
    const hit = resolveCircleRect(v3(1.9, 0, 5.1), 0.4, wall)!;
    expect(hit.nx).toBeLessThan(0);
    expect(hit.nz).toBeGreaterThan(0);
  });
  it('escapes through the nearest side when the centre is inside', () => {
    expect(resolveCircleRect(v3(2.1, 0, 0), 0.4, wall)).toMatchObject({ nx: -1, nz: 0 });
  });
  it('a body running at a wall stops at it, slides along it and reports it', () => {
    const b = makeBody([0, 0, 0], 0.36, 1.7);
    for (let i = 0; i < 90; i++) {
      b.vel.x = 6;
      b.vel.z = 1;
      moveBody(b, [floor, wall], TICK);
    }
    expect(b.pos.x).toBeCloseTo(2 - 0.36, 2);
    expect(b.pos.z).toBeCloseTo(1.5, 1);
    expect(b.wall).toMatchObject({ nx: -1 });
  });
  it('falls, lands and stays put', () => {
    const b = makeBody([0, 3, 0], 0.36, 1.7);
    let landed = 0;
    for (let i = 0; i < 90; i++) if (moveBody(b, [floor], TICK).landed) landed++;
    expect(landed).toBe(1);
    expect(b.pos.y).toBe(0);
    expect(b.onGround).toBe(true);
  });
  it('one-way platforms let you up through them and hold you on top', () => {
    const awning = makeCollider([-1, 2, -1], [1, 2.1, 1], { oneWay: true });
    const b = makeBody([0, 0, 0], 0.36, 1.7);
    b.vel.y = 11.5;
    let peak = 0;
    for (let i = 0; i < 120; i++) {
      moveBody(b, [floor, awning], TICK);
      peak = Math.max(peak, b.pos.y);
    }
    expect(peak).toBeGreaterThan(2.1);
    expect(b.pos.y).toBeCloseTo(2.1);
  });
  it('ramps slope from end to end', () => {
    const r: Collider = makeCollider([0, 0, 0], [4, 2, 2], { ramp: 'px' });
    expect(surfaceY(r, 0, 1)).toBe(0);
    expect(surfaceY(r, 2, 1)).toBe(1);
    expect(surfaceY(r, 4, 1)).toBe(2);
  });
  it('finds a ledge within reach and ignores one that is too high', () => {
    const b = makeBody([0, 0, 0], 0.36, 1.7);
    expect(findLedge(b, [makeCollider([0.5, 0, -2], [3, 1.6, 2])], 1, 0)?.y).toBe(1.6);
    expect(findLedge(b, [makeCollider([0.5, 0, -2], [3, 4, 2])], 1, 0)).toBeNull();
  });
});

describe('wall jump', () => {
  it('kicks away from the wall and up', () => {
    const v = wallJumpVelocity(-1, 0);
    expect(v.x).toBeLessThan(0);
    expect(v.y).toBeGreaterThan(0);
    expect(v.z).toBe(0);
  });
  const shaft = (wallJump: boolean): SolidDef[] => [
    { min: [-20, -1, -20], max: [20, 0, 20] },
    { min: [1.6, 0, -4], max: [2.6, 9, 4], wallJump, noLedge: true },
    { min: [-2.6, 0, -4], max: [-1.6, 9, 4], wallJump, noLedge: true },
  ];
  /** Push at a wall, jump, and press jump again at each contact. */
  const climb = (wallJump: boolean): number => {
    const w = arena([], { solids: shaft(wallJump) });
    let dir = 1;
    let top = 0;
    for (let i = 0; i < 240; i++) {
      const b = w.player.body;
      const touching = b.wall !== null && Math.sign(-b.wall.nx) === dir;
      const jump = touching && (b.onGround || b.vel.y < 3);
      w.step(cmd({ mx: dir, press: jump ? ['jump'] : [] }));
      if (jump && !w.player.body.onGround && w.player.body.vel.x * dir < 0) dir = -dir;
      top = Math.max(top, w.player.body.pos.y);
    }
    return top;
  };
  it('climbs a shaft between two marked walls', () => {
    expect(climb(true)).toBeGreaterThan(5);
  });
  it('plain walls only give a normal jump', () => {
    expect(climb(false)).toBeLessThan(2.6);
  });
});

describe('keeping limbs out of walls', () => {
  const wallJump = makeCollider([2, 0, -5], [3, 6, 5]);
  it('slides the figure back until the furthest hand touches the wall', () => {
    const p = limbPush([v3(2.4, 1, 0), v3(1.5, 1, 0)], v3(1.66, 0, 0), [wallJump], 0.05);
    expect(p.x).toBeCloseTo(-0.45);
    expect(p.z).toBe(0);
  });
  it('does nothing when no limb is inside', () => {
    expect(limbPush([v3(1.8, 1, 0)], v3(1.4, 0, 0), [wallJump], 0.05)).toEqual({ x: 0, z: 0 });
  });
  it('leaves hands on top of a ledge and bodies standing on it alone', () => {
    expect(limbPush([v3(2.4, 5.98, 0)], v3(1.66, 4.4, 0), [wallJump], 0.05)).toEqual({ x: 0, z: 0 });
    expect(limbPush([v3(2.4, 5.5, 0)], v3(2.5, 6, 0), [wallJump], 0.05)).toEqual({ x: 0, z: 0 });
  });
  it('never moves the figure further than an arm', () => {
    expect(limbPush([v3(2.95, 1, 0)], v3(1.66, 0, 0), [wallJump], 0.05).x).toBe(-0.6);
  });
});
