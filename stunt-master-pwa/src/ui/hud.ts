import { styleMultiplier } from '../game/combat';
import type { CheatId, PadDiagnostics } from '../game/input';
import type { SaveData, Settings } from '../game/save';
import type { Button, Grade, InputDevice, LevelData, RunStats } from '../game/types';
import { DRAGON_TOTAL } from '../game/world';
import type { World } from '../game/world';

export type MenuAction =
  | { type: 'start'; checkpoint?: number }
  | { type: 'resume' }
  | { type: 'restart' }
  | { type: 'continue' }
  | { type: 'title' }
  | { type: 'pause' }
  | { type: 'cheat'; id: CheatId }
  | { type: 'toggle'; key: 'render' | 'sfx' | 'music' };

export type Tone = 'style' | 'item' | 'warn' | 'big';

export interface TouchSink {
  button(b: Button, down: boolean): void;
  move(x: number, y: number): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

// ---------------------------------------------------------------- icons
const PIX: Record<string, { rows: string[]; colors: Record<string, string> }> = {
  dragon: {
    rows: [
      '..y......y..', '..yy....yy..', '...yrrrryy..', '..rrrrrrrr..', '.rrwkrrwkrr.', '.rrwkrrwkrr.', 'yrrrrrrrrrry', '.yrrdrrdrry.', '..rrrrrrrr..', '..rwwwwwwr..', '...rrrrrr...', '....yyyy....',
    ],
    colors: { y: '#ffd04a', r: '#e3262e', w: '#fff', k: '#22101a', d: '#8e101c' },
  },
  gold: {
    rows: [],
    colors: { y: '#fff3b8', r: '#ffbe28', w: '#fff', k: '#4a2608', d: '#b9700e' },
  },
};
PIX.gold!.rows = PIX.dragon!.rows;
const pixCache = new Map<string, string>();
function pixel(name: string): string {
  const hit = pixCache.get(name);
  if (hit) return hit;
  const p = PIX[name]!;
  const c = document.createElement('canvas');
  c.width = p.rows[0]!.length;
  c.height = p.rows.length;
  const g = c.getContext('2d')!;
  p.rows.forEach((r, y) => [...r].forEach((ch, x) => {
    const f = p.colors[ch];
    if (f) {
      g.fillStyle = f;
      g.fillRect(x, y, 1, 1);
    }
  }));
  const url = c.toDataURL();
  pixCache.set(name, url);
  return url;
}
const CLAPPER =
  '<svg viewBox="0 0 40 36"><g stroke="#2a0f1e" stroke-width="2.4" stroke-linejoin="round"><rect x="3" y="14" width="34" height="19" fill="#3b2f4a"/><path d="M3 13 L35 4 L37 10 L5 19 Z" fill="#fff3d6"/></g><path d="M10 11.2l5 5M18 9l5 5M26 6.8l5 5" stroke="#2a0f1e" stroke-width="4"/><path d="M8 22h24M8 27h15" stroke="#ffd04a" stroke-width="2.2"/></svg>';

const PS: Partial<Record<Button, string>> = {
  punch: '<svg viewBox="0 0 24 24"><rect x="5.5" y="5.5" width="13" height="13" fill="none" stroke="#ff8fc8" stroke-width="3"/></svg>',
  kick: '<svg viewBox="0 0 24 24"><path d="M12 5 L19.5 18.5 H4.5 Z" fill="none" stroke="#5fe0a8" stroke-width="3" stroke-linejoin="round"/></svg>',
  action: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="#ff6a5e" stroke-width="3"/></svg>',
  jump: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="#7db4ff" stroke-width="3.2" stroke-linecap="round"/></svg>',
  roll: 'R1', counter: 'L1', strafe: 'R2', status: 'L2', pause: 'OPT',
};
const KEYS: Record<Button, string> = { punch: 'J', kick: 'K', action: 'E', jump: 'SPACE', roll: 'SHIFT', counter: 'C', strafe: 'Q', status: 'TAB', pause: 'ESC' };
const TOUCH: Record<Button, string> = { punch: 'PUNCH', kick: 'KICK', action: 'GRAB', jump: 'JUMP', roll: 'ROLL', counter: 'COUNTER', strafe: '-', status: 'JACK BAR', pause: '=' };

const NAMES: [string, Button | 'move'][] = [
  ['Move', 'move'], ['Punch, hold to stun', 'punch'], ['Kick, hold to launch', 'kick'], ['Jump and wall-jump', 'jump'], ['Dive roll', 'roll'],
  ['Counter', 'counter'], ['Grab, use, throw', 'action'], ['Strafe', 'strafe'], ['Status', 'status'],
];

const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Everything drawn over the 3D view: HUD, touch controls and menus. */
export class Hud {
  onAction: (a: MenuAction) => void = () => {};
  private device: InputDevice = 'touch';
  private readonly root: HTMLElement;
  private readonly play = el('div', 'play');
  private readonly screen = el('div', 'screen');
  private readonly touch = el('div', 'touch');
  private readonly soundNote = el('div', 'sound-note', 'Tap the screen once for sound');
  private readonly toasts: Record<Tone, HTMLElement>;
  private readonly refs: Record<string, HTMLElement> = {};
  private readonly shown = new Map<string, string>();
  private settings: Settings = { render: 'ps1', sfx: true, music: true };
  private items: HTMLButtonElement[] = [];
  private index = 0;
  private page: 'title' | 'options' | 'levels' | 'pause' | 'gameover' | 'grade' | 'none' = 'none';
  private saveData: SaveData | null = null;
  private level: LevelData | null = null;
  private ghost = 100;
  private statusPinned = false;
  private releaseTouch: () => void = () => {};

  constructor(root: HTMLElement, sink: TouchSink) {
    this.root = root;
    this.buildPlay();
    this.buildTouch(sink);
    this.toasts = { style: el('div', 'toast style'), item: el('div', 'toast item'), warn: el('div', 'toast warn'), big: el('div', 'toast big') };
    root.append(this.play, this.touch, ...Object.values(this.toasts), this.screen, this.soundNote, this.buildRotate());
  }

  // ------------------------------------------------------------- building
  private buildPlay(): void {
    const left = el('div', 'hud-left');
    left.innerHTML = `
      <div class="name">JACK</div>
      <div class="bar"><i class="ghost"></i><i class="fill"></i></div>
      <div class="row"><img class="pix" alt="" src="${pixel('dragon')}"><b class="dragons">0/${DRAGON_TOTAL}</b><span class="weapon"></span></div>`;
    left.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.statusPinned = !this.statusPinned;
    });
    const right = el('div', 'hud-right');
    right.innerHTML = `
      <div class="foe"><div class="name"></div><div class="bar"><i class="fill"></i></div></div>
      <div class="combo"><b></b><span></span></div>`;
    const lives = el('div', 'lives', CLAPPER.repeat(3));
    const pause = el('button', 'pause-btn', '<i></i><i></i>');
    pause.setAttribute('aria-label', 'Pause');
    pause.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.onAction({ type: 'pause' });
    });
    const hint = el('div', 'hint');
    const status = el('div', 'status');
    this.play.append(left, right, lives, pause, hint, status);
    const q = (s: string, p: HTMLElement): HTMLElement => p.querySelector<HTMLElement>(s)!;
    Object.assign(this.refs, {
      fill: q('.fill', left), ghost: q('.ghost', left), bar: q('.bar', left), dragons: q('.dragons', left), pix: q('.pix', left), weapon: q('.weapon', left),
      foe: q('.foe', right), foeName: q('.name', right), foeFill: q('.fill', right), combo: q('.combo', right), comboN: q('.combo b', right), comboX: q('.combo span', right),
      lives, hint, status,
    });
  }

  private buildTouch(sink: TouchSink): void {
    const zone = el('div', 'stick-zone');
    const stick = el('div', 'stick', '<i></i>');
    const knob = stick.firstElementChild as HTMLElement;
    zone.append(stick);
    let id: number | null = null;
    let ox = 0;
    let oy = 0;
    const R = 52;
    const rest = (): void => {
      id = null;
      stick.classList.remove('on');
      stick.style.removeProperty('left');
      stick.style.removeProperty('top');
      knob.style.transform = '';
      sink.move(0, 0);
    };
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      e.preventDefault();
      id = e.pointerId;
      zone.setPointerCapture(id);
      const b = zone.getBoundingClientRect();
      ox = e.clientX;
      oy = e.clientY;
      stick.style.left = `${ox - b.left}px`;
      stick.style.top = `${oy - b.top}px`;
      stick.classList.add('on');
      sink.move(0, 0);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - ox;
      let dy = e.clientY - oy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        // The base trails the thumb, so reversing direction is instant.
        const over = (d - R) * 0.6;
        ox += (dx / d) * over;
        oy += (dy / d) * over;
        const b = zone.getBoundingClientRect();
        stick.style.left = `${ox - b.left}px`;
        stick.style.top = `${oy - b.top}px`;
        dx = (dx / d) * R;
        dy = (dy / d) * R;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const m = Math.min(1, Math.hypot(dx, dy) / R);
      if (m < 0.16) sink.move(0, 0);
      else {
        const k = Math.min(1, (m - 0.16) / 0.6) / m;
        sink.move((dx / R) * k, (-dy / R) * k);
      }
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      zone.addEventListener(t, (e) => {
        if (e.pointerId === id) rest();
      });

    const pad = el('div', 'pad');
    const held = new Map<number, Button>();
    const defs: [Button, string][] = [['punch', 'PUNCH'], ['kick', 'KICK'], ['jump', 'JUMP'], ['roll', 'ROLL'], ['counter', 'COUNTER'], ['action', 'GRAB']];
    const nodes = new Map<Button, HTMLElement>();
    for (const [b, label] of defs) {
      const n = el('div', `tb tb-${b}`, `<span>${label}</span>`);
      nodes.set(b, n);
      const up = (e: PointerEvent): void => {
        if (held.get(e.pointerId) !== b) return;
        held.delete(e.pointerId);
        n.classList.remove('on');
        sink.button(b, false);
      };
      n.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        n.setPointerCapture(e.pointerId);
        held.set(e.pointerId, b);
        n.classList.add('on');
        sink.button(b, true);
      });
      n.addEventListener('pointerup', up);
      n.addEventListener('pointercancel', up);
      n.addEventListener('lostpointercapture', up);
      pad.append(n);
    }
    this.refs.action = nodes.get('action')!;
    this.refs.actionLabel = this.refs.action.firstElementChild as HTMLElement;
    this.touch.append(zone, pad);
    this.releaseTouch = () => {
      rest();
      held.clear();
      for (const n of nodes.values()) n.classList.remove('on');
    };
  }

  private buildRotate(): HTMLElement {
    const r = el('div', 'rotate', '<div><svg viewBox="0 0 60 60"><rect x="19" y="6" width="22" height="40" rx="4" fill="none" stroke="#ffd04a" stroke-width="4"/><path d="M8 36c2 10 10 17 20 18M26 48l4 6-7 3" fill="none" stroke="#fff3d6" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg><p>Turn your phone sideways</p></div>');
    const b = el('button', 'menu-btn', 'Play upright');
    b.addEventListener('click', () => r.classList.add('gone'));
    r.firstElementChild!.append(b);
    return r;
  }

  // ------------------------------------------------------------- device & glyphs
  setDevice(d: InputDevice): void {
    this.device = d;
    this.root.dataset.device = d;
    if (d !== 'touch') this.releaseTouch();
    this.shown.delete('hint');
    if (this.page === 'pause') this.renderPause();
  }
  private glyph(b: Button | 'move'): string {
    if (b === 'move') return this.device === 'keyboard' ? '<kbd>WASD</kbd>' : `<kbd>${this.device === 'touch' ? 'LEFT THUMB' : 'LEFT STICK'}</kbd>`;
    if (this.device === 'gamepad') {
      const g = PS[b]!;
      return g.startsWith('<') ? `<kbd class="ps">${g}</kbd>` : `<kbd>${g}</kbd>`;
    }
    return this.device === 'keyboard' ? `<kbd>${KEYS[b]}</kbd>` : `<kbd class="t t-${b}">${TOUCH[b]}</kbd>`;
  }
  /** Hints read as sentences, so pad and key glyphs also name the move. */
  private rich(text: string): string {
    return text.replace(/((?:\{\w+\})+)/g, (run) => {
      const names = [...run.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as Button | 'move');
      const word = this.device === 'touch' || names.length > 1 || names[0] === 'move' ? '' : ` ${TOUCH[names[0] as Button]}`;
      return names.map((b) => this.glyph(b)).join('') + word;
    });
  }

  // ------------------------------------------------------------- in-game
  /** Write only when a value changed, so the DOM stays idle most frames. */
  private put(key: string, value: string, write: (v: string) => void): void {
    if (this.shown.get(key) === value) return;
    this.shown.set(key, value);
    write(value);
  }

  update(w: World, dt: number): void {
    const r = this.refs as Record<string, HTMLElement>;
    const p = w.player;
    const hp = Math.ceil((p.hp / p.maxHp) * 100);
    this.ghost = this.ghost > hp ? Math.max(hp, this.ghost - dt * 45) : hp;
    this.put('hp', String(hp), (v) => {
      r.fill!.style.transform = `scaleX(${Number(v) / 100})`;
      r.bar!.classList.toggle('low', hp <= 25);
    });
    this.put('ghost', this.ghost.toFixed(0), (v) => (r.ghost!.style.transform = `scaleX(${Number(v) / 100})`));
    this.put('dragons', `${w.stats.dragons}/${DRAGON_TOTAL}`, (v) => (r.dragons!.textContent = v));
    this.put('gold', String(w.stats.gold), (v) => ((r.pix as HTMLImageElement).src = pixel(v === 'true' ? 'gold' : 'dragon')));
    const wp = p.weapon;
    this.put('weapon', wp ? `${wp.kind} ${wp.durability}` : '', (v) => (r.weapon!.innerHTML = wp && v ? `${wp.kind.toUpperCase()} <em>${'<i></i>'.repeat(Math.max(0, wp.durability))}</em>` : ''));
    this.put('lives', String(w.lives), (v) => [...r.lives!.children].forEach((c, i) => c.classList.toggle('spent', i >= Number(v))));

    const f = w.focus;
    this.put('foe', f ? `${f.def.name}|${f.def.isBoss}` : '', (v) => {
      r.foe!.classList.toggle('on', v !== '');
      r.foe!.classList.toggle('boss', f?.def.isBoss ?? false);
      if (f) r.foeName!.textContent = f.def.name;
    });
    if (f) this.put('foeHp', (f.hp / f.def.hp).toFixed(3), (v) => (r.foeFill!.style.transform = `scaleX(${v})`));
    this.put('combo', w.combo >= 2 ? `${w.combo}` : '', (v) => {
      r.combo!.classList.toggle('on', v !== '');
      if (!v) return;
      r.comboN!.textContent = v;
      const m = styleMultiplier(w.combo);
      r.comboX!.textContent = m > 1 ? `HITS  X${m}` : 'HITS';
      r.combo!.classList.remove('bump');
      void r.combo!.offsetWidth;
      r.combo!.classList.add('bump');
    });
    this.put('hint', w.activeEncounter ? '' : (w.hint ?? ''), (v) => {
      r.hint!.classList.toggle('on', v !== '');
      if (v) r.hint!.innerHTML = this.rich(v);
    });
    const c = w.context;
    this.put('ctx', c ?? '', (v) => {
      r.action!.classList.toggle('ready', v !== '');
      r.actionLabel!.textContent = v || 'GRAB';
    });
  }

  setStatus(held: boolean, w: World): void {
    const on = held || this.statusPinned;
    this.put('statusOn', String(on), () => this.refs.status!.classList.toggle('on', on));
    if (!on) return;
    const s = w.stats;
    const rows: [string, string][] = [
      ['Red Dragons', `${s.dragons}/${DRAGON_TOTAL}`], ['Gold Dragon', s.gold ? 'YES' : '-'], ['Knockouts', `${s.kos}/${s.totalEnemies}`],
      ['Best combo', String(s.maxCombo)], ['Counters', String(s.counters)], ['Style', String(s.style)], ['Time', time(s.seconds)],
    ];
    this.put('status', rows.flat().join(), () => (this.refs.status!.innerHTML = rows.map(([a, b]) => `<p><span>${a}</span><b>${b}</b></p>`).join('')));
  }

  setSoundNote(on: boolean): void {
    if (this.soundNote.classList.contains('on') !== on) this.soundNote.classList.toggle('on', on);
  }

  toast(text: string, tone: Tone): void {
    const box = this.toasts[tone];
    const t = el('div', 'msg');
    t.textContent = text;
    while (box.childElementCount >= (tone === 'big' ? 1 : 2)) box.firstElementChild!.remove();
    box.append(t);
    t.addEventListener('animationend', () => t.remove());
  }

  // ------------------------------------------------------------- menus
  private open(page: Hud['page'], html: string): void {
    // Messages from play must not float over a menu. The title keeps its cheat banner.
    if (page !== 'title') for (const t of Object.values(this.toasts)) t.replaceChildren();
    this.page = page;
    this.root.dataset.page = page;
    this.screen.className = `screen on ${page}`;
    this.screen.innerHTML = html;
    this.items = [];
    this.index = 0;
  }
  private menu(into: string, list: [string, () => void][], start = 0): void {
    const host = this.screen.querySelector<HTMLElement>(into)!;
    for (const [label, run] of list) {
      const b = el('button', 'menu-btn', label);
      b.addEventListener('click', run);
      b.addEventListener('pointerenter', () => this.select(this.items.indexOf(b)));
      host.append(b);
      this.items.push(b);
    }
    this.select(start);
  }
  private select(i: number): void {
    if (!this.items.length) return;
    this.index = (i + this.items.length) % this.items.length;
    this.items.forEach((b, k) => b.classList.toggle('sel', k === this.index));
    this.items[this.index]!.scrollIntoView({ block: 'nearest' });
  }
  navigate(d: 'up' | 'down' | 'left' | 'right'): void {
    this.select(this.index + (d === 'up' || d === 'left' ? -1 : 1));
  }
  confirm(): void {
    this.items[this.index]?.click();
  }
  back(): void {
    if (this.page === 'options' || this.page === 'levels') this.renderTitle();
    else if (this.page === 'pause') this.onAction({ type: 'resume' });
  }

  showPlay(): void {
    this.page = 'none';
    this.root.dataset.page = 'none';
    this.screen.className = 'screen';
    this.screen.innerHTML = '';
    this.items = [];
    this.shown.clear();
    this.releaseTouch();
    this.statusPinned = false;
  }

  showTitle(save: SaveData, level: LevelData): void {
    this.saveData = save;
    this.level = level;
    for (const t of ['style', 'item', 'warn'] as const) this.toasts[t].replaceChildren();
    this.renderTitle();
  }

  private renderTitle(): void {
    const s = this.saveData!;
    const rec = s.records[this.level!.id];
    this.open(
      'title',
      `<div class="logo"><div class="l1">STUNT</div><div class="l2">MASTER</div><div class="ribbon">CHINATOWN</div></div>
       <div class="title-side"><div class="menu"></div></div>
       <div class="title-foot">${rec ? `<span>BEST <b>${rec.grade}</b></span><span><img class="pix" alt="" src="${pixel(rec.gold ? 'gold' : 'dragon')}"> ${rec.dragons}/${DRAGON_TOTAL}</span>` : '<span>ONE ALLEY. SEVENTEEN GOONS. DO YOUR OWN STUNTS.</span>'}</div>`,
    );
    const list: [string, () => void][] = [['START', () => this.onAction({ type: 'start' })]];
    if (s.cheats.levelSelect) list.push(['LEVEL SELECT', () => this.renderLevels()]);
    list.push(['OPTIONS', () => this.renderOptions()]);
    this.menu('.menu', list);
    // Hidden test aid: seven quick taps on the logo unlock both codes.
    let taps = 0;
    let last = 0;
    this.screen.querySelector('.logo')!.addEventListener('pointerdown', () => {
      const now = performance.now();
      taps = now - last < 600 ? taps + 1 : 1;
      last = now;
      if (taps === 7) {
        this.onAction({ type: 'cheat', id: 'allDragons' });
        this.onAction({ type: 'cheat', id: 'levelSelect' });
      }
    });
  }

  private renderLevels(): void {
    this.open('levels', '<div class="panel wide"><h2>LEVEL 1: CHINATOWN</h2><div class="menu grid"></div><p class="note">Levels 2 to 5 arrive in later phases.</p></div>');
    const list: [string, () => void][] = this.level!.checkpoints.map((c, i) => [c.name, () => this.onAction({ type: 'start', checkpoint: i })]);
    list.push(['BACK', () => this.renderTitle()]);
    this.menu('.menu', list);
  }

  private toggles(refresh: () => void): [string, () => void][] {
    const s = this.settings;
    const flip = (key: 'render' | 'sfx' | 'music') => () => {
      const at = this.index;
      this.onAction({ type: 'toggle', key });
      refresh();
      this.select(at);
    };
    return [
      [`PICTURE <em>${s.render === 'ps1' ? 'CLASSIC PS1' : 'CRISP HD'}</em>`, flip('render')],
      [`MUSIC <em>${s.music ? 'ON' : 'OFF'}</em>`, flip('music')],
      [`SOUND <em>${s.sfx ? 'ON' : 'OFF'}</em>`, flip('sfx')],
    ];
  }
  setSettings(s: Settings): void {
    this.settings = s;
  }

  private renderOptions(): void {
    this.open('options', `<div class="panel wide"><h2>OPTIONS</h2><div class="cols"><div class="menu"></div>${this.controls()}</div></div>`);
    this.menu('.menu', [...this.toggles(() => this.renderOptions()), ['BACK', () => this.renderTitle()]]);
  }

  private controls(): string {
    return `<div class="controls">${NAMES.filter(([, b]) => this.device !== 'touch' || b !== 'strafe').map(([n, b]) => `<p><span>${n}</span>${this.glyph(b)}</p>`).join('')}</div>`;
  }

  showPause(): void {
    this.renderPause();
  }
  private renderPause(): void {
    this.open('pause', `<div class="panel wide"><h2>PAUSED</h2><div class="cols"><div class="menu"></div><div>${this.controls()}<div class="diag"></div></div></div></div>`);
    this.shown.delete('diag');
    this.menu('.menu', [
      ['RESUME', () => this.onAction({ type: 'resume' })],
      ['RESTART', () => this.onAction({ type: 'restart' })],
      ...this.toggles(() => this.renderPause()),
      ['QUIT TO TITLE', () => this.onAction({ type: 'title' })],
    ]);
  }

  /** Live controller readout on the pause screen. */
  updateDiagnostics(d: PadDiagnostics, resolution: string): void {
    const box = this.screen.querySelector<HTMLElement>('.diag');
    if (!box) return;
    const text = d.connected
      ? `<b>CONTROLLER OK</b><br>${d.id.replace(/[<>&]/g, '').slice(0, 44)}<br>MAP ${d.mapping}  STICKS ${d.axes.map((a) => a.toFixed(2)).join(' ')}<br>PRESSED ${d.buttons.join(' ') || '-'}`
      : `<b>NO CONTROLLER</b><br>Pair a DualSense in Bluetooth settings, then press any button.`;
    this.put('diag', `${text}<br>VIEW ${resolution}`, (v) => (box.innerHTML = v));
  }

  showGameOver(): void {
    this.open('gameover', '<div class="panel"><h2 class="huge">GAME OVER</h2><p class="note">That was the last take.</p><div class="menu"></div></div>');
    this.menu('.menu', [
      ['RETRY FROM CHECKPOINT', () => this.onAction({ type: 'continue' })],
      ['RESTART LEVEL', () => this.onAction({ type: 'restart' })],
      ['QUIT TO TITLE', () => this.onAction({ type: 'title' })],
    ]);
  }

  showGrade(s: RunStats, grade: Grade, score: number, best: boolean): void {
    const rows: [string, string][] = [
      ['Red Dragons', `${s.dragons}/${DRAGON_TOTAL}${s.gold ? ' + GOLD' : ''}`], ['Knockouts', `${s.kos}/${s.totalEnemies}`], ['Best combo', `${s.maxCombo} hits`],
      ['Counters', String(s.counters)], ['Style', String(s.style)], ['Takes used', String(s.livesLost + s.continues)], ['Time', time(s.seconds)],
    ];
    this.open(
      'grade',
      `<div class="panel wide"><h2>THAT'S A WRAP!</h2><div class="cols"><div class="rows">${rows.map(([a, b], i) => `<p style="animation-delay:${0.15 + i * 0.12}s"><span>${a}</span><b>${b}</b></p>`).join('')}</div>
       <div class="stamp-box"><div class="stamp">${grade}</div><p class="note">${best ? 'NEW BEST!  ' : ''}SCORE ${score}/100</p><div class="menu"></div></div></div></div>`,
    );
    this.menu('.menu', [
      ['PLAY AGAIN', () => this.onAction({ type: 'start' })],
      ['TITLE SCREEN', () => this.onAction({ type: 'title' })],
    ]);
  }
}
