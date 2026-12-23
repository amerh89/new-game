import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/game/types';
import { ALL_LINES, SPEAKERS, VOICE_RATE, linesFor, speak } from '../src/game/voice';
import type { Line, Speaker } from '../src/game/voice';
import type { World } from '../src/game/world';
import { arena, cmd } from './arena';

/** Pitch by autocorrelation over the middle of a clip. */
function pitch(x: Float32Array): number {
  // Smooth away the overtones first, or the loudest one is mistaken for the voice itself.
  let a = x.slice(Math.floor(x.length * 0.35), Math.floor(x.length * 0.35) + 1600);
  for (let pass = 0; pass < 3; pass++) a = a.map((_, i) => a.subarray(Math.max(0, i - 24), i + 25).reduce((m, v) => m + v, 0) / 49);
  let best = 0;
  let at = 0;
  for (let lag = Math.floor(VOICE_RATE / 520); lag < VOICE_RATE / 60; lag++) {
    let s = 0;
    let e = 1e-9;
    for (let i = 0; i + lag < a.length; i++) {
      s += a[i]! * a[i + lag]!;
      e += a[i + lag]! ** 2;
    }
    const v = s / Math.sqrt(e);
    if (v > best) {
      best = v;
      at = lag;
    }
  }
  return VOICE_RATE / at;
}
const say = (w: Speaker, l: Line, n = 0): Float32Array => speak(w, linesFor(w, l)[n]!, 5);

describe('voices', () => {
  it('everyone has something to say for every occasion, and it is clean sound', () => {
    for (const w of SPEAKERS)
      for (const l of ALL_LINES) {
        const list = linesFor(w, l);
        if (w !== 'jack' && ['light', 'heavy', 'jump', 'counter'].includes(l)) continue;
        expect(list.length, `${w} ${l}`).toBeGreaterThan(0);
        for (const s of list) {
          const x = speak(w, s, 3);
          const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
          expect(peak).toBeGreaterThan(0.5);
          expect(peak).toBeLessThanOrEqual(1);
          expect(Math.abs(x.at(-1)!)).toBeLessThan(0.02);
        }
      }
  });
  it('big men have deeper voices than Jack', () => {
    expect(pitch(say('chef', 'bigHurt'))).toBeLessThan(pitch(say('jack', 'heavy')) * 0.75);
  });
  it('Jack has several different short shouts', () => {
    expect(linesFor('jack', 'light').length).toBeGreaterThanOrEqual(4);
    expect(say('jack', 'light').length / VOICE_RATE).toBeLessThan(0.3);
  });
});

describe('who shouts when', () => {
  const heard = (w: World): string[] => {
    const v = w.events.filter((e): e is Extract<GameEvent, { type: 'voice' }> => e.type === 'voice').map((e) => `${e.who}:${e.line}`);
    w.events = [];
    return v;
  };
  it('Jack shouts when he strikes and the goon cries out when hit', () => {
    const w = arena([{ kind: 'thug', pos: [0, 0, -1.2] }]);
    for (let i = 0; i < 3; i++) w.step(cmd());
    w.enemies[0]!.cooldown = 9999;
    w.player.yaw = Math.PI;
    w.step(cmd({ press: ['punch'] }));
    for (let i = 0; i < 12; i++) w.step(cmd());
    const v = heard(w);
    expect(v).toContain('jack:light');
    expect(v).toContain('thug:hurt');
  });
  it('a goon calls out before he swings, and Jack grunts when it lands', () => {
    const w = arena([{ kind: 'thug', pos: [0, 0, -1.4] }]);
    const v: string[] = [];
    for (let i = 0; i < 60 * 12 && !v.some((s) => s.startsWith('jack:')); i++) {
      w.step(cmd());
      v.push(...heard(w));
    }
    expect(v.indexOf('thug:threat')).toBeGreaterThanOrEqual(0);
    expect(v.indexOf('thug:threat')).toBeLessThan(v.indexOf('thug:swing'));
    expect(v.at(-1)).toMatch(/^jack:(hurt|bigHurt)$/);
  });
});
