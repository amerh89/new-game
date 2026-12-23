import { describe, expect, it } from 'vitest';
import {
  BUFFER_FRAMES, CHARGE_FRAMES, COUNTER_FRAMES, ChargeTracker, ComboMachine, InputBuffer, computeGrade, emptyStats, betterGrade,
  getMove, gradeScore, hitTest, inCounterWindow, moveLength, styleMultiplier,
} from '../src/game/combat';
import type { Button } from '../src/game/types';

const BTN: Record<string, Button> = { S: 'punch', T: 'kick' };

/** Presses buttons at given frames and lists the moves that come out. */
function play(presses: [number, 'S' | 'T'][], frames = 160): string[] {
  const buf = new InputBuffer();
  const combo = new ComboMachine();
  const out: string[] = [];
  for (let f = 0; f < frames; f++) {
    for (const [at, b] of presses) if (at === f) buf.push(BTN[b]!, f);
    const m = combo.tick(f, buf);
    if (m) out.push(m.id);
  }
  return out;
}

describe('combo branching', () => {
  it('Square x3 ends in the haymaker', () => {
    expect(play([[0, 'S'], [6, 'S'], [14, 'S']])).toEqual(['jab', 'cross', 'haymaker']);
  });
  it('S-S-T-T ends in the butt-bump', () => {
    expect(play([[0, 'S'], [6, 'S'], [14, 'T'], [24, 'T']])).toEqual(['jab', 'cross', 'roundhouse', 'buttBump']);
    expect(getMove('buttBump').knockdown || getMove('buttBump').launch).toBeTruthy();
  });
  it('S-T-S spins from side kick into backfist', () => {
    expect(play([[0, 'S'], [6, 'T'], [18, 'S']])).toEqual(['jab', 'sideKick', 'backfist']);
  });
  it('waiting a beat before the third press changes the finisher', () => {
    const late = 8 + moveLength(getMove('cross')) + 4;
    expect(play([[0, 'S'], [6, 'S'], [late, 'S']])).toEqual(['jab', 'cross', 'elbow']);
    expect(play([[0, 'S'], [6, 'S'], [late, 'T']])).toEqual(['jab', 'cross', 'sweep']);
  });
  it('waiting too long starts a new string', () => {
    expect(play([[0, 'S'], [6, 'S'], [90, 'S']])).toEqual(['jab', 'cross', 'jab']);
  });
});

describe('S-S-T-T buffer window', () => {
  const cancel = getMove('jab').cancelFrom;
  it('an early press inside the buffer still comes out at the first cancel frame', () => {
    expect(play([[0, 'S'], [1, 'S']], cancel + 1)).toEqual(['jab', 'cross']);
    expect(cancel).toBeLessThanOrEqual(BUFFER_FRAMES);
  });
  it('a press older than the buffer is dropped', () => {
    const b = new InputBuffer();
    b.push('kick', 0);
    expect(b.peek(BUFFER_FRAMES, 'kick')).toBe('kick');
    expect(b.peek(BUFFER_FRAMES + 1, 'kick')).toBeNull();
  });
  it('accepts the final Triangle at both edges of its window', () => {
    // Roundhouse starts at 8 (cross) + 8 = 16.
    const open = 16 + getMove('roundhouse').cancelFrom;
    const lead: [number, 'S' | 'T'][] = [[0, 'S'], [6, 'S'], [14, 'T']];
    expect(play([...lead, [open - BUFFER_FRAMES, 'T']]).at(-1)).toBe('buttBump');
    expect(play([...lead, [open + 6, 'T']]).at(-1)).toBe('buttBump');
    expect(play([...lead, [open - BUFFER_FRAMES - 1, 'T']]).at(-1)).toBe('roundhouse');
  });
  it('the buffer lasts 150 to 200 ms', () => {
    const ms = (BUFFER_FRAMES / 60) * 1000;
    expect(ms).toBeGreaterThanOrEqual(150);
    expect(ms).toBeLessThanOrEqual(200);
  });
});

describe('charge tracker', () => {
  it('fires once when the hold reaches the threshold', () => {
    const c = new ChargeTracker();
    const fired = Array.from({ length: CHARGE_FRAMES + 30 }, () => c.update(true));
    expect(fired.filter(Boolean)).toHaveLength(1);
    expect(fired.indexOf(true)).toBe(CHARGE_FRAMES - 1);
  });
  it('ignores taps and re-arms after release', () => {
    const c = new ChargeTracker();
    for (let i = 0; i < CHARGE_FRAMES - 1; i++) expect(c.update(true)).toBe(false);
    c.update(false);
    for (let i = 0; i < CHARGE_FRAMES - 1; i++) expect(c.update(true)).toBe(false);
    expect(c.update(true)).toBe(true);
  });
});

describe('counter window', () => {
  it('is open for about 220 ms from the first frame', () => {
    expect(inCounterWindow(0)).toBe(true);
    expect(inCounterWindow(COUNTER_FRAMES - 1)).toBe(true);
    expect(inCounterWindow(COUNTER_FRAMES)).toBe(false);
    expect(Math.abs((COUNTER_FRAMES / 60) * 1000 - 220)).toBeLessThan(10);
  });
});

describe('hit test', () => {
  const m = { reach: 1.4, width: 0.7, y0: 0.2, y1: 2 };
  const me = { x: 0, y: 0, z: 0, yaw: 0 };
  const at = (x: number, z: number, y = 0) => ({ x, y, z, r: 0.36, h: 1.75 });
  it('reaches forward only, unless radial', () => {
    expect(hitTest(me, m, at(0, 1.5))).toBe(true);
    expect(hitTest(me, m, at(0, -1.5))).toBe(false);
    expect(hitTest(me, m, at(1.5, 0))).toBe(false);
    expect(hitTest(me, { ...m, radial: true }, at(0, -1.5))).toBe(true);
  });
  it('misses out of reach or on another floor', () => {
    expect(hitTest(me, m, at(0, 2.2))).toBe(false);
    expect(hitTest(me, m, at(0, 1, 3))).toBe(false);
  });
});

describe('grade', () => {
  const run = (o = {}) => ({ ...emptyStats(17), ...o });
  const perfect = { dragons: 10, gold: true, kos: 17, maxCombo: 25, style: 10000, seconds: 240 };
  it('a perfect run is A+ with a full score', () => {
    expect(gradeScore(run(perfect), 300)).toBe(100);
    expect(computeGrade(run(perfect), 300)).toBe('A+');
  });
  it('A+ needs all ten dragons', () => {
    expect(computeGrade(run({ ...perfect, dragons: 9 }), 300)).toBe('A');
  });
  it('an empty slow run is D and never negative', () => {
    const s = run({ seconds: 2000, damageTaken: 900, livesLost: 3, continues: 4 });
    expect(gradeScore(s, 300)).toBe(0);
    expect(computeGrade(s, 300)).toBe('D');
  });
  it('lost lives, damage, time and continues all lower the score', () => {
    const top = gradeScore(run(perfect), 300);
    for (const worse of [{ livesLost: 1 }, { continues: 1 }, { damageTaken: 100 }, { seconds: 500 }, { kos: 9 }, { style: 1000 }])
      expect(gradeScore(run({ ...perfect, ...worse }), 300)).toBeLessThan(top);
  });
  it('keeps the better of two grades', () => {
    expect(betterGrade(null, 'D')).toBe('D');
    expect(betterGrade('B', 'A')).toBe('A');
    expect(betterGrade('A+', 'C')).toBe('A+');
  });
  it('style multiplier grows and is capped', () => {
    expect(styleMultiplier(1)).toBe(1);
    expect(styleMultiplier(10)).toBe(2);
    expect(styleMultiplier(500)).toBe(4);
  });
});
