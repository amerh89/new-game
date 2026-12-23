import type { Hud, MenuAction } from '../ui/hud';
import type { GameAudio } from './audio';
import { computeGrade, gradeScore } from './combat';
import { CheatDetector } from './input';
import type { CheatId, Input, InputSnapshot } from './input';
import { LEVEL_1 } from './levelData';
import { clamp, dist2d, inBox, v3 } from './physics';
import type { CameraView, Renderer } from './renderer';
import type { SaveFile } from './save';
import type { Button, CameraZoneDef, LevelData, PlayerCommand, Vec3 } from './types';
import { TICK } from './types';
import { World } from './world';

export type Mode = 'title' | 'playing' | 'paused' | 'gameover' | 'grade';
const MAX_DT = 0.05;

// ---------------------------------------------------------------- fixed timestep
/** Turns uneven display frames into exact 60 Hz simulation steps. */
export class FixedStep {
  private acc = 0;
  /** Returns how many ticks to run. Long stalls are clamped, never replayed. */
  advance(dt: number): number {
    this.acc += Math.min(Math.max(dt, 0), MAX_DT);
    let n = 0;
    while (this.acc >= TICK - 1e-9) {
      this.acc -= TICK;
      n++;
    }
    return n;
  }
  /** How far between two ticks the display currently is, 0..1. */
  get alpha(): number {
    return clamp(this.acc / TICK, 0, 1);
  }
  reset(): void {
    this.acc = 0;
  }
}

// ---------------------------------------------------------------- camera rail
/** Scales every zone's camera distance at once. */
const ZOOM = 0.86;
/** Follows Jack along a rail: each zone sets angle and distance and limits the look point. */
export class CameraRail {
  private zone: CameraZoneDef;
  private yaw = 0;
  private pitch = 20;
  private dist = 9;
  private off = v3();
  private at = v3();
  private fresh = true;

  constructor(private readonly level: LevelData) {
    this.zone = level.cameras.find((c) => c.id === 'alley') ?? level.cameras[0]!;
  }

  snap(): void {
    this.fresh = true;
  }

  update(w: World, dt: number): void {
    const p = w.player.body.pos;
    // The current zone keeps control until Jack is clearly inside another.
    const inside = this.level.cameras.find((c) => inBox(p, c.min, c.max));
    if (inside) this.zone = inside;
    const z = this.zone;
    const want = v3(
      clamp(p.x, z.clampMin[0], z.clampMax[0]),
      clamp(p.y, z.clampMin[1], z.clampMax[1]),
      clamp(p.z, z.clampMin[2], z.clampMax[2]),
    );
    const crowd = w.activeEncounter?.def.lock ? 1.1 : 0;
    const jump = Math.hypot(want.x - this.at.x, want.z - this.at.z) > 14;
    const k = this.fresh || jump ? 1 : 1 - Math.exp(-dt * 6);
    const slow = this.fresh || jump ? 1 : 1 - Math.exp(-dt * 2.6);
    const vert = this.fresh || jump ? 1 : 1 - Math.exp(-dt * (w.player.body.onGround || p.y < this.at.y - 0.5 ? 6 : 1.6));
    this.fresh = false;
    this.at.x += (want.x - this.at.x) * k;
    this.at.z += (want.z - this.at.z) * k;
    this.at.y += (want.y - this.at.y) * vert;
    this.yaw += (z.yaw - this.yaw) * slow;
    this.pitch += (z.pitch - this.pitch) * slow;
    this.dist += (z.dist * ZOOM + crowd - this.dist) * slow;
    this.off.x += (z.look[0] - this.off.x) * slow;
    this.off.y += (z.look[1] - this.off.y) * slow;
    this.off.z += (z.look[2] - this.off.z) * slow;
  }

  /** On touch screens the picture slides left, so fights stay clear of the buttons. */
  view(touch = false): CameraView {
    const y = (this.yaw * Math.PI) / 180;
    const q = (this.pitch * Math.PI) / 180;
    const aside = touch ? this.dist * 0.12 : 0;
    const look = v3(this.at.x + this.off.x + Math.cos(y) * aside, this.at.y + this.off.y, this.at.z + this.off.z - Math.sin(y) * aside);
    return {
      look,
      pos: v3(look.x + Math.sin(y) * Math.cos(q) * this.dist, look.y + Math.sin(q) * this.dist, look.z + Math.cos(y) * Math.cos(q) * this.dist),
      fov: 44,
      hide: new Set(this.zone.hide ?? []),
    };
  }

  /** Turn a screen-space stick into a world-space direction. */
  toWorld(x: number, y: number): { mx: number; mz: number } {
    const a = (this.yaw * Math.PI) / 180;
    return { mx: x * Math.cos(a) - y * Math.sin(a), mz: -x * Math.sin(a) - y * Math.cos(a) };
  }
}

// ---------------------------------------------------------------- title flyover
interface Shot {
  from: [Vec3, Vec3];
  to: [Vec3, Vec3];
  hide?: string[];
}
const SHOTS: Shot[] = [
  { from: [v3(1.5, 1.35, 0.6), v3(1.5, 1.15, 3.4)], to: [v3(0.3, 1.75, -0.1), v3(1.35, 1.15, 3.4)] },
  { from: [v3(-2.6, 3.4, 1), v3(0, 2, -14)], to: [v3(1.6, 4.2, -14), v3(0, 2.4, -32)] },
  { from: [v3(27, 11, -20), v3(33, 8.4, -36)], to: [v3(35, 9.6, -21), v3(37, 7.6, -36)], hide: ['alleyRight'] },
  { from: [v3(56, 4.6, -26.5), v3(61, 2, -38)], to: [v3(69, 3.8, -27), v3(66, 1.8, -38)], hide: ['yardLeft'] },
  { from: [v3(93, 12.6, -24), v3(99, 11.4, -38)], to: [v3(103, 11.2, -25), v3(107, 11.2, -37)] },
];
const SHOT_TIME = 7;

export class Engine {
  mode: Mode = 'title';
  world: World;
  readonly rail: CameraRail;
  private readonly step = new FixedStep();
  private readonly cheats = new CheatDetector();
  private readonly level: LevelData = LEVEL_1;
  private last = 0;
  private titleTime = 0;
  private startIndex = 0;
  /** Test hook: supplies commands instead of the real controls. */
  autopilot: ((w: World) => PlayerCommand) | null = null;

  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly audio: GameAudio,
    private readonly save: SaveFile,
    private readonly hud: Hud,
  ) {
    this.rail = new CameraRail(this.level);
    renderer.setMode(save.data.settings.render);
    renderer.loadLevel(this.level);
    this.world = this.newWorld();
    input.onPress = (b) => this.onPress(b);
    input.onNav = (d) => {
      if (this.mode !== 'playing') this.hud.navigate(d);
    };
    input.onDevice = (d) => hud.setDevice(d);
    hud.onAction = (a) => this.onMenu(a);
    hud.setDevice(input.device);
    this.applySettings();
    this.showTitle();
  }

  private newWorld(): World {
    const w = new World(this.level, (Math.random() * 1e9) | 0);
    this.renderer.setWorld(w);
    return w;
  }

  applySettings(): void {
    const s = this.save.data.settings;
    this.renderer.setMode(s.render);
    this.audio.setOptions(s.sfx, s.music);
    this.hud.setSettings(s);
  }

  // ------------------------------------------------------------- mode changes
  showTitle(): void {
    this.mode = 'title';
    this.world = this.newWorld();
    this.cheats.reset();
    this.audio.intensity = 0;
    this.audio.setDuck(1);
    this.hud.showTitle(this.save.data, this.level);
  }

  start(checkpoint = 0): void {
    this.startIndex = checkpoint;
    this.world = this.newWorld();
    if (checkpoint > 0) this.world.startFrom(checkpoint);
    if (this.save.data.cheats.allDragons) this.world.grantAllDragons();
    this.beginPlay();
  }

  private beginPlay(): void {
    this.mode = 'playing';
    this.rail.snap();
    this.step.reset();
    this.input.flush();
    this.renderer.fade = 0;
    this.hud.showPlay();
    this.audio.setDuck(1);
    this.audio.startMusic();
  }

  pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.input.releaseAll();
    this.audio.setDuck(0.35);
    this.hud.showPause();
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.input.flush();
    this.audio.setDuck(1);
    this.hud.showPlay();
  }

  private finishLevel(): void {
    const w = this.world;
    this.mode = 'grade';
    const grade = computeGrade(w.stats, this.level.parSeconds);
    const best = this.save.record(this.level.id, { grade, dragons: w.stats.dragons, gold: w.stats.gold, seconds: Math.round(w.stats.seconds) });
    this.audio.intensity = 0;
    this.audio.setDuck(0.6);
    this.hud.showGrade(w.stats, grade, gradeScore(w.stats, this.level.parSeconds), best);
  }

  // ------------------------------------------------------------- buttons
  private onPress(b: Button): void {
    this.audio.unlock();
    if (this.mode === 'playing') {
      if (b === 'pause') this.pause();
      return;
    }
    if (this.mode === 'title') {
      const cheat = this.cheats.pressButton(b);
      if (cheat) {
        this.unlockCheat(cheat);
        return;
      }
      // Cross is part of both codes, so do not start the game mid-sequence.
      if (this.cheats.inProgress && b !== 'pause') return;
    }
    if (this.mode === 'paused' && b === 'pause') this.resume();
    else if (b === 'jump' || b === 'pause') this.hud.confirm();
    else if (b === 'action') this.hud.back();
  }

  unlockCheat(id: CheatId): void {
    this.save.data.cheats[id] = true;
    this.save.write();
    this.audio.unlock();
    this.audio.play('cheat');
    this.hud.toast(id === 'levelSelect' ? 'LEVEL SELECT UNLOCKED!' : 'ALL DRAGONS UNLOCKED!', 'big');
    this.hud.showTitle(this.save.data, this.level);
  }

  private onMenu(a: MenuAction): void {
    this.audio.unlock();
    this.audio.play('click');
    const s = this.save.data.settings;
    switch (a.type) {
      case 'start':
        this.start(a.checkpoint ?? 0);
        break;
      case 'resume':
        this.resume();
        break;
      case 'restart':
        this.start(this.startIndex);
        break;
      case 'continue':
        this.world.continueRun();
        this.beginPlay();
        break;
      case 'title':
        this.showTitle();
        break;
      case 'pause':
        this.pause();
        break;
      case 'cheat':
        this.unlockCheat(a.id);
        break;
      case 'toggle':
        if (a.key === 'render') s.render = s.render === 'ps1' ? 'modern' : 'ps1';
        else s[a.key] = !s[a.key];
        this.save.write();
        this.applySettings();
        break;
    }
  }

  // ------------------------------------------------------------- loop
  private command(i: InputSnapshot): PlayerCommand {
    if (this.autopilot) return this.autopilot(this.world);
    const { mx, mz } = this.rail.toWorld(i.x, i.y);
    return { mx, mz, up: i.y, held: i.held, pressed: i.pressed };
  }

  /** Advance the simulation by whole ticks. */
  tick(n: number): void {
    for (let k = 0; k < n && this.mode === 'playing'; k++) {
      const snap = this.input.sample();
      this.hud.setStatus(snap.held.status, this.world);
      this.world.step(this.command(snap));
      this.rail.update(this.world, TICK);
      this.drainEvents();
    }
  }

  private drainEvents(): void {
    const w = this.world;
    const ev = w.events;
    w.events = [];
    for (const e of ev) {
      if (e.type === 'sfx') this.audio.play(e.id, e.volume);
      else if (e.type === 'voice') this.audio.say(e.who, e.line, e.id);
      else if (e.type === 'fx') this.renderer.effect(e.kind, e.pos);
      else if (e.type === 'shake') this.renderer.addShake(e.amount);
      else if (e.type === 'popup') this.hud.toast(e.text, e.tone);
      else if (e.type === 'gameOver') {
        this.mode = 'gameover';
        this.audio.play('gameover');
        this.audio.setDuck(0.2);
        this.hud.showGameOver();
      } else this.finishLevel();
    }
  }

  frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.input.pollGamepad();
    let view: CameraView;
    let alpha = 1;
    if (this.mode === 'title') {
      const n = this.step.advance(dt);
      for (let k = 0; k < n; k++) this.world.step({ mx: 0, mz: 0, up: 0, held: NONE, pressed: NONE });
      this.world.events = [];
      alpha = this.step.alpha;
      this.titleTime += dt;
      view = this.flyover();
    } else {
      if (this.mode === 'playing') {
        this.tick(this.step.advance(dt));
        alpha = this.world.hitstop > 0 ? 1 : this.step.alpha;
        const e = this.world.activeEncounter;
        this.audio.intensity = e ? 1 : 0;
        this.hud.update(this.world, dt);
      }
      this.renderer.fade = Math.min(1, this.renderer.fade + dt * 2.5);
      view = this.rail.view(this.input.device === 'touch');
    }
    // Safari ignores controller presses when deciding whether a page may play sound.
    const { sfx, music } = this.save.data.settings;
    this.hud.setSoundNote(this.mode === 'playing' && (sfx || music) && !this.audio.running);
    if (this.mode === 'paused') this.hud.updateDiagnostics(this.input.diagnostics(), `${this.renderer.resolution}  SOUND ${this.audio.status}<br>SPEED ${this.renderer.speed}`);
    if (this.mode === 'playing' && dist2d(view.look, this.world.player.body.pos) > 30) this.rail.snap();
    this.renderer.render(view, alpha, this.mode === 'paused' ? 0 : dt);
  }

  private flyover(): CameraView {
    const t = this.titleTime / SHOT_TIME;
    const shot = SHOTS[Math.floor(t) % SHOTS.length]!;
    const k = t % 1;
    const e = k * k * (3 - 2 * k) * 0.5 + k * 0.5;
    this.renderer.fade = clamp(Math.min(k * SHOT_TIME * 1.6, (1 - k) * SHOT_TIME * 1.6), 0, 1);
    const mix = (a: Vec3, b: Vec3): Vec3 => v3(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e, a.z + (b.z - a.z) * e);
    return { pos: mix(shot.from[0], shot.to[0]), look: mix(shot.from[1], shot.to[1]), fov: 44, hide: new Set(shot.hide ?? []) };
  }
}

const NONE = {
  punch: false, kick: false, jump: false, roll: false, counter: false, action: false, strafe: false, status: false, pause: false,
} as const;

