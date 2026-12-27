import { describe, expect, it } from 'vitest';
import { computeGrade } from '../src/game/combat';
import { LEVEL_1 } from '../src/game/levelData';
import type { GameEvent } from '../src/game/types';
import { World } from '../src/game/world';
import { Bot } from './bot';

function play(seed: number, dragons: boolean) {
  const w = new World(LEVEL_1, seed);
  const bot = new Bot(w, dragons);
  const events: GameEvent[] = [];
  for (let i = 0; i < 60 * 60 * 12 && !bot.done; i++) {
    w.step(bot.next());
    events.push(...w.events);
    w.events = [];
    if (events.some((e) => e.type === 'gameOver')) w.continueRun(), events.splice(0);
    if (events.some((e) => e.type === 'levelClear')) break;
  }
  return { w, bot, events };
}

describe('Level 1 can be finished using only controller input', () => {
  it.each([1, 2, 3])('clears start to exit gate with all ten Red Dragons (seed %i)', (seed) => {
    const { w, events } = play(seed, true);
    expect(events.some((e) => e.type === 'levelClear')).toBe(true);
    expect(w.stats.dragons).toBe(10);
    expect(w.stats.gold).toBe(true);
    expect(w.stats.kos).toBe(w.stats.totalEnemies);
    expect(['B', 'B+', 'A', 'A+']).toContain(computeGrade(w.stats, LEVEL_1.parSeconds));
  });

  it('clears without collecting anything on purpose', () => {
    const { w, events } = play(7, false);
    expect(events.some((e) => e.type === 'levelClear')).toBe(true);
    expect(w.stats.gold).toBe(false);
  });
});
