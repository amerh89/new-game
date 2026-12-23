import { describe, expect, it } from 'vitest';
import { CHARGE_FRAMES, COUNTER_FRAMES } from '../src/game/combat';
import type { Button } from '../src/game/types';
import type { World } from '../src/game/world';
import { arena, cmd } from './arena';

/** One opponent standing right in front of Jack, too patient to strike first. */
function duel(): World {
  const w = arena([{ kind: 'thug', pos: [0, 0, -1.2] }]);
  for (let i = 0; i < 3; i++) w.step(cmd());
  const e = w.enemies[0]!;
  e.cooldown = 9999;
  w.player.yaw = Math.PI;
  return w;
}
const hold = (w: World, b: Button, frames: number): string[] => {
  const moves: string[] = [];
  for (let i = 0; i < frames; i++) {
    w.step(i === 0 ? cmd({ press: [b] }) : cmd({ hold: [b] }));
    const id = w.player.move?.id;
    if (id && moves.at(-1) !== id) moves.push(id);
  }
  return moves;
};

describe('charge attacks', () => {
  it('holding Square stuns the target', () => {
    const w = duel();
    const seen = new Set<string>();
    w.step(cmd({ press: ['punch'] }));
    for (let i = 0; i < 90; i++) {
      w.step(i < CHARGE_FRAMES + 12 ? cmd({ hold: ['punch'] }) : cmd());
      seen.add(w.enemies[0]!.state);
    }
    expect(seen.has('dizzy')).toBe(true);
  });
  it('holding Triangle launches the target into the air', () => {
    const w = duel();
    let top = 0;
    w.step(cmd({ press: ['kick'] }));
    for (let i = 0; i < 120; i++) {
      w.step(i < CHARGE_FRAMES + 12 ? cmd({ hold: ['kick'] }) : cmd());
      top = Math.max(top, w.enemies[0]?.body.pos.y ?? 0);
    }
    expect(top).toBeGreaterThan(1);
  });
  it('a quick tap never charges', () => {
    const w = duel();
    expect(hold(w, 'punch', CHARGE_FRAMES - 6)).toEqual(['jab']);
  });
});

describe('L1 counter', () => {
  /** Strike Jack a set number of frames after he presses L1. */
  const strikeAfter = (frames: number): { result: string; w: World } => {
    const w = duel();
    w.step(cmd({ press: ['counter'] }));
    expect(w.player.state).toBe('counter');
    while (w.player.t < frames) w.step(cmd());
    const e = w.enemies[0]!;
    return { result: w.player.receiveHit(w, 10, e.body.pos, false, e), w };
  };
  it('parries at the start and end of the window and costs no health', () => {
    for (const f of [1, COUNTER_FRAMES - 1]) {
      const { result, w } = strikeAfter(f);
      expect(result).toBe('counter');
      expect(w.player.hp).toBe(w.player.maxHp);
      expect(w.stats.counters).toBe(1);
      expect(w.player.state).toBe('counterHit');
    }
  });
  it('is too late one frame after the window', () => {
    const { result, w } = strikeAfter(COUNTER_FRAMES);
    expect(result).toBe('hit');
    expect(w.player.hp).toBeLessThan(w.player.maxHp);
  });
});

describe('defence and lives', () => {
  it('a dive roll slips through a strike', () => {
    const w = duel();
    w.step(cmd({ mx: 1, press: ['roll'] }));
    for (let i = 0; i < 6; i++) w.step(cmd({ mx: 1 }));
    expect(w.player.receiveHit(w, 10, w.enemies[0]!.body.pos, false, w.enemies[0]!)).toBe('miss');
  });
  it('take-out heals about 80% and never past full', () => {
    const w = arena([], { pickups: [{ kind: 'takeout', pos: [0, 0.4, 0] }] });
    w.player.hp = 10;
    for (let i = 0; i < 60; i++) w.step(cmd());
    expect(w.player.hp).toBe(90);
  });
  it('three takes, then game over, then a continue restores them', () => {
    const w = arena();
    expect(w.lives).toBe(3);
    const events: string[] = [];
    for (let i = 0; i < 60 * 40 && !events.includes('gameOver'); i++) {
      if (w.player.hp > 0) w.player.receiveHit(w, 999, w.player.body.pos, true, null);
      w.step(cmd());
      events.push(...w.events.map((e) => e.type));
      w.events = [];
    }
    expect(events).toContain('gameOver');
    expect(w.stats.livesLost).toBeGreaterThanOrEqual(2);
    w.continueRun();
    expect(w.lives).toBe(3);
    expect(w.player.hp).toBe(w.player.maxHp);
    expect(w.stats.continues).toBe(1);
  });
});
