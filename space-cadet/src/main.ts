import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/600.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/800.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/share-tech-mono/400.css';
import './ui/styles.css';

import { Game, type GameEvent } from './game/game';
import { Autopilot } from './game/autopilot';
import {
  loadProfile, saveProfile, resetProfile, evaluateProgress, addLeaderboard, qualifiesForLeaderboard,
  dailyChallenge, dailyGoalProgress, isTouchDevice, BALL_SKINS, THEMES,
  type Profile, type Mode, type GameSummary,
} from './game/profile';
import { TableView } from './render/view';
import { AudioEngine } from './audio/audio';
import { Input } from './input/input';
import { UI } from './ui/ui';

const DT = 1 / 240;

type State = 'menu' | 'playing' | 'paused' | 'over';

class App {
  profile: Profile = loadProfile();
  view: TableView;
  audio = new AudioEngine();
  ui: UI;
  input: Input;
  game!: Game;
  demo = true;
  pilot = new Autopilot(42);
  state: State = 'menu';
  mode: Mode = 'classic';
  private acc = 0;
  private last = performance.now();
  private slowTimer = 0;
  private timeScale = 1;
  private fpsAvg = 60;
  private frameTimes: number[] = [];
  private perfTimer = 0;
  private launcherAmount: number | null = null;
  private recorded = false;
  private touch = isTouchDevice();

  constructor() {
    const canvas = document.getElementById('gl') as HTMLCanvasElement;
    this.view = new TableView(canvas);
    const s = this.profile.settings;
    // make sure saved cosmetics are still unlocked
    if (!this.profile.unlockedSkins.includes(s.ballSkin)) s.ballSkin = 'chrome';
    if (!this.profile.unlockedThemes.includes(s.theme)) s.theme = 'nebula';
    this.view.cameraMode = s.camera;
    this.view.build(THEMES.find((t) => t.id === s.theme) ?? THEMES[0], s.quality, BALL_SKINS.find((b) => b.id === s.ballSkin) ?? BALL_SKINS[0]);
    this.audio.setVolumes(s.musicVol, s.sfxVol, s.voiceVol, s.voice);

    this.ui = new UI(() => this.profile, {
      startGame: (m) => this.startGame(m),
      resume: () => this.resume(),
      restart: () => this.startGame(this.mode),
      quit: () => this.quit(),
      setSetting: (k, v) => this.setSetting(k, v),
      resetProgress: () => {
        this.profile = resetProfile();
        saveProfile(this.profile, true);
        this.applySettings();
      },
      submitName: (name) => this.submitName(name),
      click: () => this.audio.play('lane', { vol: 0.35, pitch: 1.2 }),
    });
    this.ui.onPauseRequest = () => this.togglePause();

    this.input = new Input(document.getElementById('touch')!, {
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
      launcherRect: () => this.ui.launcherRect(),
      onLauncherDrag: (a) => (this.launcherAmount = a),
    });

    // first gesture unlocks audio
    const unlock = () => {
      this.audio.unlock();
      this.audio.startMusic();
      this.audio.setIntensity(this.state === 'playing' ? this.game.musicIntensity() : 0.6);
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });

    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'playing') this.togglePause();
        this.flushStats();
        saveProfile(this.profile, true);
      }
    });
    window.addEventListener('pagehide', () => {
      this.flushStats();
      saveProfile(this.profile, true);
    });

    this.newDemo();
    this.resize();
    this.ui.show('title');
    requestAnimationFrame((t) => this.frame(t));
    // debug / QA hooks: ?q=low|medium|high|ultra  ?cam=modern  ?play=classic
    const qs = new URLSearchParams(location.search);
    const q = qs.get('q');
    if (q === 'low' || q === 'medium' || q === 'high' || q === 'ultra') this.setSetting('quality', q);
    const cam = qs.get('cam');
    if (cam === 'classic' || cam === 'modern') this.setSetting('camera', cam);
    const play = qs.get('play');
    if (play === 'classic' || play === 'campaign' || play === 'endless' || play === 'daily') this.startGame(play);
  }

  // ----------------------------------------------------------------- games
  private newDemo() {
    this.game?.dispose();
    this.demo = true;
    this.game = new Game({ mode: 'classic', seed: (Math.random() * 1e9) | 0 });
    this.game.on((e) => this.view.onEvent(e));
    this.game.start();
    this.pilot = new Autopilot((Math.random() * 1e6) | 0);
  }

  startGame(mode: Mode) {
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
    this.ui.clearMessages();
    this.ui.hide();
    this.ui.showHud(true);
    this.state = 'playing';
    this.input.releaseAll();
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.audio.unlock();
    this.audio.startMusic();
    this.audio.suspend(false);
    this.game.start();
    this.resize();
    if (!p.seenTutorial) {
      p.seenTutorial = true;
      this.ui.message(this.touch ? 'HOLD LEFT / RIGHT HALF' : 'Z  /  ←    ·    /  /  →', this.touch ? 'TO FLIP · DRAG THE LAUNCHER TO FIRE' : 'FLIPPERS · HOLD SPACE TO LAUNCH', 4, '#29e3ff', 0);
      saveProfile(p);
    }
  }

  private onGameEvent(e: GameEvent) {
    this.view.onEvent(e);
    this.ui.onGameEvent(e);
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

  /** merge this game's stats into the profile (once per game) */
  private flushStats(summary?: GameSummary) {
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
    void summary;
  }

  private checkUnlocks(summary?: GameSummary) {
    const r = evaluateProgress(this.profile, summary);
    const lines: string[] = [];
    for (const a of r.achievements) {
      this.ui.toast(`★ MEDAL EARNED · <b>${a.name}</b>`);
      lines.push(`★ Medal: ${a.name}`);
    }
    for (const sk of r.skins) {
      this.ui.toast(`NEW BALL SKIN · <b>${sk.name}</b>`);
      lines.push(`Unlocked ball: ${sk.name}`);
    }
    for (const t of r.themes) {
      this.ui.toast(`NEW LIGHTING THEME · <b>${t.name}</b>`);
      lines.push(`Unlocked theme: ${t.name}`);
    }
    return lines;
  }

  private finishGame(summary: GameSummary) {
    const p = this.profile;
    this.flushStats(summary);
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
    this.ui.setGameOver(summary, qualifies, best && prevBest > 0, unlocks, dailyMet);
    saveProfile(p, true);
    this.state = 'over';
    window.setTimeout(() => {
      if (this.state !== 'over') return;
      this.ui.showHud(false);
      this.ui.show('gameover');
    }, 2200);
  }

  private submitName(name: string) {
    const p = this.profile;
    const g = this.game;
    p.lastName = name;
    addLeaderboard(p, { name, score: g.score, mode: this.mode, rank: g.rank, date: new Date().toISOString() });
    saveProfile(p, true);
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.input.releaseAll();
      this.game.setFlipper('L', false);
      this.game.setFlipper('R', false);
      this.audio.suspend(true);
      this.ui.show('pause');
    } else if (this.state === 'paused') {
      this.resume();
    }
  }

  resume() {
    if (this.state !== 'paused') return;
    this.ui.hide();
    this.state = 'playing';
    this.input.releaseAll();
    this.audio.suspend(false);
    this.last = performance.now();
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  quit() {
    this.flushStats();
    saveProfile(this.profile, true);
    this.state = 'menu';
    this.audio.suspend(false);
    this.audio.setIntensity(0.6);
    this.ui.showHud(false);
    this.ui.clearMessages();
    this.newDemo();
    this.ui.show('title');
    this.resize();
  }

  // ------------------------------------------------------------- settings
  setSetting<K extends keyof Profile['settings']>(k: K, v: Profile['settings'][K]) {
    this.profile.settings[k] = v;
    saveProfile(this.profile);
    this.applySettings(k);
  }

  private applySettings(changed?: keyof Profile['settings']) {
    const s = this.profile.settings;
    this.audio.setVolumes(s.musicVol, s.sfxVol, s.voiceVol, s.voice);
    if (!changed || changed === 'quality') {
      this.view.dynamicScale = 1;
      this.view.applyQuality(s.quality);
      this.resize();
    }
    if (!changed || changed === 'camera') this.view.setCameraMode(s.camera);
    if (!changed || changed === 'theme') {
      const t = THEMES.find((x) => x.id === s.theme) ?? THEMES[0];
      this.view.setTheme(t);
      document.documentElement.style.setProperty('--c1', t.primary);
      document.documentElement.style.setProperty('--c3', t.accent);
      document.documentElement.style.setProperty('--c2', t.secondary);
    }
    if (!changed || changed === 'ballSkin') this.view.setBallSkin(BALL_SKINS.find((b) => b.id === s.ballSkin) ?? BALL_SKINS[0]);
  }

  // ---------------------------------------------------------------- frame
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const portrait = w / h < 0.8;
    this.view.safeTop = portrait && this.state !== 'menu' ? Math.max(56, this.ui.hudTopHeight + 6) : 0;
    this.view.safeBottom = 0;
    this.view.resize(w, h);
  }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    const rdt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.trackPerformance(rdt);

    // cinematic slow motion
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
    this.view.update(this.game, alpha, rdt * (running ? this.timeScale : 0), rdt);
    this.view.render();

    if (!this.demo) {
      const best = this.profile.stats.bestScore[this.mode];
      this.ui.updateHud(g, best, now, this.fpsAvg, this.profile.settings.showFps);
      this.ui.launcher(this.touch && this.state === 'playing' && g.manualPlunge, this.launcherAmount);
      // rolling sound from the fastest free ball
      let sp = 0, ramp = false, pan = 0;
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

  /** dynamic resolution: keep frame rate smooth on weaker devices */
  private trackPerformance(rdt: number) {
    if (rdt <= 0) return;
    this.fpsAvg += (1 / rdt - this.fpsAvg) * 0.05;
    this.frameTimes.push(rdt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    this.perfTimer += rdt;
    if (this.perfTimer < 2 || document.hidden) return;
    this.perfTimer = 0;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    const v = this.view;
    if (avg > 1 / 48 && v.dynamicScale > 0.6) {
      v.dynamicScale = Math.max(0.6, v.dynamicScale - 0.1);
      this.resize();
    } else if (avg < 1 / 75 && v.dynamicScale < 1) {
      v.dynamicScale = Math.min(1, v.dynamicScale + 0.05);
      this.resize();
    }
  }
}

async function boot() {
  const fill = document.getElementById('load-fill')!;
  const msg = document.getElementById('load-msg')!;
  const step = (p: number, m: string) => {
    fill.style.width = `${p}%`;
    msg.textContent = m;
  };
  const test = document.createElement('canvas');
  if (!(test.getContext('webgl2') || test.getContext('webgl'))) {
    step(100, 'WebGL is not available on this device/browser.');
    return;
  }
  step(20, 'Loading typefaces…');
  try {
    await Promise.race([
      Promise.all(['500', '700', '800', '900'].map((w) => document.fonts.load(`${w} 40px Orbitron`)).concat(document.fonts.load('40px "Share Tech Mono"'))),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch {
    /* fonts are optional */
  }
  step(55, 'Assembling the table…');
  await new Promise((r) => requestAnimationFrame(r));
  try {
    const app = new App();
    (window as unknown as { app: App }).app = app;
  } catch (err) {
    console.error(err);
    step(100, 'Failed to start: ' + (err as Error).message);
    return;
  }
  step(100, 'Ready');
  const l = document.getElementById('loading')!;
  l.classList.add('done');
  setTimeout(() => l.remove(), 600);

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

void boot();
