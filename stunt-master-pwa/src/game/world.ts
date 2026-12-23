import { ENEMY_DEFS, updateEnemy } from './ai';
import type { Line, Speaker } from './voice';
import type { EnemyAttack } from './ai';
import { COMBO_TIMEOUT, emptyStats, getMove, hitTest, praiseFor, styleMultiplier, WEAPONS } from './combat';
import {
  angleDelta,
  clamp,
  copy3,
  dist2d,
  groundBelow,
  inBox,
  makeBody,
  makeCollider,
  moveBody,
  v3,
} from './physics';
import { Player } from './player';
import type { ThrowKind } from './player';
import type {
  Body,
  CheckpointDef,
  Collider,
  DropKind,
  EncounterDef,
  EnemyDef,
  EnemyKind,
  EnemyState,
  FxKind,
  GameEvent,
  GateDef,
  LadderDef,
  LevelData,
  MoveDef,
  PlayerCommand,
  PropDef,
  RunStats,
  SfxId,
  SwingDef,
  Tuple3,
  Vec3,
  WeaponKind,
} from './types';
import { TICK } from './types';

const VOICE_OF: Record<EnemyKind, Speaker> = { thug: 'thug', thug2: 'bruiser', redcap: 'redcap', chef: 'chef' };

export class Enemy {
  readonly body: Body;
  yaw = 0;
  hp: number;
  state: EnemyState = 'patrol';
  t = 0;
  age = 0;
  stun = 0;
  alert = false;
  readonly home: Vec3;
  cooldown = 0;
  engaged = false;
  engageT = 0;
  attack: EnemyAttack | null = null;
  struck = false;
  weapon: Item | null = null;
  seek: Item | null = null;
  flash = 0;
  juggle = 0;
  dizzyGuard = 0;
  poiseDamage = 0;
  dizzyHits = 0;
  /** Already counted as a knockout. */
  counted = false;
  stuck = 0;
  detour = 0;
  detourSign = 1;
  readonly thrownHit = new Set<number>();

  constructor(
    readonly id: number,
    readonly def: EnemyDef,
    pos: Tuple3,
    readonly encounter: Encounter,
  ) {
    this.body = makeBody(pos, 0.36 * def.scale, 1.75 * def.scale);
    this.home = v3(...pos);
    this.hp = def.hp;
    this.age = id * 37;
  }

  enter(s: EnemyState): void {
    this.state = s;
    this.t = 0;
    if (s !== 'approach' && s !== 'windup' && s !== 'attack') this.engaged = false;
    if (s === 'dizzy') this.dizzyHits = 0;
  }

  get hittable(): boolean {
    return this.hp > 0 && this.state !== 'ko' && this.state !== 'down' && this.state !== 'held' && this.state !== 'thrown';
  }
}

export type ItemState = 'ground' | 'held' | 'flying' | 'gone';
export class Item {
  readonly body: Body;
  state: ItemState = 'ground';
  durability: number;
  yaw: number;
  spin = 0;
  holder: Player | Enemy | null = null;
  readonly hitSet = new Set<number>();

  constructor(
    readonly id: number,
    readonly kind: WeaponKind,
    pos: Tuple3,
    yaw = 0,
  ) {
    this.body = makeBody(pos, 0.2, 0.3);
    this.yaw = yaw;
    this.durability = WEAPONS[kind].durability;
  }
}

export interface Prop {
  id: number;
  def: PropDef;
  pos: Vec3;
  vy: number;
  hp: number;
  collider: Collider;
  broken: boolean;
  shake: number;
}

export interface Pickup {
  id: number;
  kind: DropKind | 'gold';
  pos: Vec3;
  vy: number;
  settled: boolean;
  taken: boolean;
  age: number;
}

export interface Swing {
  def: SwingDef;
  collider: Collider;
  angle: number;
  prevAngle: number;
}

export interface Gate {
  def: GateDef;
  collider: Collider;
  closed: boolean;
}

export interface Encounter {
  def: EncounterDef;
  status: 'idle' | 'active' | 'done';
  wave: number;
  pause: number;
}

const PROP_SIZE: Record<PropDef['kind'], Tuple3> = {
  crate: [1.05, 1.05, 1.05],
  table: [1.9, 0.82, 1.25],
  barricade: [1.7, 1.05, 0.4],
  panel: [0.3, 1.1, 1.8],
};
const PROP_HP: Record<PropDef['kind'], number> = { crate: 9, table: 14, barricade: 12, panel: 9 };
export const DRAGON_TOTAL = 10;
const TAKEOUT_HEAL = 0.8;
const FALL_DAMAGE = 20;

/** The whole playable state of one level. Pure logic: no DOM, no Three.js. */
export class World {
  readonly player: Player;
  readonly enemies: Enemy[] = [];
  readonly props: Prop[] = [];
  readonly items: Item[] = [];
  readonly pickups: Pickup[] = [];
  readonly swings: Swing[] = [];
  readonly gates: Gate[] = [];
  readonly encounters: Encounter[] = [];
  readonly ladders: LadderDef[];
  readonly colliders: Collider[] = [];
  readonly stats: RunStats;
  events: GameEvent[] = [];
  frame = 0;
  hitstop = 0;
  lives = 3;
  combo = 0;
  comboTimer = 0;
  checkpoint: CheckpointDef;
  hint: string | null = null;
  /** Enemy shown in the top-right bar. */
  focus: Enemy | null = null;
  private focusTimer = 0;
  private nextId = 1;
  private seed: number;
  private finished = 0;
  private lastMoves: string[] = [];
  private goldSpawned = false;
  private reachedCheckpoints = new Set<string>();

  constructor(
    readonly level: LevelData,
    seed = 1337,
  ) {
    this.seed = seed;
    for (const s of level.solids) {
      if (s.ghost) continue;
      this.colliders.push(
        makeCollider(s.min, s.max, {
          oneWay: s.oneWay ?? false,
          wallJump: s.wallJump ?? false,
          ramp: s.ramp ?? null,
          noLedge: s.noLedge ?? false,
          bounce: s.bounce ?? 0,
        }),
      );
    }
    this.ladders = level.ladders;
    for (const g of level.gates) {
      const collider = makeCollider(g.min, g.max, { noLedge: true, enabled: g.closed });
      this.colliders.push(collider);
      this.gates.push({ def: g, collider, closed: g.closed });
    }
    for (const d of level.swings) {
      const collider = makeCollider([0, 0, 0], d.size, {});
      const s: Swing = { def: d, collider, angle: 0, prevAngle: 0 };
      this.placeSwing(s);
      collider.delta = v3();
      this.colliders.push(collider);
      this.swings.push(s);
    }
    for (const p of level.props) this.addProp(p);
    for (const w of level.weapons) this.items.push(new Item(this.id(), w.kind, w.pos, w.yaw ?? 0));
    for (const p of level.pickups) this.addPickup(p.kind, v3(...p.pos), false);
    let total = 0;
    for (const def of level.encounters) {
      const enc: Encounter = { def, status: 'idle', wave: 0, pause: 0 };
      this.encounters.push(enc);
      total += def.waves.reduce((n, w) => n + w.length, 0);
      this.spawnWave(enc, false);
    }
    this.stats = emptyStats(total);
    this.checkpoint = level.checkpoints[0]!;
    this.player = new Player(level.spawn);
  }

  // ------------------------------------------------------------- small helpers
  private id(): number {
    return this.nextId++;
  }
  /** Deterministic random numbers, so tests and replays are repeatable. */
  rand(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  sfx(id: SfxId, volume = 1): void {
    this.events.push({ type: 'sfx', id, volume });
  }
  /** Someone shouts. `e` is a goon, or null for Jack. The sound side decides how often it is heard. */
  voice(e: Enemy | null, line: Line): void {
    this.events.push({ type: 'voice', who: e ? VOICE_OF[e.def.kind] : 'jack', line, id: e ? e.id : 0 });
  }
  fx(kind: FxKind, pos: Vec3): void {
    this.events.push({ type: 'fx', kind, pos: { ...pos } });
  }
  shake(amount: number): void {
    this.events.push({ type: 'shake', amount });
  }
  popup(text: string, tone: 'style' | 'item' | 'warn' | 'big'): void {
    this.events.push({ type: 'popup', text, tone });
  }
  addStyle(points: number): void {
    this.stats.style += Math.round(points * styleMultiplier(this.combo));
  }
  get activeEncounter(): Encounter | null {
    return this.encounters.find((e) => e.status === 'active') ?? null;
  }
  attackerLimit(): number {
    return this.activeEncounter?.def.attackers ?? 1;
  }

  // ------------------------------------------------------------- building
  private addProp(def: PropDef): void {
    const s = PROP_SIZE[def.kind];
    const [x, y, z] = def.pos;
    const collider = makeCollider([x - s[0] / 2, y, z - s[2] / 2], [x + s[0] / 2, y + s[1], z + s[2] / 2], {
      noLedge: def.kind !== 'crate',
    });
    this.colliders.push(collider);
    this.props.push({
      id: this.id(),
      def,
      pos: v3(x, y, z),
      vy: 0,
      hp: PROP_HP[def.kind],
      collider,
      broken: false,
      shake: 0,
    });
  }

  private addPickup(kind: Pickup['kind'], pos: Vec3, pop: boolean): void {
    this.pickups.push({ id: this.id(), kind, pos: { ...pos }, vy: pop ? 5 : 0, settled: !pop, taken: false, age: 0 });
  }

  spawnEnemy(enc: Encounter, kind: EnemyKind, pos: Tuple3, weapon?: WeaponKind): Enemy {
    const e = new Enemy(this.id(), ENEMY_DEFS[kind], pos, enc);
    this.enemies.push(e);
    if (weapon) {
      const item = new Item(this.id(), weapon, pos);
      this.items.push(item);
      this.giveItem(item, e);
    }
    return e;
  }

  private spawnWave(enc: Encounter, alert: boolean): void {
    const wave = enc.def.waves[enc.wave];
    if (!wave) return;
    for (const s of wave) {
      const e = this.spawnEnemy(enc, s.kind, s.pos, s.weapon);
      e.alert = alert;
      if (alert) {
        this.fx('dust', e.body.pos);
        if (e.def.isBoss) {
          this.focus = e;
          this.focusTimer = 240;
        }
      }
    }
  }

  // ------------------------------------------------------------- main step
  step(cmd: PlayerCommand): void {
    if (this.hitstop > 0) {
      this.hitstop--;
      this.player.readInput(cmd, this.frame);
      return;
    }
    this.frame++;
    for (const s of this.swings) this.placeSwing(s);
    this.player.update(this, cmd);
    for (const e of this.enemies) {
      e.age++;
      updateEnemy(e, this);
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      if (e.state === 'ko' && e.t > 75) this.enemies.splice(i, 1);
    }
    this.updateItems();
    this.updateProps();
    this.updatePickups();
    this.updateEncounters();
    this.updateRun();
  }

  private placeSwing(s: Swing): void {
    const d = s.def;
    s.prevAngle = s.angle;
    s.angle = d.amplitude * Math.sin((this.frame * TICK * Math.PI * 2) / d.period);
    const x = d.pivot[0] + Math.sin(s.angle) * d.length;
    const y = d.pivot[1] - Math.cos(s.angle) * d.length;
    const c = s.collider;
    const nx = x - d.size[0] / 2;
    const ny = y - d.size[1] / 2;
    c.delta = v3(nx - c.min.x, ny - c.min.y, 0);
    c.min.x = nx;
    c.max.x = nx + d.size[0];
    c.min.y = ny;
    c.max.y = ny + d.size[1];
    c.min.z = d.pivot[2] - d.size[2] / 2;
    c.max.z = d.pivot[2] + d.size[2] / 2;
  }

  private updateRun(): void {
    const p = this.player;
    const s = this.stats;
    if (p.state !== 'victory') s.seconds += TICK;

    if (this.comboTimer > 0) {
      this.comboTimer -= TICK;
      if (this.comboTimer <= 0) this.endCombo();
    }
    if (this.focusTimer > 0 && --this.focusTimer === 0) this.focus = null;
    if (this.focus?.state === 'ko' && this.focus.t > 40) this.focus = null;

    const enc = this.activeEncounter;
    if (enc?.def.lock && p.state !== 'dead') {
      const a = enc.def.area;
      p.body.pos.x = clamp(p.body.pos.x, a.min[0] + 0.3, a.max[0] - 0.3);
      p.body.pos.z = clamp(p.body.pos.z, a.min[2] + 0.3, a.max[2] - 0.3);
    }

    for (const c of this.level.checkpoints) {
      if (this.reachedCheckpoints.has(c.id)) continue;
      const d = Math.hypot(p.body.pos.x - c.pos[0], p.body.pos.z - c.pos[2]);
      if (d < c.r && Math.abs(p.body.pos.y - c.pos[1]) < 1.5 && p.body.onGround) {
        this.reachedCheckpoints.add(c.id);
        this.checkpoint = c;
        if (this.reachedCheckpoints.size > 1) {
          this.sfx('checkpoint');
          this.popup(c.name, 'item');
        }
      }
    }

    this.hint = this.level.hints.find((h) => inBox(p.body.pos, h.min, h.max))?.text ?? null;

    if (p.body.pos.y < this.level.killY && p.state !== 'dead') this.onFall();
    if (p.state === 'dead' && p.t === 95) this.loseLife();

    const ex = this.level.exit;
    if (p.state !== 'victory' && p.body.onGround && inBox(p.body.pos, ex.min, ex.max)) {
      const need = this.encounters.find((e) => e.def.id === ex.needs);
      if (!need || need.status === 'done') {
        p.enter('victory');
        this.endCombo();
        this.sfx('clear');
        this.finished = 1;
      }
    }
    if (this.finished > 0 && ++this.finished === 130) this.events.push({ type: 'levelClear' });
  }

  private endCombo(): void {
    if (this.combo >= 5) {
      const bonus = this.combo * 10;
      this.stats.style += bonus;
      this.popup(`${this.combo} HIT COMBO  +${bonus}`, 'style');
    }
    this.combo = 0;
    this.comboTimer = 0;
    this.lastMoves = [];
  }

  // ------------------------------------------------------------- lives
  private onFall(): void {
    const p = this.player;
    this.fx('splash', p.body.pos);
    this.sfx('splash');
    this.stats.damageTaken += FALL_DAMAGE;
    p.hp -= FALL_DAMAGE;
    if (p.weapon) this.dropItem(p.weapon);
    if (p.hp <= 0) {
      p.hp = 0;
      p.body.pos.y = this.level.killY + 0.1;
      p.enter('dead');
      p.body.gravityScale = 0;
      copy3(p.body.vel, v3());
      return;
    }
    p.reset(this.checkpoint.pos);
    p.invuln = 60;
    p.flash = 20;
    this.popup('WATCH YOUR STEP!', 'warn');
  }

  private loseLife(): void {
    this.lives--;
    this.stats.livesLost++;
    this.sfx('life');
    if (this.lives <= 0) {
      this.events.push({ type: 'gameOver' });
      return;
    }
    this.respawn();
    this.popup('TAKE TWO!', 'big');
  }

  private respawn(): void {
    const p = this.player;
    p.reset(this.checkpoint.pos);
    p.hp = p.maxHp;
    p.invuln = 120;
    for (const e of this.enemies) {
      if (e.state === 'ko' || !e.alert) continue;
      copy3(e.body.pos, e.home);
      copy3(e.body.vel, v3());
      e.enter('approach');
      e.cooldown = 90 + this.rand() * 60;
    }
  }

  /** Retry after Game Over: three fresh lives, a small grade penalty. */
  continueRun(): void {
    this.lives = 3;
    this.stats.continues++;
    this.respawn();
  }

  /** Begin from a later checkpoint (level-select cheat). */
  startFrom(index: number): void {
    const c = this.level.checkpoints[index];
    if (!c) return;
    this.encounters.forEach((enc, i) => {
      if (i >= c.cleared) return;
      enc.status = 'done';
      for (const id of [...(enc.def.closes ?? []), ...(enc.def.opens ?? [])]) this.setGate(id, false, true);
      for (let k = this.enemies.length - 1; k >= 0; k--) {
        if (this.enemies[k]!.encounter === enc) this.enemies.splice(k, 1);
      }
    });
    this.level.checkpoints.slice(0, index + 1).forEach((k) => this.reachedCheckpoints.add(k.id));
    this.checkpoint = c;
    this.player.reset(c.pos);
  }

  // ------------------------------------------------------------- encounters
  private setGate(id: string, closed: boolean, quiet = false): void {
    const g = this.gates.find((x) => x.def.id === id);
    if (!g || g.closed === closed) return;
    g.closed = closed;
    g.collider.enabled = closed;
    if (!quiet) this.sfx('gate');
  }

  activate(enc: Encounter): void {
    if (enc.status !== 'idle') return;
    enc.status = 'active';
    for (const e of this.enemies) if (e.encounter === enc) e.alert = true;
    for (const id of enc.def.closes ?? []) this.setGate(id, true);
    if (enc.def.banner) this.popup(enc.def.banner, 'big');
  }

  private updateEncounters(): void {
    const p = this.player.body.pos;
    for (const enc of this.encounters) {
      if (enc.status === 'idle' && inBox(p, enc.def.trigger.min, enc.def.trigger.max)) this.activate(enc);
      if (enc.status !== 'active') continue;
      if (this.enemies.some((e) => e.encounter === enc && e.state !== 'ko')) continue;
      if (++enc.pause < 45) continue;
      enc.pause = 0;
      enc.wave++;
      if (enc.wave < enc.def.waves.length) {
        this.spawnWave(enc, true);
        const boss = enc.def.waves[enc.wave]!.find((s) => ENEMY_DEFS[s.kind].isBoss);
        this.popup(boss ? ENEMY_DEFS[boss.kind].name : `WAVE ${enc.wave + 1}`, 'big');
      } else {
        enc.status = 'done';
        for (const id of [...(enc.def.closes ?? []), ...(enc.def.opens ?? [])]) this.setGate(id, false);
        this.sfx('checkpoint');
        this.popup('GO!', 'big');
      }
    }
  }

  confineEnemy(e: Enemy): void {
    const a = e.encounter.def.area;
    const p = e.body.pos;
    p.x = clamp(p.x, a.min[0] + e.body.r, a.max[0] - e.body.r);
    p.z = clamp(p.z, a.min[2] + e.body.r, a.max[2] - e.body.r);
  }

  // ------------------------------------------------------------- searching
  findTarget(from: Vec3, yaw: number, range: number, maxAngle = 1.75): Enemy | null {
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (!e.hittable) continue;
      const d = dist2d(from, e.body.pos);
      if (d > range || Math.abs(e.body.pos.y - from.y) > 2.6) continue;
      const a = Math.abs(angleDelta(yaw, Math.atan2(e.body.pos.x - from.x, e.body.pos.z - from.z)));
      if (a > maxAngle && d > 1) continue;
      const score = d + a * 1.2;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  findBreakable(from: Vec3, yaw: number, range: number): Vec3 | null {
    let best: Vec3 | null = null;
    let bestD = range;
    for (const p of this.props) {
      if (p.broken || Math.abs(p.pos.y - from.y) > 1.2) continue;
      const d = dist2d(from, p.pos);
      const a = Math.abs(angleDelta(yaw, Math.atan2(p.pos.x - from.x, p.pos.z - from.z)));
      if (d < bestD && a < 1.1) {
        bestD = d;
        best = p.pos;
      }
    }
    return best;
  }

  /** The enemy a counter stance should face: whoever is about to strike. */
  nearestThreat(from: Vec3): Enemy | null {
    let best: Enemy | null = null;
    let bestD = 6;
    for (const e of this.enemies) {
      const threat = e.state === 'windup' || e.state === 'attack' ? 0 : 3;
      const d = dist2d(from, e.body.pos) + threat;
      if (e.hittable && d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  findGrabbable(p: Player): Enemy | null {
    let best: Enemy | null = null;
    let bestD = 1.6;
    for (const e of this.enemies) {
      const open = e.state === 'dizzy' || (!e.def.isBoss && ['hitstun', 'approach', 'recover', 'patrol', 'seekWeapon', 'pickup'].includes(e.state));
      if (!open || Math.abs(e.body.pos.y - p.body.pos.y) > 1) continue;
      const d = dist2d(p.body.pos, e.body.pos) - (e.state === 'dizzy' ? 0.4 : 0);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  findItem(from: Vec3): Item | null {
    let best: Item | null = null;
    let bestD = 1.5;
    for (const i of this.items) {
      if (i.state !== 'ground' || Math.abs(i.body.pos.y - from.y) > 1.5) continue;
      const d = dist2d(from, i.body.pos);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  findItemFor(e: Enemy): Item | null {
    for (const i of this.items) {
      if (i.state !== 'ground' || i.kind === 'chair' || Math.abs(i.body.pos.y - e.body.pos.y) > 1.3) continue;
      if (dist2d(i.body.pos, e.body.pos) > 6) continue;
      if (this.enemies.some((o) => o !== e && o.seek === i)) continue;
      return i;
    }
    return null;
  }

  nearLadder(p: Vec3): LadderDef | null {
    return (
      this.ladders.find(
        (l) => Math.abs(p.x - l.x) < 0.75 && Math.abs(p.z - l.z) < 0.85 && p.y > l.y0 - 0.3 && p.y < l.y1,
      ) ?? null
    );
  }

  /** Label for the context button, or null when it would do nothing. */
  get context(): string | null {
    const p = this.player;
    if (p.state === 'grab') return 'THROW';
    if (p.state !== 'move') return null;
    if (this.findGrabbable(p)) return 'GRAB';
    if (p.weapon) return 'TOSS';
    if (this.findItem(p.body.pos)) return 'PICK UP';
    return null;
  }

  // ------------------------------------------------------------- hits by Jack
  playerStrike(m: MoveDef): void {
    const p = this.player;
    const b = p.body;
    const at = { x: b.pos.x, y: b.pos.y, z: b.pos.z, yaw: p.yaw };
    let solid = false;
    for (const e of this.enemies) {
      if (!e.hittable || p.hitSet.has(e.id)) continue;
      const t = { x: e.body.pos.x, y: e.body.pos.y, z: e.body.pos.z, r: e.body.r, h: e.body.h };
      if (!hitTest(at, m, t)) continue;
      p.hitSet.add(e.id);
      const dx = m.radial ? e.body.pos.x - b.pos.x : Math.sin(p.yaw);
      const dz = m.radial ? e.body.pos.z - b.pos.z : Math.cos(p.yaw);
      this.damageEnemy(e, m, dx, dz);
      solid = true;
    }
    for (const pr of this.props) {
      if (pr.broken || p.hitSet.has(pr.id)) continue;
      const c = pr.collider;
      const t = {
        x: clamp(b.pos.x, c.min.x, c.max.x),
        y: c.min.y,
        z: clamp(b.pos.z, c.min.z, c.max.z),
        r: 0.05,
        h: c.max.y - c.min.y,
      };
      if (!hitTest(at, m, t)) continue;
      p.hitSet.add(pr.id);
      if (this.hitProp(pr, m.damage, m.isKick ?? false)) solid = true;
    }
    if (m.hitClass !== 'light') {
      for (const i of this.items) {
        if (i.state !== 'ground' || i.kind !== 'chair' || p.hitSet.has(i.id)) continue;
        const t = { x: i.body.pos.x, y: i.body.pos.y, z: i.body.pos.z, r: 0.35, h: 0.9 };
        if (!hitTest(at, m, t)) continue;
        p.hitSet.add(i.id);
        this.breakItem(i);
        this.addStyle(10);
      }
    }
    if (solid && m.hitClass === 'weapon' && p.weapon) {
      this.sfx(WEAPONS[p.weapon.kind].sound);
      if (!p.hitSet.has(-1)) {
        p.hitSet.add(-1);
        if (--p.weapon.durability <= 0) this.breakItem(p.weapon);
      }
    }
  }

  private countKo(e: Enemy): void {
    if (e.counted) return;
    e.counted = true;
    this.stats.kos++;
  }

  private bumpCombo(id: string): void {
    this.combo++;
    this.comboTimer = COMBO_TIMEOUT;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
    // Variety pays: repeating the same move back to back earns less.
    const fresh = !this.lastMoves.includes(id);
    this.lastMoves.push(id);
    if (this.lastMoves.length > 4) this.lastMoves.shift();
    if (fresh) this.addStyle(10);
    const praise = praiseFor(this.combo);
    if (praise) {
      this.popup(praise, 'style');
      this.addStyle(50);
    }
  }

  damageEnemy(e: Enemy, m: MoveDef, dx: number, dz: number): void {
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    this.activate(e.encounter);
    e.alert = true;
    this.focus = e;
    this.focusTimer = 200;
    const wasDizzy = e.state === 'dizzy';
    const airborne = e.state === 'launched';
    e.hp = Math.max(0, e.hp - Math.round(m.damage * (airborne ? 0.8 : 1)));
    e.flash = 6;
    this.bumpCombo(m.id);
    this.addStyle(m.style);

    const heavy = m.hitClass !== 'light';
    this.hitstop = Math.max(this.hitstop, m.hitstop);
    this.sfx(heavy ? 'hitHeavy' : 'hit');
    this.voice(e, e.hp <= 0 ? 'fall' : m.launch || m.knockdown ? 'bigHurt' : 'hurt');
    if (heavy) this.shake(m.hitClass === 'counter' ? 0.4 : 0.2);
    const y = e.body.pos.y + 1.15 * e.def.scale;
    this.fx(
      m.hitClass === 'counter' ? 'counterFlash' : heavy ? 'sparkHeavy' : 'spark',
      v3(e.body.pos.x - dx * 0.3, y, e.body.pos.z - dz * 0.3),
    );

    // Big fighters shrug off hits until their poise breaks.
    const boss = e.def.isBoss;
    if (boss && e.hp > 0 && !wasDizzy) {
      e.poiseDamage += m.damage + (m.hitClass === 'counter' ? 40 : 0);
      if (e.poiseDamage < e.def.poise && !m.dizzy) return;
      e.poiseDamage = 0;
    }

    const v = e.body.vel;
    if (heavy && e.weapon) this.dropItem(e.weapon);

    if (e.hp <= 0) {
      this.countKo(e);
      if (e.weapon) this.dropItem(e.weapon);
      v.x = dx * Math.max(5, m.knock);
      v.z = dz * Math.max(5, m.knock);
      v.y = Math.max(5, m.lift * 0.8);
      e.body.onGround = false;
      e.enter('launched');
      if (boss) {
        this.hitstop = 14;
        this.shake(0.6);
      }
      return;
    }
    if (airborne) {
      e.juggle++;
      v.x = dx * 1.6;
      v.z = dz * 1.6;
      v.y = m.knockdown ? 2 : Math.max(1.5, 5.6 - e.juggle * 0.8);
      if (m.knockdown) {
        v.x = dx * m.knock;
        v.z = dz * m.knock;
      }
      e.t = 0;
      if (e.juggle === 3) this.popup('JUGGLE!', 'style');
      return;
    }
    if (m.dizzy && !(boss && e.dizzyGuard > 0)) {
      v.x = dx * m.knock;
      v.z = dz * m.knock;
      e.stun = boss ? 100 : 170;
      e.dizzyGuard = 420;
      e.enter('dizzy');
      this.sfx('dizzy');
      return;
    }
    if ((m.launch || m.knockdown) && !(boss && !wasDizzy && m.hitClass !== 'counter')) {
      v.x = dx * m.knock;
      v.z = dz * m.knock;
      v.y = Math.max(m.lift, 3) * (boss ? 0.65 : 1);
      e.body.onGround = false;
      e.enter('launched');
      return;
    }
    v.x = dx * m.knock;
    v.z = dz * m.knock;
    if (wasDizzy && ++e.dizzyHits < 5) {
      // Stays dizzy: this is the opening the stun punch buys you.
      e.t = Math.max(0, e.t - 6);
      return;
    }
    e.stun = m.hitstun;
    e.enter('hitstun');
  }

  onCounter(attacker: Enemy): void {
    this.stats.counters++;
    this.sfx('counter');
    this.voice(null, 'counter');
    this.hitstop = 8;
    this.shake(0.3);
    this.popup('COUNTER!', 'style');
    const p = this.player.body.pos;
    const q = attacker.body.pos;
    this.fx('counterFlash', v3((p.x + q.x) / 2, p.y + 1.3, (p.z + q.z) / 2));
    attacker.stun = 30;
    attacker.enter('hitstun');
    copy3(attacker.body.vel, v3());
  }

  // ------------------------------------------------------------- hits on Jack
  enemyStrike(e: Enemy, damage: number, knockdown: boolean): 'hit' | 'counter' | 'miss' {
    const p = this.player;
    const before = p.hp;
    const res = p.receiveHit(this, damage, e.body.pos, knockdown, e);
    if (res === 'hit') {
      this.stats.damageTaken += before - p.hp;
      this.hitstop = Math.max(this.hitstop, knockdown ? 4 : 3);
      this.sfx(e.weapon ? WEAPONS[e.weapon.kind].sound : 'hitHeavy');
      this.voice(null, p.hp <= 0 ? 'fall' : knockdown ? 'bigHurt' : 'hurt');
      this.shake(knockdown ? 0.35 : 0.2);
      this.fx('sparkHeavy', v3(p.body.pos.x, p.body.pos.y + 1.2, p.body.pos.z));
      this.endCombo();
      this.focus = e;
      this.focusTimer = 200;
      if (e.weapon && --e.weapon.durability <= 0) this.breakItem(e.weapon);
    }
    return res;
  }

  // ------------------------------------------------------------- throws
  throwEnemy(e: Enemy, dir: Vec3, kind: ThrowKind): void {
    const power = { shove: 8, toss: 9, vault: 7.5, hip: 9.5 }[kind];
    this.hitstop = 3;
    copy3(e.body.vel, v3(dir.x * power, kind === 'shove' ? 3 : 5, dir.z * power));
    e.body.onGround = false;
    e.body.pos.y += 0.15;
    e.thrownHit.clear();
    e.enter('thrown');
    e.yaw = Math.atan2(-dir.x, -dir.z);
    e.hp = Math.max(0, e.hp - 14);
    e.flash = 6;
    if (e.weapon) this.dropItem(e.weapon);
    if (e.hp <= 0) this.countKo(e);
    this.voice(e, 'fall');
    this.focus = e;
    this.focusTimer = 200;
    this.bumpCombo(`throw-${kind}`);
    this.addStyle(40);
    this.sfx('hitHeavy', 0.7);
  }

  /** A flying enemy bowls over friends and smashes scenery. */
  thrownCollisions(e: Enemy): void {
    const b = e.body;
    for (const o of this.enemies) {
      if (o === e || !o.hittable || e.thrownHit.has(o.id)) continue;
      if (dist2d(b.pos, o.body.pos) > b.r + o.body.r + 0.35 || Math.abs(b.pos.y - o.body.pos.y) > 1.6) continue;
      e.thrownHit.add(o.id);
      this.damageEnemy(o, { ...getMove('haymaker'), id: 'bowl', damage: 16, style: 60 }, b.vel.x, b.vel.z);
      this.popup('STRIKE!', 'style');
    }
    for (const p of this.props) {
      if (p.broken || p.def.kind === 'panel' || e.thrownHit.has(p.id)) continue;
      const c = p.collider;
      const near =
        b.pos.x > c.min.x - 0.6 && b.pos.x < c.max.x + 0.6 && b.pos.z > c.min.z - 0.6 && b.pos.z < c.max.z + 0.6 &&
        b.pos.y < c.max.y + 0.4 && b.pos.y + b.h > c.min.y;
      if (!near) continue;
      e.thrownHit.add(p.id);
      this.hitProp(p, 99, false);
      this.addStyle(30);
      if (e.hp > 0) {
        e.hp = Math.max(0, e.hp - 8);
        if (e.hp <= 0) this.countKo(e);
      }
    }
  }

  // ------------------------------------------------------------- props
  /** Returns true when the blow connected with something solid. */
  hitProp(p: Prop, damage: number, kick: boolean): boolean {
    if (p.broken) return false;
    p.shake = 8;
    if (p.def.kind === 'panel' && !kick) {
      this.sfx('hit', 0.5);
      return true;
    }
    p.hp -= damage;
    this.hitstop = Math.max(this.hitstop, 2);
    if (p.hp > 0) {
      this.sfx('crate', 0.4);
      return true;
    }
    p.broken = true;
    p.collider.enabled = false;
    const mid = v3(p.pos.x, p.pos.y + 0.5, p.pos.z);
    this.fx('splinter', mid);
    this.fx('splinter', mid);
    this.sfx(p.def.kind === 'table' ? 'chair' : 'crate');
    this.shake(0.12);
    this.addStyle(10);
    if (p.def.kind === 'panel') {
      this.sfx('secret');
      this.popup('SECRET ROOM!', 'big');
      this.addStyle(200);
    }
    if (p.def.drop) this.addPickup(p.def.drop, mid, true);
    return true;
  }

  private updateProps(): void {
    for (const p of this.props) {
      if (p.shake > 0) p.shake--;
      if (p.broken || p.def.kind === 'panel') continue;
      const c = p.collider;
      if (p.vy === 0 && this.frame % 6 !== 0) continue;
      c.enabled = false;
      const floor = groundBelow(this.colliders, p.pos.x, p.pos.y + 0.05, p.pos.z, 0.3) ?? p.pos.y;
      c.enabled = true;
      if (p.pos.y - floor > 0.02) {
        p.vy -= 26 * TICK;
        p.pos.y = Math.max(floor, p.pos.y + p.vy * TICK);
      } else {
        if (p.vy < -3) this.sfx('land', 0.6);
        p.vy = 0;
        p.pos.y = floor;
      }
      const h = c.max.y - c.min.y;
      c.min.y = p.pos.y;
      c.max.y = p.pos.y + h;
    }
  }

  // ------------------------------------------------------------- items
  giveItem(i: Item, to: Player | Enemy): void {
    if (to.weapon) this.dropItem(to.weapon);
    i.state = 'held';
    i.holder = to;
    to.weapon = i;
  }

  dropItem(i: Item): void {
    const h = i.holder;
    if (h) {
      h.weapon = null;
      copy3(i.body.pos, h.body.pos);
      i.body.pos.y += 1;
      copy3(i.body.prev, i.body.pos);
    }
    i.holder = null;
    i.state = 'flying';
    i.hitSet.clear();
    i.hitSet.add(-2); // harmless while dropping
    i.spin = 8;
    copy3(i.body.vel, v3((this.rand() - 0.5) * 3, 3.5, (this.rand() - 0.5) * 3));
    i.body.onGround = false;
  }

  throwItem(i: Item, target: Vec3, by: 'player' | 'enemy'): void {
    const h = i.holder;
    if (!h) return;
    h.weapon = null;
    i.holder = null;
    i.state = 'flying';
    i.hitSet.clear();
    if (by === 'enemy') i.hitSet.add(-2);
    const p = i.body.pos;
    copy3(p, h.body.pos);
    p.y += 1.25;
    copy3(i.body.prev, p);
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const d = Math.max(0.5, Math.hypot(dx, dz));
    const speed = 14;
    const time = d / speed;
    copy3(i.body.vel, v3((dx / d) * speed, (target.y + 1 - p.y) / time + 13 * 0.5 * time, (dz / d) * speed));
    i.body.gravityScale = 0.5;
    i.body.onGround = false;
    i.spin = 22;
  }

  private breakItem(i: Item): void {
    if (i.holder) i.holder.weapon = null;
    const at = i.holder ? i.holder.body.pos : i.body.pos;
    this.fx('splinter', v3(at.x, at.y + 0.8, at.z));
    this.sfx(i.kind === 'chair' || i.kind === 'broom' ? 'chair' : 'pot');
    i.holder = null;
    i.state = 'gone';
  }

  private updateItems(): void {
    for (const i of this.items) {
      const b = i.body;
      if (i.state === 'held' && i.holder) {
        copy3(b.prev, b.pos);
        copy3(b.pos, i.holder.body.pos);
        i.yaw = i.holder.yaw;
        continue;
      }
      if (i.state !== 'flying') {
        copy3(b.prev, b.pos);
        continue;
      }
      i.yaw += i.spin * TICK;
      const r = moveBody(b, this.colliders, TICK);
      if (!i.hitSet.has(-2)) {
        for (const e of this.enemies) {
          if (!e.hittable || i.hitSet.has(e.id)) continue;
          if (dist2d(b.pos, e.body.pos) > e.body.r + 0.45) continue;
          if (b.pos.y > e.body.pos.y + e.body.h + 0.2 || b.pos.y + 0.3 < e.body.pos.y) continue;
          i.hitSet.add(e.id);
          const def = WEAPONS[i.kind];
          const like = getMove(def.swing);
          this.damageEnemy(e, { ...like, id: `toss-${i.kind}`, damage: def.throwDamage }, b.vel.x, b.vel.z);
          this.sfx(def.sound);
          b.vel.x *= -0.25;
          b.vel.z *= -0.25;
          b.vel.y = 4;
          b.gravityScale = 1;
          i.durability -= 2;
          if (i.durability <= 0) this.breakItem(i);
          break;
        }
        for (const p of this.props) {
          const c = p.collider;
          if (p.broken || i.hitSet.has(p.id)) continue;
          if (b.pos.x < c.min.x - 0.35 || b.pos.x > c.max.x + 0.35 || b.pos.z < c.min.z - 0.35 || b.pos.z > c.max.z + 0.35) continue;
          if (b.pos.y > c.max.y || b.pos.y + 0.3 < c.min.y) continue;
          i.hitSet.add(p.id);
          this.hitProp(p, 20, false);
        }
      }
      if (b.wall) {
        b.vel.x += b.wall.nx * 3;
        b.vel.z += b.wall.nz * 3;
        i.hitSet.add(-2);
      }
      if (r.landed) {
        i.hitSet.add(-2);
        b.gravityScale = 1;
        if (r.impact > 2.4) {
          b.vel.y = r.impact * 0.42;
          b.onGround = false;
          b.vel.x *= 0.55;
          b.vel.z *= 0.55;
          i.spin *= 0.6;
          this.sfx(i.kind === 'pan' || i.kind === 'pot' ? 'pan' : 'broom', clamp(r.impact / 18, 0.1, 0.5));
        } else {
          copy3(b.vel, v3());
          i.state = 'ground';
          i.spin = 0;
        }
      }
      if (b.pos.y < this.level.killY) i.state = 'gone';
    }
  }

  // ------------------------------------------------------------- pickups
  private updatePickups(): void {
    const p = this.player;
    for (const k of this.pickups) {
      if (k.taken) continue;
      k.age++;
      if (!k.settled) {
        k.vy -= 18 * TICK;
        k.pos.y += k.vy * TICK;
        const floor = (groundBelow(this.colliders, k.pos.x, k.pos.y, k.pos.z) ?? 0) + 0.45;
        if (k.vy < 0 && k.pos.y <= floor) {
          k.pos.y = floor;
          k.settled = true;
        }
      }
      if (k.age < 12 || p.state === 'dead') continue;
      const d = Math.hypot(k.pos.x - p.body.pos.x, k.pos.z - p.body.pos.z);
      const dy = k.pos.y - (p.body.pos.y + p.body.h / 2);
      if (d > 0.95 || Math.abs(dy) > 1.25) continue;
      if (k.kind === 'takeout' && p.hp >= p.maxHp) continue;
      k.taken = true;
      this.collect(k.kind, k.pos);
    }
  }

  private collect(kind: Pickup['kind'], pos: Vec3): void {
    const p = this.player;
    if (kind === 'takeout') {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * TAKEOUT_HEAL);
      this.sfx('heal');
      this.fx('heal', pos);
      this.popup('TAKE-OUT! +80%', 'item');
    } else if (kind === 'dragon') {
      this.stats.dragons++;
      this.sfx('dragon');
      this.fx('sparkle', pos);
      this.popup(`RED DRAGON ${this.stats.dragons}/${DRAGON_TOTAL}`, 'item');
      this.maybeSpawnGold();
    } else {
      this.stats.gold = true;
      this.addStyle(500);
      this.sfx('gold');
      this.fx('goldSparkle', pos);
      this.popup('GOLD DRAGON!', 'big');
    }
  }

  private maybeSpawnGold(): void {
    if (this.stats.dragons < DRAGON_TOTAL || this.goldSpawned) return;
    this.goldSpawned = true;
    this.addPickup('gold', v3(...this.level.goldPos), false);
    this.popup('GOLD DRAGON WAITS AT THE GATE!', 'big');
  }

  /** "All Dragons" cheat. */
  grantAllDragons(): void {
    for (const k of this.pickups) if (k.kind === 'dragon') k.taken = true;
    for (const p of this.props) if (p.def.drop === 'dragon') p.def = { ...p.def, drop: 'takeout' };
    this.stats.dragons = DRAGON_TOTAL;
    this.maybeSpawnGold();
    this.events = this.events.filter((e) => e.type !== 'popup');
  }
}
