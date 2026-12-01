import { describe, it, expect } from 'vitest';
import {
  defaultProfile, dailyChallenge, addLeaderboard, qualifiesForLeaderboard, evaluateProgress, dailyGoalProgress,
  type GameSummary,
} from '../src/game/profile';

const summary = (o: Partial<GameSummary> = {}): GameSummary => ({
  mode: 'classic', score: 0, rank: 0, missions: 0, maxCombo: 0, multiballs: 0, jackpots: 0, superJackpots: 0,
  skillShots: 0, tilted: false, duration: 0, extraBalls: 0, bumpers: 0, ramps: 0, dailyGoalMet: false,
  campaignComplete: false, noDrainMissions: 0, ...o,
});

describe('profile & progression', () => {
  it('daily challenge is deterministic per date and differs across dates', () => {
    const a = dailyChallenge('2026-12-01');
    expect(dailyChallenge('2026-12-01')).toEqual(a);
    const days = new Set(Array.from({ length: 14 }, (_, i) => JSON.stringify(dailyChallenge(`2026-12-${String(i + 1).padStart(2, '0')}`))));
    expect(days.size).toBeGreaterThan(5);
  });

  it('leaderboard keeps the best scores in order', () => {
    const p = defaultProfile();
    for (const s of [500, 9000, 100, 7000]) addLeaderboard(p, { name: 'A', score: s, mode: 'classic', rank: 0, date: '' });
    expect(p.leaderboard.map((e) => e.score)).toEqual([9000, 7000, 500, 100]);
    expect(qualifiesForLeaderboard(p, 50)).toBe(true);
    for (let i = 0; i < 30; i++) addLeaderboard(p, { name: 'B', score: 10_000 + i, mode: 'classic', rank: 0, date: '' });
    expect(p.leaderboard.length).toBe(20);
    expect(qualifiesForLeaderboard(p, 50)).toBe(false);
  });

  it('achievements and unlocks are awarded once', () => {
    const p = defaultProfile();
    p.stats.gamesPlayed = 1;
    p.stats.highestRank = 3;
    const r1 = evaluateProgress(p, summary({ score: 1_200_000 }));
    expect(r1.achievements.map((a) => a.id)).toEqual(expect.arrayContaining(['first', 'captain', 'million']));
    expect(r1.skins.map((s) => s.id)).toContain('gold');
    const r2 = evaluateProgress(p, summary({ score: 1_200_000 }));
    expect(r2.achievements.length).toBe(0);
    expect(r2.skins.length).toBe(0);
  });

  it('daily goal progress reads the right statistic', () => {
    expect(dailyGoalProgress({ id: 'x', text: '', stat: 'ramps', target: 3 }, summary({ ramps: 4 }))).toBe(4);
    expect(dailyGoalProgress({ id: 'x', text: '', stat: 'score', target: 3 }, summary({ score: 99 }))).toBe(99);
  });
});
