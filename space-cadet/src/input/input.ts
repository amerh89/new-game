/**
 * Keyboard + multi-touch input.
 *  - Each touch is tracked by pointerId; a flipper is held while ANY pointer on
 *    its half is down, so simultaneous touches work and nothing gets "stuck".
 *  - Every way a pointer can end (up, cancel, lost capture, window blur, tab
 *    hidden, touchend with no touches left) releases it.
 */
export interface InputHandlers {
  flipper(side: 'L' | 'R', down: boolean): void;
  plunger(charging: boolean, amount?: number, keyboard?: boolean): void;
  nudge(dir: -1 | 0 | 1): void;
  pause(): void;
  isPlaying(): boolean;
  launcherActive(): boolean;
  launcherRect(): DOMRect | null;
  onLauncherDrag?(amount: number | null): void;
}

type Track = { kind: 'L' | 'R' | 'plunger'; startX: number; startY: number; t0: number; flicked: boolean; amount: number };

const LEFT_KEYS = new Set(['KeyZ', 'ArrowLeft', 'ShiftLeft']);
const RIGHT_KEYS = new Set(['Slash', 'ArrowRight', 'ShiftRight', 'NumpadDivide']);

export class Input {
  private keys = new Set<string>();
  private tracks = new Map<number, Track>();
  private leftDown = false;
  private rightDown = false;
  private plungerKey = false;
  private h: InputHandlers;
  private el: HTMLElement;

  constructor(el: HTMLElement, h: InputHandlers) {
    this.el = el;
    this.h = h;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.onVis);
    el.addEventListener('pointerdown', this.onPointerDown, { passive: false });
    el.addEventListener('pointermove', this.onPointerMove, { passive: false });
    el.addEventListener('pointerup', this.onPointerEnd);
    el.addEventListener('pointercancel', this.onPointerEnd);
    el.addEventListener('lostpointercapture', this.onPointerEnd);
    // stop browser gestures (scroll, zoom, long-press menus) on the play surface
    el.addEventListener('touchstart', this.stop, { passive: false });
    el.addEventListener('touchmove', this.stop, { passive: false });
    el.addEventListener('touchend', this.onTouchEnd, { passive: false });
    el.addEventListener('contextmenu', this.stop);
    el.addEventListener('dblclick', this.stop);
    document.addEventListener('gesturestart', this.onGesture, { passive: false });
  }

  private onVis = () => {
    if (document.hidden) this.releaseAll();
  };

  private stop = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };

  private onGesture = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };

  private onTouchEnd = (e: TouchEvent) => {
    this.stop(e);
    if (e.touches.length === 0) this.releaseTouches();
  };

  /** Drop every listener. Safe to call once when the play surface unmounts. */
  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.releaseAll);
    document.removeEventListener('visibilitychange', this.onVis);
    this.el.removeEventListener('pointerdown', this.onPointerDown);
    this.el.removeEventListener('pointermove', this.onPointerMove);
    this.el.removeEventListener('pointerup', this.onPointerEnd);
    this.el.removeEventListener('pointercancel', this.onPointerEnd);
    this.el.removeEventListener('lostpointercapture', this.onPointerEnd);
    this.el.removeEventListener('touchstart', this.stop);
    this.el.removeEventListener('touchmove', this.stop);
    this.el.removeEventListener('touchend', this.onTouchEnd);
    this.el.removeEventListener('contextmenu', this.stop);
    this.el.removeEventListener('dblclick', this.stop);
    document.removeEventListener('gesturestart', this.onGesture);
  }

  // ---------------- keyboard ----------------
  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) this.h.pause();
      e.preventDefault();
      return;
    }
    if (!this.h.isPlaying()) return;
    const isGameKey = LEFT_KEYS.has(code) || RIGHT_KEYS.has(code) || code === 'Space' || code === 'KeyA' || code === 'KeyD' || code === 'ArrowUp' || code === 'ArrowDown';
    if (isGameKey) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(code);
    if (LEFT_KEYS.has(code)) this.update();
    else if (RIGHT_KEYS.has(code)) this.update();
    else if (code === 'Space' || code === 'ArrowDown' || code === 'Enter') {
      this.plungerKey = true;
      this.h.plunger(true, undefined, true);
    } else if (code === 'KeyA') this.h.nudge(-1);
    else if (code === 'KeyD') this.h.nudge(1);
    else if (code === 'ArrowUp' || code === 'KeyW') this.h.nudge(0);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const code = e.code;
    this.keys.delete(code);
    if (LEFT_KEYS.has(code) || RIGHT_KEYS.has(code)) this.update();
    else if ((code === 'Space' || code === 'ArrowDown' || code === 'Enter') && this.plungerKey) {
      if (![...this.keys].some((k) => k === 'Space' || k === 'ArrowDown' || k === 'Enter')) {
        this.plungerKey = false;
        this.h.plunger(false);
      }
    }
  };

  // ---------------- touch / pointer ----------------
  private onPointerDown = (e: PointerEvent) => {
    if (!this.h.isPlaying()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const r = this.h.launcherActive() ? this.h.launcherRect() : null;
    let kind: Track['kind'];
    if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && ![...this.tracks.values()].some((t) => t.kind === 'plunger')) {
      kind = 'plunger';
      this.h.plunger(true, 0);
      this.h.onLauncherDrag?.(0);
    } else {
      kind = e.clientX < window.innerWidth / 2 ? 'L' : 'R';
    }
    this.tracks.set(e.pointerId, { kind, startX: e.clientX, startY: e.clientY, t0: performance.now(), flicked: false, amount: 0 });
    this.update();
  };

  private onPointerMove = (e: PointerEvent) => {
    const t = this.tracks.get(e.pointerId);
    if (!t) return;
    e.preventDefault();
    if (t.kind === 'plunger') {
      const span = Math.max(120, window.innerHeight * 0.28);
      t.amount = Math.max(0, Math.min(1, (e.clientY - t.startY) / span));
      this.h.plunger(true, t.amount);
      this.h.onLauncherDrag?.(t.amount);
    } else if (!t.flicked) {
      // quick upward flick on either side = nudge toward that side
      const dy = t.startY - e.clientY;
      if (dy > 70 && performance.now() - t.t0 < 220) {
        t.flicked = true;
        this.h.nudge(t.kind === 'L' ? -1 : 1);
      }
    }
  };

  private onPointerEnd = (e: PointerEvent) => {
    const t = this.tracks.get(e.pointerId);
    if (!t) return;
    this.tracks.delete(e.pointerId);
    if (t.kind === 'plunger') {
      const moved = Math.hypot(e.clientX - t.startX, e.clientY - t.startY);
      // a simple tap on the launcher fires a standard-strength launch
      if (moved < 10 && t.amount < 0.05) this.h.plunger(true, 0.72);
      this.h.plunger(false);
      this.h.onLauncherDrag?.(null);
    }
    this.update();
  };

  private releaseTouches = () => {
    for (const [, t] of this.tracks) if (t.kind === 'plunger') {
      this.h.plunger(false);
      this.h.onLauncherDrag?.(null);
    }
    this.tracks.clear();
    this.update();
  };

  releaseAll = () => {
    this.keys.clear();
    if (this.plungerKey) {
      this.plungerKey = false;
      this.h.plunger(false);
    }
    this.releaseTouches();
  };

  private update() {
    let L = false, R = false;
    for (const k of this.keys) {
      if (LEFT_KEYS.has(k)) L = true;
      if (RIGHT_KEYS.has(k)) R = true;
    }
    for (const t of this.tracks.values()) {
      if (t.kind === 'L') L = true;
      if (t.kind === 'R') R = true;
    }
    if (L !== this.leftDown) {
      this.leftDown = L;
      this.h.flipper('L', L);
    }
    if (R !== this.rightDown) {
      this.rightDown = R;
      this.h.flipper('R', R);
    }
  }

  get activeTouches() {
    return this.tracks.size;
  }
}
