/**
 * Game rules: scoring, missions, ranks, multiball, ball save, tilt, modes.
 * Pure logic on top of the physics world — no DOM, so it is unit-testable.
 */
import { buildTable, RAMPS, PLUNGER, BLACK_HOLE, LANE_X, BUMPERS, STANDUPS, DROPS, SCOOP, PORTAL, CAPTIVE, inserts, TEXT, currentTable, type TableHandles } from '../table/layout';
import { BALL_RADIUS, type Ball, type Collider, type SensorEvent, type HitEvent, type FlipperHitEvent } from '../physics/world';
import {
  MISSIONS, RANKS, applyGoal, missionDone, goalDone, goalTarget,
  type GoalKind, type MissionProgress,
} from './missions';
import type { Mode, DailyChallenge, GameSummary } from './profile';

export type SfxName =
  | 'flipperUp' | 'flipperDown' | 'bumper' | 'sling' | 'wall' | 'rubber' | 'drop' | 'dropReset'
  | 'standup' | 'spinner' | 'rampEnter' | 'rampMade' | 'orbit' | 'lane' | 'laneComplete'
  | 'holeIn' | 'holeOut' | 'plungerPull' | 'launch' | 'drain' | 'ballSave' | 'missionStart'
  | 'missionComplete' | 'missionFail' | 'promotion' | 'jackpot' | 'superJackpot' | 'extraBall'
  | 'multiball' | 'tiltWarn' | 'tilt' | 'nudge' | 'kickback' | 'skillShot' | 'gate' | 'ballBall'
  | 'combo' | 'lock' | 'flipperHit' | 'rampDrop' | 'bonusTick' | 'gameOver';

export type ShowKind = 'flash' | 'sweepUp' | 'chase' | 'radial';

export type GameEvent =
  | { type: 'sfx'; name: SfxName; vol?: number; x?: number; pitch?: number }
  | { type: 'score'; amount: number; x: number; y: number; label?: string }
  | { type: 'message'; text: string; sub?: string; time?: number; color?: string; priority?: number }
  | { type: 'voice'; text: string }
  | { type: 'fx'; kind: 'bumper' | 'sling' | 'spark' | 'drop' | 'hole' | 'jackpot' | 'kickback' | 'ramp' | 'launch' | 'shockwave' | 'promotion' | 'drain' | 'lane'; x: number; y: number; h?: number; color?: string; power?: number }
  | { type: 'slowmo'; duration: number; scale?: number }
  | { type: 'shake'; amount: number; dir?: number }
  | { type: 'rank'; rank: number }
  | { type: 'missionStart'; name: string }
  | { type: 'missionEnd'; name: string; success: boolean }
  | { type: 'ballLost' }
  | { type: 'gameOver'; summary: GameSummary }
  | { type: 'music'; intensity: number }
  | { type: 'haptic'; ms: number }
  | { type: 'bonus'; lines: { label: string; value: number }[]; total: number; mult: number }
  | { type: 'show'; kind: ShowKind; color: string; duration: number }
  /** a combo shot was made (count 1 opens the window), or the window ran out (ended) */
  | { type: 'combo'; count: number; ended?: boolean };

export type Phase = 'attract' | 'playing' | 'bonus' | 'gameOver';

export interface GameOptions {
  mode: Mode;
  daily?: DailyChallenge;
  campaign?: { rank: number; mission: number; loop: number };
  seed?: number;
}

/** seconds you have after a ramp, orbit or black hole shot to make the next one count as a combo */
export const COMBO_WINDOW = 4;
/** each combo shot scores this times its combo number */
export const COMBO_STEP = 25_000;

export const SCORE = {
  bumper: 2_500,
  sling: 500,
  drop: 5_000,
  dropBank: 50_000,
  standup: 7_500,
  standupBank: 75_000,
  satellite: 25_000,
  spinner: 1_000,
  ramp: 50_000,
  orbit: 40_000,
  blackHole: 25_000,
  lane: 10_000,
  laneComplete: 50_000,
  inlane: 2_000,
  outlane: 5_000,
  skillShot: 500_000,
  jackpot: 1_000_000,
  superJackpot: 3_000_000,
  promotion: 100_000,
  lock: 150_000,
  missionTarget: 5_000,
  captive: 25_000,
  captiveStep: 25_000,
  bumperLevel: 50_000,
  hurryStart: 500_000,
  hurryMin: 100_000,
  frenzyPerBumper: 25_000,
  litRampStart: 100_000,
  litRampStep: 100_000,
  litRampMax: 1_000_000,
  frenzyPerSling: 10_000,
};

/** drop-target bank clears needed to start the frenzy multiball */
const FRENZY_BANKS = 2;
/** bumper and slingshot scoring during the frenzy multiball */
const FRENZY_MULT = 5;
/** seconds both ramps stay lit after every 3rd lit-ramp shot */
const BOTH_RAMPS_TIME = 15;

/** bumper hits per bumper level */
const BUMPER_LEVEL_HITS = 12;
const HURRY_TIME = 20;
/** a lit mission starts by itself after this many seconds of play */
const IDLE_SHOW_EVERY = 6;
const MISSION_AUTOSTART = 25;

const SKILL_WINDOW = 4;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export interface Lights {
  [id: string]: number; // 0 off, 1 on, 2 blinking, 3 fast blink
}

export class Game {
  t: TableHandles;
  opts: GameOptions;
  phase: Phase = 'attract';
  listeners: ((e: GameEvent) => void)[] = [];
  random: () => number;

  // core
  score = 0;
  ballNumber = 0;
  ballsLeft = 0;
  totalBalls = 3;
  extraBallsEarned = 0;
  extraBallLit = false;
  playfieldMult = 1;
  bonusMult = 1;
  bonusCounts = { ramps: 0, orbits: 0, targets: 0, bumpers: 0, missions: 0, spins: 0 };
  rank = 0;
  missionIndex = 0;
  missionLoop = 0;
  mission: MissionProgress | null = null;
  missionReady = false;
  missionCooldown = 0;
  missionsThisGame = 0;
  noDrainMissions = 0;
  /** missions finished in the current loop (indices into MISSIONS) */
  missionsDone = new Set<number>();
  /** index into offeredMissions of the mission the player has picked */
  missionSel = 0;
  missionWait = 0;
  lastSelect = -1;
  bumperLevel = 0;
  bumperLevelHits = 0;
  hurry = 0;
  hurryTime = 0;
  rampsForLock = 0;
  /** the ramp that is lit right now; shooting it scores the lit-ramp value and lights the other one */
  litRamp: 'rampL' | 'rampR' = 'rampL';
  /** what the lit ramp is worth; grows with every lit-ramp shot, back to the start each ball */
  litRampValue = SCORE.litRampStart;
  /** lit-ramp shots this ball in a row; every 3rd lights both ramps for a short bonus window */
  litRampChain = 0;
  /** seconds left when both ramps are lit */
  bothRampsTime = 0;
  jackpotValue = 1_000_000;
  show: { kind: ShowKind; color: string; t: number; duration: number } | null = null;
  /** seconds since the last light show; the table plays a quiet one of its own every few seconds */
  idleShowT = 0;
  idleShowN = 0;

  // table state
  lanes = LANE_X.map(() => false);
  drops = DROPS.map(() => false); // true = down
  dropResetTimer = 0;
  standups = STANDUPS.map(() => false);
  kickbackLit = true;
  kickbackCooldown = 0;
  rampsSinceLock = { rampL: false, rampR: false };
  lockLit = false;
  locks = 0;
  multiball = false;
  /** which multiball is running: 'jackpot' (locks and missions) or 'frenzy' (drop-target banks) */
  multiballKind: 'jackpot' | 'frenzy' | null = null;
  /** points scored since the current multiball started, shown when it ends */
  multiballScore = 0;
  multiballTitle = '';
  /** the super jackpot adds one more ball, once per multiball */
  addABallUsed = false;
  /** drop-target banks cleared toward the next frenzy multiball */
  frenzyBanks = 0;
  /** frenzy jackpot: grows with every pop bumper and slingshot hit, collected at the hole */
  frenzyPot = 0;
  jackpotsLit = { rampL: false, rampR: false };
  superJackpotLit = false;
  ballSaveTime = 0;
  ballSaveGrace = 0;
  shield = 0; // endless mode saves
  skillLane = -1;
  skillTimer = 0;
  comboTimer = 0;
  combo = 0;
  maxCombo = 0;
  spinner = { angle: 0, vel: 0, count: 0 };
  gateAngle = 0;
  orbitGateAngle = 0;
  plungerCharge = 0;
  plungerHeld = false;
  autoLaunchQueue = 0;
  autoLaunchTimer = 0;
  holeBall: Ball | null = null;
  holeTimer = 0;
  holeAnim = 0;
  /** the ball sitting in the mystery scoop (tables that have one) */
  scoopBall: Ball | null = null;
  scoopTimer = 0;
  scoopFlash = 0;
  /** the ball held in the portal (tables that have one) */
  portalBall: Ball | null = null;
  portalTimer = 0;
  portalFlash = 0;
  /** captive ball: hits this ball, how far it is knocked up its lane (0..1) and its value */
  captiveHits = 0;
  captiveKick = 0;
  captiveValue = 0;
  /** mystery awards collected this game */
  mysteries = 0;
  /** scoop visits this game (the mystery is ready on every other one) */
  scoopVisits = 0;
  /** the mystery has lit the extra ball once this game */
  mysteryExtraBall = false;
  /** a ball has left the shooter lane at least once this ball */
  ballInPlay = false;

  // tilt
  tiltMeter = 0;
  tiltWarnings = 0;
  tilted = false;
  nudgeCooldown = 0;
  nudgeOffset = { x: 0, y: 0, vx: 0, vy: 0 };

  // endless
  elapsed = 0;
  ballTime = 0;
  gravityBase: number;
  endlessLevel = 0;

  // stats for this game
  gs = {
    bumpers: 0, slings: 0, ramps: 0, orbits: 0, spins: 0, drops: 0, dropBanks: 0, standups: 0,
    blackHoles: 0, missions: 0, missionsFailed: 0, multiballs: 0, jackpots: 0, superJackpots: 0, litRamps: 0,
    extraBalls: 0, ballSaves: 0, tilts: 0, skillShots: 0, nudges: 0, balls: 0, longestBall: 0,
    missionIds: [] as string[],
  };

  lights: Lights = {};
  rampFlash = { rampL: 0, rampR: 0 };
  bumperFlash = [0, 0, 0, 0, 0];
  slingFlash = [0, 0];
  targetFlash: Record<string, number> = {};
  promotionGlow = 0;
  stuck = new Map<number, number>();
  replayAwarded = false;

  constructor(opts: GameOptions) {
    this.opts = opts;
    const g = 205 * (opts.daily?.modifier.gravity ?? 1);
    this.gravityBase = g;
    this.t = buildTable(g);
    this.random = rng(opts.seed ?? (Date.now() & 0xffffffff));
    const boost = opts.daily?.modifier.flipperBoost ?? 1;
    for (const f of [this.t.flipL, this.t.flipR]) f.speedUp *= boost;
    this.t.world.listener = {
      onHit: (e) => this.onHit(e),
      onFlipperHit: (e) => this.onFlipperHit(e),
      onSensor: (e) => this.onSensor(e),
      onBallBall: (_a, _b, s) => s > 25 && this.emit({ type: 'sfx', name: 'ballBall', vol: Math.min(1, s / 200) }),
    };
  }

  on(fn: (e: GameEvent) => void) {
    this.listeners.push(fn);
  }

  emit(e: GameEvent) {
    for (const l of this.listeners) l(e);
  }

  get world() {
    return this.t.world;
  }

  get rankName() {
    return RANKS[this.rank];
  }

  get ballsInPlay() {
    return this.world.balls.filter((b) => b.active).length;
  }

  // -------------------------------------------------------------------------
  // lifecycle
  // -------------------------------------------------------------------------

  start() {
    const o = this.opts;
    this.phase = 'playing';
    this.score = 0;
    this.totalBalls = o.mode === 'endless' ? 1 : 3;
    this.ballsLeft = this.totalBalls;
    this.ballNumber = 0;
    this.rank = o.mode === 'campaign' ? o.campaign?.rank ?? 0 : 0;
    this.missionIndex = o.mode === 'campaign' ? o.campaign?.mission ?? 0 : 0;
    this.missionLoop = o.mode === 'campaign' ? o.campaign?.loop ?? 0 : 0;
    this.mission = null;
    this.missionsDone = new Set(Array.from({ length: this.missionIndex % MISSIONS.length }, (_, i) => i));
    this.missionSel = 0;
    this.missionReady = true;
    this.missionWait = 0;
    this.kickbackLit = true;
    this.elapsed = 0;
    this.emit({ type: 'rank', rank: this.rank });
    const welcome =
      o.mode === 'campaign' ? `Welcome back, ${RANKS[this.rank]}.` :
      o.mode === 'endless' ? TEXT.voiceEndless :
      o.mode === 'daily' ? `Daily challenge. ${o.daily?.modifier.name}.` :
      TEXT.voiceWelcome;
    this.emit({ type: 'voice', text: welcome });
    this.newBall();
  }

  private newBall() {
    this.ballNumber++;
    this.gs.balls++;
    this.ballTime = 0;
    this.tilted = false;
    this.tiltMeter = 0;
    this.tiltWarnings = 0;
    this.t.flipL.enabled = this.t.flipR.enabled = true;
    this.playfieldMult = this.opts.daily?.modifier.startMultiplier ?? 1;
    this.bonusMult = 1;
    this.bonusCounts = { ramps: 0, orbits: 0, targets: 0, bumpers: 0, missions: 0, spins: 0 };
    this.lanes = LANE_X.map(() => false);
    this.combo = 0;
    this.comboTimer = 0;
    this.litRampValue = SCORE.litRampStart;
    this.litRampChain = 0;
    this.bothRampsTime = 0;
    this.ballInPlay = false;
    this.ballSaveTime = 0;
    this.skillLane = Math.floor(this.random() * LANE_X.length);
    this.skillTimer = 0;
    this.feedBall();
    const label = this.opts.mode === 'endless' ? TEXT.endless : `BALL ${this.ballNumber}`;
    this.emit({ type: 'message', text: label, sub: 'HOLD LAUNCH TO CHARGE · RELEASE TO FIRE', time: 2.5 });
    this.emit({ type: 'music', intensity: this.musicIntensity() });
  }

  /** place a new ball on the plunger */
  feedBall(): Ball {
    const b = this.world.createBall(PLUNGER.laneX, PLUNGER.restY + BALL_RADIUS + 0.01);
    this.world.placeBall(b, PLUNGER.laneX, PLUNGER.restY + BALL_RADIUS + 0.01);
    return b;
  }

  /** a ball is waiting on the plunger for the player to launch it (not an auto-launch) */
  get manualPlunge() {
    return this.phase === 'playing' && !!this.laneBall() && this.pendingAutoFire.length === 0 && this.autoLaunchQueue === 0 && this.ballsInPlay === 1;
  }

  ballInLane(b: Ball) {
    return b.x > 49.6 && b.y < 79 && b.layer === 0;
  }

  laneBall(): Ball | undefined {
    return this.world.balls.find((b) => b.active && !b.captured && this.ballInLane(b) && b.y < 14);
  }

  // -------------------------------------------------------------------------
  // input
  // -------------------------------------------------------------------------

  setFlipper(side: 'L' | 'R', pressed: boolean) {
    const f = side === 'L' ? this.t.flipL : this.t.flipR;
    if (f.pressed === pressed) return;
    f.pressed = pressed;
    if (this.phase !== 'playing' || this.tilted) return;
    this.emit({ type: 'sfx', name: pressed ? 'flipperUp' : 'flipperDown', x: side === 'L' ? -0.4 : 0.4 });
    if (pressed) {
      this.emit({ type: 'haptic', ms: 12 });
      // lane change: rotate lit NAV lanes (classic rule)
      if (this.lanes.some((l) => l) && !this.lanes.every((l) => l)) {
        this.lanes = side === 'L' ? [...this.lanes.slice(1), this.lanes[0]] : [this.lanes[this.lanes.length - 1], ...this.lanes.slice(0, -1)];
      }
    }
  }

  setPlunger(charging: boolean, amount?: number) {
    if (this.phase !== 'playing') return;
    if (charging) {
      if (!this.plungerHeld) this.emit({ type: 'sfx', name: 'plungerPull' });
      this.plungerHeld = true;
      if (amount !== undefined) this.plungerCharge = Math.max(0, Math.min(1, amount));
    } else if (this.plungerHeld) {
      this.plungerHeld = false;
      this.release(this.plungerCharge);
    }
  }

  private release(charge: number) {
    const pl = this.world.plunger!;
    const speed = 70 + charge * 270;
    pl.vy = speed;
    this.plungerCharge = 0;
    if (charge > 0.1) {
      this.emit({ type: 'sfx', name: 'launch', vol: 0.4 + charge * 0.6 });
      if (this.laneBall()) this.emit({ type: 'fx', kind: 'launch', x: PLUNGER.laneX, y: 8, power: charge });
    }
  }

  nudge(dir: -1 | 1 | 0) {
    if (this.phase !== 'playing' || this.nudgeCooldown > 0) return;
    this.nudgeCooldown = 0.35;
    this.gs.nudges++;
    const ix = dir * 26, iy = 14;
    for (const b of this.world.balls) {
      if (!b.active || b.captured || this.ballInLane(b)) continue;
      b.vx += ix * (0.7 + this.random() * 0.3);
      b.vy += iy * (0.7 + this.random() * 0.3);
    }
    this.nudgeOffset.vx += -dir * 14;
    this.nudgeOffset.vy += 10;
    this.emit({ type: 'sfx', name: 'nudge' });
    this.emit({ type: 'shake', amount: 0.6, dir });
    this.emit({ type: 'haptic', ms: 30 });
    if (this.tilted) return;
    this.tiltMeter += 0.42;
    if (this.tiltMeter > 1) {
      this.tiltWarnings++;
      this.tiltMeter = 0.55;
      if (this.tiltWarnings >= 3) this.doTilt();
      else {
        this.emit({ type: 'message', text: 'DANGER', sub: `TILT WARNING ${this.tiltWarnings}/2`, time: 1.5, color: '#ff3b5c', priority: 2 });
        this.emit({ type: 'sfx', name: 'tiltWarn' });
        this.emit({ type: 'voice', text: 'Danger.' });
      }
    }
  }

  private doTilt() {
    this.tilted = true;
    this.gs.tilts++;
    this.t.flipL.enabled = this.t.flipR.enabled = false;
    this.t.flipL.pressed = this.t.flipR.pressed = false;
    this.ballSaveTime = 0;
    this.shield = 0;
    this.kickbackLit = false;
    this.emit({ type: 'message', text: 'TILT', sub: 'FLIPPERS DISABLED', time: 4, color: '#ff3b5c', priority: 3 });
    this.emit({ type: 'sfx', name: 'tilt' });
    this.emit({ type: 'voice', text: 'Tilt.' });
    this.emit({ type: 'music', intensity: 0 });
    if (this.mission) this.failMission('TILT');
  }

  // -------------------------------------------------------------------------
  // scoring helpers
  // -------------------------------------------------------------------------

  addScore(base: number, x: number, y: number, label?: string) {
    if (this.tilted || this.phase !== 'playing') return 0;
    const amount = Math.round(base * this.playfieldMult * (this.multiball ? 2 : 1));
    this.score += amount;
    if (this.multiball) this.multiballScore += amount;
    if (amount >= 1000) this.emit({ type: 'score', amount, x, y, label });
    if (!this.replayAwarded && this.opts.mode !== 'endless' && this.score >= 5_000_000) {
      this.replayAwarded = true;
      this.awardExtraBall('REPLAY');
    }
    return amount;
  }

  private comboShot(x: number, y: number) {
    if (this.comboTimer > 0) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (this.combo >= 2) {
        this.addScore(COMBO_STEP * this.combo, x, y, `COMBO x${this.combo}`);
        this.emit({ type: 'sfx', name: 'combo', pitch: 1 + this.combo * 0.08 });
        if (this.combo === 3) this.emit({ type: 'voice', text: 'Combo!' });
        if (this.combo >= 4) this.slowmo(0.7);
      }
    } else this.combo = 1;
    this.comboTimer = COMBO_WINDOW;
    this.emit({ type: 'combo', count: this.combo });
  }

  /** share of the combo window still left, 1 right after a shot down to 0 */
  get comboLeft() {
    return this.combo > 0 ? Math.max(0, Math.min(1, this.comboTimer / COMBO_WINDOW)) : 0;
  }

  /** what the next combo shot would score right now */
  get comboNext() {
    return Math.round(COMBO_STEP * (this.combo + 1) * this.playfieldMult * (this.multiball ? 2 : 1));
  }

  slowmo(duration: number) {
    this.emit({ type: 'slowmo', duration });
  }

  lightShow(kind: ShowKind, color: string, duration = 1.2) {
    this.show = { kind, color, t: 0, duration };
    this.emit({ type: 'show', kind, color, duration });
  }

  /** the (up to) three missions on offer: the first unfinished ones, the secret one last */
  get offeredMissions(): number[] {
    const out: number[] = [];
    const finalIdx = MISSIONS.length - 1;
    for (let i = 0; i < finalIdx && out.length < 3; i++) if (!this.missionsDone.has(i)) out.push(i);
    if (out.length === 0) out.push(finalIdx);
    return out;
  }

  private missionEvent(kind: GoalKind, n = 1) {
    if (!this.mission || this.tilted) return;
    const m = this.mission;
    const before = m.def.goals.map((_, i) => goalDone(m, i));
    const counts = [...m.counts];
    if (applyGoal(m, kind, n)) {
      const idx = m.def.goals.findIndex((_, i) => !before[i] && goalDone(m, i));
      if (missionDone(m)) this.completeMission();
      else if (idx >= 0) {
        this.emit({ type: 'message', text: m.def.goals[idx].label.toUpperCase(), sub: 'OBJECTIVE COMPLETE', time: 1.6, color: m.def.color });
        this.emit({ type: 'sfx', name: 'laneComplete' });
      } else {
        // show progress on every step, so each hit visibly counts
        const i = m.counts.findIndex((c, k) => c !== counts[k]);
        if (i >= 0) {
          const left = goalTarget(m, i) - m.counts[i];
          this.emit({ type: 'message', text: `${m.def.goals[i].label.toUpperCase()} ${m.counts[i]}/${goalTarget(m, i)}`, sub: `${left} TO GO`, time: 0.9, color: m.def.color, priority: 0 });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // physics callbacks
  // -------------------------------------------------------------------------

  private onFlipperHit(e: FlipperHitEvent) {
    if (e.speed > 25) this.emit({ type: 'sfx', name: 'flipperHit', vol: Math.min(1, e.speed / 250), x: e.ball.x / 27 - 1 });
  }

  private onHit(e: HitEvent) {
    const c = e.collider;
    const b = e.ball;
    const pan = b.x / 27 - 1;
    switch (c.tag) {
      case 'bumper': {
        const i = +c.id.slice(-1);
        this.bumperFlash[i] = 1;
        this.gs.bumpers++;
        this.bonusCounts.bumpers++;
        this.addScore(SCORE.bumper * (1 + this.bumperLevel) * (this.opts.daily?.modifier.bumperMult ?? 1) * this.frenzyMult(), (c as { x: number }).x, (c as { y: number }).y);
        this.growFrenzyPot(SCORE.frenzyPerBumper);
        if (!this.tilted && ++this.bumperLevelHits >= BUMPER_LEVEL_HITS) {
          this.bumperLevelHits = 0;
          if (this.bumperLevel < 5) this.bumperLevel++;
          this.addScore(SCORE.bumperLevel * this.bumperLevel, BUMPERS[2].x, BUMPERS[2].y + 4, 'BUMPERS UP');
          this.emit({ type: 'message', text: `BUMPERS LEVEL ${this.bumperLevel + 1}`, sub: `${(SCORE.bumper * (1 + this.bumperLevel)).toLocaleString('en-US')} PER HIT`, time: 1.8, color: '#ff9a2e', priority: 1 });
          this.emit({ type: 'sfx', name: 'laneComplete' });
          this.lightShow('radial', '#ff9a2e', 1);
        }
        this.emit({ type: 'sfx', name: 'bumper', vol: 1, x: pan, pitch: 0.9 + i * 0.08 });
        this.emit({ type: 'fx', kind: 'bumper', x: b.x - e.nx * BALL_RADIUS, y: b.y - e.ny * BALL_RADIUS, color: i >= 3 ? '#ff9a2e' : '#29e3ff' });
        this.emit({ type: 'haptic', ms: 18 });
        this.missionEvent('bumper');
        break;
      }
      case 'sling':
        if (e.kicked) {
          const i = c.id === 'slingL' ? 0 : 1;
          this.slingFlash[i] = 1;
          this.gs.slings++;
          this.addScore(SCORE.sling * this.frenzyMult(), b.x, b.y);
          this.growFrenzyPot(SCORE.frenzyPerSling);
          this.emit({ type: 'sfx', name: 'sling', x: pan });
          this.emit({ type: 'fx', kind: 'sling', x: b.x - e.nx * BALL_RADIUS, y: b.y - e.ny * BALL_RADIUS, color: '#ff3df2' });
          this.missionEvent('sling');
        } else this.emit({ type: 'sfx', name: 'rubber', vol: Math.min(1, e.speed / 150), x: pan });
        break;
      case 'drop':
        this.hitDrop(c, b);
        break;
      case 'standup': {
        const i = +c.id.slice(-1);
        this.targetFlash[c.id] = 1;
        this.gs.standups++;
        this.bonusCounts.targets++;
        this.addScore(SCORE.standup, b.x, b.y);
        this.emit({ type: 'sfx', name: 'standup', x: pan });
        this.emit({ type: 'fx', kind: 'spark', x: b.x - e.nx * BALL_RADIUS, y: b.y - e.ny * BALL_RADIUS, color: '#5affc8' });
        this.missionEvent('standup');
        if (!this.standups[i]) {
          this.standups[i] = true;
          if (this.standups.every((s) => s)) {
            this.standups = STANDUPS.map(() => false);
            this.addScore(SCORE.standupBank, 10, STANDUPS[1].cy, TEXT.standupBank);
            this.emit({ type: 'message', text: TEXT.standupBank, sub: `BONUS ${Math.min(6, this.bonusMult + 1)}X`, time: 2, color: '#5affc8' });
            this.bonusMult = Math.min(6, this.bonusMult + 1);
            this.emit({ type: 'sfx', name: 'laneComplete' });
            this.lightShow('chase', '#5affc8', 1);
            this.lightLock();
            this.missionEvent('standupBank');
          }
        }
        break;
      }
      case 'satellite':
        this.targetFlash['satellite'] = 1;
        this.addScore(SCORE.satellite, b.x, b.y);
        this.emit({ type: 'sfx', name: 'standup', x: pan, pitch: 1.3 });
        this.emit({ type: 'fx', kind: 'spark', x: b.x - e.nx * BALL_RADIUS, y: b.y - e.ny * BALL_RADIUS, color: '#8cff5a' });
        this.missionEvent('satellite');
        break;
      case 'captive': {
        if (e.speed < 25) break;
        this.captiveKick = Math.min(1, Math.max(this.captiveKick, e.speed / 260));
        this.targetFlash['captive'] = 1;
        this.captiveValue = Math.min(250_000, (this.captiveValue || SCORE.captive) + (this.captiveHits ? SCORE.captiveStep : 0));
        this.captiveHits++;
        const name = CAPTIVE?.name ?? 'CAPTIVE BALL';
        this.addScore(this.captiveValue, b.x, b.y + 3, name);
        this.emit({ type: 'sfx', name: 'ballBall', vol: Math.min(1, e.speed / 160) });
        this.emit({ type: 'fx', kind: 'bumper', x: b.x, y: b.y + 1.5, color: '#bfe9ff' });
        if (!this.tilted && this.captiveHits % 3 === 0) {
          if (!this.multiball && !this.lockLit) this.lightLock();
          else this.emit({ type: 'message', text: name, sub: `${this.captiveValue.toLocaleString('en-US')} A HIT`, time: 1.4, color: '#bfe9ff' });
        }
        this.missionEvent('satellite');
        break;
      }
      case 'missionTarget': {
        const i = +c.id.slice(-1);
        this.targetFlash[c.id] = 1;
        this.addScore(SCORE.missionTarget, b.x, b.y);
        this.emit({ type: 'sfx', name: 'standup', x: pan, pitch: 1.15 });
        this.emit({ type: 'fx', kind: 'spark', x: b.x - e.nx * BALL_RADIUS, y: b.y - e.ny * BALL_RADIUS, color: '#ffcf3a' });
        if (this.mission) this.missionEvent('target');
        else if (this.missionReady && !this.tilted && this.elapsed - this.lastSelect > 0.6) {
          this.lastSelect = this.elapsed;
          const offer = this.offeredMissions;
          this.missionSel = (this.missionSel + (i === 0 ? offer.length - 1 : 1)) % offer.length;
          const def = MISSIONS[offer[this.missionSel]];
          this.missionWait = 0;
          this.emit({ type: 'message', text: def.secret && this.rank < 8 ? 'CLASSIFIED' : def.name.toUpperCase(), sub: `${def.brief.toUpperCase()} · ${TEXT.hole} STARTS`, time: 2.4, color: def.color, priority: 1 });
        }
        break;
      }
      case 'gate':
        break;
      case 'post':
      case 'rubber':
      case 'slingBody':
        if (e.speed > 20) this.emit({ type: 'sfx', name: 'rubber', vol: Math.min(1, e.speed / 180), x: pan });
        break;
      default:
        if (e.speed > 18) {
          this.emit({ type: 'sfx', name: b.layer > 0 ? 'rampDrop' : 'wall', vol: Math.min(1, e.speed / 260), x: pan });
          if (e.speed > 140) this.emit({ type: 'fx', kind: 'spark', x: b.x - e.nx * BALL_RADIUS, y: b.y - e.ny * BALL_RADIUS, h: this.world.rampInfo(b).h, color: '#ffd28a', power: e.speed / 300 });
        }
    }
  }

  private hitDrop(c: Collider, b: Ball) {
    const i = +c.id.slice(-1);
    if (this.drops[i]) return;
    this.drops[i] = true;
    c.enabled = false;
    this.gs.drops++;
    this.bonusCounts.targets++;
    this.addScore(SCORE.drop, b.x, b.y);
    this.emit({ type: 'sfx', name: 'drop', x: b.x / 27 - 1 });
    this.emit({ type: 'fx', kind: 'drop', x: (c as { ax: number }).ax, y: (c as { ay: number }).ay, color: '#ff7a2f' });
    this.missionEvent('drop');
    if (this.drops.every((d) => d)) {
      this.gs.dropBanks++;
      this.addScore(SCORE.dropBank, DROPS[1].cx - 2, DROPS[1].cy, TEXT.dropBank);
      this.kickbackLit = true;
      this.hurry = SCORE.hurryStart * (1 + this.missionLoop);
      this.hurryTime = HURRY_TIME;
      this.emit({ type: 'message', text: 'HURRY-UP', sub: `SHOOT THE ${TEXT.hole} FOR ${this.hurry.toLocaleString('en-US')}`, time: 2.4, color: '#ff7a2f', priority: 2 });
      this.emit({ type: 'voice', text: 'Hurry up!' });
      this.lightShow('sweepUp', '#ff7a2f', 1.2);
      this.emit({ type: 'sfx', name: 'laneComplete' });
      this.emit({ type: 'fx', kind: 'shockwave', x: 46, y: 43, color: '#ff7a2f' });
      this.dropResetTimer = 1.6;
      if (!this.multiball) {
        if (++this.frenzyBanks >= FRENZY_BANKS) {
          this.frenzyBanks = 0;
          this.startFrenzy();
        } else {
          const left = FRENZY_BANKS - this.frenzyBanks;
          this.emit({ type: 'message', text: TEXT.dropBank, sub: `${left} MORE FOR ${TEXT.frenzy}`, time: 1.6, color: '#ff7a2f' });
        }
      }
      this.missionEvent('dropBank');
    }
  }

  private resetDrops() {
    // never raise a target into a ball
    for (let i = 0; i < this.t.drops.length; i++) {
      const c = this.t.drops[i];
      for (const b of this.world.balls) {
        const d = Math.hypot(b.x - (c.ax + c.bx) / 2, b.y - (c.ay + c.by) / 2);
        if (d < 4) return false;
      }
    }
    this.drops = DROPS.map(() => false);
    for (const c of this.t.drops) c.enabled = true;
    this.emit({ type: 'sfx', name: 'dropReset' });
    return true;
  }

  private onSensor(e: SensorEvent) {
    const s = e.sensor;
    const b = e.ball;
    const id = s.id;
    // ramp layer transitions (physical: the ball climbs onto / drops off the ramp)
    if (id === 'rampLEnter' || id === 'rampREnter') {
      const r = RAMPS.find((r) => id.startsWith(r.id))!;
      b.layer = e.dir > 0 ? r.layer : 0;
      if (e.dir > 0) {
        this.emit({ type: 'sfx', name: 'rampEnter', x: b.x / 27 - 1 });
        const rid = r.id as 'rampL' | 'rampR';
        this.rampFlash[rid] = Math.max(this.rampFlash[rid], 0.6);
      }
      return;
    }
    if (id === 'rampLExit' || id === 'rampRExit') {
      if (e.dir > 0) {
        b.layer = 0;
        const rid = id === 'rampLExit' ? 'rampL' : 'rampR';
        this.rampMade(rid, b);
        // some ramps drop the ball straight into a scoop or the portal at their end
        const feeds = currentTable.rampFeeds?.[rid];
        if (feeds === 'portal' && PORTAL && !this.portalBall) this.enterPortal(b, 0);
        else if (feeds === 'scoop' && SCOOP && !this.scoopBall) this.enterScoop(b, 0);
      }
      return;
    }
    if (id === 'drain') {
      if (e.dir > 0) this.drain(b);
      return;
    }
    if (this.phase !== 'playing') return;
    switch (id) {
      case 'plungeExit':
        if (e.dir > 0) {
          if (!this.ballInPlay) {
            this.ballInPlay = true;
            const save = this.opts.daily?.modifier.ballSave ?? (this.ballNumber <= 1 ? 15 : 10);
            if (!this.multiball) this.ballSaveTime = Math.max(this.ballSaveTime, save);
            this.skillTimer = SKILL_WINDOW;
          }
        }
        break;
      case 'lane0':
      case 'lane1':
      case 'lane2':
      case 'lane3': {
        const i = +id.slice(-1);
        this.emit({ type: 'sfx', name: 'lane', x: LANE_X[i] / 27 - 1 });
        this.emit({ type: 'fx', kind: 'lane', x: LANE_X[i], y: 94.5, color: '#4cc9ff' });
        if (this.skillTimer > 0 && i === this.skillLane) {
          this.skillTimer = 0;
          this.gs.skillShots++;
          this.addScore(SCORE.skillShot, LANE_X[i], 95, 'SKILL SHOT');
          this.emit({ type: 'message', text: 'SKILL SHOT', sub: '500,000', time: 2.2, color: '#ffcf3a', priority: 2 });
          this.emit({ type: 'sfx', name: 'skillShot' });
          this.emit({ type: 'voice', text: 'Skill shot!' });
          this.slowmo(0.9);
        }
        this.skillTimer = 0;
        this.addScore(SCORE.lane, LANE_X[i], 94);
        this.missionEvent('lane');
        if (!this.lanes[i]) {
          this.lanes[i] = true;
          if (this.lanes.every((l) => l)) {
            this.lanes = LANE_X.map(() => false);
            this.addScore(SCORE.laneComplete, 25, 92, TEXT.lanes);
            if (this.playfieldMult < 5) {
              this.playfieldMult++;
              this.emit({ type: 'message', text: `${this.playfieldMult}X MULTIPLIER`, sub: `${TEXT.lanes} COMPLETE`, time: 2, color: '#ffcf3a' });
              this.emit({ type: 'voice', text: `Multiplier ${this.playfieldMult} x.` });
            } else {
              this.emit({ type: 'message', text: TEXT.lanes, sub: 'MAX MULTIPLIER', time: 1.5, color: '#ffcf3a' });
            }
            this.emit({ type: 'sfx', name: 'laneComplete' });
          }
        }
        break;
      }
      case 'inlaneL':
      case 'inlaneR':
        if (e.dir > 0) {
          this.addScore(SCORE.inlane, b.x, b.y);
          this.emit({ type: 'sfx', name: 'lane', vol: 0.5, x: b.x / 27 - 1, pitch: 0.8 });
        }
        break;
      case 'outlaneL':
      case 'outlaneR':
        this.addScore(SCORE.outlane, b.x, b.y);
        this.emit({ type: 'sfx', name: 'lane', vol: 0.5, x: b.x / 27 - 1, pitch: 0.6 });
        break;
      case 'kickback':
        if (b.vy < 0 && this.kickbackLit && this.kickbackCooldown <= 0 && !this.tilted) {
          this.kickbackLit = false;
          this.kickbackCooldown = 1;
          b.vx = 4;
          b.vy = 275;
          b.spin = 0;
          this.emit({ type: 'sfx', name: 'kickback' });
          this.emit({ type: 'fx', kind: 'kickback', x: b.x, y: b.y, color: '#ffcf3a' });
          this.emit({ type: 'message', text: 'KICKBACK', sub: 'BALL SAVED', time: 1.4, color: '#ffcf3a' });
          this.emit({ type: 'shake', amount: 0.4 });
        }
        break;
      case 'spinner': {
        const v = Math.min(80, e.speed * 0.22);
        this.spinner.vel = Math.max(this.spinner.vel, v) * (e.dir > 0 ? 1 : -1);
        break;
      }
      case 'orbitL':
        if (e.dir > 0) b.orbitArmed = this.world.time;
        break;
      case 'orbitR':
        if (e.dir < 0 && b.orbitArmed !== undefined && this.world.time - b.orbitArmed < 3) {
          b.orbitArmed = undefined;
          this.orbitMade(b);
        }
        break;
      case 'blackHole':
        this.enterHole(b, e.speed);
        break;
      case 'scoop':
        this.enterScoop(b, e.speed);
        break;
      case 'portal':
        this.enterPortal(b, e.speed);
        break;
    }
  }

  private rampMade(id: 'rampL' | 'rampR', b: Ball) {
    if (this.tilted) return;
    this.rampFlash[id] = 1;
    this.gs.ramps++;
    this.bonusCounts.ramps++;
    const name = id === 'rampL' ? RAMPS[0].name : RAMPS[1].name;
    const color = id === 'rampL' ? RAMPS[0].color : RAMPS[1].color;
    this.addScore(SCORE.ramp * (this.opts.daily?.modifier.rampMult ?? 1), b.x, b.y, name);
    this.emit({ type: 'sfx', name: 'rampMade', x: b.x / 27 - 1, pitch: id === 'rampL' ? 1 : 1.12 });
    this.emit({ type: 'fx', kind: 'ramp', x: b.x, y: b.y, h: 2, color });
    this.comboShot(b.x, b.y);
    if (this.multiball && this.jackpotsLit[id]) {
      this.jackpotsLit[id] = false;
      this.gs.jackpots++;
      const got = this.addScore(this.jackpotValue, b.x, b.y, 'JACKPOT');
      this.jackpotValue += 250_000;
      this.emit({ type: 'message', text: 'JACKPOT', sub: got.toLocaleString('en-US'), time: 2.2, color: '#ff3df2', priority: 2 });
      this.lightShow('flash', '#ff3df2', 1.2);
      this.emit({ type: 'sfx', name: 'jackpot' });
      this.emit({ type: 'voice', text: 'Jackpot!' });
      this.emit({ type: 'fx', kind: 'jackpot', x: b.x, y: b.y, color: '#ff3df2' });
      this.slowmo(0.8);
      this.missionEvent('jackpot');
      if (!this.jackpotsLit.rampL && !this.jackpotsLit.rampR) {
        this.superJackpotLit = true;
        this.emit({ type: 'message', text: 'SUPER JACKPOT LIT', sub: `SHOOT THE ${this.lockShot}`, time: 2.5, color: '#ffcf3a' });
      }
    } else if (!this.multiball && this.isRampLit(id)) {
      this.litRampShot(id, b, name, color);
    } else {
      this.emit({ type: 'message', text: name, sub: `${this.gs.ramps} RAMP${this.gs.ramps === 1 ? '' : 'S'}`, time: 1.2, color });
    }
    // lock lighting: both ramps
    if (!this.multiball && !this.lockLit && ++this.rampsForLock >= 2) this.lightLock();
    this.lightShow('sweepUp', color, 0.8);
    this.missionEvent(id);
  }

  /** a ramp is lit when it is the lit ramp, or while both ramps are lit */
  isRampLit(id: 'rampL' | 'rampR') {
    return !this.multiball && (this.litRamp === id || this.bothRampsTime > 0);
  }

  private litRampShot(id: 'rampL' | 'rampR', b: Ball, name: string, color: string) {
    const got = this.addScore(this.litRampValue, b.x, b.y, `LIT ${name}`);
    this.gs.litRamps++;
    this.litRampValue = Math.min(SCORE.litRampMax, this.litRampValue + SCORE.litRampStep);
    const other: 'rampL' | 'rampR' = id === 'rampL' ? 'rampR' : 'rampL';
    const otherName = other === 'rampL' ? RAMPS[0].name : RAMPS[1].name;
    this.litRamp = other;
    this.rampFlash[id] = 1.6;
    this.emit({ type: 'sfx', name: 'laneComplete' });
    this.lightShow('sweepUp', color, 1.1);
    if (this.bothRampsTime <= 0 && ++this.litRampChain % 3 === 0) {
      this.bothRampsTime = BOTH_RAMPS_TIME;
      this.emit({ type: 'message', text: 'BOTH RAMPS LIT', sub: `${BOTH_RAMPS_TIME} SECONDS · ${this.litRampValue.toLocaleString('en-US')} EACH`, time: 2.4, color: '#ffcf3a', priority: 2 });
      this.emit({ type: 'voice', text: 'Both ramps lit!' });
      this.lightShow('chase', '#ffcf3a', 1.4);
    } else {
      this.emit({ type: 'message', text: `LIT ${name}`, sub: `${got.toLocaleString('en-US')} · NOW SHOOT ${otherName}`, time: 1.8, color, priority: 1 });
    }
  }

  private lightLock() {
    if (this.multiball || this.lockLit) return;
    this.lockLit = true;
    this.rampsForLock = 0;
    this.emit({ type: 'message', text: 'LOCK IS LIT', sub: `SHOOT THE ${this.lockShot}`, time: 2, color: '#5affc8', priority: 1 });
    this.emit({ type: 'voice', text: 'Lock is lit.' });
  }

  private orbitMade(b: Ball) {
    this.gs.orbits++;
    this.bonusCounts.orbits++;
    this.addScore(SCORE.orbit, b.x, b.y, TEXT.orbit);
    this.emit({ type: 'sfx', name: 'orbit' });
    this.emit({ type: 'message', text: TEXT.orbit, sub: TEXT.orbitSub, time: 1.2, color: '#8cff5a' });
    this.comboShot(b.x, b.y);
    this.missionEvent('orbit');
  }

  // -------------------------------------------------------------------------
  // black hole saucer
  // -------------------------------------------------------------------------

  private enterHole(b: Ball, speed: number) {
    if (this.holeBall) {
      return; // occupied: the ball rolls over the kicked-up ball's lip
    }
    if (speed > 290) {
      // lip-out: too fast to drop in
      this.emit({ type: 'sfx', name: 'rubber', vol: 0.5 });
      return;
    }
    b.captured = true;
    b.vx = b.vy = 0;
    this.holeBall = b;
    this.holeAnim = 0;
    this.gs.blackHoles++;
    this.emit({ type: 'sfx', name: 'holeIn' });
    this.emit({ type: 'fx', kind: 'hole', x: BLACK_HOLE.x, y: BLACK_HOLE.y, color: '#b06bff' });
    this.addScore(SCORE.blackHole, BLACK_HOLE.x, BLACK_HOLE.y, TEXT.hole);
    let hold = 1.1;
    if (this.tilted) {
      this.holeTimer = hold;
      return;
    }
    this.comboShot(b.x, b.y);
    if (!PORTAL && this.superJackpotLit && this.multiball) {
      hold = Math.max(hold, this.collectSuperJackpot(BLACK_HOLE.x, BLACK_HOLE.y));
    }
    if (this.multiballKind === 'frenzy' && this.frenzyPot > 0) {
      const got = this.addScore(this.frenzyPot, BLACK_HOLE.x, BLACK_HOLE.y, 'FRENZY JACKPOT');
      this.frenzyPot = 0;
      this.gs.jackpots++;
      this.emit({ type: 'message', text: 'FRENZY JACKPOT', sub: got.toLocaleString('en-US'), time: 2.4, color: '#ff9a2e', priority: 3 });
      this.emit({ type: 'sfx', name: 'jackpot' });
      this.emit({ type: 'voice', text: 'Jackpot!' });
      this.emit({ type: 'fx', kind: 'jackpot', x: BLACK_HOLE.x, y: BLACK_HOLE.y, color: '#ff9a2e' });
      this.lightShow('flash', '#ff9a2e', 1.2);
      this.missionEvent('jackpot');
      hold = Math.max(hold, 1.8);
    }
    if (this.hurry > 0) {
      const got = this.addScore(this.hurry, BLACK_HOLE.x, BLACK_HOLE.y, 'HURRY-UP');
      this.hurry = 0;
      this.hurryTime = 0;
      this.emit({ type: 'message', text: 'HURRY-UP COLLECTED', sub: got.toLocaleString('en-US'), time: 2.4, color: '#ff7a2f', priority: 3 });
      this.emit({ type: 'sfx', name: 'jackpot' });
      this.lightShow('flash', '#ff7a2f', 1.2);
      hold = Math.max(hold, 1.8);
    }
    if (this.extraBallLit) {
      this.extraBallLit = false;
      this.awardExtraBall('EXTRA BALL');
      hold = Math.max(hold, 2);
    }
    if (this.missionReady && !this.mission && this.missionCooldown <= 0) {
      this.startMission();
      hold = Math.max(hold, 2.2);
    } else if (!PORTAL && this.lockLit && !this.multiball) {
      hold = Math.max(hold, this.lockBall(BLACK_HOLE.x, BLACK_HOLE.y));
    }
    this.missionEvent('blackHole');
    this.holeTimer = hold;
  }

  /** where the lock and the super jackpot are shot: the portal if the table has one */
  get lockShot() {
    return PORTAL ? PORTAL.name : TEXT.hole;
  }

  private collectSuperJackpot(x: number, y: number) {
    this.superJackpotLit = false;
    this.gs.superJackpots++;
    this.addScore(SCORE.superJackpot, x, y, 'SUPER JACKPOT');
    this.emit({ type: 'message', text: 'SUPER JACKPOT', sub: '3,000,000', time: 3, color: '#ffcf3a', priority: 3 });
    this.emit({ type: 'sfx', name: 'superJackpot' });
    this.emit({ type: 'voice', text: 'Super jackpot!' });
    this.emit({ type: 'fx', kind: 'jackpot', x, y, color: '#ffcf3a' });
    this.slowmo(1.2);
    this.jackpotsLit = { rampL: true, rampR: true };
    if (!this.addABallUsed && this.ballsInPlay + this.autoLaunchQueue < 4) {
      this.addABallUsed = true;
      this.autoLaunchQueue++;
      this.autoLaunchTimer = Math.max(this.autoLaunchTimer, 1.6);
      this.ballSaveTime = Math.max(this.ballSaveTime, 8);
      this.emit({ type: 'message', text: 'ADD-A-BALL', sub: 'ONE MORE BALL JOINS THE MULTIBALL', time: 2.2, color: '#5affc8', priority: 2 });
      this.emit({ type: 'voice', text: 'Add a ball!' });
    }
    return 2;
  }

  /** lock a ball; the second lock starts the 3-ball multiball. Returns how long to hold the ball. */
  private lockBall(x: number, y: number) {
    this.lockLit = false;
    this.locks++;
    this.addScore(SCORE.lock, x, y, `LOCK ${this.locks}`);
    this.emit({ type: 'sfx', name: 'lock' });
    if (this.locks >= 2) {
      this.locks = 0;
      this.jackpotValue = 1_000_000 * (1 + this.missionLoop);
      this.startMultiball(3, 'MULTIBALL');
      return 1.8;
    }
    this.emit({ type: 'message', text: `BALL ${this.locks} LOCKED`, sub: 'LIGHT LOCK AGAIN FOR MULTIBALL', time: 2, color: '#5affc8' });
    this.emit({ type: 'voice', text: 'Ball locked.' });
    return 1.6;
  }

  // -------------------------------------------------------------------------
  // portal: the lock hole on tables that have one
  // -------------------------------------------------------------------------

  private enterPortal(b: Ball, speed: number) {
    const P = PORTAL;
    if (!P || this.portalBall || b.captured || speed > 290) return;
    b.captured = true;
    b.vx = b.vy = 0;
    b.layer = 0;
    this.portalBall = b;
    this.portalFlash = 1;
    this.emit({ type: 'sfx', name: 'holeIn' });
    this.emit({ type: 'fx', kind: 'hole', x: P.x, y: P.y, color: currentTable.colors.lock });
    this.addScore(SCORE.blackHole, P.x, P.y, P.name);
    let hold = 1.1;
    if (!this.tilted) {
      if (speed > 0) this.comboShot(b.x, b.y);
      if (this.superJackpotLit && this.multiball) hold = Math.max(hold, this.collectSuperJackpot(P.x, P.y));
      else if (this.lockLit && !this.multiball) hold = Math.max(hold, this.lockBall(P.x, P.y));
      else if (!this.multiball) {
        this.emit({ type: 'message', text: P.name, sub: this.locks ? `${this.locks} OF 2 LOCKED · LIGHT LOCK AGAIN` : 'LIGHT LOCK TO CAPTURE A BALL', time: 1.4, color: currentTable.colors.lock });
      }
    }
    this.portalTimer = hold;
  }

  private ejectPortal() {
    const b = this.portalBall;
    if (!b || !PORTAL) return;
    this.portalBall = null;
    b.captured = false;
    b.sink = 0;
    this.world.placeBall(b, PORTAL.x, PORTAL.y);
    const a = (PORTAL.ejectDeg + (this.random() - 0.5) * 14) * (Math.PI / 180);
    const sp = 140 + this.random() * 30;
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
    b.layer = 0;
    this.emit({ type: 'sfx', name: 'holeOut' });
    this.emit({ type: 'fx', kind: 'shockwave', x: PORTAL.x, y: PORTAL.y, color: currentTable.colors.lock });
    this.emit({ type: 'shake', amount: 0.25 });
  }

  private ejectHole() {
    const b = this.holeBall;
    if (!b) return;
    this.holeBall = null;
    b.captured = false;
    b.sink = 0;
    this.world.placeBall(b, BLACK_HOLE.x, BLACK_HOLE.y);
    // kick toward the left flipper with a little variation
    const a = (BLACK_HOLE.ejectDeg + (this.random() - 0.5) * 16) * (Math.PI / 180);
    const sp = 150 + this.random() * 30;
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
    b.layer = 0;
    this.emit({ type: 'sfx', name: 'holeOut' });
    this.emit({ type: 'fx', kind: 'shockwave', x: BLACK_HOLE.x, y: BLACK_HOLE.y, color: '#b06bff' });
    this.emit({ type: 'shake', amount: 0.3 });
  }

  // -------------------------------------------------------------------------
  // mystery scoop (only on tables that have one)
  // -------------------------------------------------------------------------

  private enterScoop(b: Ball, speed: number) {
    const sc = SCOOP;
    if (!sc || this.scoopBall || b.captured || speed > 290) return;
    b.captured = true;
    b.vx = b.vy = 0;
    this.scoopBall = b;
    this.scoopFlash = 1;
    this.scoopTimer = 1.3;
    this.emit({ type: 'sfx', name: 'holeIn' });
    this.emit({ type: 'fx', kind: 'hole', x: sc.x, y: sc.y, color: '#29e3ff' });
    this.addScore(SCORE.blackHole, sc.x, sc.y, sc.name);
    if (this.tilted) return;
    // a ball the flyover drops in (speed 0) already counted as a ramp shot for the combo
    if (speed > 0) this.comboShot(b.x, b.y);
    // the mystery is ready on every other visit, so the scoop can't be farmed for awards
    this.scoopVisits++;
    if (this.scoopVisits % 2 === 1) {
      this.emit({ type: 'message', text: sc.name, sub: 'MYSTERY IS LIT · SHOOT IT AGAIN', time: 1.4, color: '#29e3ff' });
      return;
    }
    this.mysteries++;
    // a random mystery award; the good ones are rarer
    const awards: { w: number; ok: boolean; give: () => [string, string] }[] = [
      { w: 4, ok: true, give: (): [string, string] => {
        const pts = this.addScore((100_000 + Math.floor(this.random() * 5) * 50_000) * (1 + this.missionLoop), sc.x, sc.y);
        return ['MYSTERY POINTS', pts.toLocaleString('en-US')];
      } },
      { w: 2, ok: !this.multiball && !this.lockLit, give: (): [string, string] => { this.lightLock(); return ['LOCK IS LIT', `SHOOT THE ${this.lockShot}`]; } },
      { w: 2, ok: true, give: (): [string, string] => { this.ballSaveTime = Math.max(this.ballSaveTime, 15); return ['BALL SAVER', '15 SECONDS']; } },
      { w: 2, ok: this.bonusMult < 6, give: (): [string, string] => { this.bonusMult++; return ['BONUS UP', `BONUS ${this.bonusMult}X`]; } },
      { w: 2, ok: this.bumperLevel < 5, give: (): [string, string] => { this.bumperLevel++; return ['BUMPERS UP', `BUMPERS LEVEL ${this.bumperLevel + 1}`]; } },
      { w: 1, ok: !this.kickbackLit, give: (): [string, string] => { this.kickbackLit = true; return ['KICKBACK LIT', 'THE LEFT OUTLANE IS SAFE']; } },
      { w: 0.4, ok: !this.extraBallLit && !this.mysteryExtraBall, give: (): [string, string] => { this.extraBallLit = true; this.mysteryExtraBall = true; return ['EXTRA BALL IS LIT', `SHOOT THE ${TEXT.hole}`]; } },
    ].filter((a) => a.ok);
    let pick = this.random() * awards.reduce((n, a) => n + a.w, 0);
    let chosen = awards[0];
    for (const a of awards) {
      pick -= a.w;
      if (pick <= 0) { chosen = a; break; }
    }
    const [text, sub] = chosen.give();
    this.emit({ type: 'message', text: `MYSTERY: ${text}`, sub, time: 2.2, color: '#29e3ff', priority: 2 });
    this.emit({ type: 'sfx', name: 'laneComplete' });
    this.lightShow('radial', '#29e3ff', 0.9);
  }

  private ejectScoop() {
    const b = this.scoopBall;
    if (!b || !SCOOP) return;
    this.scoopBall = null;
    b.captured = false;
    b.sink = 0;
    this.world.placeBall(b, SCOOP.x, SCOOP.y);
    const a = (SCOOP.ejectDeg + (this.random() - 0.5) * 14) * (Math.PI / 180);
    const sp = 140 + this.random() * 30;
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
    b.layer = 0;
    this.emit({ type: 'sfx', name: 'holeOut' });
    this.emit({ type: 'fx', kind: 'shockwave', x: SCOOP.x, y: SCOOP.y, color: '#29e3ff' });
    this.emit({ type: 'shake', amount: 0.25 });
  }

  // -------------------------------------------------------------------------
  // missions & ranks
  // -------------------------------------------------------------------------

  get nextMissionDef() {
    const offer = this.offeredMissions;
    return MISSIONS[offer[this.missionSel % offer.length]];
  }

  private startMission() {
    const def = this.nextMissionDef;
    this.missionWait = 0;
    const loopDifficulty = 1 + this.missionLoop * 0.5;
    const campaignHard = this.opts.mode === 'campaign' ? 1 + this.missionLoop * 0.25 : 1;
    this.mission = {
      def,
      counts: def.goals.map(() => 0),
      timeLeft: def.time / campaignHard,
      difficulty: loopDifficulty,
    };
    this.missionReady = false;
    this.emit({ type: 'missionStart', name: def.name });
    this.emit({ type: 'message', text: def.name.toUpperCase(), sub: def.brief, time: 3.2, color: def.color, priority: 2 });
    this.emit({ type: 'voice', text: def.voice });
    this.emit({ type: 'sfx', name: 'missionStart' });
    this.emit({ type: 'music', intensity: this.musicIntensity() });
    if (def.multiball) this.startMultiball(def.multiball, def.name.toUpperCase());
    // a few seconds of ball save so a mission never ends on the first shot
    this.ballSaveTime = Math.max(this.ballSaveTime, 6);
    this.lightShow('radial', def.color, 1.2);
  }

  private completeMission() {
    const m = this.mission!;
    const def = m.def;
    this.mission = null;
    this.missionsThisGame++;
    this.gs.missions++;
    this.gs.missionIds.push(def.id);
    this.bonusCounts.missions++;
    this.noDrainMissions++;
    const reward = def.reward * (1 + this.missionLoop * 0.5);
    this.addScore(reward, BLACK_HOLE.x, BLACK_HOLE.y, 'MISSION COMPLETE');
    this.emit({ type: 'missionEnd', name: def.name, success: true });
    this.emit({ type: 'sfx', name: 'missionComplete' });
    this.emit({ type: 'fx', kind: 'promotion', x: 25, y: 50, color: def.color, power: 1 + Math.min(this.rank + 1, 8) * 0.25 + this.missionLoop * 0.5 });
    this.slowmo(1.3);
    this.lightShow('flash', def.color, 1.6);
    this.missionIndex++;
    this.missionsDone.add(MISSIONS.indexOf(def));
    this.missionSel = 0;
    if (this.missionsDone.size >= MISSIONS.length) {
      this.missionsDone.clear();
      this.missionLoop++;
      if (this.opts.mode === 'campaign' || this.missionLoop === 1) {
        this.emit({ type: 'message', text: 'ALL MISSIONS COMPLETE', sub: TEXT.allDone, time: 4, color: '#ffcf3a', priority: 3 });
      }
    }
    // promotion
    if (this.rank < RANKS.length - 1) {
      this.rank++;
      this.addScore(SCORE.promotion * this.rank, 25, 40, 'PROMOTION');
      this.promotionGlow = 1;
      this.emit({ type: 'rank', rank: this.rank });
      this.emit({ type: 'message', text: `PROMOTED`, sub: RANKS[this.rank].toUpperCase(), time: 3, color: '#ffcf3a', priority: 3 });
      this.emit({ type: 'voice', text: `Mission complete. You have been promoted to ${RANKS[this.rank]}.` });
      this.emit({ type: 'sfx', name: 'promotion' });
      if ([2, 4, 6].includes(this.rank)) {
        this.extraBallLit = true;
        this.emit({ type: 'message', text: 'EXTRA BALL LIT', sub: `SHOOT THE ${TEXT.hole}`, time: 2.5, color: '#ffcf3a', priority: 2 });
      }
    } else {
      this.emit({ type: 'message', text: 'MISSION COMPLETE', sub: `+${Math.round(reward).toLocaleString('en-US')}`, time: 3, color: def.color, priority: 3 });
      this.emit({ type: 'voice', text: TEXT.voiceMissionDone });
    }
    // endless: completing missions recharges the shield
    if (this.opts.mode === 'endless') {
      this.shield = Math.min(3, this.shield + 1);
      this.ballSaveTime = Math.max(this.ballSaveTime, 8);
    }
    this.missionCooldown = 2;
    this.emit({ type: 'music', intensity: this.musicIntensity() });
    // every finished mission lights the lock, so multiball comes often
    this.lightLock();
  }

  private failMission(reason = 'TIME UP') {
    const def = this.mission!.def;
    this.mission = null;
    this.gs.missionsFailed++;
    this.emit({ type: 'missionEnd', name: def.name, success: false });
    this.emit({ type: 'message', text: 'MISSION FAILED', sub: reason, time: 2.5, color: '#ff3b5c', priority: 2 });
    this.emit({ type: 'sfx', name: 'missionFail' });
    if (!this.tilted) this.emit({ type: 'voice', text: 'Mission failed. Regroup and try again.' });
    this.missionCooldown = 2;
    this.emit({ type: 'music', intensity: this.musicIntensity() });
  }

  private awardExtraBall(text: string) {
    if (this.opts.mode === 'endless') {
      this.shield = Math.min(3, this.shield + 1);
      this.emit({ type: 'message', text: 'SHIELD CHARGED', sub: 'NEXT DRAIN IS SAVED', time: 2, color: '#5affc8' });
      return;
    }
    if (this.extraBallsEarned >= 3) {
      this.addScore(1_000_000, 25, 52, text);
      return;
    }
    this.extraBallsEarned++;
    this.gs.extraBalls++;
    this.ballsLeft++;
    this.emit({ type: 'message', text, sub: 'SHOOT AGAIN', time: 2.5, color: '#ffcf3a', priority: 3 });
    this.emit({ type: 'voice', text: 'Extra ball!' });
    this.emit({ type: 'sfx', name: 'extraBall' });
  }

  // -------------------------------------------------------------------------
  // multiball
  // -------------------------------------------------------------------------

  startMultiball(total: number, title: string, kind: 'jackpot' | 'frenzy' = 'jackpot') {
    const extra = Math.max(0, total - this.ballsInPlay - this.autoLaunchQueue);
    this.multiball = true;
    this.multiballKind = kind;
    this.multiballScore = 0;
    this.multiballTitle = title;
    this.addABallUsed = false;
    this.frenzyPot = 0;
    this.gs.multiballs++;
    this.jackpotsLit = kind === 'jackpot' ? { rampL: true, rampR: true } : { rampL: false, rampR: false };
    this.superJackpotLit = false;
    this.lockLit = false;
    this.autoLaunchQueue += extra;
    this.autoLaunchTimer = 0.9;
    this.ballSaveTime = Math.max(this.ballSaveTime, 15);
    if (kind === 'frenzy') {
      this.emit({ type: 'message', text: title, sub: TEXT.frenzySub, time: 3, color: '#ff9a2e', priority: 3 });
      this.emit({ type: 'voice', text: TEXT.voiceFrenzy });
      this.lightShow('radial', '#ff9a2e', 1.5);
    } else {
      this.emit({ type: 'message', text: title, sub: 'JACKPOTS LIT ON BOTH RAMPS', time: 3, color: '#ff3df2', priority: 3 });
      this.emit({ type: 'voice', text: 'Multiball!' });
    }
    this.emit({ type: 'sfx', name: 'multiball' });
    this.slowmo(0.8);
    this.emit({ type: 'music', intensity: 3 });
  }

  /** clearing the drop-target bank twice starts a 2-ball frenzy: bumpers and slings score 5x */
  private startFrenzy() {
    this.startMultiball(2, TEXT.frenzy, 'frenzy');
  }

  frenzyMult() {
    return this.multiballKind === 'frenzy' ? FRENZY_MULT : 1;
  }

  private growFrenzyPot(amount: number) {
    if (this.multiballKind !== 'frenzy' || this.tilted) return;
    this.frenzyPot += amount;
  }

  private endMultiball() {
    const title = this.multiballTitle || 'MULTIBALL';
    if (this.multiballScore > 0 && this.phase === 'playing') {
      this.emit({ type: 'message', text: `${title} TOTAL`, sub: this.multiballScore.toLocaleString('en-US'), time: 2.6, color: '#ffcf3a', priority: 2 });
    }
    this.multiball = false;
    this.multiballKind = null;
    this.multiballScore = 0;
    this.frenzyPot = 0;
    this.jackpotsLit = { rampL: false, rampR: false };
    this.superJackpotLit = false;
    this.emit({ type: 'music', intensity: this.musicIntensity() });
  }

  musicIntensity() {
    if (this.tilted) return 0;
    if (this.multiball) return 3;
    if (this.mission) return this.mission.def.rank >= 5 ? 2.5 : 2;
    return 1;
  }

  // -------------------------------------------------------------------------
  // drain
  // -------------------------------------------------------------------------

  private drain(b: Ball) {
    if (!b.active) return;
    this.world.removeBall(b);
    this.stuck.delete(b.id);
    if (this.phase !== 'playing') return;
    this.emit({ type: 'sfx', name: 'drain' });
    this.emit({ type: 'fx', kind: 'drain', x: b.x, y: 2, color: '#ff3b5c' });
    const saved = !this.tilted && (this.ballSaveTime > 0 || this.ballSaveGrace > 0);
    if (saved) {
      this.gs.ballSaves++;
      this.autoLaunchQueue++;
      this.autoLaunchTimer = Math.min(this.autoLaunchTimer || 0.8, 0.8);
      this.emit({ type: 'message', text: 'BALL SAVED', sub: 'STAND BY FOR RELAUNCH', time: 1.6, color: '#5affc8', priority: 2 });
      this.emit({ type: 'sfx', name: 'ballSave' });
      if (!this.multiball) this.emit({ type: 'voice', text: 'Ball saved.' });
      return;
    }
    // balls still on the table (a ball held in the black hole counts) + queued relaunches
    const live = this.ballsInPlay + this.autoLaunchQueue;
    if (live >= 2) return;
    if (live === 1) {
      if (this.multiball) this.endMultiball();
      return;
    }
    if (this.shield > 0 && !this.tilted) {
      this.shield--;
      this.autoLaunchQueue++;
      this.autoLaunchTimer = 0.8;
      this.ballSaveTime = 6;
      this.emit({ type: 'message', text: 'SHIELD ABSORBED', sub: `${this.shield} SHIELD${this.shield === 1 ? '' : 'S'} LEFT`, time: 2, color: '#5affc8', priority: 2 });
      this.emit({ type: 'sfx', name: 'ballSave' });
      return;
    }
    this.endBall();
  }

  private endBall() {
    if (this.multiball) this.endMultiball();
    this.noDrainMissions = 0;
    this.gs.longestBall = Math.max(this.gs.longestBall, this.ballTime);
    if (this.mission) this.failMission('BALL LOST');
    this.emit({ type: 'ballLost' });
    this.emit({ type: 'music', intensity: 0.5 });
    this.ballsLeft--;
    // end-of-ball bonus
    const c = this.bonusCounts;
    const lines = this.tilted
      ? [{ label: 'TILT — NO BONUS', value: 0 }]
      : [
        { label: 'RAMPS', value: c.ramps * 15_000 },
        { label: 'ORBITS', value: c.orbits * 12_000 },
        { label: 'TARGETS', value: c.targets * 3_000 },
        { label: TEXT.bumpers, value: c.bumpers * 500 },
        { label: 'MISSIONS', value: c.missions * 100_000 },
        { label: 'RANK', value: (this.rank + 1) * 20_000 },
      ];
    const subtotal = lines.reduce((a, l) => a + l.value, 0);
    const total = subtotal * this.bonusMult;
    this.score += total;
    this.phase = 'bonus';
    this.emit({ type: 'bonus', lines, total, mult: this.bonusMult });
    this.bonusTimer = 2.8;
  }

  bonusTimer = 0;

  private afterBonus() {
    if (this.ballsLeft > 0) {
      this.phase = 'playing';
      if (this.extraBallsEarned > 0 && this.ballsLeft > this.totalBalls - this.ballNumber) {
        this.emit({ type: 'message', text: 'SHOOT AGAIN', time: 2, color: '#ff3b5c' });
      }
      this.newBall();
    } else this.gameOver();
  }

  gameOver() {
    this.phase = 'gameOver';
    this.multiball = false;
    this.multiballKind = null;
    this.t.flipL.pressed = this.t.flipR.pressed = false;
    this.emit({ type: 'music', intensity: 0 });
    this.emit({ type: 'sfx', name: 'gameOver' });
    this.emit({ type: 'voice', text: this.rank >= 8 ? TEXT.voiceGameOverTop : `Game over. Final rank: ${RANKS[this.rank]}.` });
    this.emit({ type: 'gameOver', summary: this.summary() });
  }

  summary(): GameSummary {
    return {
      mode: this.opts.mode,
      score: this.score,
      rank: this.rank,
      missions: this.gs.missions,
      maxCombo: this.maxCombo,
      multiballs: this.gs.multiballs,
      jackpots: this.gs.jackpots,
      superJackpots: this.gs.superJackpots,
      skillShots: this.gs.skillShots,
      tilted: this.gs.tilts > 0,
      duration: this.elapsed,
      extraBalls: this.gs.extraBalls,
      bumpers: this.gs.bumpers,
      ramps: this.gs.ramps,
      dailyGoalMet: false,
      campaignComplete: this.opts.mode === 'campaign' && this.missionLoop > (this.opts.campaign?.loop ?? 0),
      noDrainMissions: this.noDrainMissions,
    };
  }

  // -------------------------------------------------------------------------
  // per-step update (called at the fixed physics rate)
  // -------------------------------------------------------------------------

  step(dt: number) {
    const w = this.world;
    // plunger pull
    if (w.plunger && w.plunger.vy === 0) {
      if (this.plungerHeld) {
        if (this.plungerCharge < 1 && this.keyboardCharging) this.plungerCharge = Math.min(1, this.plungerCharge + dt * 0.9);
        w.plunger.y = w.plunger.restY - PLUNGER_PULL * this.plungerCharge;
      } else if (w.plunger.y < w.plunger.restY) {
        w.plunger.y = w.plunger.restY;
      }
    }
    // the upper mini-flipper follows the left flipper button
    const fu = this.t.flipU;
    if (fu) {
      fu.pressed = this.t.flipL.pressed;
      fu.enabled = this.t.flipL.enabled;
    }
    w.step(dt);
    if (this.phase === 'attract') return;
    if (this.phase === 'bonus') {
      this.bonusTimer -= dt;
      if (this.bonusTimer <= 0) this.afterBonus();
      return;
    }
    if (this.phase !== 'playing') return;

    this.elapsed += dt;
    this.ballTime += dt;
    const lane = this.laneBall();
    const inShooter = !!lane && this.world.balls.filter((b) => b.active).length === 1;

    // timers
    if (!inShooter) {
      if (this.ballSaveTime > 0) {
        this.ballSaveTime -= dt;
        if (this.ballSaveTime <= 0) this.ballSaveGrace = 1.0; // short grace after the light goes out
      }
    }
    if (this.ballSaveGrace > 0) this.ballSaveGrace -= dt;
    if (this.skillTimer > 0) this.skillTimer -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        if (this.combo >= 2) this.emit({ type: 'combo', count: this.combo, ended: true });
        this.combo = 0;
      }
    }
    if (this.nudgeCooldown > 0) this.nudgeCooldown -= dt;
    if (this.kickbackCooldown > 0) this.kickbackCooldown -= dt;
    this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.22);
    if (this.missionCooldown > 0) {
      this.missionCooldown -= dt;
      if (this.missionCooldown <= 0 && !this.mission && !this.tilted) {
        this.missionReady = true;
        const next = this.nextMissionDef;
        this.emit({ type: 'message', text: 'PICK A MISSION', sub: `${next.secret && this.rank < 8 ? 'CLASSIFIED' : next.name.toUpperCase()} · MISSION TARGETS CHANGE IT`, time: 2.2, color: next.color });
      }
    }
    if (this.mission && !inShooter && !this.holeBall) {
      this.mission.timeLeft -= dt;
      if (this.mission.timeLeft <= 0) this.failMission();
    }
    if (this.hurry > 0 && !inShooter && !this.holeBall) {
      this.hurryTime -= dt;
      const start = SCORE.hurryStart * (1 + this.missionLoop), min = SCORE.hurryMin * (1 + this.missionLoop);
      this.hurry = Math.round((min + (start - min) * Math.max(0, this.hurryTime / HURRY_TIME)) / 1000) * 1000;
      if (this.hurryTime <= 0) this.hurry = 0;
    }
    if (this.missionReady && !this.mission && !this.tilted && !inShooter && this.ballInPlay) {
      this.missionWait += dt;
      if (this.missionWait >= MISSION_AUTOSTART && !this.holeBall) {
        this.emit({ type: 'message', text: 'MISSION AUTO-START', time: 1.2, color: '#ffcf3a' });
        this.startMission();
      }
    }
    if (this.show) {
      this.show.t += dt;
      if (this.show.t >= this.show.duration) this.show = null;
      this.idleShowT = 0;
    } else if (this.ballInPlay && !this.tilted) {
      this.idleShowT += dt;
      if (this.idleShowT >= IDLE_SHOW_EVERY) {
        const kinds: ShowKind[] = ['chase', 'sweepUp', 'radial'];
        this.show = { kind: kinds[this.idleShowN++ % kinds.length], color: '#ffffff', t: 0, duration: 1.4 };
      }
    }
    if (this.dropResetTimer > 0) {
      this.dropResetTimer -= dt;
      if (this.dropResetTimer <= 0 && !this.resetDrops()) this.dropResetTimer = 0.4;
    }
    // endless: gravity well intensifies
    if (this.opts.mode === 'endless') {
      const lvl = Math.min(10, Math.floor(this.elapsed / 45));
      if (lvl !== this.endlessLevel) {
        this.endlessLevel = lvl;
        this.emit({ type: 'message', text: TEXT.gravity, sub: `LEVEL ${lvl + 1}`, time: 2, color: '#b06bff' });
        this.emit({ type: 'voice', text: TEXT.voiceGravity });
      }
      w.gravity = this.gravityBase * (1 + lvl * 0.045);
      if (!inShooter && !this.tilted) this.score += Math.round(dt * 1000 * (1 + lvl));
    }

    // saucer
    if (this.holeBall) {
      const b = this.holeBall;
      this.holeAnim = Math.min(1, this.holeAnim + dt * 6);
      b.x += (BLACK_HOLE.x - b.x) * Math.min(1, dt * 18);
      b.y += (BLACK_HOLE.y - b.y) * Math.min(1, dt * 18);
      b.px = b.x;
      b.py = b.y;
      b.sink = Math.min(1, b.sink + dt * 4);
      this.holeTimer -= dt;
      if (this.holeTimer <= 0) this.ejectHole();
    }
    // mystery scoop
    this.scoopFlash = Math.max(0, this.scoopFlash - dt * 1.5);
    if (this.scoopBall && SCOOP) {
      const b = this.scoopBall;
      b.x += (SCOOP.x - b.x) * Math.min(1, dt * 18);
      b.y += (SCOOP.y - b.y) * Math.min(1, dt * 18);
      b.px = b.x;
      b.py = b.y;
      b.sink = Math.min(1, b.sink + dt * 4);
      this.scoopTimer -= dt;
      if (this.scoopTimer <= 0) this.ejectScoop();
    }

    // portal
    this.portalFlash = Math.max(0, this.portalFlash - dt * 1.5);
    if (this.portalBall && PORTAL) {
      const b = this.portalBall;
      b.x += (PORTAL.x - b.x) * Math.min(1, dt * 18);
      b.y += (PORTAL.y - b.y) * Math.min(1, dt * 18);
      b.px = b.x;
      b.py = b.y;
      b.sink = Math.min(1, b.sink + dt * 4);
      this.portalTimer -= dt;
      if (this.portalTimer <= 0) this.ejectPortal();
    }
    this.captiveKick = Math.max(0, this.captiveKick - dt * 3.2);

    // auto launcher (multiball / ball save)
    if (this.autoLaunchQueue > 0) {
      this.autoLaunchTimer -= dt;
      if (this.autoLaunchTimer <= 0 && !this.laneBall()) {
        this.autoLaunchQueue--;
        const b = this.feedBall();
        this.autoLaunchTimer = 1.1;
        this.ballInPlay = true;
        // let the ball settle on the plunger, then fire
        this.pendingAutoFire.push({ ball: b, t: 0.35 });
      }
    }
    for (let i = this.pendingAutoFire.length - 1; i >= 0; i--) {
      const p = this.pendingAutoFire[i];
      p.t -= dt;
      if (p.t <= 0) {
        this.pendingAutoFire.splice(i, 1);
        if (p.ball.active && this.ballInLane(p.ball)) this.release(0.62 + this.random() * 0.12);
      }
    }

    // spinner physics (visual + scoring)
    const sp = this.spinner;
    if (Math.abs(sp.vel) > 0.01) {
      const prev = sp.angle;
      sp.angle += sp.vel * dt;
      sp.vel *= Math.exp(-dt * 1.6);
      if (Math.abs(sp.vel) < 0.6) sp.vel = 0;
      const halfTurns = Math.floor(Math.abs(sp.angle) / Math.PI) - Math.floor(Math.abs(prev) / Math.PI);
      if (halfTurns !== 0) {
        this.gs.spins++;
        this.bonusCounts.spins++;
        this.addScore(SCORE.spinner, 3, 60);
        this.emit({ type: 'sfx', name: 'spinner', x: -0.9, pitch: 0.9 + Math.min(0.5, Math.abs(sp.vel) / 100) });
        this.missionEvent('spinner');
      }
    }

    // gates swing back
    this.gateAngle *= Math.exp(-dt * 6);
    this.orbitGateAngle *= Math.exp(-dt * 6);
    for (const b of w.balls) {
      if (b.layer !== 0) continue;
      if (b.x > 49.5 && b.y > 79 && b.y < 85 && b.vy > 0) this.gateAngle = Math.max(this.gateAngle, Math.min(1.3, b.vy / 150));
      if (b.x < 10 && b.y > 94 && b.y < 102 && b.vx > 0) this.orbitGateAngle = Math.max(this.orbitGateAngle, 1.2);
    }

    // stuck ball search
    for (const b of w.balls) {
      if (!b.active || b.captured || this.ballInLane(b)) {
        this.stuck.delete(b.id);
        continue;
      }
      const onFlipper = b.y < 22 && (this.t.flipL.pressed || this.t.flipR.pressed);
      if (Math.hypot(b.vx, b.vy) < 4 && !onFlipper) {
        const tt = (this.stuck.get(b.id) ?? 0) + dt;
        this.stuck.set(b.id, tt);
        if (tt > 4) {
          this.stuck.set(b.id, 0);
          b.vx += (this.random() - 0.5) * 60;
          b.vy += 40 + this.random() * 40;
          this.emit({ type: 'sfx', name: 'kickback', vol: 0.4 });
          this.emit({ type: 'message', text: 'BALL SEARCH', time: 1 });
        }
      } else this.stuck.delete(b.id);
    }

    // decay visuals
    const dec = Math.exp(-dt * 5);
    this.bumperFlash = this.bumperFlash.map((v) => v * dec);
    this.slingFlash = this.slingFlash.map((v) => v * dec);
    if (this.bothRampsTime > 0 && !this.tilted) {
      this.bothRampsTime = Math.max(0, this.bothRampsTime - dt);
    }
    this.rampFlash.rampL *= dec;
    this.rampFlash.rampR *= dec;
    for (const k in this.targetFlash) this.targetFlash[k] *= dec;
    this.promotionGlow *= Math.exp(-dt * 0.8);

    // nudge visual spring
    const n = this.nudgeOffset;
    n.vx += (-n.x * 220 - n.vx * 18) * dt;
    n.vy += (-n.y * 220 - n.vy * 18) * dt;
    n.x += n.vx * dt;
    n.y += n.vy * dt;

    // safety: if somehow no ball is anywhere, recover gracefully
    if (this.ballsInPlay === 0 && this.autoLaunchQueue === 0 && !this.holeBall && this.phase === 'playing') {
      this.endBall();
    }
  }

  pendingAutoFire: { ball: Ball; t: number }[] = [];
  keyboardCharging = false;

  // -------------------------------------------------------------------------
  // lights for the renderer
  // -------------------------------------------------------------------------

  computeLights(time: number): Lights {
    const L = this.lights;
    const blink = Math.sin(time * 8) > 0 ? 1 : 0.15;
    const fast = Math.sin(time * 20) > 0 ? 1 : 0.1;
    const slow = 0.55 + 0.45 * Math.sin(time * 3);
    const off = this.tilted || this.phase === 'gameOver';
    const attract = this.phase === 'attract' || this.phase === 'gameOver';
    for (let i = 0; i < 9; i++) {
      L[`rank${i}`] = attract ? (Math.floor(time * 6) % 9 === i ? 1 : 0.1) : i < this.rank ? 1 : i === this.rank ? slow : 0.08;
      const offer = this.offeredMissions;
      const active = this.mission ? MISSIONS.indexOf(this.mission.def) : -1;
      L[`mission${i}`] = attract
        ? (Math.floor(time * 6 + i) % 3 === 0 ? 1 : 0.1)
        : i === active ? fast
          : this.missionsDone.has(i) ? 0.9
            : this.missionReady && i === offer[this.missionSel % offer.length] ? blink
              : offer.includes(i) ? 0.3 : 0.08;
    }
    L.shootAgain = this.ballSaveTime > 0 ? (this.ballSaveTime < 3 ? fast : 1) : this.shield > 0 ? slow : 0.06;
    const missionKinds = new Set<string>();
    if (this.mission) {
      const m = this.mission;
      m.def.goals.forEach((g, i) => {
        if (!goalDone(m, i)) missionKinds.add(g.kind);
      });
      if (m.def.sequential) {
        missionKinds.clear();
        const i = m.def.goals.findIndex((_, i) => !goalDone(m, i));
        if (i >= 0) missionKinds.add(m.def.goals[i].kind);
      }
    }
    const wantL = this.jackpotsLit.rampL || missionKinds.has('ramp') || missionKinds.has('rampL');
    const wantR = this.jackpotsLit.rampR || missionKinds.has('ramp') || missionKinds.has('rampR');
    const litL = this.isRampLit('rampL');
    const litR = this.isRampLit('rampR');
    L.arrowRampL = wantL ? fast : litL ? Math.max(slow, this.rampFlash.rampL) : Math.max(0.12, this.rampFlash.rampL);
    L.arrowRampR = wantR ? fast : litR ? Math.max(slow, this.rampFlash.rampR) : Math.max(0.12, this.rampFlash.rampR);
    L.arrowOrbit = missionKinds.has('orbit') ? fast : 0.12;
    const holeLit = (this.missionReady && !this.mission) || missionKinds.has('blackHole') || this.lockLit || this.extraBallLit || this.superJackpotLit || this.hurry > 0 || this.frenzyPot > 0;
    L.arrowHole = this.hurry > 0 ? fast : holeLit ? blink : 0.1;
    // chevrons chase toward a lit shot
    const chase = (id: string, lit: boolean) => {
      for (let k = 1; k <= 2; k++) L[`${id}_${k}`] = lit ? ((Math.floor(time * 9) % 3) === 3 - k ? 1 : 0.15) : 0.08;
    };
    chase('arrowRampL', wantL || litL || this.lockLit);
    chase('arrowRampR', wantR || litR || this.lockLit);
    chase('arrowOrbit', missionKinds.has('orbit') || missionKinds.has('spinner'));
    for (let i = 0; i < 2; i++) {
      L[`missionTL${i}`] = this.mission ? (missionKinds.has('target') ? blink : 0.1) : this.missionReady ? (Math.floor(time * 4) % 2 === i ? 1 : 0.25) : 0.1;
      L[`missionTL${i}`] = Math.max(L[`missionTL${i}`], this.targetFlash[`missionT${i}`] ?? 0);
    }
    // black hole ring: idles with a slow chase, spins fast when the hole is lit
    for (let i = 0; i < 28; i++) {
      const speed = holeLit ? 18 : 5;
      L[`ring${i}`] = attract ? (Math.floor(time * 10 - i) % 7 === 0 ? 1 : 0.12) : (Math.floor(time * speed + i) % 7 === 0 ? 1 : holeLit ? 0.25 : 0.1);
    }
    // asteroid belt: chases up after each hit in the right bumper pair, shows the bumper level otherwise
    const beltHit = Math.max(this.bumperFlash[3] ?? 0, this.bumperFlash[4] ?? 0);
    const frenzy = this.multiballKind === 'frenzy';
    for (let i = 0; i < 7; i++) L[`belt${i}`] = frenzy || beltHit > 0.1 ? (Math.floor(time * 16) % 7 === i ? 1 : 0.3) : i < this.bumperLevel + 1 ? 0.8 : 0.1;
    L.arrowBelt = missionKinds.has('bumper') ? fast : 0.12 + beltHit;
    for (let i = 0; i < 5; i++) L[`bonusX${i}`] = this.bonusMult >= i + 2 ? 1 : 0.1;
    L.lock0 = this.locks >= 1 ? 1 : this.lockLit ? blink : 0.08;
    L.lock1 = this.locks >= 2 ? 1 : this.lockLit && this.locks === 1 ? blink : 0.08;
    L.extraBall = this.extraBallLit ? blink : 0.08;
    L.jackpot = this.superJackpotLit || this.frenzyPot > 0 ? fast : this.multiball ? slow : 0.08;
    L.kickback = this.kickbackLit ? 1 : 0.08;
    for (let i = 0; i < this.lanes.length; i++) {
      L[`lane${i}`] = this.lanes[i] ? 1 : this.skillTimer > 0 || (!this.ballInPlay && i === this.skillLane) ? (i === this.skillLane ? fast : 0.1) : 0.12;
    }
    for (let i = 0; i < this.drops.length; i++) L[`dropL${i}`] = this.drops[i] ? 1 : missionKinds.has('dropBank') || missionKinds.has('drop') ? blink : 0.15;
    for (let i = 0; i < this.standups.length; i++) L[`standupL${i}`] = this.standups[i] ? 1 : missionKinds.has('standupBank') || missionKinds.has('standup') ? blink : 0.15;
    if (SCOOP) {
      // the scoop ring idles with a slow spin and flares when the ball drops in
      for (let i = 0; i < 8; i++) L[`scoopRing${i}`] = Math.max(Math.floor(time * (this.scoopBall ? 20 : 6) + i) % 4 === 0 ? 0.9 : 0.15, this.scoopFlash);
      L.arrowScoop = this.scoopBall ? fast : slow * 0.6;
    }
    if (PORTAL) {
      const lit = this.lockLit || this.superJackpotLit;
      for (let i = 0; i < 8; i++) L[`portalRing${i}`] = Math.max(Math.floor(time * (this.portalBall || lit ? 18 : 5) + i) % 4 === 0 ? 0.95 : lit ? 0.35 : 0.12, this.portalFlash);
    }
    if (CAPTIVE) L.captiveL = Math.max(this.captiveHits % 3 === 2 ? blink : 0.2, this.targetFlash['captive'] ?? 0);
    for (let i = 0; i < 4; i++) L[`mult${i}`] = this.playfieldMult >= i + 2 ? 1 : 0.1;
    L.satelliteL = missionKinds.has('satellite') ? fast : 0.15 + (this.targetFlash['satellite'] ?? 0);
    L.inlaneL = L.inlaneR = 0.3;
    L.outlaneL = L.outlaneR = 0.25;
    // the table never sits still: a slow glow wave rolls up the playfield and a few lamps twinkle
    if (!attract && !off) {
      const tick = Math.floor(time * 4);
      inserts.forEach((ins, k) => {
        const w = Math.max(0, Math.sin(time * 2.4 - ins.y * 0.11 + ins.x * 0.04));
        let v = 0.1 + 0.24 * w * w;
        const h = Math.sin((k + 1) * 12.9898 + tick * 78.233) * 43758.5453;
        if (h - Math.floor(h) < 0.035) v = 0.75;
        L[ins.id] = Math.max(L[ins.id] ?? 0, v);
      });
    }
    // light shows play over everything for a moment
    const sh = this.show;
    if (sh && !off) {
      const p = sh.t / sh.duration;
      for (const ins of inserts) {
        let v = 0;
        if (sh.kind === 'flash') v = Math.sin(sh.t * 30) > 0 ? 1 : 0;
        else if (sh.kind === 'sweepUp') v = Math.abs(ins.y / 100 - p * 1.3) < 0.12 ? 1 : 0;
        else if (sh.kind === 'radial') v = Math.abs(Math.hypot(ins.x - BLACK_HOLE.x, ins.y - BLACK_HOLE.y) / 70 - p) < 0.08 ? 1 : 0;
        else v = (Math.floor(sh.t * 14) + Math.round(ins.x + ins.y)) % 4 === 0 ? 1 : 0;
        L[ins.id] = Math.max(L[ins.id] ?? 0, v);
      }
    }
    if (off && !attract) for (const k in L) L[k] = 0;
    return L;
  }

  /** two lines for the dot-matrix display when nothing else is being announced */
  instruction(): { top: string; bottom: string; color: string } {
    const fmtN = (n: number) => Math.round(n).toLocaleString('en-US');
    if (this.tilted) return { top: 'TILT', bottom: 'BALL LOST', color: '#ff3b5c' };
    if (this.phase === 'bonus') return { top: 'END OF BALL', bottom: `BONUS ${this.bonusMult}X`, color: '#ff9a2e' };
    if (this.phase !== 'playing') return { top: 'GAME OVER', bottom: fmtN(this.score), color: '#ff9a2e' };
    if (this.laneBall() && !this.ballInPlay) return { top: `BALL ${this.ballNumber}`, bottom: 'PULL THE PLUNGER · AIM FOR A LIT LANE', color: '#ff9a2e' };
    if (this.hurry > 0) return { top: `HURRY-UP ${fmtN(this.hurry)}`, bottom: `SHOOT THE ${TEXT.hole}`, color: '#ff7a2f' };
    if (this.mission) {
      const m = this.mission;
      const i = m.def.goals.findIndex((_, k) => !goalDone(m, k));
      const g = m.def.goals[Math.max(0, i)];
      return { top: `${m.def.name.toUpperCase()} ${Math.ceil(Math.max(0, m.timeLeft))}`, bottom: `${g.label.toUpperCase()} ${m.counts[Math.max(0, i)]}/${goalTarget(m, Math.max(0, i))}`, color: m.def.color };
    }
    if (this.multiball) {
      if (this.superJackpotLit) return { top: 'SUPER JACKPOT LIT', bottom: `SHOOT THE ${this.lockShot}`, color: '#ffcf3a' };
      return { top: `JACKPOT ${fmtN(this.jackpotValue)}`, bottom: 'SHOOT A LIT RAMP', color: '#ff3df2' };
    }
    if (this.missionReady) {
      const d = this.nextMissionDef;
      const name = d.secret && this.rank < 8 ? 'CLASSIFIED' : d.name.toUpperCase();
      return { top: `MISSION: ${name}`, bottom: `GOLD TARGETS CHANGE IT · ${TEXT.hole} STARTS`, color: d.color };
    }
    if (this.lockLit) return { top: 'LOCK IS LIT', bottom: `SHOOT THE ${this.lockShot}`, color: '#5affc8' };
    if (this.extraBallLit) return { top: 'EXTRA BALL LIT', bottom: `SHOOT THE ${TEXT.hole}`, color: '#ffcf3a' };
    return { top: 'NEXT MISSION SOON', bottom: 'RAMPS LIGHT THE LOCK', color: '#ff9a2e' };
  }

  /** mission HUD info */
  missionInfo() {
    const m = this.mission;
    if (!m) return null;
    return {
      name: m.def.name,
      color: m.def.color,
      time: Math.max(0, m.timeLeft),
      goals: m.def.goals.map((g, i) => ({ label: g.label, count: m.counts[i], target: goalTarget(m, i), done: goalDone(m, i) })),
      sequential: !!m.def.sequential,
    };
  }

  /** release all resources (physics is plain JS objects) */
  dispose() {
    this.listeners = [];
  }
}

const PLUNGER_PULL = PLUNGER.pull;

declare module '../physics/world' {
  interface Ball {
    orbitArmed?: number;
  }
}
