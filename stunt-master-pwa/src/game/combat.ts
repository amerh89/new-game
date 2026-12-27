import type {
  AttackKey,
  Button,
  Grade,
  MoveDef,
  RunStats,
  WeaponDef,
  WeaponKind,
} from './types';

/** ~180 ms at 60 Hz: how long a press waits for its turn. */
export const BUFFER_FRAMES = 11;
/** ~280 ms: holding this long turns a tap into a charge attack. */
export const CHARGE_FRAMES = 17;
/** ~220 ms: how long a counter stance can catch a strike. */
export const COUNTER_FRAMES = 13;
export const COUNTER_RECOVERY = 14;
/** A string can still be continued for this long after a move ends. */
export const CHAIN_GRACE = 14;

// ---------------------------------------------------------------- moves
const base: Omit<MoveDef, 'id' | 'name' | 'clip'> = {
  startup: 5,
  active: 4,
  recovery: 10,
  cancelFrom: 9,
  delayFrom: 99,
  damage: 6,
  reach: 1.35,
  width: 0.7,
  y0: 0.2,
  y1: 2.1,
  hitstun: 20,
  knock: 2.2,
  lift: 0,
  hitstop: 2,
  hitClass: 'light',
  lunge: 3,
  style: 10,
  next: {},
};
const move = (id: string, name: string, clip: string, o: Partial<MoveDef>): MoveDef => ({
  ...base,
  ...o,
  id,
  name,
  clip,
});

const list: MoveDef[] = [
  // Square chain
  move('jab', 'Jab', 'jab', { startup: 4, active: 3, recovery: 10, cancelFrom: 8, next: { P: 'cross', K: 'sideKick', dK: 'sideKick', dP: 'cross' } }),
  move('cross', 'Cross', 'cross', {
    startup: 4, active: 3, recovery: 13, cancelFrom: 8, delayFrom: 17, damage: 7,
    next: { P: 'haymaker', K: 'roundhouse', dP: 'elbow', dK: 'sweep' },
  }),
  move('haymaker', 'Haymaker', 'haymaker', {
    startup: 7, active: 4, recovery: 18, cancelFrom: 99, damage: 12, knock: 6, lift: 3.5, knockdown: true,
    hitstop: 4, hitClass: 'heavy', style: 25, lunge: 4,
  }),
  move('elbow', 'Rising Elbow', 'elbow', {
    startup: 6, active: 4, recovery: 16, cancelFrom: 99, damage: 12, launch: true, lift: 8.2, knock: 1,
    hitstop: 4, hitClass: 'heavy', style: 35,
  }),
  // Square-Square-Triangle-Triangle
  move('roundhouse', 'Roundhouse', 'roundhouse', {
    startup: 7, active: 4, recovery: 14, cancelFrom: 11, damage: 10, reach: 1.6, width: 1, knock: 1.6, hitstun: 30,
    hitClass: 'heavy', hitstop: 3, isKick: true, style: 20, next: { K: 'buttBump', dK: 'buttBump', P: 'backfist', dP: 'backfist' },
  }),
  move('buttBump', 'Butt Bump', 'buttBump', {
    startup: 9, active: 5, recovery: 20, cancelFrom: 99, damage: 20, reach: 1.45, width: 1.1, knock: 9, lift: 4.5,
    knockdown: true, hitstop: 5, hitClass: 'heavy', lunge: 5, style: 60,
  }),
  move('sweep', 'Dragon Sweep', 'sweep', {
    startup: 8, active: 6, recovery: 16, cancelFrom: 99, damage: 12, reach: 1.7, radial: true, y1: 1, knock: 3, lift: 4,
    knockdown: true, hitstop: 4, hitClass: 'heavy', isKick: true, lunge: 0, style: 45,
  }),
  // Square-Triangle-Square
  move('sideKick', 'Side Kick', 'sideKick', {
    startup: 6, active: 4, recovery: 15, cancelFrom: 10, delayFrom: 19, damage: 10, reach: 1.65, knock: 1.6, hitstun: 30,
    hitClass: 'heavy', hitstop: 3, isKick: true, style: 20, next: { P: 'backfist', dP: 'elbow', K: 'buttBump', dK: 'sweep' },
  }),
  move('backfist', 'Spinning Backfist', 'backfist', {
    startup: 7, active: 4, recovery: 18, cancelFrom: 99, damage: 15, reach: 1.5, width: 1.1, knock: 7, lift: 4,
    knockdown: true, hitstop: 4, hitClass: 'heavy', style: 45,
  }),
  // Triangle chain
  move('frontKick', 'Front Kick', 'frontKick', {
    startup: 7, active: 4, recovery: 14, cancelFrom: 11, damage: 9, reach: 1.6, knock: 2.6, hitstun: 26,
    hitClass: 'heavy', hitstop: 3, isKick: true, style: 15, next: { K: 'roundhouse2', P: 'backfist', dK: 'roundhouse2', dP: 'backfist' },
  }),
  move('roundhouse2', 'Spin Kick', 'spinKick', {
    startup: 9, active: 5, recovery: 20, cancelFrom: 99, damage: 14, reach: 1.7, width: 1.3, knock: 8, lift: 4,
    knockdown: true, hitstop: 4, hitClass: 'heavy', isKick: true, lunge: 4, style: 30,
  }),
  // Charged moves
  move('stunPunch', 'Stun Punch', 'stunPunch', {
    startup: 20, active: 5, recovery: 16, cancelFrom: 24, damage: 8, reach: 1.9, width: 0.9, knock: 0.6, hitstun: 30,
    dizzy: true, hitstop: 5, hitClass: 'heavy', lunge: 0, style: 30,
  }),
  move('flipKick', 'Flip Kick', 'flipKick', {
    startup: 9, active: 7, recovery: 18, cancelFrom: 99, damage: 11, reach: 1.55, width: 1, y1: 2.8, launch: true, lift: 10.2, knock: 0.7,
    hitstop: 5, hitClass: 'heavy', isKick: true, lunge: 1.5, style: 35,
  }),
  // Movement attacks
  move('jumpKick', 'Jump Kick', 'jumpKick', {
    startup: 4, active: 30, recovery: 4, cancelFrom: 99, damage: 12, reach: 1.4, width: 0.8, y0: -0.6, y1: 1.6, knock: 6, lift: 3.5,
    knockdown: true, hitstop: 4, hitClass: 'heavy', isKick: true, style: 25,
  }),
  move('rollPunch', 'Rolling Uppercut', 'elbow', {
    startup: 4, active: 5, recovery: 16, cancelFrom: 99, damage: 12, launch: true, lift: 8.4, knock: 1.5, hitstop: 4,
    hitClass: 'heavy', lunge: 5, style: 35,
  }),
  move('rollKick', 'Slide Tackle', 'slide', {
    startup: 3, active: 12, recovery: 12, cancelFrom: 99, damage: 10, reach: 1.5, y1: 0.9, knock: 4, lift: 4,
    knockdown: true, hitstop: 4, hitClass: 'heavy', isKick: true, lunge: 8.5, style: 30,
  }),
  move('wallFlip', 'Wall-Run Flip Kick', 'flipKick', {
    startup: 14, active: 14, recovery: 6, cancelFrom: 99, damage: 18, reach: 2.2, width: 1.6, radial: true, y0: -1.8, y1: 2.4, knock: 8, lift: 5,
    knockdown: true, hitstop: 5, hitClass: 'heavy', isKick: true, style: 70,
  }),
  move('counterHit', 'Counter', 'counterHit', {
    startup: 2, active: 5, recovery: 16, cancelFrom: 99, damage: 22, reach: 2.4, width: 1.6, knock: 10, lift: 5,
    knockdown: true, hitstop: 6, hitClass: 'counter', lunge: 3, style: 80,
  }),
  // Weapon swings
  move('panSwing', 'Frying Pan', 'swing', {
    startup: 7, active: 4, recovery: 15, cancelFrom: 14, damage: 18, reach: 1.7, width: 1.1, knock: 6, lift: 3.5, dizzy: true,
    hitstop: 5, hitClass: 'weapon', style: 40,
  }),
  move('broomSwing', 'Broom Sweep', 'swingWide', {
    startup: 8, active: 6, recovery: 15, cancelFrom: 16, damage: 14, reach: 2.6, width: 2, knock: 7, lift: 4, knockdown: true,
    hitstop: 4, hitClass: 'weapon', lunge: 2, style: 40,
  }),
  move('potSwing', 'Cooking Pot', 'overhead', {
    startup: 11, active: 5, recovery: 17, cancelFrom: 18, damage: 24, reach: 1.7, width: 1.1, knock: 5, lift: 3, knockdown: true,
    hitstop: 5, hitClass: 'weapon', style: 45,
  }),
  move('chairSwing', 'Chair Smash', 'overhead', {
    startup: 11, active: 5, recovery: 18, cancelFrom: 18, damage: 22, reach: 2, width: 1.4, knock: 8, lift: 4.5, knockdown: true,
    hitstop: 5, hitClass: 'weapon', style: 45,
  }),
];

export const MOVES: Readonly<Record<string, MoveDef>> = Object.fromEntries(list.map((m) => [m.id, m]));
export const getMove = (id: string): MoveDef => {
  const m = MOVES[id];
  if (!m) throw new Error(`Unknown move: ${id}`);
  return m;
};
export const moveLength = (m: MoveDef): number => m.startup + m.active + m.recovery;
export const isActiveFrame = (m: MoveDef, frame: number): boolean =>
  frame >= m.startup && frame < m.startup + m.active;

export const WEAPONS: Readonly<Record<WeaponKind, WeaponDef>> = {
  pan: { kind: 'pan', name: 'FRYING PAN', durability: 6, swing: 'panSwing', throwDamage: 16, sound: 'pan' },
  broom: { kind: 'broom', name: 'BROOM', durability: 5, swing: 'broomSwing', throwDamage: 12, sound: 'broom' },
  pot: { kind: 'pot', name: 'COOKING POT', durability: 4, swing: 'potSwing', throwDamage: 20, sound: 'pot' },
  chair: { kind: 'chair', name: 'CHAIR', durability: 3, swing: 'chairSwing', throwDamage: 22, sound: 'chair' },
};

// ---------------------------------------------------------------- input buffer
/** Remembers recent presses so a slightly early button still comes out. */
export class InputBuffer {
  private entries: { button: Button; frame: number }[] = [];

  push(button: Button, frame: number): void {
    this.entries.push({ button, frame });
    if (this.entries.length > 8) this.entries.shift();
  }

  private prune(now: number): void {
    this.entries = this.entries.filter((e) => now - e.frame <= BUFFER_FRAMES);
  }

  /** Oldest still-valid press among these buttons, without using it up. */
  peek(now: number, ...buttons: Button[]): Button | null {
    this.prune(now);
    return this.entries.find((e) => buttons.includes(e.button))?.button ?? null;
  }

  take(now: number, ...buttons: Button[]): Button | null {
    this.prune(now);
    const i = this.entries.findIndex((e) => buttons.includes(e.button));
    if (i < 0) return null;
    return this.entries.splice(i, 1)[0]!.button;
  }

  clear(): void {
    this.entries.length = 0;
  }
}

// ---------------------------------------------------------------- charge
/** Fires exactly once when a button has been held long enough. */
export class ChargeTracker {
  frames = 0;
  private fired = false;

  update(held: boolean): boolean {
    if (!held) {
      this.frames = 0;
      this.fired = false;
      return false;
    }
    this.frames++;
    if (!this.fired && this.frames >= CHARGE_FRAMES) {
      this.fired = true;
      return true;
    }
    return false;
  }

  /** Ignore the current hold until the button is released. */
  cancel(): void {
    this.fired = true;
  }
}

// ---------------------------------------------------------------- combo tree
const ROOT: Record<AttackKey, string> = { P: 'jab', K: 'frontKick' };
const keyOf = (b: Button): AttackKey => (b === 'punch' ? 'P' : 'K');

/** Walks the Square/Triangle tree using each move's cancel and delay windows. */
export class ComboMachine {
  current: MoveDef | null = null;
  frame = 0;
  private last: MoveDef | null = null;
  private grace = 0;

  /** Advance one frame. Returns a move when a new one starts this frame. */
  tick(now: number, buffer: InputBuffer): MoveDef | null {
    if (this.current) {
      this.frame++;
      const cur = this.current;
      if (this.frame >= cur.cancelFrom) {
        const next = this.branch(cur, now, buffer, this.frame >= cur.delayFrom);
        if (next) return this.start(next);
      }
      if (this.frame >= moveLength(cur)) {
        this.last = cur;
        this.current = null;
        this.grace = CHAIN_GRACE;
      }
      return null;
    }
    if (this.grace > 0) {
      this.grace--;
      if (this.last) {
        const next = this.branch(this.last, now, buffer, true);
        if (next) return this.start(next);
      }
    } else {
      this.last = null;
    }
    const press = buffer.take(now, 'punch', 'kick');
    return press ? this.start(getMove(ROOT[keyOf(press)])) : null;
  }

  private branch(from: MoveDef, now: number, buffer: InputBuffer, delayed: boolean): MoveDef | null {
    const press = buffer.peek(now, 'punch', 'kick');
    if (!press) return null;
    const key = keyOf(press);
    const id = (delayed ? from.next[`d${key}`] : undefined) ?? from.next[key];
    if (!id) return null;
    buffer.take(now, press);
    return getMove(id);
  }

  /** Force a specific move (charge attacks, weapon swings, roll attacks). */
  start(m: MoveDef): MoveDef {
    this.current = m;
    this.frame = 0;
    this.last = null;
    this.grace = 0;
    return m;
  }

  reset(): void {
    this.current = null;
    this.last = null;
    this.frame = 0;
    this.grace = 0;
  }
}

// ---------------------------------------------------------------- counter
/** Is a strike landing on this stance frame parried? */
export const inCounterWindow = (stanceFrame: number): boolean => stanceFrame >= 0 && stanceFrame < COUNTER_FRAMES;

// ---------------------------------------------------------------- hit test
export interface HitQuery {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** Hitbox (in front of, or around, the attacker) against a target capsule. */
export function hitTest(
  a: HitQuery,
  m: Pick<MoveDef, 'reach' | 'width' | 'y0' | 'y1' | 'radial'>,
  t: { x: number; y: number; z: number; r: number; h: number },
  scale = 1,
): boolean {
  if (a.y + m.y1 * scale < t.y || a.y + m.y0 > t.y + t.h) return false;
  const dx = t.x - a.x;
  const dz = t.z - a.z;
  const reach = m.reach * scale + t.r;
  if (m.radial) return dx * dx + dz * dz <= reach * reach;
  const fx = Math.sin(a.yaw);
  const fz = Math.cos(a.yaw);
  const forward = dx * fx + dz * fz;
  const side = Math.abs(dx * fz - dz * fx);
  return forward > -0.25 && forward <= reach && side <= m.width * scale * 0.5 + t.r;
}

// ---------------------------------------------------------------- style
export const COMBO_TIMEOUT = 2.4;
export const styleMultiplier = (combo: number): number => Math.min(4, 1 + Math.floor(combo / 5) * 0.5);

const PRAISE: readonly [number, string][] = [
  [5, 'NICE!'],
  [10, 'SLICK!'],
  [15, 'WILD!'],
  [20, 'OUTRAGEOUS!'],
  [30, 'STUNT MASTER!'],
];
export const praiseFor = (combo: number): string | null => PRAISE.find(([n]) => n === combo)?.[1] ?? null;

// ---------------------------------------------------------------- grade
export const emptyStats = (totalEnemies = 0): RunStats => ({
  dragons: 0,
  gold: false,
  kos: 0,
  totalEnemies,
  maxCombo: 0,
  style: 0,
  damageTaken: 0,
  livesLost: 0,
  continues: 0,
  counters: 0,
  seconds: 0,
});

/** 0..100 points: dragons 40, knockouts 20, style 15, health 15, time 10, minus lives and continues. */
export function gradeScore(s: RunStats, parSeconds: number): number {
  const dragons = (Math.min(10, s.dragons) / 10) * 40;
  const kos = s.totalEnemies > 0 ? Math.min(1, s.kos / s.totalEnemies) * 20 : 20;
  const style = Math.min(1, s.style / 9000) * 10 + Math.min(1, s.maxCombo / 20) * 5;
  const health = Math.max(0, 1 - s.damageTaken / 300) * 15;
  const time = Math.max(0, Math.min(1, 2 - s.seconds / parSeconds)) * 10;
  const penalty = s.livesLost * 6 + s.continues * 12;
  return Math.round(Math.max(0, Math.min(100, dragons + kos + style + health + time - penalty)));
}

export function computeGrade(s: RunStats, parSeconds: number): Grade {
  const score = gradeScore(s, parSeconds);
  if (score >= 92 && s.dragons >= 10) return 'A+';
  if (score >= 82) return 'A';
  if (score >= 73) return 'B+';
  if (score >= 63) return 'B';
  if (score >= 53) return 'C+';
  if (score >= 40) return 'C';
  return 'D';
}

const ORDER: readonly Grade[] = ['D', 'C', 'C+', 'B', 'B+', 'A', 'A+'];
export const betterGrade = (a: Grade | null, b: Grade): Grade =>
  a !== null && ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b;
