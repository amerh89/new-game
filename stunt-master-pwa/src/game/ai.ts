import { hitTest } from './combat';
import { angleDelta, clamp, copy3, dist2d, moveBody, v3 } from './physics';
import type { EnemyDef, EnemyKind } from './types';
import { TICK } from './types';
import type { Enemy, World } from './world';

export const ENEMY_DEFS: Readonly<Record<EnemyKind, EnemyDef>> = {
  thug: {
    kind: 'thug', name: 'STREET THUG', hp: 42, speed: 3.1, damage: 8, windup: 36, recover: 30, reach: 1.35, cooldown: 64,
    seeksWeapons: false, scale: 1, isBoss: false, poise: 0,
  },
  thug2: {
    kind: 'thug2', name: 'ALLEY BRUISER', hp: 56, speed: 2.8, damage: 11, windup: 38, recover: 32, reach: 1.45, cooldown: 68,
    seeksWeapons: false, scale: 1.08, isBoss: false, poise: 0,
  },
  redcap: {
    kind: 'redcap', name: 'RED-CAP BRAWLER', hp: 60, speed: 3.6, damage: 10, windup: 32, recover: 26, reach: 1.4, cooldown: 52,
    seeksWeapons: true, scale: 1.02, isBoss: false, poise: 0,
  },
  chef: {
    kind: 'chef', name: 'CHEF WOK-HAMMER', hp: 230, speed: 2.7, damage: 16, windup: 44, recover: 40, reach: 1.9, cooldown: 60,
    seeksWeapons: false, scale: 1.32, isBoss: true, poise: 34,
  },
};

export interface EnemyAttack {
  id: string;
  clip: string;
  windup: number;
  active: number;
  damage: number;
  reach: number;
  width: number;
  lunge: number;
  knockdown: boolean;
  radial?: boolean;
}

function pickAttack(e: Enemy, w: World): EnemyAttack {
  const d = e.def;
  const r = w.rand();
  if (d.isBoss) {
    const enraged = e.hp < d.hp * 0.45 ? 0.8 : 1;
    if (r < 0.35)
      return { id: 'slam', clip: 'overhead', windup: Math.round(50 * enraged), active: 6, damage: 20, reach: 2.4, width: 3, lunge: 2, knockdown: true };
    if (r < 0.65)
      return { id: 'rush', clip: 'rush', windup: Math.round(46 * enraged), active: 22, damage: 16, reach: 1.1, width: 1.4, lunge: 9.5, knockdown: true };
    return { id: 'wokSwing', clip: 'swingWide', windup: Math.round(d.windup * enraged), active: 6, damage: d.damage, reach: 2.1, width: 2.4, lunge: 3.5, knockdown: false };
  }
  if (e.weapon) {
    const far = e.weapon.kind === 'broom';
    return { id: 'weapon', clip: far ? 'swingWide' : 'overhead', windup: d.windup + 6, active: 5, damage: d.damage + 5, reach: far ? 2.3 : 1.6, width: 1.6, lunge: 4, knockdown: true };
  }
  if (r < 0.62)
    return { id: 'punch', clip: 'haymaker', windup: d.windup, active: 4, damage: d.damage, reach: d.reach, width: 0.9, lunge: 5, knockdown: false };
  return { id: 'kick', clip: 'frontKick', windup: d.windup + 5, active: 5, damage: d.damage + 2, reach: d.reach + 0.25, width: 0.9, lunge: 5.5, knockdown: d.kind !== 'thug' };
}

/** Enemies currently winding up, striking, or closing in to strike. */
const attackersBusy = (w: World, self: Enemy): number =>
  w.enemies.filter((o) => o !== self && (o.state === 'windup' || o.state === 'attack' || o.engaged)).length;

/** One AI tick. */
export function updateEnemy(e: Enemy, w: World): void {
  const p = w.player;
  const b = e.body;
  const def = e.def;
  e.t++;
  if (e.flash > 0) e.flash--;
  if (e.cooldown > 0) e.cooldown--;
  if (e.dizzyGuard > 0) e.dizzyGuard--;
  if (e.state === 'held') return;

  const toP = Math.atan2(p.body.pos.x - b.pos.x, p.body.pos.z - b.pos.z);
  const dist = dist2d(p.body.pos, b.pos);
  const playerUp = p.state !== 'dead' && p.state !== 'victory';

  switch (e.state) {
    case 'patrol': {
      if (e.alert && playerUp) {
        e.enter('approach');
        e.cooldown = 25 + w.rand() * 50;
        break;
      }
      const phase = Math.floor(e.age / 150) % 2;
      const tx = e.home.x + (phase ? 1.1 : -1.1);
      const dx = tx - b.pos.x;
      const go = Math.abs(dx) > 0.15 && e.age % 150 > 50;
      b.vel.x = go ? Math.sign(dx) * 1.1 : 0;
      b.vel.z = 0;
      if (go) turn(e, Math.atan2(dx, 0), 0.12);
      break;
    }

    case 'approach': {
      if (!playerUp) {
        halt(e, 0.8);
        break;
      }
      if (def.seeksWeapons && !e.weapon && !e.engaged) {
        const item = w.findItemFor(e);
        if (item) {
          e.seek = item;
          e.enter('seekWeapon');
          break;
        }
      }
      if (!e.engaged && e.cooldown <= 0 && attackersBusy(w, e) < w.attackerLimit()) {
        e.engaged = true;
        e.engageT = 0;
        e.attack = pickAttack(e, w);
      }
      let ring = 2.9 + (e.id % 3) * 0.35;
      if (e.engaged) {
        e.engageT++;
        ring = Math.max(0.85, e.attack!.reach * (e.attack!.lunge > 8 ? 2.6 : 0.95));
        const yOk = Math.abs(p.body.pos.y - b.pos.y) < 1.4;
        if (dist < ring + 0.35 && yOk && p.state !== 'down' && p.state !== 'getup') {
          e.enter('windup');
          w.sfx('telegraph', 0.35);
          w.voice(e, 'threat');
          break;
        }
        if (e.engageT > 150) {
          e.engaged = false;
          e.cooldown = 40;
        }
      }
      const s = slotTarget(e, w, ring);
      walk(e, s.x, s.z, e.engaged ? def.speed * 1.25 : def.speed);
      turn(e, toP, 0.16);
      break;
    }

    case 'seekWeapon': {
      const it = e.seek;
      if (!it || it.state !== 'ground' || e.t > 200) {
        e.seek = null;
        e.enter('approach');
        break;
      }
      const d = dist2d(it.body.pos, b.pos);
      if (d < 0.75) {
        w.giveItem(it, e);
        e.seek = null;
        e.enter('pickup');
        break;
      }
      walk(e, it.body.pos.x, it.body.pos.z, def.speed * 1.15);
      turn(e, Math.atan2(it.body.pos.x - b.pos.x, it.body.pos.z - b.pos.z), 0.2);
      break;
    }

    case 'pickup':
      halt(e, 0.6);
      if (e.t >= 18) e.enter('approach');
      break;

    case 'windup': {
      halt(e, 0.75);
      const a = e.attack!;
      if (e.t < a.windup * 0.7) turn(e, toP, 0.2);
      if (e.t === Math.max(1, a.windup - 16)) w.fx('telegraph', v3(b.pos.x, b.pos.y + 1.5 * def.scale, b.pos.z));
      if (e.t >= a.windup) {
        e.enter('attack');
        e.struck = false;
        w.sfx('whooshHeavy', 0.8);
        w.voice(e, 'swing');
      }
      break;
    }

    case 'attack': {
      const a = e.attack!;
      b.vel.x = Math.sin(e.yaw) * a.lunge;
      b.vel.z = Math.cos(e.yaw) * a.lunge;
      if (!a.radial && a.lunge < 9 && dist < 0.95) halt(e, 0.2);
      if (!e.struck) {
        const pb = p.body;
        const probe = { reach: a.reach, width: a.width, y0: 0.1, y1: 2 * def.scale };
        const box = { x: pb.pos.x, y: pb.pos.y, z: pb.pos.z, r: pb.r, h: pb.h };
        if (hitTest({ x: b.pos.x, y: b.pos.y, z: b.pos.z, yaw: e.yaw }, probe, box)) {
          const res = w.enemyStrike(e, a.damage, a.knockdown);
          if (res !== 'miss') e.struck = true;
          if (res === 'counter') return;
        }
        if (a.id === 'slam' && e.t === 3) {
          w.shake(0.35);
          w.sfx('hitHeavy', 0.8);
          w.fx('dust', v3(b.pos.x + Math.sin(e.yaw) * 1.5, b.pos.y, b.pos.z + Math.cos(e.yaw) * 1.5));
        }
      }
      if (e.t >= a.active) {
        e.engaged = false;
        e.enter('recover');
      }
      break;
    }

    case 'recover':
      halt(e, 0.75);
      if (e.t >= def.recover) {
        e.cooldown = def.cooldown * (0.7 + w.rand() * 0.8);
        e.enter('approach');
      }
      break;

    case 'hitstun':
      halt(e, 0.88);
      if (e.t >= e.stun) e.enter('approach');
      break;

    case 'dizzy':
      halt(e, 0.8);
      if (e.t >= e.stun) {
        e.enter('approach');
        e.cooldown = 30;
      }
      break;

    case 'launched':
      if (b.onGround && e.t > 3) {
        w.fx('dust', b.pos);
        w.sfx('land', 0.8);
        e.juggle = 0;
        e.enter(e.hp <= 0 ? 'ko' : 'down');
      }
      break;

    case 'thrown':
      w.thrownCollisions(e);
      if (e.state === 'thrown' && b.onGround && e.t > 3) {
        w.fx('dust', b.pos);
        w.sfx('land');
        w.shake(0.12);
        e.enter(e.hp <= 0 ? 'ko' : 'down');
      }
      break;

    case 'down':
      halt(e, 0.86);
      if (e.t >= (def.isBoss ? 40 : 52)) e.enter('getup');
      break;

    case 'getup':
      halt(e, 0.6);
      if (e.t >= 20) {
        e.cooldown = 20 + w.rand() * 30;
        e.enter('approach');
      }
      break;

    case 'ko':
      halt(e, 0.86);
      break;
  }

  // Keep personal space so fighters stay readable.
  if (e.state === 'approach' || e.state === 'seekWeapon' || e.state === 'windup') {
    for (const o of w.enemies) {
      if (o === e || o.state === 'ko' || o.state === 'held') continue;
      const dx = b.pos.x - o.body.pos.x;
      const dz = b.pos.z - o.body.pos.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const min = b.r + o.body.r + 0.35;
      if (d < min) {
        b.vel.x += (dx / d) * (min - d) * 8;
        b.vel.z += (dz / d) * (min - d) * 8;
      }
    }
  }

  const before = v3();
  copy3(before, b.pos);
  moveBody(b, w.colliders, TICK);
  w.confineEnemy(e);
  // Slide around furniture instead of running on the spot.
  if (e.state === 'approach' || e.state === 'seekWeapon') {
    const moved = dist2d(before, b.pos);
    if (moved < 0.012 && Math.hypot(b.vel.x, b.vel.z) > 0.01) e.stuck++;
    else if (e.stuck > 0 && moved > 0.03) e.stuck--;
    if (e.stuck > 14) {
      e.detour = 34;
      e.detourSign = w.rand() < 0.5 ? -1 : 1;
      e.stuck = 0;
    }
  }
}

function halt(e: Enemy, k: number): void {
  if (!e.body.onGround) return;
  e.body.vel.x *= k;
  e.body.vel.z *= k;
}

function turn(e: Enemy, yaw: number, rate: number): void {
  e.yaw += angleDelta(e.yaw, yaw) * rate;
}

/** A spot on a ring around the player, pushed away from the others' angles. */
function slotTarget(e: Enemy, w: World, ring: number): { x: number; z: number } {
  const c = w.player.body.pos;
  let a = Math.atan2(e.body.pos.x - c.x, e.body.pos.z - c.z);
  let push = 0;
  for (const o of w.enemies) {
    if (o === e || o.state === 'ko') continue;
    const oa = Math.atan2(o.body.pos.x - c.x, o.body.pos.z - c.z);
    const d = angleDelta(oa, a);
    if (Math.abs(d) < 1.15) push += (d >= 0 ? 1 : -1) * (1.15 - Math.abs(d));
  }
  a += clamp(push, -0.9, 0.9) * (e.engaged ? 0.25 : 1);
  return { x: c.x + Math.sin(a) * ring, z: c.z + Math.cos(a) * ring };
}

function walk(e: Enemy, tx: number, tz: number, speed: number): void {
  const b = e.body;
  let dx = tx - b.pos.x;
  let dz = tz - b.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.12) {
    halt(e, 0.6);
    return;
  }
  dx /= d;
  dz /= d;
  if (e.detour > 0) {
    e.detour--;
    const s = e.detourSign;
    [dx, dz] = [dx * 0.25 - dz * s, dz * 0.25 + dx * s];
  }
  const v = speed * clamp(d / 0.6, 0.35, 1);
  b.vel.x += (dx * v - b.vel.x) * 0.2;
  b.vel.z += (dz * v - b.vel.z) * 0.2;
}
