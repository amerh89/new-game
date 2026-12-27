import type { Button, ButtonMap, InputDevice } from './types';
import { BUTTONS, emptyButtons } from './types';

/** W3C "standard" mapping, which is what iOS reports for a DualSense. */
export const PAD_MAP: Readonly<Record<number, Button>> = {
  0: 'jump', // Cross
  1: 'action', // Circle
  2: 'punch', // Square
  3: 'kick', // Triangle
  4: 'counter', // L1
  5: 'roll', // R1
  6: 'status', // L2
  7: 'strafe', // R2
  9: 'pause', // Options
};
export const DEADZONE = 0.18;

const KEY_MAP: Readonly<Record<string, Button>> = {
  KeyJ: 'punch',
  KeyK: 'kick',
  Space: 'jump',
  ShiftLeft: 'roll',
  ShiftRight: 'roll',
  KeyC: 'counter',
  KeyE: 'action',
  KeyQ: 'strafe',
  Tab: 'status',
  Escape: 'pause',
};

/** Radial deadzone: ignores drift, then rescales so motion starts from zero. */
export function applyDeadzone(x: number, y: number, dead = DEADZONE): { x: number; y: number } {
  const m = Math.hypot(x, y);
  if (m <= dead) return { x: 0, y: 0 };
  const k = Math.min(1, (m - dead) / (0.95 - dead)) / m;
  return { x: x * k, y: y * k };
}

// ---------------------------------------------------------------- cheats
export type CheatId = 'levelSelect' | 'allDragons';
export type CheatButton = 'L1' | 'R1' | 'L2' | 'R2' | 'SQUARE' | 'TRIANGLE' | 'CIRCLE' | 'X';
export const CHEATS: Readonly<Record<CheatId, readonly CheatButton[]>> = {
  levelSelect: ['L2', 'SQUARE', 'TRIANGLE', 'CIRCLE', 'X', 'R2', 'R2'],
  allDragons: ['L1', 'R2', 'L2', 'SQUARE', 'X', 'X'],
};
const CHEAT_BUTTON: Readonly<Partial<Record<Button, CheatButton>>> = {
  counter: 'L1',
  roll: 'R1',
  status: 'L2',
  strafe: 'R2',
  punch: 'SQUARE',
  kick: 'TRIANGLE',
  action: 'CIRCLE',
  jump: 'X',
};

/** Watches a stream of buttons for a cheat sequence. */
export class CheatDetector {
  private history: CheatButton[] = [];

  press(b: CheatButton): CheatId | null {
    this.history.push(b);
    if (this.history.length > 8) this.history.shift();
    for (const id of Object.keys(CHEATS) as CheatId[]) {
      const seq = CHEATS[id];
      const tail = this.history.slice(-seq.length);
      if (tail.length === seq.length && tail.every((x, i) => x === seq[i])) {
        this.history = [];
        return id;
      }
    }
    return null;
  }

  pressButton(b: Button): CheatId | null {
    const c = CHEAT_BUTTON[b];
    return c ? this.press(c) : null;
  }

  /** True when the last few presses could still become a cheat. */
  get inProgress(): boolean {
    for (const seq of Object.values(CHEATS)) {
      for (let n = Math.min(seq.length - 1, this.history.length); n >= 1; n--) {
        const tail = this.history.slice(-n);
        if (tail.every((x, i) => x === seq[i])) return true;
      }
    }
    return false;
  }

  reset(): void {
    this.history = [];
  }
}

// ---------------------------------------------------------------- unified input
export interface InputSnapshot {
  /** Stick: x right, y up, length 0..1. */
  x: number;
  y: number;
  held: ButtonMap;
  /** True only on the first tick after a press. */
  pressed: ButtonMap;
}

export interface PadDiagnostics {
  connected: boolean;
  id: string;
  mapping: string;
  axes: number[];
  buttons: number[];
}

/**
 * Merges keyboard, touch and gamepad into one snapshot.
 * Edges are latched, so a tap shorter than one frame is never lost.
 */
export class Input {
  device: InputDevice;
  onDevice: (d: InputDevice) => void = () => {};
  /** Every fresh press, used by menus and the title-screen cheat listener. */
  onPress: (b: Button) => void = () => {};
  /** Menu navigation from the D-pad, stick or arrow keys. */
  onNav: (dir: 'up' | 'down' | 'left' | 'right') => void = () => {};

  private keys = new Set<string>();
  private touchHeld = emptyButtons();
  private touchStick = { x: 0, y: 0 };
  private padHeld = emptyButtons();
  private padStick = { x: 0, y: 0 };
  private padRaw: Gamepad | null = null;
  private latched = emptyButtons();
  private navDir: string | null = null;

  constructor(target: Window) {
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    target.addEventListener('keydown', (e) => {
      const b = KEY_MAP[e.code];
      const nav = this.arrow(e.code);
      if (b || nav) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.setDevice('keyboard');
      if (nav) this.onNav(nav);
      if (e.code === 'Enter' || e.code === 'NumpadEnter') this.onPress('jump');
      if (b) this.press(b);
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.releaseAll());
    target.addEventListener('gamepaddisconnected', () => {
      this.padRaw = null;
      this.padHeld = emptyButtons();
      this.padStick = { x: 0, y: 0 };
      if (this.device === 'gamepad') this.setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard');
    });
  }

  private arrow(code: string): 'up' | 'down' | 'left' | 'right' | null {
    return code === 'ArrowUp' ? 'up' : code === 'ArrowDown' ? 'down' : code === 'ArrowLeft' ? 'left' : code === 'ArrowRight' ? 'right' : null;
  }

  private setDevice(d: InputDevice): void {
    if (this.device === d) return;
    this.device = d;
    this.onDevice(d);
  }

  private press(b: Button): void {
    this.latched[b] = true;
    this.onPress(b);
  }

  // Touch controls call these.
  touchButton(b: Button, down: boolean): void {
    this.setDevice('touch');
    if (down && !this.touchHeld[b]) this.press(b);
    this.touchHeld[b] = down;
  }
  touchMove(x: number, y: number): void {
    // Centring the stick is not a touch: it also happens when the controls are hidden.
    if (x || y) this.setDevice('touch');
    this.touchStick = { x, y };
  }
  /** Any finger on the glass brings the touch controls back. */
  noteTouch(): void {
    this.setDevice('touch');
  }

  releaseAll(): void {
    this.keys.clear();
    this.touchHeld = emptyButtons();
    this.touchStick = { x: 0, y: 0 };
    this.latched = emptyButtons();
  }

  /** Read the gamepad. Call once per animation frame, before stepping. */
  pollGamepad(): void {
    const pads = navigator.getGamepads?.() ?? [];
    const pad = [...pads].find((p): p is Gamepad => p !== null && p.connected) ?? null;
    this.padRaw = pad;
    if (!pad) return;
    let { x, y } = applyDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    y = -y;
    const down = (i: number): boolean => {
      const b = pad.buttons[i];
      return b ? b.pressed || b.value > 0.4 : false;
    };
    if (down(12)) y = 1;
    if (down(13)) y = -1;
    if (down(14)) x = -1;
    if (down(15)) x = 1;
    const m = Math.hypot(x, y);
    this.padStick = m > 1 ? { x: x / m, y: y / m } : { x, y };
    let active = m > 0.2;
    for (const key of Object.keys(PAD_MAP)) {
      const i = Number(key);
      const b = PAD_MAP[i]!;
      const d = down(i);
      if (d) active = true;
      if (d && !this.padHeld[b]) {
        this.setDevice('gamepad');
        this.press(b);
      }
      this.padHeld[b] = d;
    }
    if (active) this.setDevice('gamepad');
    const nav = m < 0.55 ? null : Math.abs(y) >= Math.abs(x) ? (y > 0 ? 'up' : 'down') : x > 0 ? 'right' : 'left';
    if (nav !== this.navDir) {
      this.navDir = nav;
      if (nav) this.onNav(nav);
    }
  }

  /** Consume one tick of input. Latched edges are cleared. */
  sample(): InputSnapshot {
    const held = emptyButtons();
    const keyHeld = emptyButtons();
    for (const code of this.keys) {
      const b = KEY_MAP[code];
      if (b) keyHeld[b] = true;
    }
    for (const b of BUTTONS) held[b] = keyHeld[b] || this.touchHeld[b] || this.padHeld[b] || this.latched[b];
    const pressed = this.latched;
    this.latched = emptyButtons();

    const k = (a: string, b: string): number => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    let y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    if (x && y) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    if (!x && !y) ({ x, y } = this.touchStick);
    if (!x && !y) ({ x, y } = this.padStick);
    return { x, y, held, pressed };
  }

  /** Drop pending presses, e.g. so a menu click does not become a punch. */
  flush(): void {
    this.latched = emptyButtons();
  }

  diagnostics(): PadDiagnostics {
    const p = this.padRaw;
    if (!p) return { connected: false, id: '', mapping: '', axes: [], buttons: [] };
    return {
      connected: true,
      id: p.id,
      mapping: p.mapping || 'non-standard',
      axes: p.axes.slice(0, 4),
      buttons: p.buttons.flatMap((b, i) => (b.pressed ? [i] : [])),
    };
  }
}
