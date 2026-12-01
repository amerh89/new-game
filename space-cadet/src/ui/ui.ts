import type { Game, GameEvent } from '../game/game';
import { MISSIONS, RANKS } from '../game/missions';
import {
  ACHIEVEMENTS, BALL_SKINS, THEMES, dailyChallenge, todayKey,
  type Profile, type Mode, type Quality, type CameraMode, type GameSummary,
} from '../game/profile';

export interface UIActions {
  startGame(mode: Mode): void;
  resume(): void;
  restart(): void;
  quit(): void;
  setSetting<K extends keyof Profile['settings']>(k: K, v: Profile['settings'][K]): void;
  resetProgress(): void;
  submitName(name: string): void;
  click(): void;
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function rankBadge(rank: number) {
  const chev = Math.min(3, (rank % 3) + 1);
  const stars = Math.floor(rank / 3);
  let s = `<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset="1" stop-color="#ffb300"/></linearGradient></defs>`;
  s += `<path d="M20 2 L36 9 L36 22 C36 31 28 36 20 39 C12 36 4 31 4 22 L4 9 Z" fill="rgba(20,16,4,0.8)" stroke="url(#rg)" stroke-width="2"/>`;
  for (let i = 0; i < chev; i++) s += `<path d="M11 ${26 - i * 5} L20 ${21 - i * 5} L29 ${26 - i * 5}" fill="none" stroke="url(#rg)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (let i = 0; i < stars; i++) s += `<circle cx="${20 + (i - (stars - 1) / 2) * 7}" cy="9.5" r="2.2" fill="#fff6c8"/>`;
  return s + '</svg>';
}

export class UI {
  private screens = document.getElementById('screens')!;
  private hud = document.getElementById('hud')!;
  private els = {
    score: document.getElementById('score')!,
    balls: document.getElementById('balls')!,
    mult: document.getElementById('mult')!,
    hiscore: document.getElementById('hiscore')!,
    rank: document.getElementById('rank')!,
    rankBadge: document.getElementById('rank-badge')!,
    mission: document.getElementById('mission')!,
    mode: document.getElementById('mode-label')!,
    banner: document.getElementById('banner')!,
    status: document.getElementById('status')!,
    tilt: document.getElementById('tiltbar')!,
    fps: document.getElementById('fps')!,
    bonus: document.getElementById('bonus')!,
    toasts: document.getElementById('toasts')!,
    launcher: document.getElementById('launcher')!,
    pause: document.getElementById('pause-btn')!,
  };
  private cache: Record<string, string | number> = {};
  private queue: { text: string; sub?: string; time: number; color?: string; priority: number }[] = [];
  private current: { until: number; priority: number } | null = null;
  current_screen = '';
  private lbFilter: Mode | 'all' = 'all';
  private pendingSummary: { summary: GameSummary; qualifies: boolean; best: boolean; unlocks: string[]; dailyMet: boolean } | null = null;

  constructor(private profile: () => Profile, private act: UIActions) {
    this.screens.addEventListener('click', (e) => this.onClick(e));
    this.screens.addEventListener('input', (e) => this.onInput(e));
    this.els.pause.addEventListener('click', () => this.act.resume === undefined ? null : this.pauseClicked());
  }

  onPauseRequest: () => void = () => {};
  private pauseClicked() {
    this.onPauseRequest();
  }

  // ------------------------------------------------------------------ screens
  show(name: string) {
    this.current_screen = name;
    const p = this.profile();
    let html = '';
    switch (name) {
      case 'title':
        html = this.titleScreen(p);
        break;
      case 'modes':
        html = this.modesScreen(p);
        break;
      case 'settings':
      case 'settings-pause':
        html = this.settingsScreen(p, name === 'settings-pause');
        break;
      case 'hangar':
        html = this.hangarScreen(p);
        break;
      case 'achievements':
        html = this.achievementsScreen(p);
        break;
      case 'stats':
        html = this.statsScreen(p);
        break;
      case 'leaderboard':
        html = this.leaderboardScreen(p);
        break;
      case 'howto':
      case 'howto-pause':
        html = this.howtoScreen(name === 'howto-pause');
        break;
      case 'pause':
        html = this.pauseScreen();
        break;
      case 'gameover':
        html = this.gameOverScreen(p);
        break;
      case 'confirm-reset':
        html = `<div class="screen"><div class="card panel-glass center"><h2>RESET PROGRESS?</h2><p class="muted">This erases your ranks, unlocks, achievements, statistics and leaderboard on this device.</p><div class="foot"><button class="btn" data-go="settings">CANCEL</button><button class="btn primary" data-act="reset">ERASE</button></div></div></div>`;
        break;
      case '':
        html = '';
        break;
    }
    this.screens.innerHTML = html;
    const first = this.screens.querySelector<HTMLElement>('[autofocus], .btn.primary');
    if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
  }

  hide() {
    this.show('');
  }

  private titleScreen(p: Profile) {
    const d = dailyChallenge();
    const done = p.daily[d.date]?.completed;
    return `<div class="screen clear"><div>
      <div class="title-block"><div class="title">SPACE CADET</div><div class="subtitle">GALACTIC REMASTER</div></div>
      <div class="menu">
        <button class="btn primary" data-go="modes">LAUNCH</button>
        <div class="grid2">
          <button class="btn" data-go="hangar">HANGAR</button>
          <button class="btn" data-go="achievements">MEDALS</button>
          <button class="btn" data-go="leaderboard">SCORES</button>
          <button class="btn" data-go="stats">STATS</button>
        </div>
        <div class="grid2">
          <button class="btn" data-go="settings">SETTINGS</button>
          <button class="btn" data-go="howto">HOW TO PLAY</button>
        </div>
        <div class="muted center" style="margin-top:6px">RANK: ${esc(RANKS[p.stats.highestRank].toUpperCase())} · BEST ${fmt(Math.max(...Object.values(p.stats.bestScore)))}${done ? ' · DAILY ✓' : ''}</div>
      </div></div></div>`;
  }

  private modesScreen(p: Profile) {
    const d = dailyChallenge();
    const today = p.daily[d.date];
    const c = p.campaign;
    const next = MISSIONS[c.mission % MISSIONS.length];
    return `<div class="screen"><div class="card panel-glass">
      <h2>SELECT MISSION PROFILE</h2>
      <div class="menu" style="width:100%">
        <button class="btn primary" data-mode="classic">CLASSIC<span class="desc">The original rules: 3 balls, earn ranks from Cadet up in one game.</span></button>
        <button class="btn" data-mode="campaign">CAMPAIGN<span class="desc">Progress is saved. Current rank ${esc(RANKS[c.rank])} · next: ${esc(next.secret && c.rank < 8 ? 'Classified' : next.name)}${c.loop ? ` · Elite loop ${c.loop}` : ''}</span></button>
        <button class="btn" data-mode="endless">ENDLESS<span class="desc">One ball, rising gravity. Missions recharge your shield. Survive.</span></button>
        <div class="daily"><b>DAILY CHALLENGE · ${d.date}</b><br>${esc(d.modifier.name)}: ${esc(d.modifier.desc)}<br>Goal: ${esc(d.goal.text)}${today ? `<br>Best today: ${fmt(today.best)} ${today.completed ? '· <b>COMPLETE ✓</b>' : ''}` : ''}</div>
        <button class="btn" data-mode="daily">PLAY DAILY CHALLENGE</button>
      </div>
      <div class="foot"><button class="btn small" data-go="title">BACK</button></div>
    </div></div>`;
  }

  private settingsScreen(p: Profile, inPause: boolean) {
    const s = p.settings;
    const opt = (key: string, val: string, label: string, cur: string) => `<button class="opt ${cur === val ? 'on' : ''}" data-set="${key}" data-val="${val}">${label}</button>`;
    const tog = (key: string, cur: boolean) => `<div class="opts">${opt(key, 'true', 'ON', String(cur))}${opt(key, 'false', 'OFF', String(cur))}</div>`;
    const q = s.quality;
    return `<div class="screen"><div class="card panel-glass">
      <h2>SETTINGS</h2>
      <div class="setting">GRAPHICS<div class="opts">${(['low', 'medium', 'high', 'ultra'] as Quality[]).map((v) => opt('quality', v, v.toUpperCase(), q)).join('')}</div></div>
      <div class="setting">CAMERA<div class="opts">${(['classic', 'modern'] as CameraMode[]).map((v) => opt('camera', v, v === 'classic' ? 'CLASSIC' : 'PERSPECTIVE', s.camera)).join('')}</div></div>
      <div class="setting">MUSIC<input type="range" min="0" max="1" step="0.05" value="${s.musicVol}" data-range="musicVol"></div>
      <div class="setting">SOUND FX<input type="range" min="0" max="1" step="0.05" value="${s.sfxVol}" data-range="sfxVol"></div>
      <div class="setting">VOICE VOLUME<input type="range" min="0" max="1" step="0.05" value="${s.voiceVol}" data-range="voiceVol"></div>
      <div class="setting">COMMANDER VOICE${tog('voice', s.voice)}</div>
      <div class="setting">CINEMATIC SLOW-MO${tog('slowmo', s.slowmo)}</div>
      <div class="setting">VIBRATION${tog('haptics', s.haptics)}</div>
      <div class="setting">FPS COUNTER${tog('showFps', s.showFps)}</div>
      <div class="foot">
        <button class="btn small" data-go="${inPause ? 'pause' : 'title'}">BACK</button>
        ${inPause ? '' : '<button class="btn small" data-go="confirm-reset">RESET PROGRESS</button>'}
      </div>
    </div></div>`;
  }

  private hangarScreen(p: Profile) {
    const skins = BALL_SKINS.map((s) => {
      const un = p.unlockedSkins.includes(s.id);
      const sel = p.settings.ballSkin === s.id;
      return `<div class="item ${un ? '' : 'locked'} ${sel ? 'sel' : ''}">
        <div class="ic" style="background: radial-gradient(circle at 35% 30%, #fff, ${s.color} 45%, ${s.emissive ?? '#111'}); box-shadow: 0 0 10px ${s.emissive ?? s.color}"></div>
        <div><div class="tt">${esc(s.name)}</div><div class="dd">${un ? esc(s.desc) : '🔒 ' + esc(s.unlock)}</div></div>
        <div class="rt">${un ? `<button class="opt ${sel ? 'on' : ''}" data-set="ballSkin" data-val="${s.id}">${sel ? 'EQUIPPED' : 'EQUIP'}</button>` : ''}</div></div>`;
    }).join('');
    const themes = THEMES.map((t) => {
      const un = p.unlockedThemes.includes(t.id);
      const sel = p.settings.theme === t.id;
      return `<div class="item ${un ? '' : 'locked'} ${sel ? 'sel' : ''}">
        <div class="ic" style="background: conic-gradient(${t.primary}, ${t.secondary}, ${t.accent}, ${t.primary})"></div>
        <div><div class="tt">${esc(t.name)}</div><div class="dd">${un ? 'Table lighting theme' : '🔒 ' + esc(t.unlock)}</div></div>
        <div class="rt">${un ? `<button class="opt ${sel ? 'on' : ''}" data-set="theme" data-val="${t.id}">${sel ? 'ACTIVE' : 'APPLY'}</button>` : ''}</div></div>`;
    }).join('');
    return `<div class="screen"><div class="card wide panel-glass">
      <h2>HANGAR</h2>
      <div class="grid2" style="align-items:start">
        <div><div class="lbl" style="margin-bottom:8px">BALL SKINS</div><div class="list">${skins}</div></div>
        <div><div class="lbl" style="margin-bottom:8px">LIGHTING THEMES</div><div class="list">${themes}</div></div>
      </div>
      <div class="foot"><button class="btn small" data-go="title">BACK</button></div>
    </div></div>`;
  }

  private achievementsScreen(p: Profile) {
    const got = ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length;
    const items = ACHIEVEMENTS.map((a) => {
      const t = p.achievements[a.id];
      return `<div class="item ${t ? '' : 'locked'}"><div class="ic" style="background:${t ? 'radial-gradient(circle,#fff3b0,#ffb300)' : 'rgba(255,255,255,0.08)'}">${t ? '★' : '☆'}</div>
        <div><div class="tt">${esc(a.name)}</div><div class="dd">${esc(a.desc)}</div></div>
        <div class="rt dd">${t ? new Date(t).toLocaleDateString() : ''}</div></div>`;
    }).join('');
    return `<div class="screen"><div class="card wide panel-glass">
      <h2>MEDALS · ${got}/${ACHIEVEMENTS.length}</h2><div class="list">${items}</div>
      <div class="foot"><button class="btn small" data-go="title">BACK</button></div></div></div>`;
  }

  private statsScreen(p: Profile) {
    const s = p.stats;
    const time = `${Math.floor(s.playTime / 3600)}h ${Math.floor((s.playTime % 3600) / 60)}m`;
    const rows: [string, string | number][] = [
      ['GAMES PLAYED', s.gamesPlayed], ['TOTAL SCORE', fmt(s.totalScore)], ['PLAY TIME', time],
      ['BEST CLASSIC', fmt(s.bestScore.classic)], ['BEST CAMPAIGN', fmt(s.bestScore.campaign)], ['BEST ENDLESS', fmt(s.bestScore.endless)],
      ['BEST DAILY', fmt(s.bestScore.daily)], ['HIGHEST RANK', RANKS[s.highestRank]], ['MISSIONS DONE', s.missionsCompleted],
      ['MISSIONS FAILED', s.missionsFailed], ['RAMP SHOTS', s.rampShots], ['ORBITS', s.orbitShots], ['BUMPER HITS', fmt(s.bumperHits)],
      ['SLINGSHOTS', fmt(s.slingHits)], ['SPINNER SPINS', fmt(s.spinnerSpins)], ['DROP TARGETS', s.dropTargets], ['ASTEROID FIELDS', s.dropBanks],
      ['BLACK HOLES', s.blackHoles], ['MULTIBALLS', s.multiballs], ['JACKPOTS', s.jackpots], ['SUPER JACKPOTS', s.superJackpots],
      ['SKILL SHOTS', s.skillShots], ['EXTRA BALLS', s.extraBalls], ['BALL SAVES', s.ballSaves], ['BEST COMBO', s.bestCombo],
      ['LONGEST BALL', `${Math.round(s.longestBall)}s`], ['NUDGES', s.nudges], ['TILTS', s.tilts], ['BALLS PLAYED', s.ballsPlayed],
      ['DAILY CHALLENGES', s.dailyCompleted],
    ];
    return `<div class="screen"><div class="card wide panel-glass">
      <h2>PILOT RECORD</h2><div class="stats">${rows.map(([k, v]) => `<div class="stat"><div class="v">${esc(String(v))}</div><div class="k">${k}</div></div>`).join('')}</div>
      <div class="foot"><button class="btn small" data-go="title">BACK</button></div></div></div>`;
  }

  private leaderboardScreen(p: Profile) {
    const modes: (Mode | 'all')[] = ['all', 'classic', 'campaign', 'endless', 'daily'];
    const list = p.leaderboard.filter((e) => this.lbFilter === 'all' || e.mode === this.lbFilter).slice(0, 10);
    const rows = list.length
      ? list.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.name)}</td><td>${e.mode.toUpperCase()}</td><td>${esc(RANKS[e.rank] ?? '')}</td><td class="s">${fmt(e.score)}</td></tr>`).join('')
      : `<tr><td colspan="5" class="muted center">No scores yet. Go make history, cadet.</td></tr>`;
    return `<div class="screen"><div class="card wide panel-glass">
      <h2>HALL OF FAME</h2>
      <div class="tabs">${modes.map((m) => `<button class="opt ${this.lbFilter === m ? 'on' : ''}" data-lb="${m}">${m.toUpperCase()}</button>`).join('')}</div>
      <table class="lb"><tr><th>#</th><th>PILOT</th><th>MODE</th><th>RANK</th><th style="text-align:right">SCORE</th></tr>${rows}</table>
      <div class="foot"><button class="btn small" data-go="title">BACK</button></div></div></div>`;
  }

  private howtoScreen(inPause: boolean) {
    return `<div class="screen"><div class="card wide panel-glass how">
      <h2>FLIGHT MANUAL</h2>
      <div class="grid2" style="align-items:start">
      <div>
        <h4>KEYBOARD</h4>
        <div class="keys">
          <kbd>Z</kbd><span>or <kbd>←</kbd> / <kbd>Left Shift</kbd> — left flipper</span>
          <kbd>/</kbd><span>or <kbd>→</kbd> / <kbd>Right Shift</kbd> — right flipper</span>
          <kbd>Space</kbd><span>hold to pull the plunger, release to launch</span>
          <kbd>A</kbd> <span><kbd>D</kbd> — nudge the table (careful: tilt!)</span>
          <kbd>Esc</kbd><span>pause</span>
        </div>
        <h4>TOUCH</h4>
        <p>Hold the <b>left half</b> or <b>right half</b> of the screen for the flippers — use both at once. Drag the glowing <b>launcher</b> down and release to fire. Flick a finger upward to nudge.</p>
      </div>
      <div>
        <h4>MISSIONS &amp; RANKS</h4>
        <p>Shoot the <b>Black Hole</b> when it glows to accept a mission. Complete its objectives before the timer runs out to earn a <b>promotion</b>.</p>
        <div class="ranklist">${RANKS.map((r) => `<span>${esc(r)}</span>`).join('')}</div>
        <h4>SCORING</h4>
        <p>Roll through all three <b>NAV lanes</b> to raise the multiplier (flippers rotate lit lanes). Make <b>both ramps</b> to light <b>lock</b>; lock two balls for <b>multiball</b> and jackpots. The <b>Asteroid Field</b> arms the <b>kickback</b>. Plunge into the flashing lane for a <b>skill shot</b>.</p>
      </div></div>
      <div class="foot"><button class="btn small" data-go="${inPause ? 'pause' : 'title'}">BACK</button></div></div></div>`;
  }

  private pauseScreen() {
    return `<div class="screen"><div class="card panel-glass center">
      <h2>PAUSED</h2>
      <div class="menu">
        <button class="btn primary" data-act="resume">RESUME</button>
        <button class="btn" data-act="restart">RESTART</button>
        <button class="btn" data-go="settings-pause">SETTINGS</button>
        <button class="btn" data-go="howto-pause">HOW TO PLAY</button>
        <button class="btn" data-act="quit">QUIT TO MENU</button>
      </div></div></div>`;
  }

  setGameOver(summary: GameSummary, qualifies: boolean, best: boolean, unlocks: string[], dailyMet: boolean) {
    this.pendingSummary = { summary, qualifies, best, unlocks, dailyMet };
  }

  private gameOverScreen(p: Profile) {
    const g = this.pendingSummary;
    if (!g) return '';
    const s = g.summary;
    return `<div class="screen"><div class="card panel-glass center">
      <h2>${s.mode === 'endless' ? 'PATROL ENDED' : 'GAME OVER'}</h2>
      ${g.best ? '<div class="chip" style="display:inline-block;margin-bottom:6px">NEW PERSONAL BEST</div>' : ''}
      <div class="big-score">${fmt(s.score)}</div>
      <div class="muted">RANK ${esc(RANKS[s.rank].toUpperCase())} · ${s.missions} MISSION${s.missions === 1 ? '' : 'S'} · ${s.ramps} RAMPS · ${Math.floor(s.duration / 60)}:${String(Math.floor(s.duration % 60)).padStart(2, '0')}</div>
      ${s.mode === 'daily' ? `<div class="daily" style="margin-top:12px">${g.dailyMet ? '<b>DAILY GOAL COMPLETE ✓</b>' : 'Daily goal not reached: ' + esc(dailyChallenge().goal.text)}</div>` : ''}
      ${g.unlocks.length ? `<div class="muted" style="margin-top:10px;color:var(--gold)">${g.unlocks.map(esc).join('<br>')}</div>` : ''}
      ${g.qualifies ? `<div style="margin-top:16px"><div class="lbl" style="margin-bottom:6px">ENTER CALLSIGN FOR THE HALL OF FAME</div>
        <input class="name-input" id="name" maxlength="10" value="${esc(p.lastName)}" autocomplete="off" spellcheck="false" autofocus>
        <div class="foot"><button class="btn primary" data-act="submit">SAVE SCORE</button></div></div>`
      : `<div class="foot"><button class="btn primary" data-act="again">PLAY AGAIN</button><button class="btn" data-act="menu">MAIN MENU</button></div>`}
    </div></div>`;
  }

  // -------------------------------------------------------------- handlers
  private onClick(e: Event) {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    this.act.click();
    const go = t.dataset.go;
    if (go !== undefined) return this.show(go);
    if (t.dataset.mode) return this.act.startGame(t.dataset.mode as Mode);
    if (t.dataset.lb) {
      this.lbFilter = t.dataset.lb as Mode | 'all';
      return this.show('leaderboard');
    }
    if (t.dataset.set) {
      const k = t.dataset.set as keyof Profile['settings'];
      const raw = t.dataset.val!;
      const v = raw === 'true' ? true : raw === 'false' ? false : raw;
      this.act.setSetting(k, v as never);
      return this.show(this.current_screen);
    }
    switch (t.dataset.act) {
      case 'resume':
        return this.act.resume();
      case 'restart':
        return this.act.restart();
      case 'quit':
        return this.act.quit();
      case 'reset':
        this.act.resetProgress();
        return this.show('title');
      case 'submit': {
        const input = this.screens.querySelector<HTMLInputElement>('#name');
        const name = (input?.value || 'CADET').toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 10) || 'CADET';
        this.act.submitName(name);
        this.pendingSummary!.qualifies = false;
        this.lbFilter = 'all';
        return this.show('leaderboard');
      }
      case 'again':
        return this.act.restart();
      case 'menu':
        return this.act.quit();
    }
  }

  private onInput(e: Event) {
    const t = e.target as HTMLInputElement;
    if (t.dataset.range) this.act.setSetting(t.dataset.range as 'musicVol', parseFloat(t.value));
  }

  // ------------------------------------------------------------------ HUD
  showHud(on: boolean) {
    this.hud.classList.toggle('hidden', !on);
    if (!on) {
      this.els.launcher.classList.add('hidden');
      this.els.bonus.classList.add('hidden');
    }
  }

  private set(key: string, el: HTMLElement, val: string | number, html = false) {
    if (this.cache[key] === val) return;
    this.cache[key] = val;
    if (html) el.innerHTML = String(val);
    else el.textContent = String(val);
  }

  updateHud(g: Game, best: number, now: number, fps: number, showFps: boolean) {
    this.set('score', this.els.score, fmt(g.score));
    const total = g.opts.mode === 'endless' ? 1 : Math.max(g.totalBalls + g.extraBallsEarned, g.ballNumber + g.ballsLeft - 1);
    const used = g.opts.mode === 'endless' ? 0 : g.ballNumber - 1;
    const ballsHtml = Array.from({ length: Math.min(8, total) }, (_, i) => `<i class="${i < used ? 'used' : ''}"></i>`).join('') + (g.shield ? ` <span class="chip" style="border-color:#5affc8;color:#5affc8">SHIELD ${g.shield}</span>` : '');
    this.set('balls', this.els.balls, ballsHtml, true);
    this.set('mult', this.els.mult, `${g.playfieldMult}X${g.multiball ? ' · MB' : ''}`);
    this.els.mult.classList.toggle('dim', g.playfieldMult === 1 && !g.multiball);
    this.set('hi', this.els.hiscore, `BEST ${fmt(Math.max(best, g.score))}`);
    this.set('rank', this.els.rank, RANKS[g.rank].toUpperCase());
    this.set('rankBadge', this.els.rankBadge, rankBadge(g.rank), true);
    this.set('mode', this.els.mode, `${g.opts.mode.toUpperCase()}${g.opts.daily ? ' · ' + g.opts.daily.modifier.name.toUpperCase() : ''}`);
    // mission panel
    const mi = g.missionInfo();
    let mHtml = '';
    if (mi) {
      const firstOpen = mi.goals.findIndex((x) => !x.done);
      const total0 = g.mission!.def.time;
      mHtml = `<div class="m-name" style="color:${mi.color}">${esc(mi.name.toUpperCase())} · ${Math.ceil(mi.time)}s</div>
        <div class="m-time" style="color:${mi.color}"><div style="width:${Math.max(0, Math.min(100, (mi.time / total0) * 100)).toFixed(1)}%"></div></div>
        ${mi.goals.map((x, i) => `<div class="g ${x.done ? 'done' : i === firstOpen ? 'next' : ''}"><span>${esc(x.label)}</span><span>${x.count}/${x.target}</span></div>`).join('')}`;
    } else if (g.phase === 'playing' && !g.tilted) {
      const next = g.nextMissionDef;
      const nm = next.secret && g.rank < 8 ? 'CLASSIFIED' : next.name.toUpperCase();
      mHtml = g.missionReady ? `<div class="m-name" style="color:${next.color}">MISSION READY</div><div class="ready">${esc(nm)} · SHOOT BLACK HOLE</div>` : `<div class="ready">NEXT: ${esc(nm)}</div>`;
    }
    this.set('mission', this.els.mission, mHtml, true);
    // status line
    let status = '';
    if (g.tilted) status = 'TILT';
    else if (g.ballSaveTime > 0 && g.ballInPlay) status = `BALL SAVE ${Math.ceil(g.ballSaveTime)}`;
    else if (g.multiball) status = `MULTIBALL · ${g.ballsInPlay} BALLS`;
    else if (g.combo >= 2) status = `COMBO x${g.combo}`;
    this.set('status', this.els.status, status);
    this.els.tilt.classList.toggle('show', g.tiltMeter > 0.15 || g.tiltWarnings > 0);
    (this.els.tilt.firstElementChild as HTMLElement).style.width = `${Math.min(100, (g.tiltMeter / 1) * 100)}%`;
    this.els.fps.classList.toggle('hidden', !showFps);
    if (showFps) this.set('fps', this.els.fps, `${fps.toFixed(0)} FPS`);
    // banner queue
    if (this.current && now > this.current.until) {
      this.els.banner.classList.remove('show');
      this.current = null;
    }
    if (!this.current && this.queue.length) {
      const m = this.queue.shift()!;
      this.showBanner(m, now);
    }
  }

  private showBanner(m: { text: string; sub?: string; time: number; color?: string; priority: number }, now: number) {
    const b = this.els.banner;
    (b.querySelector('.b-text') as HTMLElement).textContent = m.text;
    (b.querySelector('.b-sub') as HTMLElement).textContent = m.sub ?? '';
    b.style.setProperty('--bc', m.color ?? '#29e3ff');
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    this.current = { until: now + m.time * 1000, priority: m.priority };
  }

  message(text: string, sub: string | undefined, time = 2, color?: string, priority = 1) {
    const now = performance.now();
    const m = { text, sub, time, color, priority };
    if (!this.current || priority > this.current.priority) {
      this.showBanner(m, now);
      return;
    }
    // drop low-value duplicates, keep the queue short
    this.queue = this.queue.filter((q) => q.text !== text);
    this.queue.push(m);
    this.queue.sort((a, b) => b.priority - a.priority);
    if (this.queue.length > 4) this.queue.length = 4;
  }

  clearMessages() {
    this.queue = [];
    this.current = null;
    this.els.banner.classList.remove('show');
  }

  onGameEvent(e: GameEvent) {
    if (e.type === 'message') this.message(e.text, e.sub, e.time ?? 2, e.color, e.priority ?? 1);
    if (e.type === 'bonus') this.showBonus(e.lines, e.total, e.mult);
  }

  private showBonus(lines: { label: string; value: number }[], total: number, mult: number) {
    const el = this.els.bonus;
    el.className = 'bonus panel-glass';
    el.innerHTML = `<h3>END OF BALL BONUS</h3>${lines.map((l, i) => `<div class="bl" style="animation-delay:${i * 0.14}s"><span>${esc(l.label)}</span><span>${fmt(l.value)}</span></div>`).join('')}
      <div class="bl bt" style="animation-delay:${lines.length * 0.14}s"><span>TOTAL × ${mult}</span><span>${fmt(total)}</span></div>`;
    window.setTimeout(() => el.classList.add('hidden'), 2700);
  }

  launcher(visible: boolean, amount: number | null) {
    this.els.launcher.classList.toggle('hidden', !visible);
    if (!visible) return;
    const a = amount ?? 0;
    const fill = this.els.launcher.querySelector<HTMLElement>('.l-fill')!;
    const knob = this.els.launcher.querySelector<HTMLElement>('.l-knob')!;
    fill.style.height = `${a * 100}%`;
    knob.style.top = `calc(${a * 100}% - ${a * 28}px)`;
  }

  launcherRect() {
    const el = this.els.launcher;
    if (el.classList.contains('hidden')) return null;
    const r = el.getBoundingClientRect();
    // generous hit area around the visible widget
    return new DOMRect(r.left - 24, r.top - 30, r.width + 48, r.height + 60);
  }

  toast(html: string) {
    const t = document.createElement('div');
    t.className = 'toast panel-glass';
    t.innerHTML = html;
    this.els.toasts.appendChild(t);
    window.setTimeout(() => t.remove(), 4200);
  }

  get hudTopHeight() {
    const l = document.querySelector('.hud-left') as HTMLElement;
    return l ? l.getBoundingClientRect().bottom : 0;
  }

  todayKey() {
    return todayKey();
  }
}
