'use client';

import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import type { Game, GameEvent } from '@/game/game';
import { RANKS } from '@/game/missions';
import { RankBadge } from './rank-badge';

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
      const b = bannerRef.current;
      if (!b || !bannerText.current || !bannerSub.current) return;
      bannerText.current.textContent = m.text;
      bannerSub.current.textContent = m.sub ?? '';
      b.style.setProperty('--bc', m.color ?? '#29e3ff');
      b.classList.remove('show');
      void b.offsetWidth;
      b.classList.add('show');
      current.current = { until: now + m.time * 1000, priority: m.priority };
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
          mHtml = g.missionReady
            ? `<div class="m-name" style="color:${next.color}">PICK A MISSION: ${esc(nm)}</div><div class="ready">GOLD TARGETS CHANGE IT · BLACK HOLE STARTS · AUTO-START ${Math.max(0, Math.ceil(25 - g.missionWait))}s</div>`
            : `<div class="ready">NEXT: ${esc(nm)}</div>`;
        }
        set('mission', missionRef.current, mHtml, true);
        let status = '';
        if (g.tilted) status = 'TILT';
        else if (g.ballSaveTime > 0 && g.ballInPlay) status = `BALL SAVE ${Math.ceil(g.ballSaveTime)}`;
        else if (g.hurry > 0) status = `HURRY-UP ${fmt(g.hurry)} · BLACK HOLE`;
        else if (g.multiball) status = `MULTIBALL · ${g.ballsInPlay + g.autoLaunchQueue} BALLS`;
        else if (g.combo >= 2) status = `COMBO x${g.combo}`;
        set('status', statusRef.current, status);
        tiltRef.current?.classList.toggle('show', g.tiltMeter > 0.15 || g.tiltWarnings > 0);
        if (tiltFill.current) tiltFill.current.style.width = `${Math.min(100, g.tiltMeter * 100)}%`;
        fpsRef.current?.classList.toggle('hidden', !showFps);
        if (showFps) set('fps', fpsRef.current, `${fps.toFixed(0)} FPS`);
        if (current.current && now > current.current.until) {
          bannerRef.current?.classList.remove('show');
          current.current = null;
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
        bannerRef.current?.classList.remove('show');
      },
      onGameEvent(e) {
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
    };
  }, []);

  return (
    <>
      <div id="hud" ref={hudRef} className="hidden" aria-live="polite">
        <div className="hud-left panel-glass" ref={leftRef}>
          <div className="lbl">SCORE</div>
          <div id="score" ref={scoreRef} className="digits">0</div>
          <div className="row">
            <div id="balls" ref={ballsRef} className="balls" />
            <div id="mult" ref={multRef} className="chip">1X</div>
          </div>
          <div id="hiscore" ref={hiRef} className="sub" />
        </div>
        <div className="hud-right panel-glass">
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
          <div id="mode-label" ref={modeRef} className="sub" />
        </div>
        <div id="banner" ref={bannerRef} className="banner">
          <div className="b-text" ref={bannerText} />
          <div className="b-sub" ref={bannerSub} />
        </div>
        <div id="status" ref={statusRef} className="status" />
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
