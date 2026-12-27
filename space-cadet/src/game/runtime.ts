import { Game, type GameEvent } from './game';
import { Autopilot } from './autopilot';
import {
  loadProfile, saveProfile, resetProfile, defaultProfile, evaluateProgress, addLeaderboard, qualifiesForLeaderboard,
  dailyChallenge, dailyGoalProgress, isTouchDevice, BALL_SKINS, activeTheme,
  type Profile, type Mode, type GameSummary, type Quality, type CameraMode,
} from './profile';
import { AudioEngine } from '../audio/audio';
import { selectTable, BLACK_HOLE } from '../table/layout';
import { isTableId, type TableId } from '../table/tables';
import { Input } from '../input/input';
import type { TableView } from '../render/view';
import type { HudHandle } from '../components/hud';

export type ScreenId =
  | 'title'
  | 'modes'
  | 'settings'
  | 'settings-pause'
  | 'hangar'
  | 'achievements'
  | 'stats'
  | 'leaderboard'
  | 'howto'
  | 'howto-pause'
  | 'pause'
  | 'gameover'
  | 'confirm-reset';

export type PlayState = 'menu' | 'playing' | 'paused' | 'over';

export interface GameOverInfo {
  summary: GameSummary;
  qualifies: boolean;
  best: boolean;
  unlocks: string[];
  dailyMet: boolean;
}

export interface RuntimeSnapshot {
  rev: number;
  screen: ScreenId | null;
  profile: Profile;
  gameOver: GameOverInfo | null;
  dynamicScale: number;
  ready: boolean;
}

const DT = 1 / 240;

const SERVER_SNAPSHOT: RuntimeSnapshot = {
  rev: 0,
  screen: 'title',
  profile: defaultProfile(),
  gameOver: null,
  dynamicScale: 1,
  ready: false,
};

/**
 * The play session: rules, audio, input and the fixed-timestep loop.
 * Rendering is a TableView attached by the react-three-fiber canvas.
 */
export class GameRuntime {
  profile: Profile;
  audio = new AudioEngine();
  game!: Game;
  view: TableView | null = null;
  hud: HudHandle | null = null;
  demo = true;
  pilot = new Autopilot(42);
  state: PlayState = 'menu';
  mode: Mode = 'classic';
  readonly touch: boolean;
  fpsAvg = 60;

  private input: Input | null = null;
  private acc = 0;
  private last = 0;
  private slowTimer = 0;
  private timeScale = 1;
  private launcherAmount: number | null = null;
  private recorded = false;
  private started = false;
  private css = { w: 1, h: 1, dpr: 1 };
  private overTimer = 0;
  private listeners = new Set<() => void>();
  private snapshot: RuntimeSnapshot;

  constructor() {
    this.profile = loadProfile();
    const s = this.profile.settings;
    if (!this.profile.unlockedSkins.includes(s.ballSkin)) s.ballSkin = 'chrome';
    if (!this.profile.unlockedThemes.includes(s.theme)) s.theme = 'nebula';
    // Ember Throne took Hyperdrive's place: a phone that last played Hyperdrive opens Ember Throne
    if (s.table === 'hyperdrive') s.table = 'ember';
    if (!isTableId(s.table)) s.table = 'galactic';
    selectTable(s.table as TableId);
    this.touch = isTouchDevice();
    this.snapshot = {
      rev: 0,
      screen: 'title',
      profile: this.profile,
      gameOver: null,
      dynamicScale: 1,
      ready: false,
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  getServerSnapshot = () => SERVER_SNAPSHOT;

  private commit(patch: Partial<RuntimeSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch, profile: this.profile, rev: this.snapshot.rev + 1 };
    for (const fn of this.listeners) fn();
  }

  setView(view: TableView | null) {
    this.view = view;
    if (view) view.shakeEnabled = this.profile.settings.shake;
  }

  /** Step dynamic resolution. drei's PerformanceMonitor calls this about every 2 seconds. */
  nudgeResolution(delta: number) {
    const view = this.view;
    if (!view || document.hidden) return;
    const next = Math.min(1, Math.max(0.6, Math.round((view.dynamicScale + delta) * 100) / 100));
    if (Math.abs(next - view.dynamicScale) < 0.001) return;
    view.dynamicScale = next;
    this.relayout();
    this.commit({ dynamicScale: next });
  }

  layout(w: number, h: number, dpr: number) {
    this.css = { w: Math.max(1, w), h: Math.max(1, h), dpr };
    this.relayout();
  }

  private relayout() {
    const view = this.view;
    if (!view) return;
    const { w, h, dpr } = this.css;
    const portrait = w / h < 0.8;
    view.safeTop = portrait && this.state !== 'menu' ? Math.max(56, (this.hud?.hudTopHeight ?? 0) + 6) : 0;
    // wide screens: the info panel sits on the right, so the table is framed in the space left of it
    const panel = !portrait && this.state !== 'menu' ? this.hud?.panelWidth ?? 0 : 0;
    view.safeRight = panel;
    document.documentElement.style.setProperty('--panel-w', `${Math.round(panel)}px`);
    view.safeBottom = 0;
    view.resize(w, h, dpr);
  }

  begin(touch: HTMLElement, hud: HudHandle | null) {
    if (this.started) return;
    this.started = true;
    this.hud = hud;
    this.last = performance.now();
    this.applyThemeVars();
    const s = this.profile.settings;
    this.audio.setVolumes(s.musicVol, s.sfxVol, s.voiceVol, s.voice);
    this.bindInput(touch);
    this.bindHost();
    this.newDemo();
    this.relayout();

    const qs = new URLSearchParams(location.search);
    const qTable = qs.get('table');
    const table = qTable === 'hyperdrive' ? 'ember' : qTable;
    if (isTableId(table)) this.setTable(table);
    const q = qs.get('q');
    if (q === 'low' || q === 'medium' || q === 'high' || q === 'ultra') this.setSetting('quality', q);
    const cam = qs.get('cam');
    if (cam === 'classic' || cam === 'modern') this.setSetting('camera', cam);
    const play = qs.get('play');
    if (play === 'classic' || play === 'campaign' || play === 'endless' || play === 'daily') this.startGame(play);
    // ?shot=mouth: for checking the art, drop the ball into the mouth scoop a few seconds in
    if (play && qs.get('shot') === 'mouth') {
      window.setTimeout(() => {
        const g = this.game;
        const b = g?.world.balls.find((x) => x.active && !x.captured);
        if (!g || !b) return;
        g.world.placeBall(b, BLACK_HOLE.x, BLACK_HOLE.y - 3);
        b.sensorsInside.delete('blackHole');
        b.vx = 0;
        b.vy = 40;
        b.layer = 0;
      }, 3000);
    }
    this.commit({ ready: true });
  }

  shutdown() {
    if (!this.started) return;
    this.started = false;
    if (this.overTimer) window.clearTimeout(this.overTimer);
    this.overTimer = 0;
    this.input?.dispose();
    this.input = null;
    this.unbindHost();
    this.flushStats();
    this.game?.dispose();
    this.audio.stopMusic();
    this.audio.suspend(true);
  }

  blip() {
    this.audio.play('lane', { vol: 0.35, pitch: 1.2 });
  }

  showScreen(screen: ScreenId | null) {
    this.commit({ screen });
  }

  // ----------------------------------------------------------------- games
  private newDemo() {
    this.game?.dispose();
    this.demo = true;
    this.game = new Game({ mode: 'classic', seed: (Math.random() * 1e9) | 0 });
    this.game.on((e) => this.view?.onEvent(e));
    this.game.start();
    this.pilot = new Autopilot((Math.random() * 1e6) | 0);
  }

  startGame = (mode: Mode) => {
    this.flushStats();
    this.mode = mode;
    this.game?.dispose();
    this.demo = false;
    const p = this.profile;
    const daily = mode === 'daily' ? dailyChallenge() : undefined;
    this.game = new Game({
      mode,
      daily,
      campaign: mode === 'campaign' ? { ...p.campaign } : undefined,
    });
    this.game.on((e) => this.onGameEvent(e));
    this.recorded = false;
    this.hud?.clearMessages();
    this.hud?.showHud(true);
    this.state = 'playing';
    this.input?.releaseAll();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.audio.unlock();
    this.audio.startMusic();
    this.audio.suspend(false);
    this.game.start();
    this.relayout();
    if (!p.seenTutorial) {
      p.seenTutorial = true;
      this.hud?.message(
        this.touch ? 'HOLD LEFT / RIGHT HALF' : 'Z  /  ←    ·    /  /  →',
        this.touch ? 'TO FLIP · DRAG THE LAUNCHER TO FIRE' : 'FLIPPERS · HOLD SPACE TO LAUNCH',
        4,
        '#29e3ff',
        0,
      );
      saveProfile(p);
    }
    this.commit({ screen: null, gameOver: null });
  };

  private onGameEvent(e: GameEvent) {
    this.view?.onEvent(e);
    this.hud?.onGameEvent(e);
    const s = this.profile.settings;
    switch (e.type) {
      case 'sfx':
        this.audio.play(e.name, { vol: e.vol, pan: e.x, pitch: e.pitch });
        break;
      case 'voice':
        this.audio.speak(e.text);
        break;
      case 'music':
        this.audio.setIntensity(e.intensity);
        break;
      case 'slowmo':
        if (s.slowmo) this.slowTimer = Math.max(this.slowTimer, e.duration);
        break;
      case 'haptic':
        if (s.haptics && navigator.vibrate) {
          try {
            navigator.vibrate(e.ms);
          } catch {
            /* ignore */
          }
        }
        break;
      case 'rank':
      case 'missionEnd':
        if (this.mode === 'campaign' && e.type === 'missionEnd' && e.success) this.saveCampaign();
        if (e.type === 'rank' && e.rank > this.profile.stats.highestRank) {
          this.profile.stats.highestRank = e.rank;
          this.checkUnlocks();
          saveProfile(this.profile);
        }
        break;
      case 'gameOver':
        this.finishGame(e.summary);
        break;
    }
  }

  private saveCampaign() {
    const g = this.game;
    this.profile.campaign.rank = g.rank;
    this.profile.campaign.mission = g.missionIndex;
    if (g.missionLoop > this.profile.campaign.loop) this.profile.campaign.completed = true;
    this.profile.campaign.loop = g.missionLoop;
    saveProfile(this.profile);
  }

  /** Merge this game's stats into the profile (once per game). */
  private flushStats() {
    if (this.demo || this.recorded || !this.game) return;
    this.recorded = true;
    const g = this.game;
    const s = this.profile.stats;
    const gs = g.gs;
    s.gamesPlayed++;
    s.totalScore += g.score;
    s.ballsPlayed += gs.balls;
    s.playTime += g.elapsed;
    s.bumperHits += gs.bumpers;
    s.slingHits += gs.slings;
    s.rampShots += gs.ramps;
    s.orbitShots += gs.orbits;
    s.spinnerSpins += gs.spins;
    s.dropTargets += gs.drops;
    s.dropBanks += gs.dropBanks;
    s.standupHits += gs.standups;
    s.blackHoles += gs.blackHoles;
    s.missionsCompleted += gs.missions;
    s.missionsFailed += gs.missionsFailed;
    s.multiballs += gs.multiballs;
    s.jackpots += gs.jackpots;
    s.superJackpots += gs.superJackpots;
    s.extraBalls += gs.extraBalls;
    s.ballSaves += gs.ballSaves;
    s.tilts += gs.tilts;
    s.skillShots += gs.skillShots;
    s.nudges += gs.nudges;
    s.bestCombo = Math.max(s.bestCombo, g.maxCombo);
    s.highestRank = Math.max(s.highestRank, g.rank);
    s.longestBall = Math.max(s.longestBall, gs.longestBall, g.ballTime);
    for (const id of gs.missionIds) s.missionCounts[id] = (s.missionCounts[id] ?? 0) + 1;
    if (this.mode === 'campaign') this.saveCampaign();
  }

  private checkUnlocks(summary?: GameSummary) {
    const r = evaluateProgress(this.profile, summary);
    const lines: string[] = [];
    for (const a of r.achievements) {
      this.hud?.toast('★ MEDAL EARNED · ', a.name);
      lines.push(`★ Medal: ${a.name}`);
    }
    for (const sk of r.skins) {
      this.hud?.toast('NEW BALL SKIN · ', sk.name);
      lines.push(`Unlocked ball: ${sk.name}`);
    }
    for (const t of r.themes) {
      this.hud?.toast('NEW LIGHTING THEME · ', t.name);
      lines.push(`Unlocked theme: ${t.name}`);
    }
    return lines;
  }

  private finishGame(summary: GameSummary) {
    const p = this.profile;
    this.flushStats();
    const prevBest = p.stats.bestScore[summary.mode];
    const best = summary.score > prevBest;
    if (best) p.stats.bestScore[summary.mode] = summary.score;
    let dailyMet = false;
    if (summary.mode === 'daily') {
      const d = dailyChallenge();
      dailyMet = dailyGoalProgress(d.goal, summary) >= d.goal.target;
      const rec = (p.daily[d.date] ??= { best: 0, completed: false });
      rec.best = Math.max(rec.best, summary.score);
      if (dailyMet && !rec.completed) {
        rec.completed = true;
        p.stats.dailyCompleted++;
      }
    }
    summary.dailyGoalMet = dailyMet;
    const unlocks = this.checkUnlocks(summary);
    const qualifies = qualifiesForLeaderboard(p, summary.score);
    const gameOver: GameOverInfo = { summary, qualifies, best: best && prevBest > 0, unlocks, dailyMet };
    saveProfile(p, true);
    this.state = 'over';
    this.commit({ gameOver });
    if (this.overTimer) window.clearTimeout(this.overTimer);
    this.overTimer = window.setTimeout(() => {
      if (this.state !== 'over') return;
      this.hud?.showHud(false);
      this.commit({ screen: 'gameover' });
    }, 2200);
  }

  submitName = (name: string) => {
    const p = this.profile;
    const g = this.game;
    p.lastName = name;
    addLeaderboard(p, { name, score: g.score, mode: this.mode, rank: g.rank, date: new Date().toISOString() });
    saveProfile(p, true);
    const gameOver = this.snapshot.gameOver ? { ...this.snapshot.gameOver, qualifies: false } : null;
    this.commit({ screen: 'leaderboard', gameOver });
  };

  togglePause = () => {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.input?.releaseAll();
      this.game.setFlipper('L', false);
      this.game.setFlipper('R', false);
      this.audio.suspend(true);
      this.commit({ screen: 'pause' });
    } else if (this.state === 'paused') {
      this.resume();
    }
  };

  resume = () => {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input?.releaseAll();
    this.audio.suspend(false);
    this.last = performance.now();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.commit({ screen: null });
  };

  quit = () => {
    if (this.overTimer) window.clearTimeout(this.overTimer);
    this.overTimer = 0;
    this.flushStats();
    saveProfile(this.profile, true);
    this.state = 'menu';
    this.audio.suspend(false);
    this.audio.setIntensity(0.6);
    this.hud?.showHud(false);
    this.hud?.clearMessages();
    this.newDemo();
    this.relayout();
    this.commit({ screen: 'title', gameOver: null });
  };

  restart = () => {
    this.startGame(this.mode);
  };

  // ------------------------------------------------------------- settings
  setSetting = <K extends keyof Profile['settings']>(k: K, v: Profile['settings'][K]) => {
    this.profile.settings[k] = v;
    saveProfile(this.profile);
    this.applySettings(k);
    this.commit({ dynamicScale: this.view?.dynamicScale ?? this.snapshot.dynamicScale });
  };

  /** Swap to another table from the title screen: new layout, art and rules wording. */
  setTable = (id: TableId) => {
    if (this.state !== 'menu' || this.profile.settings.table === id) return;
    this.profile.settings.table = id;
    saveProfile(this.profile);
    selectTable(id);
    this.view?.setTable(activeTheme(this.profile.settings));
    this.newDemo();
    this.applyThemeVars();
    this.commit({ dynamicScale: this.view?.dynamicScale ?? this.snapshot.dynamicScale });
  };

  resetProgress = () => {
    const table = this.profile.settings.table;
    this.profile = resetProfile();
    this.profile.settings.table = table; // keep the table that is loaded
    saveProfile(this.profile, true);
    this.applySettings();
    this.commit({ screen: 'title', dynamicScale: this.view?.dynamicScale ?? 1 });
  };

  private applySettings(changed?: keyof Profile['settings']) {
    const s = this.profile.settings;
    this.audio.setVolumes(s.musicVol, s.sfxVol, s.voiceVol, s.voice);
    const view = this.view;
    if (view) view.shakeEnabled = s.shake;
    if (view && (!changed || changed === 'quality')) {
      view.dynamicScale = 1;
      view.applyQuality(s.quality);
      this.relayout();
    }
    if (view && (!changed || changed === 'camera')) view.setCameraMode(s.camera);
    if (!changed || changed === 'theme') {
      view?.setTheme(activeTheme(s));
      this.applyThemeVars();
    }
    if (view && (!changed || changed === 'ballSkin')) {
      view.setBallSkin(BALL_SKINS.find((b) => b.id === s.ballSkin) ?? BALL_SKINS[0]);
    }
  }

  private applyThemeVars() {
    const t = activeTheme(this.profile.settings);
    const root = document.documentElement.style;
    root.setProperty('--c1', t.primary);
    root.setProperty('--c2', t.secondary);
    root.setProperty('--c3', t.accent);
  }

  // ---------------------------------------------------------------- frame
  /** Advance physics and the table. Called from the fiber frame loop. */
  frame() {
    if (!this.started || !this.view || !this.game) return;
    const now = performance.now();
    const rdt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (rdt > 0) this.fpsAvg += (1 / rdt - this.fpsAvg) * 0.05;

    if (this.slowTimer > 0) this.slowTimer -= rdt;
    const want = this.slowTimer > 0 ? 0.32 : 1;
    this.timeScale += (want - this.timeScale) * Math.min(1, rdt * (want < 1 ? 14 : 4));
    this.view.slowmoAmt = 1 - this.timeScale;

    const running = this.state === 'playing' || this.state === 'over' || this.state === 'menu';
    const g = this.game;
    if (running) {
      this.acc += rdt * this.timeScale;
      let steps = 0;
      while (this.acc >= DT && steps < 14) {
        if (this.demo) this.pilot.step(g, DT);
        g.step(DT);
        this.acc -= DT;
        steps++;
      }
      if (steps >= 14) this.acc = 0;
      if (this.demo && g.phase === 'gameOver') this.newDemo();
    }
    const alpha = running ? this.acc / DT : 1;
    this.view.update(g, alpha, rdt * (running ? this.timeScale : 0), rdt);

    if (!this.demo && this.hud) {
      const best = this.profile.stats.bestScore[this.mode];
      this.hud.updateHud(g, best, now, this.fpsAvg, this.profile.settings.showFps);
      this.hud.launcher(this.touch && this.state === 'playing' && g.manualPlunge, this.launcherAmount);
      let sp = 0;
      let ramp = false;
      let pan = 0;
      for (const b of g.world.balls) {
        if (b.captured || !b.active) continue;
        const v = Math.hypot(b.vx, b.vy);
        if (v > sp) {
          sp = v;
          ramp = b.layer > 0;
          pan = b.x / 27 - 1;
        }
      }
      this.audio.setRolling(this.state === 'playing' ? sp : 0, ramp, pan);
    } else {
      this.audio.setRolling(0, false, 0);
    }
  }

  // ------------------------------------------------------------- host events
  private bindInput(touch: HTMLElement) {
    this.input = new Input(touch, {
      flipper: (side, down) => this.state === 'playing' && this.game.setFlipper(side, down),
      plunger: (charging, amount, keyboard) => {
        if (this.state !== 'playing') return;
        this.game.keyboardCharging = !!keyboard;
        this.game.setPlunger(charging, amount);
      },
      nudge: (d) => this.state === 'playing' && this.game.nudge(d === 0 ? 0 : d),
      pause: () => this.togglePause(),
      isPlaying: () => this.state === 'playing',
      launcherActive: () => this.state === 'playing' && this.game.manualPlunge,
      launcherRect: () => this.hud?.launcherRect() ?? null,
      onLauncherDrag: (a) => {
        this.launcherAmount = a;
      },
    });
  }

  private onPointerUnlock = () => {
    this.audio.unlock();
    this.audio.startMusic();
    this.audio.setIntensity(this.state === 'playing' && this.game ? this.game.musicIntensity() : 0.6);
  };

  private onHide = () => {
    if (!document.hidden) return;
    if (this.state === 'playing') this.togglePause();
    this.flushStats();
    saveProfile(this.profile, true);
  };

  private onPageHide = () => {
    this.flushStats();
    saveProfile(this.profile, true);
  };

  private bindHost() {
    window.addEventListener('pointerdown', this.onPointerUnlock, { capture: true });
    window.addEventListener('keydown', this.onPointerUnlock, { capture: true });
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pagehide', this.onPageHide);
  }

  private unbindHost() {
    window.removeEventListener('pointerdown', this.onPointerUnlock, { capture: true });
    window.removeEventListener('keydown', this.onPointerUnlock, { capture: true });
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pagehide', this.onPageHide);
  }
}

export type { Quality, CameraMode };
