import {
  ChargeTracker,
  ComboMachine,
  COUNTER_FRAMES,
  COUNTER_RECOVERY,
  getMove,
  InputBuffer,
  inCounterWindow,
  isActiveFrame,
  moveLength,
  WEAPONS,
} from './combat';
import { angleDelta, clamp, copy3, dist2d, findLedge, isClear, makeBody, moveBody, v3, wallJumpVelocity } from './physics';
import type { Body, LadderDef, MoveDef, PlayerCommand, PlayerState, Tuple3, Vec3 } from './types';
import { TICK } from './types';
import type { Enemy, Item, World } from './world';

export const PLAYER_H = 1.75;
const ROLL_H = 0.85;
const RADIUS = 0.34;
export const RUN_SPEED = 6.2;
const STRAFE_SPEED = 3.4;
export const JUMP_V = 9.3;
const ROLL_FRAMES = 26;
const CLING_FRAMES = 50;
const LADDER_SPEED = 3.4;

export type ThrowKind = 'shove' | 'toss' | 'vault' | 'hip';

export class Player {
  body: Body;
  yaw = Math.PI;
  hp = 100;
  readonly maxHp = 100;
  state: PlayerState = 'move';
  /** Frames spent in the current state. */
  t = 0;
  readonly combo = new ComboMachine();
  readonly buffer = new InputBuffer();
  readonly chargeP = new ChargeTracker();
  readonly chargeK = new ChargeTracker();
  private pending: 'P' | 'K' | null = null;
  move: MoveDef | null = null;
  moveFrame = 0;
  hitSet = new Set<number>();
  target: Enemy | null = null;
  weapon: Item | null = null;
  grabbed: Enemy | null = null;
  throwKind: ThrowKind = 'hip';
  private throwDir = v3();
  invuln = 0;
  flash = 0;
  /** While positive the stick does not steer (wall-jump flight). */
  private airLock = 0;
  private usedJumpKick = false;
  private jumpHeld = false;
  private rollDir = v3();
  wallNormal = { nx: 0, nz: 0 };
  private ladder: LadderDef | null = null;
  private climbFrom = v3();
  climbTo = v3();
  private stepTimer = 0;
  /** Stick strength this tick, for the run cycle. */
  speed = 0;
  /** Extra i-frames granted after a successful dodge, for style scoring. */
  private dodged = false;
  strafing = false;

  constructor(pos: Tuple3) {
    this.body = makeBody(pos, RADIUS, PLAYER_H);
  }

  get rolling(): boolean {
    return this.state === 'roll';
  }
  get intangible(): boolean {
    return (
      this.invuln > 0 ||
      (this.state === 'roll' && this.t >= 2 && this.t <= 18) ||
      this.state === 'counterHit' ||
      this.state === 'throw' ||
      this.state === 'down' ||
      this.state === 'getup' ||
      this.state === 'dead' ||
      this.state === 'climb' ||
      this.state === 'victory' ||
      this.move?.id === 'wallFlip'
    );
  }
  get counterReady(): boolean {
    return this.state === 'counter' && inCounterWindow(this.t);
  }

  enter(s: PlayerState): void {
    this.state = s;
    this.t = 0;
    if (s !== 'attack' && s !== 'jumpKick' && s !== 'wallRun' && s !== 'counterHit') {
      this.move = null;
      this.moveFrame = 0;
    }
    this.body.h = s === 'roll' ? ROLL_H : PLAYER_H;
    this.body.gravityScale = 1;
  }

  reset(pos: Tuple3): void {
    copy3(this.body.pos, v3(...pos));
    copy3(this.body.prev, this.body.pos);
    copy3(this.body.vel, v3());
    this.body.onGround = false;
    this.body.ground = null;
    this.body.wall = null;
    this.enter('move');
    this.combo.reset();
    this.buffer.clear();
    this.releaseGrab();
    this.pending = null;
    this.ladder = null;
    this.airLock = 0;
    this.usedJumpKick = false;
  }

  releaseGrab(): void {
    if (this.grabbed && this.grabbed.state === 'held') this.grabbed.enter('approach');
    this.grabbed = null;
  }

  // ------------------------------------------------------------- main step
  update(w: World, cmd: PlayerCommand): void {
    const now = w.frame;
    this.t++;
    if (this.invuln > 0) this.invuln--;
    if (this.flash > 0) this.flash--;
    if (this.airLock > 0) this.airLock--;
    this.readInput(cmd, now);
    this.strafing = false;

    switch (this.state) {
      case 'move':
        this.tickMove(w, cmd);
        break;
      case 'air':
        this.tickAir(w, cmd);
        break;
      case 'attack':
        this.tickAttack(w, cmd);
        break;
      case 'jumpKick':
        this.tickJumpKick(w, cmd);
        break;
      case 'wallCling':
        this.tickCling(w, cmd);
        break;
      case 'wallRun':
        this.tickWallRun(w);
        break;
      case 'roll':
        this.tickRoll(w);
        break;
      case 'counter':
        this.brake(0.7);
        this.physics(w);
        if (this.t >= COUNTER_FRAMES + COUNTER_RECOVERY) this.enter('move');
        break;
      case 'counterHit':
        this.moveFrame++;
        this.brake(0.85);
        this.strikeIfActive(w);
        this.physics(w);
        if (this.move && this.moveFrame >= moveLength(this.move)) {
          this.invuln = Math.max(this.invuln, 14);
          this.enter('move');
        }
        break;
      case 'grab':
        this.tickGrab(w, cmd);
        break;
      case 'throw':
        this.tickThrow(w);
        break;
      case 'pickup':
        this.brake(0.6);
        this.physics(w);
        if (this.t >= 12) this.enter('move');
        break;
      case 'tossItem':
        this.brake(0.7);
        this.physics(w);
        if (this.t === 7 && this.weapon) w.throwItem(this.weapon, this.aimPoint(w), 'player');
        if (this.t >= 20) this.enter('move');
        break;
      case 'ladder':
        this.tickLadder(w, cmd);
        break;
      case 'ledge':
        this.tickLedge(w, cmd);
        break;
      case 'climb':
        this.tickClimb();
        break;
      case 'hurt':
        this.brake(0.88);
        this.physics(w);
        if (this.t >= 17) this.enter(this.body.onGround ? 'move' : 'air');
        break;
      case 'down':
        this.brake(this.body.onGround ? 0.85 : 1);
        this.physics(w);
        if (this.body.onGround && this.t >= 38) this.enter('getup');
        break;
      case 'getup':
        this.brake(0.6);
        this.physics(w);
        if (this.t >= 16) {
          this.invuln = 50;
          this.enter('move');
        }
        break;
      case 'dead':
        this.brake(0.85);
        this.physics(w);
        break;
      case 'victory':
        this.brake(0.7);
        this.physics(w);
        break;
      case 'charge':
        this.enter('move');
        break;
    }
    if (this.state !== 'attack' && this.state !== 'move') this.combo.reset();
  }

  /** Record presses and holds. Also called during hitstop so no input is lost. */
  readInput(cmd: PlayerCommand, now: number): void {
    for (const b of ['punch', 'kick', 'jump', 'roll', 'counter', 'action'] as const) {
      if (cmd.pressed[b]) this.buffer.push(b, now);
    }
    if (this.chargeP.update(cmd.held.punch)) this.pending = 'P';
    if (this.chargeK.update(cmd.held.kick)) this.pending = 'K';
    if (this.pending === 'P' && !cmd.held.punch) this.pending = null;
    if (this.pending === 'K' && !cmd.held.kick) this.pending = null;
    this.jumpHeld = cmd.held.jump;
    this.speed = Math.hypot(cmd.mx, cmd.mz);
  }

  // ------------------------------------------------------------- helpers
  private brake(k: number): void {
    this.body.vel.x *= k;
    this.body.vel.z *= k;
  }

  private physics(w: World): void {
    const r = moveBody(this.body, w.colliders, TICK);
    if (r.landed && r.impact > 5) {
      w.sfx('land', clamp(r.impact / 16, 0.3, 1));
      w.fx('dust', this.body.pos);
      if (this.body.vel.y > 5) {
        w.sfx('bounce');
        this.usedJumpKick = false;
      }
    }
  }

  private steer(cmd: PlayerCommand, speed: number, accel: number): void {
    const v = this.body.vel;
    const tx = cmd.mx * speed;
    const tz = cmd.mz * speed;
    const dx = tx - v.x;
    const dz = tz - v.z;
    const d = Math.hypot(dx, dz);
    const max = accel * TICK;
    if (d <= max) {
      v.x = tx;
      v.z = tz;
    } else {
      v.x += (dx / d) * max;
      v.z += (dz / d) * max;
    }
  }

  private turnTo(yaw: number, rate = 0.3): void {
    this.yaw += angleDelta(this.yaw, yaw) * rate;
  }
  faceTo(p: Vec3): void {
    this.yaw = Math.atan2(p.x - this.body.pos.x, p.z - this.body.pos.z);
  }

  /** Choose what an attack should home in on, favouring the stick direction. */
  private acquire(w: World, cmd: PlayerCommand, range: number): Vec3 | null {
    const aim = this.speed > 0.3 ? Math.atan2(cmd.mx, cmd.mz) : this.yaw;
    this.target = w.findTarget(this.body.pos, aim, range);
    if (this.target) return this.target.body.pos;
    const prop = w.findBreakable(this.body.pos, aim, 1.9);
    return prop;
  }

  private aimPoint(w: World): Vec3 {
    const t = w.findTarget(this.body.pos, this.yaw, 11);
    if (t) return t.body.pos;
    const p = this.body.pos;
    return v3(p.x + Math.sin(this.yaw) * 8, p.y, p.z + Math.cos(this.yaw) * 8);
  }

  startMove(w: World, m: MoveDef, cmd: PlayerCommand | null): void {
    this.combo.start(m);
    this.beginMove(w, m, cmd);
  }

  private beginMove(w: World, m: MoveDef, cmd: PlayerCommand | null): void {
    this.enter('attack');
    this.move = m;
    this.moveFrame = 0;
    this.hitSet.clear();
    if (cmd) {
      const t = this.acquire(w, cmd, m.hitClass === 'weapon' ? 3.6 : 3.2);
      if (t) this.faceTo(t);
      else if (this.speed > 0.3) this.yaw = Math.atan2(cmd.mx, cmd.mz);
    }
    w.sfx(m.hitClass === 'light' ? 'whoosh' : 'whooshHeavy');
    w.voice(null, m.hitClass === 'light' ? 'light' : 'heavy');
  }

  private strikeIfActive(w: World): void {
    const m = this.move;
    if (m && isActiveFrame(m, this.moveFrame)) w.playerStrike(m);
  }

  // ------------------------------------------------------------- ground
  private tickMove(w: World, cmd: PlayerCommand): void {
    const b = this.body;
    if (this.tryLadder(w, cmd)) return;
    if (this.groundActions(w, cmd)) return;

    const m = this.combo.tick(w.frame, this.buffer);
    if (m) {
      this.beginMove(w, m, cmd);
      this.physics(w);
      return;
    }

    let speed = RUN_SPEED;
    const lock = cmd.held.strafe ? w.findTarget(b.pos, this.yaw, 10, Math.PI) : null;
    if (lock) {
      this.strafing = true;
      speed = STRAFE_SPEED;
      this.turnTo(Math.atan2(lock.body.pos.x - b.pos.x, lock.body.pos.z - b.pos.z), 0.35);
    } else if (this.speed > 0.05) {
      this.turnTo(Math.atan2(cmd.mx, cmd.mz), 0.32);
    }
    this.steer(cmd, speed, this.speed > 0.05 ? 48 : 60);
    this.physics(w);

    const v = Math.hypot(b.vel.x, b.vel.z);
    if (b.onGround && v > 2) {
      this.stepTimer += v * TICK;
      if (this.stepTimer > 1.7) {
        this.stepTimer = 0;
        w.sfx('step', 0.35);
      }
    }
    if (!b.onGround && b.coyote <= 0) this.enter('air');
  }

  /** Anything that can start from standing, or cancel the end of an attack. */
  private groundActions(w: World, cmd: PlayerCommand): boolean {
    const now = w.frame;
    const b = this.body;
    if (this.buffer.take(now, 'roll')) {
      this.startRoll(w, cmd);
      return true;
    }
    if (this.buffer.take(now, 'counter')) {
      this.enter('counter');
      const threat = w.nearestThreat(b.pos);
      if (threat) this.faceTo(threat.body.pos);
      w.sfx('whoosh', 0.5);
      return true;
    }
    if (this.buffer.take(now, 'action')) {
      if (this.doAction(w)) return true;
    }
    if (this.buffer.take(now, 'jump')) {
      this.jump(w);
      return true;
    }
    // Run into a wall and kick: up the wall and over.
    const wall = b.wall;
    const pushing = wall !== null && cmd.mx * wall.nx + cmd.mz * wall.nz < -0.55;
    if (wall && pushing && !wall.collider.noLedge && (this.buffer.peek(now, 'kick') || this.pending === 'K')) {
      this.buffer.take(now, 'kick');
      this.pending = null;
      this.chargeK.cancel();
      this.wallNormal = { nx: wall.nx, nz: wall.nz };
      this.yaw = Math.atan2(-wall.nx, -wall.nz);
      this.enter('wallRun');
      this.move = getMove('wallFlip');
      this.moveFrame = 0;
      this.hitSet.clear();
      b.vel.y = 7.4;
      b.onGround = false;
      w.sfx('jump');
      return true;
    }
    if (this.pending) {
      const id = this.pending === 'P' ? 'stunPunch' : 'flipKick';
      this.pending = null;
      this.startMove(w, getMove(id), cmd);
      return true;
    }
    if (this.weapon && this.buffer.take(now, 'punch')) {
      this.startMove(w, getMove(WEAPONS[this.weapon.kind].swing), cmd);
      return true;
    }
    return false;
  }

  private doAction(w: World): boolean {
    const p = this.body.pos;
    if (this.weapon) {
      const near = w.findGrabbable(this);
      if (!near) {
        this.faceTo(this.aimPoint(w));
        this.enter('tossItem');
        w.sfx('throw');
        return true;
      }
    }
    const e = w.findGrabbable(this);
    if (e) {
      if (this.weapon) w.dropItem(this.weapon);
      this.grabbed = e;
      e.enter('held');
      this.faceTo(e.body.pos);
      this.enter('grab');
      w.sfx('hit', 0.5);
      w.voice(e, 'held');
      return true;
    }
    const item = w.findItem(p);
    if (item) {
      this.faceTo(item.body.pos);
      w.giveItem(item, this);
      this.enter('pickup');
      w.sfx('click');
      return true;
    }
    return false;
  }

  private jump(w: World): void {
    const b = this.body;
    this.enter('air');
    b.vel.y = JUMP_V;
    b.onGround = false;
    b.coyote = 0;
    this.usedJumpKick = false;
    w.sfx('jump');
    w.voice(null, 'jump');
    w.fx('dust', b.pos);
  }

  // ------------------------------------------------------------- attack
  private tickAttack(w: World, cmd: PlayerCommand): void {
    const now = w.frame;
    let m = this.move;
    if (!m) {
      this.enter('move');
      return;
    }
    if (this.weapon && m.hitClass === 'weapon' && this.moveFrame >= m.cancelFrom && this.buffer.take(now, 'punch')) {
      this.startMove(w, getMove(WEAPONS[this.weapon.kind].swing), cmd);
      m = this.move!;
    } else {
      const next = this.combo.tick(now, this.buffer);
      if (next) {
        this.beginMove(w, next, cmd);
        m = next;
      }
    }
    this.moveFrame = this.combo.current ? this.combo.frame : moveLength(m);
    const f = this.moveFrame;

    // A held button turns the opening tap into its charged version.
    if (this.pending && f >= Math.min(m.cancelFrom, m.startup + m.active) && !this.weapon) {
      const id = this.pending === 'P' ? 'stunPunch' : 'flipKick';
      if (m.id !== id) {
        this.pending = null;
        this.startMove(w, getMove(id), cmd);
        return;
      }
    }
    // Defence always beats recovery.
    if (f >= m.startup + m.active) {
      if (this.buffer.peek(now, 'roll', 'counter', 'jump')) {
        this.combo.reset();
        if (this.groundActions(w, cmd)) return;
      }
    }

    this.lunge(m, f);
    this.strikeIfActive(w);
    this.physics(w);
    if (!this.combo.current) this.enter('move');
    else if (!this.body.onGround && this.body.coyote <= 0) {
      this.combo.reset();
      this.enter('air');
    }
  }

  private lunge(m: MoveDef, f: number): void {
    const b = this.body;
    let speed = 0;
    const gap = this.target ? dist2d(b.pos, this.target.body.pos) - 0.95 : Infinity;
    if (m.id === 'stunPunch') {
      speed = f < 13 ? -2.6 : f < m.startup + m.active ? Math.min(9, Math.max(0, (gap === Infinity ? 0.8 : gap) * 9)) : 0;
    } else if (f < m.startup + m.active) {
      speed = gap === Infinity ? m.lunge : clamp(gap * 11, 0, Math.max(m.lunge, 8));
    }
    const k = f < m.startup + m.active ? 0.5 : 0.25;
    b.vel.x += (Math.sin(this.yaw) * speed - b.vel.x) * k;
    b.vel.z += (Math.cos(this.yaw) * speed - b.vel.z) * k;
  }

  // ------------------------------------------------------------- air
  private tickAir(w: World, cmd: PlayerCommand): void {
    const b = this.body;
    const now = w.frame;
    if (this.airLock <= 0) {
      this.steer(cmd, RUN_SPEED, this.speed > 0.05 ? 24 : 8);
      if (this.speed > 0.1) this.turnTo(Math.atan2(cmd.mx, cmd.mz), 0.18);
      if (!this.jumpHeld && b.vel.y > 4.5 && this.t > 3) b.vel.y *= 0.82;
    }
    if (!this.usedJumpKick && this.buffer.take(now, 'kick', 'punch')) {
      this.usedJumpKick = true;
      this.enter('jumpKick');
      this.move = getMove('jumpKick');
      this.hitSet.clear();
      const t = this.acquire(w, cmd, 4);
      if (t) this.faceTo(t);
      const s = Math.max(6.4, Math.hypot(b.vel.x, b.vel.z));
      b.vel.x = Math.sin(this.yaw) * s;
      b.vel.z = Math.cos(this.yaw) * s;
      b.vel.y = Math.max(b.vel.y, 1.5);
      w.sfx('whooshHeavy');
      w.voice(null, 'heavy');
      return;
    }
    const before = { x: b.vel.x, z: b.vel.z };
    this.physics(w);
    if (b.onGround) {
      this.enter('move');
      return;
    }
    if (this.tryLadder(w, cmd)) return;
    if (this.tryLedge(w, cmd, before)) return;
    const wall = b.wall;
    if (wall && wall.collider.wallJump && b.vel.y < 5) {
      const push = cmd.mx * wall.nx + cmd.mz * wall.nz;
      const into = before.x * wall.nx + before.z * wall.nz < -0.5 || push < -0.3 || (b.vel.y < 1.5 && push < 0.2);
      if (into) {
        this.wallNormal = { nx: wall.nx, nz: wall.nz };
        this.yaw = Math.atan2(wall.nx, wall.nz);
        this.airLock = 0;
        this.enter('wallCling');
        w.sfx('land', 0.4);
        w.fx('dust', v3(b.pos.x - wall.nx * b.r, b.pos.y + 0.4, b.pos.z - wall.nz * b.r));
      }
    }
  }

  private tickCling(w: World, cmd: PlayerCommand): void {
    const b = this.body;
    const n = this.wallNormal;
    b.gravityScale = 0;
    b.vel.y = this.t < 14 ? 0 : Math.max(b.vel.y - 0.12, -2.4);
    b.vel.x = -n.nx * 1.5;
    b.vel.z = -n.nz * 1.5;
    if (this.buffer.take(w.frame, 'jump')) {
      const v = wallJumpVelocity(n.nx, n.nz);
      copy3(b.vel, v);
      this.yaw = Math.atan2(n.nx, n.nz);
      this.enter('air');
      this.airLock = 40;
      this.usedJumpKick = false;
      w.sfx('jump');
      w.fx('dust', b.pos);
      w.addStyle(15);
      return;
    }
    this.physics(w);
    if (this.tryLedge(w, cmd, { x: -n.nx * 5, z: -n.nz * 5 })) return;
    if (b.onGround) this.enter('move');
    else if (!b.wall || this.t > CLING_FRAMES || cmd.mx * n.nx + cmd.mz * n.nz > 0.75) this.enter('air');
  }

  private tryLedge(w: World, cmd: PlayerCommand, flight: { x: number; z: number }): boolean {
    const b = this.body;
    if (b.vel.y > 3.2) return false;
    let dx = 0;
    let dz = 0;
    const wall = b.wall;
    if (wall) {
      const push = cmd.mx * wall.nx + cmd.mz * wall.nz;
      if (push > -0.25 && !(flight.x * wall.nx + flight.z * wall.nz < -1)) return false;
      dx = -wall.nx;
      dz = -wall.nz;
    } else if (this.speed > 0.4) {
      if (Math.abs(cmd.mx) > Math.abs(cmd.mz)) dx = Math.sign(cmd.mx);
      else dz = Math.sign(cmd.mz);
    } else return false;
    const ledge = findLedge(b, w.colliders, dx, dz);
    if (!ledge) return false;
    this.airLock = 0;
    this.yaw = Math.atan2(dx, dz);
    this.enter('ledge');
    copy3(b.vel, v3());
    copy3(this.climbTo, ledge);
    this.climbFrom = v3(b.pos.x, ledge.y - 1.62, b.pos.z);
    w.sfx('land', 0.4);
    return true;
  }

  private tickLedge(w: World, cmd: PlayerCommand): void {
    const b = this.body;
    copy3(b.prev, b.pos);
    b.pos.y += (this.climbFrom.y - b.pos.y) * 0.4;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const push = cmd.mx * fx + cmd.mz * fz;
    if (this.t < 7) return;
    if (this.buffer.take(w.frame, 'jump', 'action') || push > 0.3 || cmd.up > 0.5) {
      copy3(this.climbFrom, b.pos);
      this.enter('climb');
    } else if (push < -0.5) {
      this.enter('air');
      b.vel.y = 0;
    }
  }

  private tickClimb(): void {
    const b = this.body;
    copy3(b.prev, b.pos);
    const k = clamp(this.t / 17, 0, 1);
    const up = clamp(k / 0.65, 0, 1);
    const over = clamp((k - 0.45) / 0.55, 0, 1);
    b.pos.y = this.climbFrom.y + (this.climbTo.y + 0.02 - this.climbFrom.y) * up;
    b.pos.x = this.climbFrom.x + (this.climbTo.x - this.climbFrom.x) * over;
    b.pos.z = this.climbFrom.z + (this.climbTo.z - this.climbFrom.z) * over;
    if (k >= 1) {
      copy3(b.vel, v3());
      b.onGround = false;
      b.coyote = 0.1;
      this.enter('move');
    }
  }

  private tickJumpKick(w: World, cmd: PlayerCommand): void {
    this.moveFrame++;
    this.strikeIfActive(w);
    if (this.airLock <= 0) this.steer(cmd, RUN_SPEED + 0.6, 6);
    this.physics(w);
    if (this.body.onGround) {
      this.brake(0.4);
      this.enter('move');
    } else if (this.moveFrame > 34) this.enter('air');
  }

  private tickWallRun(w: World): void {
    const b = this.body;
    const n = this.wallNormal;
    this.moveFrame++;
    const m = this.move!;
    if (this.moveFrame < m.startup) {
      b.vel.x = -n.nx * 2;
      b.vel.z = -n.nz * 2;
      b.vel.y = Math.max(b.vel.y, 4);
    } else if (this.moveFrame === m.startup) {
      b.vel.x = n.nx * 5.4;
      b.vel.z = n.nz * 5.4;
      b.vel.y = 5.2;
      w.sfx('whooshHeavy');
    }
    this.strikeIfActive(w);
    this.physics(w);
    if (this.moveFrame >= m.startup + 2 && b.onGround) {
      this.enter('move');
      return;
    }
    if (this.moveFrame >= moveLength(m)) this.enter('air');
  }

  // ------------------------------------------------------------- roll
  private startRoll(w: World, cmd: PlayerCommand): void {
    const a = this.speed > 0.2 ? Math.atan2(cmd.mx, cmd.mz) : this.yaw;
    this.rollDir = v3(Math.sin(a), 0, Math.cos(a));
    this.yaw = a;
    this.enter('roll');
    this.dodged = false;
    w.sfx('roll');
    w.fx('dust', this.body.pos);
  }

  private tickRoll(w: World): void {
    const b = this.body;
    const now = w.frame;
    const speed = this.t < 16 ? 9 : 6;
    b.vel.x = this.rollDir.x * speed;
    b.vel.z = this.rollDir.z * speed;
    this.physics(w);
    const canStand = isClear(w.colliders, b.pos.x, b.pos.y, b.pos.z, b.r * 0.9, PLAYER_H);
    if (this.t >= 5 && canStand) {
      const press = this.buffer.take(now, 'punch', 'kick');
      if (press) {
        this.startMove(w, getMove(press === 'punch' ? 'rollPunch' : 'rollKick'), null);
        const t = w.findTarget(b.pos, this.yaw, 3.4);
        this.target = t;
        if (t) this.faceTo(t.body.pos);
        return;
      }
      if (this.t >= 14 && b.onGround && this.buffer.take(now, 'jump')) {
        this.jump(w);
        return;
      }
    }
    if (this.t >= ROLL_FRAMES && canStand) {
      this.brake(0.6);
      this.enter(b.onGround ? 'move' : 'air');
    }
  }

  /** Called when a strike passes through the roll's i-frames. */
  onDodge(w: World): void {
    if (this.dodged || this.state !== 'roll') return;
    this.dodged = true;
    w.addStyle(30);
    w.popup('DODGE!', 'style');
  }

  // ------------------------------------------------------------- grab & throw
  private tickGrab(w: World, cmd: PlayerCommand): void {
    const e = this.grabbed;
    const now = w.frame;
    if (!e || e.state !== 'held') {
      this.grabbed = null;
      this.enter('move');
      return;
    }
    this.steer(cmd, 1.8, 30);
    if (this.speed > 0.2) this.turnTo(Math.atan2(cmd.mx, cmd.mz), 0.12);
    this.physics(w);
    this.carryGrabbed(e, 0.78, 0);
    const press = this.buffer.take(now, 'punch', 'kick', 'jump', 'action');
    if (press && this.t > 6) {
      this.chargeP.cancel();
      this.chargeK.cancel();
      this.throwKind = press === 'punch' ? 'shove' : press === 'kick' ? 'toss' : press === 'jump' ? 'vault' : 'hip';
      const stick = this.speed > 0.35 ? Math.atan2(cmd.mx, cmd.mz) : this.yaw;
      const a = this.throwKind === 'toss' ? this.yaw + Math.PI : this.throwKind === 'hip' ? stick : this.yaw;
      this.throwDir = v3(Math.sin(a), 0, Math.cos(a));
      this.enter('throw');
      w.sfx('throw');
      w.voice(null, 'heavy');
      if (this.throwKind === 'vault') this.body.vel.y = 6;
      return;
    }
    if (this.t > 130) {
      e.enter('approach');
      e.cooldown = 30;
      this.grabbed = null;
      this.enter('move');
    }
  }

  private carryGrabbed(e: Enemy, d: number, y: number): void {
    const p = this.body.pos;
    copy3(e.body.prev, e.body.pos);
    e.body.pos.x = p.x + Math.sin(this.yaw) * d;
    e.body.pos.z = p.z + Math.cos(this.yaw) * d;
    e.body.pos.y = p.y + y;
    copy3(e.body.vel, v3());
    e.yaw = this.yaw + Math.PI;
  }

  private tickThrow(w: World): void {
    const release = 9;
    const e = this.grabbed;
    this.brake(0.6);
    if (e && this.t < release) this.carryGrabbed(e, 0.7, (this.t / release) * (this.throwKind === 'shove' ? 0.2 : 0.9));
    if (e && this.t === release) {
      w.throwEnemy(e, this.throwDir, this.throwKind);
      this.grabbed = null;
    }
    this.physics(w);
    if (this.t >= 24 && this.body.onGround) {
      this.invuln = Math.max(this.invuln, 8);
      this.enter('move');
    }
  }

  // ------------------------------------------------------------- ladder
  private static ladderDir(l: LadderDef): { x: number; z: number } {
    return l.face === 'nz' ? { x: 0, z: -1 } : l.face === 'px' ? { x: 1, z: 0 } : { x: -1, z: 0 };
  }

  private tryLadder(w: World, cmd: PlayerCommand): boolean {
    const p = this.body.pos;
    const l = w.nearLadder(p);
    if (!l) return false;
    const d = Player.ladderDir(l);
    const push = cmd.mx * d.x + cmd.mz * d.z;
    if (push < 0.45 || p.y > l.y1 - 0.5) return false;
    this.ladder = l;
    this.enter('ladder');
    this.yaw = Math.atan2(d.x, d.z);
    copy3(this.body.vel, v3());
    return true;
  }

  private tickLadder(w: World, cmd: PlayerCommand): void {
    const l = this.ladder;
    const b = this.body;
    if (!l) {
      this.enter('move');
      return;
    }
    const d = Player.ladderDir(l);
    const climb = clamp(cmd.up + (l.face === 'nz' ? 0 : cmd.mx * d.x), -1, 1);
    copy3(b.prev, b.pos);
    b.pos.x += (l.x - d.x * 0.38 - b.pos.x) * 0.35;
    b.pos.z += (l.z - d.z * 0.38 - b.pos.z) * 0.35;
    b.pos.y += climb * LADDER_SPEED * TICK;
    this.speed = Math.abs(climb);
    if (Math.abs(climb) > 0.3 && this.t % 16 === 0) w.sfx('step', 0.4);
    if (this.buffer.take(w.frame, 'jump')) {
      this.enter('air');
      b.vel.x = -d.x * 4;
      b.vel.z = -d.z * 4;
      b.vel.y = 5;
      this.yaw = Math.atan2(-d.x, -d.z);
      w.sfx('jump');
      return;
    }
    if (b.pos.y >= l.y1 - 1.0) {
      copy3(this.climbFrom, b.pos);
      this.climbTo = v3(l.x + d.x * 0.6, l.y1, l.z + d.z * 0.6);
      this.enter('climb');
    } else if (b.pos.y <= l.y0) {
      b.pos.y = l.y0;
      if (climb < -0.2) {
        this.enter('move');
        b.pos.x -= d.x * 0.2;
        b.pos.z -= d.z * 0.2;
      }
    }
  }

  // ------------------------------------------------------------- damage
  /** Returns how the strike resolved. */
  receiveHit(w: World, damage: number, from: Vec3, knockdown: boolean, attacker: Enemy | null): 'hit' | 'counter' | 'miss' {
    if (this.counterReady && attacker) {
      this.faceTo(attacker.body.pos);
      this.enter('counterHit');
      this.move = getMove('counterHit');
      this.moveFrame = 0;
      this.hitSet.clear();
      this.invuln = 24;
      w.onCounter(attacker);
      return 'counter';
    }
    if (this.intangible) {
      this.onDodge(w);
      return 'miss';
    }
    this.hp = Math.max(0, this.hp - damage);
    this.flash = 10;
    this.releaseGrab();
    this.combo.reset();
    this.buffer.clear();
    this.pending = null;
    this.faceTo(from);
    const b = this.body;
    const away = -1;
    const k = knockdown || this.hp <= 0 ? 6 : 3;
    b.vel.x = Math.sin(this.yaw) * k * away;
    b.vel.z = Math.cos(this.yaw) * k * away;
    if (this.hp <= 0) {
      b.vel.y = 5;
      b.onGround = false;
      if (this.weapon) w.dropItem(this.weapon);
      this.enter('dead');
    } else if (knockdown || !b.onGround) {
      b.vel.y = 4.5;
      b.onGround = false;
      if (this.weapon) w.dropItem(this.weapon);
      this.enter('down');
    } else {
      this.enter('hurt');
      this.invuln = 32;
    }
    return 'hit';
  }
}
