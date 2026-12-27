import { describe, expect, it } from 'vitest';
import { FixedStep } from '../src/game/engine';
import { CHEATS, CheatDetector, DEADZONE, PAD_MAP, applyDeadzone } from '../src/game/input';
import type { CheatButton } from '../src/game/input';
import { SaveFile } from '../src/game/save';

const enter = (d: CheatDetector, seq: readonly CheatButton[]) => seq.map((b) => d.press(b)).at(-1);

describe('cheat codes', () => {
  it('matches the two documented sequences exactly', () => {
    expect(CHEATS.levelSelect).toEqual(['L2', 'SQUARE', 'TRIANGLE', 'CIRCLE', 'X', 'R2', 'R2']);
    expect(CHEATS.allDragons).toEqual(['L1', 'R2', 'L2', 'SQUARE', 'X', 'X']);
    expect(enter(new CheatDetector(), CHEATS.levelSelect)).toBe('levelSelect');
    expect(enter(new CheatDetector(), CHEATS.allDragons)).toBe('allDragons');
  });
  it('accepts a code after stray presses', () => {
    const d = new CheatDetector();
    enter(d, ['X', 'L2', 'SQUARE', 'L2']);
    expect(enter(d, CHEATS.levelSelect.slice(1))).toBe('levelSelect');
  });
  it('rejects a wrong or incomplete order, and does not fire twice', () => {
    expect(enter(new CheatDetector(), ['L2', 'TRIANGLE', 'SQUARE', 'CIRCLE', 'X', 'R2', 'R2'])).toBeNull();
    expect(enter(new CheatDetector(), CHEATS.levelSelect.slice(0, -1))).toBeNull();
    const d = new CheatDetector();
    enter(d, CHEATS.levelSelect);
    expect(d.press('R2')).toBeNull();
  });
  it('knows when Cross belongs to a code rather than the menu', () => {
    const d = new CheatDetector();
    d.press('X');
    expect(d.inProgress).toBe(false);
    enter(d, ['L1', 'R2', 'L2', 'SQUARE', 'X']);
    expect(d.inProgress).toBe(true);
  });
  it('reads controller buttons through the PS1 layout', () => {
    const d = new CheatDetector();
    const pads = [6, 2, 3, 1, 0, 7, 7];
    expect(pads.map((i) => d.pressButton(PAD_MAP[i]!)).at(-1)).toBe('levelSelect');
  });
});

describe('stick deadzone', () => {
  it('ignores drift and reaches full speed', () => {
    expect(applyDeadzone(0.1, -0.1)).toEqual({ x: 0, y: 0 });
    expect(applyDeadzone(DEADZONE, 0)).toEqual({ x: 0, y: 0 });
    expect(applyDeadzone(DEADZONE + 0.02, 0).x).toBeLessThan(0.05);
    expect(applyDeadzone(1, 0).x).toBeCloseTo(1);
    const d = applyDeadzone(0.8, 0.8);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1);
  });
});

describe('fixed timestep', () => {
  it.each([30, 60, 120])('runs 60 steps a second on a %i Hz screen', (hz) => {
    const f = new FixedStep();
    let n = 0;
    for (let i = 0; i < hz * 10; i++) n += f.advance(1 / hz);
    expect(Math.abs(n - 600)).toBeLessThanOrEqual(1);
  });
  it('does not fast-forward after a long stall', () => {
    expect(new FixedStep().advance(30)).toBeLessThanOrEqual(3);
  });
});

describe('save file', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it('remembers settings, cheats and best results', () => {
    const store = memory();
    const a = new SaveFile(store);
    a.data.settings.render = 'ps1';
    a.data.cheats.levelSelect = true;
    a.record('chinatown', { grade: 'A', dragons: 7, gold: false, seconds: 200 });
    a.record('chinatown', { grade: 'C', dragons: 10, gold: true, seconds: 300 });
    const b = new SaveFile(store).data;
    expect(b.settings.render).toBe('ps1');
    expect(b.cheats.levelSelect).toBe(true);
    expect(b.records.chinatown).toEqual({ grade: 'A', dragons: 10, gold: true, seconds: 200 });
  });
  it('moves saves from before the new look over to it once', () => {
    const old = JSON.stringify({ version: 1, settings: { render: 'ps1', sfx: false, music: true } });
    const s = new SaveFile({ getItem: () => old, setItem: () => {} }).data.settings;
    expect(s).toEqual({ render: 'modern', sfx: false, music: true });
  });
  it('survives corrupt or missing storage', () => {
    expect(new SaveFile({ getItem: () => '{oops', setItem: () => {} }).data.settings.render).toBe('modern');
    expect(new SaveFile(null).data.settings.render).toBe('modern');
    const full = new SaveFile({ getItem: () => null, setItem: () => { throw new Error('quota'); } });
    expect(() => full.write()).not.toThrow();
  });
});
