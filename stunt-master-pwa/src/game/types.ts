import type { Line, Speaker } from './voice';

/** Shared data shapes. Nothing in here touches the DOM or Three.js. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export type Tuple3 = readonly [number, number, number];

export const TICK_RATE = 60;
export const TICK = 1 / TICK_RATE;

// ---------------------------------------------------------------- input
export const BUTTONS = [
  'punch',
  'kick',
  'jump',
  'roll',
  'counter',
  'action',
  'strafe',
  'status',
  'pause',
] as const;
export type Button = (typeof BUTTONS)[number];
export type ButtonMap = Record<Button, boolean>;
export type InputDevice = 'touch' | 'keyboard' | 'gamepad';

export function emptyButtons(): ButtonMap {
  return {
    punch: false,
    kick: false,
    jump: false,
    roll: false,
    counter: false,
    action: false,
    strafe: false,
    status: false,
    pause: false,
  };
}

/** One tick of player intent, already rotated from the screen into the world. */
export interface PlayerCommand {
  /** World-space stick direction, length 0..1. */
  mx: number;
  mz: number;
  /** Raw stick "up" (-1..1), used for ladders and ledges. */
  up: number;
  held: ButtonMap;
  pressed: ButtonMap;
}

// ---------------------------------------------------------------- physics
export type RampDir = 'px' | 'nx' | 'pz' | 'nz';

export interface Collider {
  min: Vec3;
  max: Vec3;
  enabled: boolean;
  /** Only solid from above (awnings, scaffolds, fire escapes). */
  oneWay: boolean;
  /** Can be used for wall-to-wall jumps. */
  wallJump: boolean;
  /** Slope rising toward the named direction. */
  ramp: RampDir | null;
  /** Disallow ledge grabs (furniture, crates, gates). */
  noLedge: boolean;
  /** Upward launch speed applied on landing (springy awnings). */
  bounce: number;
  /** How far the collider moved this tick, carried over to riders. */
  delta: Vec3;
}

export interface Body {
  pos: Vec3;
  prev: Vec3;
  vel: Vec3;
  r: number;
  h: number;
  onGround: boolean;
  ground: Collider | null;
  wall: { nx: number; nz: number; collider: Collider } | null;
  /** Seconds left in which a jump still counts after leaving a ledge. */
  coyote: number;
  gravityScale: number;
}

// ---------------------------------------------------------------- combat
export type AttackKey = 'P' | 'K';
export type BranchKey = AttackKey | 'dP' | 'dK';
export type HitClass = 'light' | 'heavy' | 'weapon' | 'counter';

export interface MoveDef {
  id: string;
  name: string;
  /** Pose clip used by the renderer. */
  clip: string;
  /** Frame data at 60 Hz. */
  startup: number;
  active: number;
  recovery: number;
  /** First frame at which a buffered press can branch out. */
  cancelFrom: number;
  /** Presses arriving from this frame on count as "delayed" branches. */
  delayFrom: number;
  damage: number;
  reach: number;
  width: number;
  y0: number;
  y1: number;
  /** Hits all around instead of only in front. */
  radial?: boolean;
  hitstun: number;
  knock: number;
  lift: number;
  hitstop: number;
  hitClass: HitClass;
  isKick?: boolean;
  dizzy?: boolean;
  launch?: boolean;
  knockdown?: boolean;
  /** Forward speed during startup+active (negative = scoot back). */
  lunge: number;
  style: number;
  next: Partial<Record<BranchKey, string>>;
}

export type WeaponKind = 'pan' | 'broom' | 'pot' | 'chair';

export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  durability: number;
  swing: string;
  throwDamage: number;
  sound: SfxId;
}

export type Grade = 'D' | 'C' | 'C+' | 'B' | 'B+' | 'A' | 'A+';

export interface RunStats {
  dragons: number;
  gold: boolean;
  kos: number;
  totalEnemies: number;
  maxCombo: number;
  style: number;
  damageTaken: number;
  livesLost: number;
  continues: number;
  counters: number;
  seconds: number;
}

// ---------------------------------------------------------------- entities
export type PlayerState =
  | 'move'
  | 'air'
  | 'attack'
  | 'charge'
  | 'jumpKick'
  | 'wallCling'
  | 'wallRun'
  | 'roll'
  | 'counter'
  | 'counterHit'
  | 'grab'
  | 'throw'
  | 'pickup'
  | 'tossItem'
  | 'ladder'
  | 'ledge'
  | 'climb'
  | 'hurt'
  | 'down'
  | 'getup'
  | 'dead'
  | 'victory';

export type EnemyState =
  | 'patrol'
  | 'approach'
  | 'seekWeapon'
  | 'pickup'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'hitstun'
  | 'dizzy'
  | 'launched'
  | 'held'
  | 'thrown'
  | 'down'
  | 'getup'
  | 'ko';

export type EnemyKind = 'thug' | 'thug2' | 'redcap' | 'chef';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  damage: number;
  /** Frames of glowing telegraph before the strike. */
  windup: number;
  recover: number;
  reach: number;
  cooldown: number;
  seeksWeapons: boolean;
  scale: number;
  isBoss: boolean;
  /** Damage absorbed before a light hit makes it flinch. */
  poise: number;
}

// ---------------------------------------------------------------- events
export type SfxId =
  | 'whoosh'
  | 'whooshHeavy'
  | 'hit'
  | 'hitHeavy'
  | 'hurt'
  | 'dizzy'
  | 'pan'
  | 'broom'
  | 'pot'
  | 'chair'
  | 'crate'
  | 'dragon'
  | 'gold'
  | 'heal'
  | 'counter'
  | 'click'
  | 'jump'
  | 'land'
  | 'roll'
  | 'throw'
  | 'step'
  | 'splash'
  | 'gate'
  | 'cheat'
  | 'telegraph'
  | 'ko'
  | 'life'
  | 'checkpoint'
  | 'bounce'
  | 'secret'
  | 'clear'
  | 'gameover';

export type FxKind =
  | 'spark'
  | 'sparkHeavy'
  | 'counterFlash'
  | 'dust'
  | 'splinter'
  | 'sparkle'
  | 'goldSparkle'
  | 'heal'
  | 'splash'
  | 'telegraph';

export type GameEvent =
  | { type: 'sfx'; id: SfxId; volume?: number }
  | { type: 'voice'; who: Speaker; line: Line; id: number }
  | { type: 'fx'; kind: FxKind; pos: Vec3 }
  | { type: 'shake'; amount: number }
  | { type: 'popup'; text: string; tone: 'style' | 'item' | 'warn' | 'big' }
  | { type: 'levelClear' }
  | { type: 'gameOver' };

// ---------------------------------------------------------------- level JSON
export type TextureId =
  | 'brick'
  | 'brickDark'
  | 'brickTan'
  | 'graffiti'
  | 'asphalt'
  | 'pavement'
  | 'planks'
  | 'crate'
  | 'barricade'
  | 'tileWall'
  | 'tileFloor'
  | 'kitchenWall'
  | 'metal'
  | 'roof'
  | 'concrete'
  | 'awning'
  | 'awningGreen'
  | 'water'
  | 'panel'
  | 'dumpster'
  | 'redLacquer'
  | 'shutter'
  | 'bakeryFront'
  | 'wallpaper';

export interface SolidDef {
  min: Tuple3;
  max: Tuple3;
  tex?: TextureId;
  topTex?: TextureId;
  /** World units covered by one texture repeat. */
  tile?: number;
  /** Visibility group a camera zone can hide. */
  tag?: string;
  oneWay?: boolean;
  wallJump?: boolean;
  ramp?: RampDir;
  noLedge?: boolean;
  bounce?: number;
  /** Drawn but not solid. */
  ghost?: boolean;
  /** Solid but not drawn. */
  hidden?: boolean;
}

export interface LadderDef {
  x: number;
  z: number;
  y0: number;
  y1: number;
  /** Direction the climber faces. */
  face: 'nz' | 'px' | 'nx';
}

export type DropKind = 'dragon' | 'takeout';
export type PropKind = 'crate' | 'table' | 'barricade' | 'panel';

export interface PropDef {
  kind: PropKind;
  pos: Tuple3;
  drop?: DropKind;
}
export interface WeaponSpawn {
  kind: WeaponKind;
  pos: Tuple3;
  yaw?: number;
}
export interface PickupDef {
  kind: DropKind;
  pos: Tuple3;
}
export interface SwingDef {
  pivot: Tuple3;
  length: number;
  /** Swing angle in radians. */
  amplitude: number;
  period: number;
  size: Tuple3;
}

export interface EnemySpawn {
  kind: EnemyKind;
  pos: Tuple3;
  weapon?: WeaponKind;
}
export interface EncounterDef {
  id: string;
  trigger: { min: Tuple3; max: Tuple3 };
  /** Fighters never leave this area. */
  area: { min: Tuple3; max: Tuple3 };
  waves: EnemySpawn[][];
  /** Jack is confined to the area until every wave is beaten. */
  lock?: boolean;
  /** Gates shut when the fight begins and opened when it ends. */
  closes?: string[];
  opens?: string[];
  attackers: number;
  banner?: string;
}
export interface GateDef {
  id: string;
  min: Tuple3;
  max: Tuple3;
  tex: TextureId;
  closed: boolean;
}
export interface CheckpointDef {
  id: string;
  name: string;
  pos: Tuple3;
  /** Radius within which it activates. */
  r: number;
  /** How many encounters lie before it (they are skipped when starting here). */
  cleared: number;
}
export interface CameraZoneDef {
  id: string;
  min: Tuple3;
  max: Tuple3;
  /** Degrees. Yaw 0 looks toward -Z. */
  yaw: number;
  pitch: number;
  dist: number;
  look: Tuple3;
  /** Rail: the look point is kept inside this box. */
  clampMin: Tuple3;
  clampMax: Tuple3;
  hide?: string[];
}
export interface HintDef {
  id: string;
  min: Tuple3;
  max: Tuple3;
  /** Tokens such as {punch} are swapped for the active device's glyph. */
  text: string;
}
export type DecorDef =
  | { kind: 'lantern'; pos: Tuple3; scale?: number; light?: boolean }
  | { kind: 'lanternRow'; from: Tuple3; to: Tuple3; count: number }
  | { kind: 'arrow'; pos: Tuple3; dir: 'right' | 'up' | 'left' | 'forward'; face: 'z' | 'px' | 'nx' }
  | {
      kind: 'sign';
      pos: Tuple3;
      size: readonly [number, number];
      text: string;
      glyphs?: string;
      color: string;
      ink: string;
      face: 'z' | 'px' | 'nx';
      vertical?: boolean;
      glow?: boolean;
    }
  | { kind: 'window'; pos: Tuple3; size: readonly [number, number]; lit: boolean; face: 'z' | 'px' | 'nx' }
  | { kind: 'door'; pos: Tuple3; size: readonly [number, number]; face: 'z' | 'px' | 'nx' }
  | { kind: 'grate'; pos: Tuple3 }
  | { kind: 'pipe'; pos: Tuple3; height: number }
  | { kind: 'poster'; pos: Tuple3; face: 'z' | 'px' | 'nx'; variant: number }
  | { kind: 'post'; from: Tuple3; to: Tuple3; size: number; tex: TextureId }
  | { kind: 'laundry'; from: Tuple3; to: Tuple3 }
  | { kind: 'shelf'; pos: Tuple3; width: number }
  | { kind: 'stove'; pos: Tuple3 }
  | { kind: 'barrel'; pos: Tuple3 }
  | { kind: 'fan'; pos: Tuple3 }
  | { kind: 'paifang'; pos: Tuple3 }
  | { kind: 'tank'; pos: Tuple3 };

export interface LevelData {
  id: string;
  name: string;
  spawn: Tuple3;
  killY: number;
  parSeconds: number;
  solids: SolidDef[];
  ladders: LadderDef[];
  props: PropDef[];
  weapons: WeaponSpawn[];
  pickups: PickupDef[];
  swings: SwingDef[];
  gates: GateDef[];
  encounters: EncounterDef[];
  checkpoints: CheckpointDef[];
  cameras: CameraZoneDef[];
  hints: HintDef[];
  decor: DecorDef[];
  exit: { min: Tuple3; max: Tuple3; needs: string };
  goldPos: Tuple3;
}
