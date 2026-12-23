import type { Button, PlayerCommand } from '../src/game/types';
import { emptyButtons } from '../src/game/types';
import type { World } from '../src/game/world';

/**
 * A scripted player. It only ever produces controller input, so if it reaches
 * the exit the level is completable by a person. Also used to drive the real
 * game in a browser for screenshots.
 */
export class Bot {
  private script: Generator<PlayerCommand, void, void>;
  stage = 'start';
  done = false;
  constructor(
    readonly w: World,
    readonly dragons = true,
  ) {
    this.script = this.run();
  }

  next(): PlayerCommand {
    const r = this.script.next();
    if (r.done) {
      this.done = true;
      return this.cmd();
    }
    return r.value;
  }

  private cmd(mx = 0, mz = 0, press: Button[] = [], hold: Button[] = [], up = 0): PlayerCommand {
    const held = emptyButtons();
    const pressed = emptyButtons();
    for (const b of press) held[b] = pressed[b] = true;
    for (const b of hold) held[b] = true;
    return { mx, mz, up: up || -mz, held, pressed };
  }

  private get pos() {
    return this.w.player.body.pos;
  }

  /** Walk to a point; fights anything that is awake on the way. */
  private *go(x: number, z: number, tol = 0.3, limit = 900): Generator<PlayerCommand, void, void> {
    for (let i = 0; i < limit; i++) {
      yield* this.fight();
      const dx = x - this.pos.x;
      const dz = z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < tol) return;
      const k = Math.min(1, d / 0.5) / d;
      yield this.cmd(dx * k, dz * k);
    }
    throw new Error(`stuck at ${this.stage}: want ${x},${z} at ${JSON.stringify(this.pos)} (${this.w.player.state})`);
  }

  private *wait(n: number, c: PlayerCommand = this.cmd()): Generator<PlayerCommand, void, void> {
    for (let i = 0; i < n; i++) yield c;
  }

  private *tap(b: Button, mx = 0, mz = 0): Generator<PlayerCommand, void, void> {
    yield this.cmd(mx, mz, [b]);
    yield this.cmd(mx, mz);
  }

  /** Jump toward a point, holding the stick until landing or a ledge climb ends. */
  private *leap(x: number, z: number): Generator<PlayerCommand, void, void> {
    const steer = (press: Button[] = [], hold: Button[] = []): PlayerCommand => {
      const dx = x - this.pos.x;
      const dz = z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const k = Math.min(1, d / 0.4) / d;
      return this.cmd(dx * k, dz * k, press, hold);
    };
    yield steer(['jump']);
    for (let i = 0; i < 150; i++) {
      yield steer([], ['jump']);
      if (i > 5 && this.w.player.state === 'move') return;
    }
  }

  private *fight(): Generator<PlayerCommand, void, void> {
    const w = this.w;
    const p = w.player;
    let combo = 0;
    for (let i = 0; i < 9000; i++) {
      const foes = w.enemies.filter((e) => e.alert && e.state !== 'ko' && Math.abs(e.body.pos.y - p.body.pos.y) < 3);
      if (p.state === 'dead') {
        yield this.cmd();
        continue;
      }
      if (foes.length === 0) {
        if (w.activeEncounter) {
          yield this.cmd();
          continue;
        }
        return;
      }
      const hot = foes.find((e) => (e.state === 'windup' && e.t > e.attack!.windup - 6) || e.state === 'attack');
      const near = (r: number) => (hot ? Math.hypot(hot.body.pos.x - this.pos.x, hot.body.pos.z - this.pos.z) < r : false);
      if (hot && near(4.2) && (p.state === 'move' || p.state === 'attack')) {
        yield* this.tap('counter');
        yield* this.wait(8);
        continue;
      }
      const e = foes
        .filter((f) => f.hittable)
        .sort((a, b) => Math.hypot(a.body.pos.x - this.pos.x, a.body.pos.z - this.pos.z) - Math.hypot(b.body.pos.x - this.pos.x, b.body.pos.z - this.pos.z))[0];
      if (!e) {
        yield this.cmd();
        continue;
      }
      const dx = e.body.pos.x - this.pos.x;
      const dz = e.body.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.9) {
        yield this.cmd(dx / d, dz / d);
        if (p.speed > 0 && w.frame % 90 === 0) yield this.cmd(dx / d, dz / d, ['jump']);
        continue;
      }
      if (e.state === 'dizzy' && w.frame % 2 === 0) {
        yield* this.tap('action', dx / d, dz / d);
        yield* this.wait(12);
        yield* this.tap('action', dx / d, dz / d);
        yield* this.wait(20);
        continue;
      }
      const seqs: Button[][] = [
        ['punch', 'punch', 'kick', 'kick'],
        ['punch', 'kick', 'punch'],
        ['punch', 'punch', 'punch'],
        ['kick', 'kick'],
      ];
      for (const b of seqs[combo++ % seqs.length]!) {
        yield* this.tap(b, dx / d, dz / d);
        yield* this.wait(7);
      }
    }
    throw new Error(`fight never ended at ${this.stage}`);
  }

  private *wallJumps(topY: number): Generator<PlayerCommand, void, void> {
    const p = this.w.player;
    yield this.cmd(1, 0, ['jump']);
    for (let i = 0; i < 600; i++) {
      if (p.state === 'move' && p.body.pos.y > topY - 0.2) return;
      if (p.state === 'move' && p.body.onGround) yield this.cmd(1, 0, ['jump']);
      else if (p.state === 'wallCling' && p.t > 3) yield this.cmd(0, 0, ['jump']);
      else yield this.cmd(p.state === 'ledge' ? 1 : 0, 0, [], ['jump']);
      if (i < 4) yield this.cmd(1, 0, [], ['jump']);
    }
    throw new Error('wall jumps failed');
  }

  private *run(): Generator<PlayerCommand, void, void> {
    const w = this.w;
    const p = w.player;
    this.stage = 'alley';
    yield* this.wait(20);
    if (this.dragons) yield* this.go(-4.2, 4.8);
    yield* this.go(3.6, 0);
    yield* this.go(3.8, -0.7);
    yield* this.tap('kick', 0, -1);
    yield* this.wait(30);
    yield* this.go(3.6, -1.8, 0.5);
    yield* this.go(0, -6);
    yield* this.go(0, -12);
    if (this.dragons) {
      this.stage = 'bakery';
      yield* this.go(-4.2, -13.8);
      yield* this.leap(-4.2, -15.8);
      yield* this.leap(-4, -18);
      yield* this.go(-4, -21.5);
      yield* this.go(-2, -21.5);
      this.stage = 'secret';
      yield* this.go(-3.4, -20, 0.15);
      yield* this.tap('kick', -1, 0);
      yield* this.wait(30);
      yield* this.go(-4.0, -20, 0.12);
      yield* this.tap('roll', -1, 0);
      yield* this.wait(50);
      if (p.body.pos.x > -5.9) throw new Error(`roll failed ${JSON.stringify(p.body.pos)} ${p.state}`);
      yield* this.go(-10.6, -20);
      yield* this.go(-7, -20, 0.12);
      yield* this.tap('roll', 1, 0);
      yield* this.wait(50);
    }
    this.stage = 'yard';
    yield* this.go(0, -28);
    yield* this.go(2.5, -34);
    yield* this.go(8, -34);
    this.stage = 'shaft';
    yield* this.go(15.9, -34);
    yield* this.wallJumps(5.2);
    if (this.dragons) yield* this.go(23.1, -31.2);
    this.stage = 'ladder';
    yield* this.go(21.6, -33.6, 0.2);
    for (let i = 0; i < 200 && !(p.state === 'move' && p.body.pos.y > 8); i++) yield this.cmd(0, -1);
    yield* this.go(27, -36.3);
    this.stage = 'swing';
    yield* this.go(30.6, -36.3, 0.15);
    const crate = w.swings[0]!.collider;
    for (let i = 0; i < 400 && !(crate.min.x < 32.3 && crate.delta.x < 0); i++) yield this.cmd();
    yield* this.leap(33, -36.3);
    for (let i = 0; i < 60; i++) {
      const cx = (crate.min.x + crate.max.x) / 2;
      yield this.cmd(Math.max(-1, Math.min(1, (cx - p.body.pos.x) * 2)), 0);
    }
    if (this.dragons) {
      yield this.cmd(0, 0, ['jump']);
      for (let i = 0; i < 60; i++) {
        const cx = (crate.min.x + crate.max.x) / 2;
        yield this.cmd(Math.max(-1, Math.min(1, (cx - p.body.pos.x) * 2)), 0, [], ['jump']);
      }
    }
    for (let i = 0; i < 400 && !(crate.max.x > 37.3 && crate.delta.x > 0); i++) {
      const tx = crate.max.x - 0.5;
      yield this.cmd(Math.max(-1, Math.min(1, (tx - p.body.pos.x) * 2)), 0);
    }
    yield* this.leap(41, -36);
    this.stage = 'awnings';
    yield* this.go(45.5, -35.6);
    yield* this.go(47.4, -35.6, 0.5);
    yield* this.wait(30);
    yield* this.go(50, -36, 0.5);
    yield* this.wait(30);
    yield* this.go(50, -32.5, 0.6);
    yield* this.go(51, -34.8);
    this.stage = 'restaurant';
    yield* this.go(53.8, -34.8);
    yield* this.go(56, -35.6);
    if (this.dragons && w.stats.dragons < 7) {
      const t = w.props.find((q) => q.def.kind === 'table' && q.def.drop === 'dragon')!;
      if (!t.broken) {
        yield* this.go(62.4, -37.8);
        for (let i = 0; i < 4 && !t.broken; i++) {
          yield* this.tap('kick', 0, -1);
          yield* this.wait(40);
        }
      }
      yield* this.go(62.4, -39);
    }
    this.stage = 'kitchen yard';
    yield* this.go(76.5, -34.8);
    yield* this.go(82, -35);
    yield* this.go(85.4, -39, 0.2);
    yield* this.leap(85.4, -40.8);
    yield* this.leap(83.2, -40.4);
    yield* this.go(80.7, -39.9, 0.2);
    for (let i = 0; i < 200 && !(p.state === 'move' && p.body.pos.y > 6.4); i++) yield this.cmd(0, -1);
    yield* this.go(84.9, -41.3, 0.2);
    yield* this.leap(89, -41.3);
    if (this.dragons) {
      this.stage = 'roof crate';
      yield* this.go(90.2, -39.8, 0.15);
      const c = w.props.find((q) => q.def.kind === 'crate' && q.def.drop === 'dragon' && q.pos.y > 8)!;
      for (let i = 0; i < 4 && !c.broken; i++) {
        yield* this.tap('kick', 0, -1);
        yield* this.wait(40);
      }
      yield* this.go(90.2, -41);
    }
    this.stage = 'rooftop';
    yield* this.go(93.5, -36);
    if (this.dragons) {
      yield* this.go(97.9, -38.4, 0.2);
      yield* this.leap(97.9, -40.7);
      yield* this.go(97.9, -40.7, 0.5);
      yield* this.go(97.9, -37);
    }
    this.stage = 'exit';
    for (let i = 0; i < 900 && p.state !== 'victory'; i++) {
      const dx = 112 - this.pos.x;
      const dz = -36 - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      yield this.cmd(dx / d, dz / d);
    }
    yield* this.wait(140);
  }
}
