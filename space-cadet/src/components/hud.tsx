'use client';

import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import type { Game, GameEvent } from '@/game/game';
import { MISSIONS, RANKS } from '@/game/missions';
import { RAMPS, TEXT } from '@/table/layout';
import { RankBadge } from './rank-badge';

/** combo colours: x1 (window open), x2, x3, x4, x5 and up */
const COMBO_COLORS = ['#7fdcff', '#29e3ff', '#5affc8', '#ffcf3a', '#ff3df2'];
export const comboColor = (n: number) => COMBO_COLORS[Math.max(0, Math.min(COMBO_COLORS.length - 1, n - 1))];

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface HudHandle {
  updateHud(g: Game, best: number, now: number, fps: number, showFps: boolean): void;
  message(text: string, sub: string | undefined, time?: number, color?: string, priority?: number): void;
  clearMessages(): void;
  onGameEvent(e: GameEvent): void;
  showHud(on: boolean): void;
  launcher(visible: boolean, amount: number | null): void;
  launcherRect(): DOMRect | null;
  toast(prefix: string, bold: string): void;
  readonly hudTopHeight: number;
  /** width of the side panel on wide screens (0 when the panel is on top) */
  readonly panelWidth: number;
}

interface Banner {
  text: string;
  sub?: string;
  time: number;
  color?: string;
  priority: number;
}

interface BonusView {
  lines: { label: string; value: number }[];
  total: number;
  mult: number;
}

interface ToastView {
  id: number;
  prefix: string;
  bold: string;
}

export const Hud = forwardRef<HudHandle, { onPause: () => void }>(function Hud({ onPause }, ref) {
  const hudRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  const ballsRef = useRef<HTMLDivElement>(null);
  const multRef = useRef<HTMLDivElement>(null);
  const hiRef = useRef<HTMLDivElement>(null);
  const rankRef = useRef<HTMLDivElement>(null);
  const missionRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const bannerText = useRef<HTMLDivElement>(null);
  const bannerSub = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const tiltFill = useRef<HTMLDivElement>(null);
  const fpsRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const msgTop = useRef<HTMLDivElement>(null);
  const msgBot = useRef<HTMLDivElement>(null);
  const msgBox = useRef<HTMLDivElement>(null);
  const ballNo = useRef<HTMLDivElement>(null);
  const comboRef = useRef<HTMLDivElement>(null);
  const comboX = useRef<HTMLDivElement>(null);
  const comboLbl = useRef<HTMLDivElement>(null);
  const comboFill = useRef<HTMLDivElement>(null);
  const comboNext = useRef<HTMLDivElement>(null);
  const comboEnd = useRef<{ count: number; until: number } | null>(null);
  const cache = useRef<Record<string, string | number>>({});
  const queue = useRef<Banner[]>([]);
  const current = useRef<{ until: number; priority: number } | null>(null);
  const rankShown = useRef(-1);
  const toastId = useRef(0);
  const [rank, setRank] = useState(0);
  const [bonus, setBonus] = useState<BonusView | null>(null);
  const [toasts, setToasts] = useState<ToastView[]>([]);

  useImperativeHandle(ref, () => {
    const set = (key: string, el: HTMLElement | null, val: string | number, html = false) => {
      if (!el || cache.current[key] === val) return;
      cache.current[key] = val;
      if (html) el.innerHTML = String(val);
      else el.textContent = String(val);
    };

    const showBanner = (m: Banner, now: number) => {
      // every message goes to the dot-matrix display
      if (msgTop.current && msgBot.current && msgBox.current) {
        msgTop.current.textContent = m.text;
        msgBot.current.textContent = m.sub ?? '';
        msgBox.current.style.setProperty('--mc', m.color ?? '#ff9a2e');
        msgBox.current.classList.remove('flash');
        void msgBox.current.offsetWidth;
        msgBox.current.classList.add('flash');
        cache.current.msgTop = cache.current.msgBot = '';
      }
      // big moments also fill the middle of the table
      const b = bannerRef.current;
      if (m.priority >= 2 && b && bannerText.current && bannerSub.current) {
        bannerText.current.textContent = m.text;
        bannerSub.current.textContent = m.sub ?? '';
        b.style.setProperty('--bc', m.color ?? '#29e3ff');
        b.classList.remove('show');
        void b.offsetWidth;
        b.classList.add('show');
      }
      current.current = { until: now + m.time * 1000, priority: m.priority };
    };

    /** the combo meter over the table: the combo number, a bar that drains while the window is open, and what the next shot is worth */
    const updateCombo = (g: Game, now: number) => {
      const el = comboRef.current;
      if (!el) return;
      const live = g.phase === 'playing' && !g.tilted && g.combo > 0 && g.comboTimer > 0;
      const end = comboEnd.current && comboEnd.current.until > now ? comboEnd.current : null;
      let state = 'off';
      if (live) state = g.combo >= 2 ? 'on' : 'ready';
      else if (end) state = 'ended';
      if (cache.current.comboState !== state) {
        cache.current.comboState = state;
        el.classList.remove('off', 'on', 'ready', 'ended');
        el.classList.add(state);
      }
      if (state === 'off') return;
      const n = live ? g.combo : end!.count;
      const color = comboColor(n);
      if (cache.current.comboCol !== color) {
        cache.current.comboCol = color;
        el.style.setProperty('--cc', color);
      }
      el.classList.toggle('hot', live && n >= 4);
      set('comboX', comboX.current, state === 'ready' ? 'COMBO' : `x${n}`);
      set('comboLbl', comboLbl.current, state === 'ready' ? `HIT A RAMP, ${TEXT.orbit} OR ${TEXT.hole} NEXT` : state === 'ended' ? 'COMBO OVER' : 'COMBO');
      set('comboNext', comboNext.current, state === 'ended' ? '' : `NEXT +${fmt(g.comboNext)}`);
      const left = live ? g.comboLeft : 0;
      if (comboFill.current) {
        comboFill.current.style.transform = `scaleX(${left.toFixed(3)})`;
        comboFill.current.classList.toggle('low', left < 0.3);
      }
    };

    const comboPop = () => {
      const el = comboRef.current;
      if (!el) return;
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
    };

    const message = (text: string, sub: string | undefined, time = 2, color?: string, priority = 1) => {
      const now = performance.now();
      const m = { text, sub, time, color, priority };
      if (!current.current || priority > current.current.priority) {
        showBanner(m, now);
        return;
      }
      queue.current = queue.current.filter((q) => q.text !== text);
      queue.current.push(m);
      queue.current.sort((a, b) => b.priority - a.priority);
      if (queue.current.length > 4) queue.current.length = 4;
    };

    return {
      updateHud(g, best, now, fps, showFps) {
        set('score', scoreRef.current, fmt(g.score));
        const total = g.opts.mode === 'endless' ? 1 : Math.max(g.totalBalls + g.extraBallsEarned, g.ballNumber + g.ballsLeft - 1);
        const used = g.opts.mode === 'endless' ? 0 : g.ballNumber - 1;
        const ballsHtml =
          Array.from({ length: Math.min(8, total) }, (_, i) => `<i class="${i < used ? 'used' : ''}"></i>`).join('') +
          (g.shield ? ` <span class="chip" style="border-color:#5affc8;color:#5affc8">SHIELD ${g.shield}</span>` : '');
        set('balls', ballsRef.current, ballsHtml, true);
        set('mult', multRef.current, `${g.playfieldMult}X${g.multiball ? ' · MB' : ''}`);
        set('ballNo', ballNo.current, g.opts.mode === 'endless' ? 'ENDLESS' : `BALL ${Math.max(1, g.ballNumber)}`);
        multRef.current?.classList.toggle('dim', g.playfieldMult === 1 && !g.multiball);
        set('hi', hiRef.current, `BEST ${fmt(Math.max(best, g.score))}`);
        set('rank', rankRef.current, RANKS[g.rank].toUpperCase());
        if (g.rank !== rankShown.current) {
          rankShown.current = g.rank;
          setRank(g.rank);
        }
        set('mode', modeRef.current, `${g.opts.mode.toUpperCase()}${g.opts.daily ? ' · ' + g.opts.daily.modifier.name.toUpperCase() : ''}`);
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
          if (g.missionReady) {
            const offer = g.offeredMissions;
            const sel = offer[g.missionSel % offer.length];
            mHtml = `<div class="lbl">MISSIONS ON OFFER · STARTS BY ITSELF IN ${Math.max(0, Math.ceil(25 - g.missionWait))}s</div>` +
              offer.map((i) => {
                const d = MISSIONS[i];
                const name = d.secret && g.rank < 8 ? 'CLASSIFIED' : d.name.toUpperCase();
                return `<div class="offer ${i === sel ? 'sel' : ''}" style="--oc:${d.color}"><span>${esc(name)}</span><small>${esc(d.brief)}</small></div>`;
              }).join('');
          } else mHtml = `<div class="ready">NEXT: ${esc(nm)}</div>`;
        }
        set('mission', missionRef.current, mHtml, true);
        let status = '';
        if (g.tilted) status = 'TILT';
        else if (g.ballSaveTime > 0 && g.ballInPlay) status = `BALL SAVE ${Math.ceil(g.ballSaveTime)}`;
        else if (g.multiballKind === 'frenzy') status = `${TEXT.frenzy} · ${g.ballsInPlay + g.autoLaunchQueue} BALLS · POT ${fmt(g.frenzyPot)}`;
        else if (g.hurry > 0) status = `HURRY-UP ${fmt(g.hurry)} · ${TEXT.hole}`;
        else if (g.multiball) status = `MULTIBALL · ${g.ballsInPlay + g.autoLaunchQueue} BALLS${g.superJackpotLit ? ` · SUPER JACKPOT AT THE ${TEXT.hole}` : ''}`;
        else if (g.bothRampsTime > 0) status = `BOTH RAMPS LIT ${Math.ceil(g.bothRampsTime)}s · ${fmt(g.litRampValue)}`;
        else if (g.ballInPlay) status = `LIT RAMP: ${g.litRamp === 'rampL' ? RAMPS[0].name : RAMPS[1].name} · ${fmt(g.litRampValue)}`;
        set('status', statusRef.current, status);
        updateCombo(g, now);
        tiltRef.current?.classList.toggle('show', g.tiltMeter > 0.15 || g.tiltWarnings > 0);
        if (tiltFill.current) tiltFill.current.style.width = `${Math.min(100, g.tiltMeter * 100)}%`;
        fpsRef.current?.classList.toggle('hidden', !showFps);
        if (showFps) set('fps', fpsRef.current, `${fps.toFixed(0)} FPS`);
        if (current.current && now > current.current.until) {
          bannerRef.current?.classList.remove('show');
          current.current = null;
        }
        if (!current.current && !queue.current.length) {
          // idle: the display says what to shoot next
          const ins = g.instruction();
          set('msgTop', msgTop.current, ins.top);
          set('msgBot', msgBot.current, ins.bottom);
          if (cache.current.msgCol !== ins.color) {
            cache.current.msgCol = ins.color;
            msgBox.current?.style.setProperty('--mc', ins.color);
          }
        }
        if (!current.current && queue.current.length) {
          const m = queue.current.shift()!;
          showBanner(m, now);
        }
      },
      message,
      clearMessages() {
        queue.current = [];
        current.current = null;
        comboEnd.current = null;
        bannerRef.current?.classList.remove('show');
      },
      onGameEvent(e) {
        if (e.type === 'combo') {
          if (e.ended) comboEnd.current = { count: e.count, until: performance.now() + 1300 };
          else {
            comboEnd.current = null;
            if (e.count >= 2) comboPop();
          }
        }
        if (e.type === 'message') message(e.text, e.sub, e.time ?? 2, e.color, e.priority ?? 1);
        if (e.type === 'bonus') {
          setBonus({ lines: e.lines, total: e.total, mult: e.mult });
          window.setTimeout(() => setBonus(null), 2700);
        }
      },
      showHud(on) {
        hudRef.current?.classList.toggle('hidden', !on);
        if (!on) {
          launcherRef.current?.classList.add('hidden');
          setBonus(null);
        }
      },
      launcher(visible, amount) {
        const el = launcherRef.current;
        if (!el) return;
        el.classList.toggle('hidden', !visible);
        if (!visible) return;
        const a = amount ?? 0;
        const fill = el.querySelector<HTMLElement>('.l-fill');
        const knob = el.querySelector<HTMLElement>('.l-knob');
        if (fill) fill.style.height = `${a * 100}%`;
        if (knob) knob.style.top = `calc(${a * 100}% - ${a * 28}px)`;
      },
      launcherRect() {
        const el = launcherRef.current;
        if (!el || el.classList.contains('hidden')) return null;
        const r = el.getBoundingClientRect();
        // the visible plunger is slim; keep a thumb-sized touch area around it
        const left = Math.min(r.left - 24, window.innerWidth - 130);
        return new DOMRect(left, r.top - 30, window.innerWidth - left, r.height + 60);
      },
      toast(prefix, bold) {
        const id = ++toastId.current;
        setToasts((list) => [...list, { id, prefix, bold }]);
        window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
      },
      get hudTopHeight() {
        return leftRef.current?.getBoundingClientRect().bottom ?? 0;
      },
      get panelWidth() {
        const el = leftRef.current;
        if (!el || window.innerWidth / window.innerHeight < 0.8) return 0;
        const r = el.getBoundingClientRect();
        return r.width > 0 ? window.innerWidth - r.left : 0;
      },
    };
  }, []);

  return (
    <>
      <div id="hud" ref={hudRef} className="hidden" aria-live="polite">
        <aside className="dmd-panel" ref={leftRef}>
          <div className="dp-title">
            <span>{TEXT.title}</span>
            <small>{TEXT.subtitle}</small>
          </div>
          <div id="score" ref={scoreRef} className="digits dp-score">0</div>
          <div className="dp-row">
            <div ref={ballNo} className="dp-ball">BALL 1</div>
            <div id="balls" ref={ballsRef} className="balls" />
            <div id="mult" ref={multRef} className="chip">1X</div>
          </div>
          <div className="dmd-msg" ref={msgBox}>
            <div className="dm-top" ref={msgTop} />
            <div className="dm-bot" ref={msgBot} />
          </div>
          <div className="rank-row">
            <div id="rank-badge" className="rank-badge">
              <RankBadge rank={rank} />
            </div>
            <div>
              <div className="lbl">RANK</div>
              <div id="rank" ref={rankRef} className="rank-name">CADET</div>
            </div>
          </div>
          <div id="mission" ref={missionRef} className="mission" />
          <div id="status" ref={statusRef} className="status" />
          <div className="dp-foot">
            <div id="hiscore" ref={hiRef} className="sub" />
            <div id="mode-label" ref={modeRef} className="sub" />
          </div>
        </aside>
        <div id="banner" ref={bannerRef} className="banner">
          <div className="b-text" ref={bannerText} />
          <div className="b-sub" ref={bannerSub} />
        </div>
        <div id="combo" ref={comboRef} className="combo-meter off" aria-hidden="true">
          <div className="cm-head">
            <div className="cm-x" ref={comboX} />
            <div className="cm-lbl" ref={comboLbl} />
            <div className="cm-next" ref={comboNext} />
          </div>
          <div className="cm-bar">
            <div ref={comboFill} />
          </div>
        </div>
        <div id="tiltbar" ref={tiltRef} className="tiltbar">
          <div ref={tiltFill} />
        </div>
        <div id="fps" ref={fpsRef} className="fps hidden" />
        <button id="pause-btn" type="button" className="pause-btn" aria-label="Pause" onClick={onPause}>
          II
        </button>
      </div>

      <div id="launcher" ref={launcherRef} className="launcher hidden" aria-hidden="true">
        <div className="l-track">
          <div className="l-fill" />
          <div className="l-knob" />
        </div>
        <div className="l-hint">PULL</div>
      </div>

      {bonus && (
        <div id="bonus" className="bonus panel-glass">
          <h3>END OF BALL BONUS</h3>
          {bonus.lines.map((line, i) => (
            <div className="bl" key={`${line.label}-${i}`} style={{ animationDelay: `${i * 0.14}s` }}>
              <span>{line.label}</span>
              <span>{fmt(line.value)}</span>
            </div>
          ))}
          <div className="bl bt" style={{ animationDelay: `${bonus.lines.length * 0.14}s` }}>
            <span>TOTAL × {bonus.mult}</span>
            <span>{fmt(bonus.total)}</span>
          </div>
        </div>
      )}

      <div id="toasts" className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast panel-glass">
            {t.prefix}
            <b>{t.bold}</b>
          </div>
        ))}
      </div>
    </>
  );
});
