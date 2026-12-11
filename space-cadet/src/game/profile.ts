/** Local persistence: settings, statistics, achievements, unlocks, leaderboard, campaign. */
import { TABLES, isTableId } from '../table/tables';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type CameraMode = 'classic' | 'modern';
export type Mode = 'classic' | 'campaign' | 'endless' | 'daily';

export interface Settings {
  quality: Quality;
  camera: CameraMode;
  musicVol: number;
  sfxVol: number;
  voiceVol: number;
  voice: boolean;
  slowmo: boolean;
  showFps: boolean;
  haptics: boolean;
  /** Screen shake on hits. */
  shake: boolean;
  ballSkin: string;
  theme: string;
  /** Which table is loaded ('galactic', 'abyss' or 'neon'). */
  table: string;
}

export interface Stats {
  gamesPlayed: number;
  totalScore: number;
  ballsPlayed: number;
  playTime: number;
  bumperHits: number;
  slingHits: number;
  rampShots: number;
  orbitShots: number;
  spinnerSpins: number;
  dropTargets: number;
  dropBanks: number;
  standupHits: number;
  blackHoles: number;
  missionsCompleted: number;
  missionsFailed: number;
  multiballs: number;
  jackpots: number;
  superJackpots: number;
  extraBalls: number;
  ballSaves: number;
  tilts: number;
  skillShots: number;
  highestRank: number;
  bestCombo: number;
  dailyCompleted: number;
  nudges: number;
  longestBall: number;
  bestScore: Record<Mode, number>;
  missionCounts: Record<string, number>;
}

export interface ScoreEntry {
  name: string;
  score: number;
  mode: Mode;
  rank: number;
  date: string;
}

export interface Profile {
  version: number;
  settings: Settings;
  stats: Stats;
  achievements: Record<string, number>;
  unlockedSkins: string[];
  unlockedThemes: string[];
  leaderboard: ScoreEntry[];
  campaign: { rank: number; mission: number; loop: number; completed: boolean };
  daily: Record<string, { best: number; completed: boolean }>;
  lastName: string;
  seenTutorial: boolean;
}

const KEY = 'scgr.profile.v1';

export function isTouchDevice() {
  return typeof window !== 'undefined' && (matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
}

export function defaultSettings(): Settings {
  const touch = isTouchDevice();
  return {
    quality: touch ? 'medium' : 'high',
    camera: 'classic',
    musicVol: 0.6,
    sfxVol: 0.85,
    voiceVol: 0.9,
    voice: true,
    slowmo: true,
    showFps: false,
    haptics: true,
    shake: true,
    ballSkin: 'chrome',
    theme: 'nebula',
    table: 'galactic',
  };
}

export function emptyStats(): Stats {
  return {
    gamesPlayed: 0, totalScore: 0, ballsPlayed: 0, playTime: 0, bumperHits: 0, slingHits: 0,
    rampShots: 0, orbitShots: 0, spinnerSpins: 0, dropTargets: 0, dropBanks: 0, standupHits: 0,
    blackHoles: 0, missionsCompleted: 0, missionsFailed: 0, multiballs: 0, jackpots: 0,
    superJackpots: 0, extraBalls: 0, ballSaves: 0, tilts: 0, skillShots: 0, highestRank: 0,
    bestCombo: 0, dailyCompleted: 0, nudges: 0, longestBall: 0,
    bestScore: { classic: 0, campaign: 0, endless: 0, daily: 0 },
    missionCounts: {},
  };
}

export function defaultProfile(): Profile {
  return {
    version: 3,
    settings: defaultSettings(),
    stats: emptyStats(),
    achievements: {},
    unlockedSkins: ['chrome'],
    unlockedThemes: ['nebula'],
    leaderboard: [],
    campaign: { rank: 0, mission: 0, loop: 0, completed: false },
    daily: {},
    lastName: 'CADET',
    seenTutorial: false,
  };
}

function safeStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const k = '__scgr_test';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

export function loadProfile(): Profile {
  const def = defaultProfile();
  const s = safeStorage();
  if (!s) return def;
  try {
    const raw = s.getItem(KEY);
    if (!raw) return def;
    const p = JSON.parse(raw) as Partial<Profile>;
    const profile = {
      ...def,
      ...p,
      settings: { ...def.settings, ...(p.settings ?? {}) },
      stats: {
        ...def.stats,
        ...(p.stats ?? {}),
        bestScore: { ...def.stats.bestScore, ...(p.stats?.bestScore ?? {}) },
        missionCounts: { ...(p.stats?.missionCounts ?? {}) },
      },
      campaign: { ...def.campaign, ...(p.campaign ?? {}) },
    } as Profile;
    // v2: the realistic table is shown from the player's view; move everyone over once
    if ((p.version ?? 1) < 2) {
      profile.settings.camera = 'modern';
      profile.version = 2;
    }
    // v3: the flat classic view is the default look now; move everyone over once
    if ((p.version ?? 1) < 3) {
      profile.settings.camera = 'classic';
      profile.version = 3;
    }
    return profile;
  } catch {
    return def;
  }
}

let saveTimer: number | undefined;
export function saveProfile(p: Profile, immediate = false) {
  const write = () => {
    const s = safeStorage();
    if (!s) return;
    try {
      s.setItem(KEY, JSON.stringify(p));
    } catch {
      /* storage full or blocked: progress stays in memory */
    }
  };
  if (immediate) {
    if (saveTimer) clearTimeout(saveTimer);
    write();
    return;
  }
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = window.setTimeout(write, 400);
}

export function resetProfile(): Profile {
  const s = safeStorage();
  s?.removeItem(KEY);
  return defaultProfile();
}

// ---------------------------------------------------------------------------
// Unlockables
// ---------------------------------------------------------------------------

export interface BallSkin {
  id: string;
  name: string;
  desc: string;
  unlock: string;
  check: (p: Profile) => boolean;
  color: string;
  metalness: number;
  roughness: number;
  emissive?: string;
  emissiveIntensity?: number;
  glass?: boolean;
}

export const BALL_SKINS: BallSkin[] = [
  { id: 'chrome', name: 'Chrome', desc: 'Mirror-polished steel.', unlock: 'Standard issue', check: () => true, color: '#ffffff', metalness: 1, roughness: 0.04 },
  { id: 'gold', name: 'Gold Leaf', desc: '24k plated reflections.', unlock: 'Reach Captain', check: (p) => p.stats.highestRank >= 3, color: '#ffc861', metalness: 1, roughness: 0.08 },
  { id: 'obsidian', name: 'Obsidian', desc: 'Volcanic black glass.', unlock: 'Complete 10 missions', check: (p) => p.stats.missionsCompleted >= 10, color: '#14141a', metalness: 0.3, roughness: 0.02 },
  { id: 'plasma', name: 'Plasma Core', desc: 'Contained star matter.', unlock: 'Start 3 multiballs', check: (p) => p.stats.multiballs >= 3, color: '#ff6a2a', metalness: 0.6, roughness: 0.2, emissive: '#ff4a10', emissiveIntensity: 1.6 },
  { id: 'glass', name: 'Neon Glass', desc: 'Crystal with a neon heart.', unlock: 'Complete a Daily Challenge', check: (p) => p.stats.dailyCompleted >= 1, color: '#9ff6ff', metalness: 0.1, roughness: 0.02, emissive: '#00d5ff', emissiveIntensity: 0.9, glass: true },
  { id: 'nebula', name: 'Nebula', desc: 'A galaxy in your palm.', unlock: 'Reach Fleet Admiral', check: (p) => p.stats.highestRank >= 8, color: '#b06bff', metalness: 0.8, roughness: 0.12, emissive: '#6a2aff', emissiveIntensity: 0.8 },
  { id: 'quantum', name: 'Quantum', desc: 'Exists in all states at once.', unlock: 'Complete the Secret Final Mission', check: (p) => (p.stats.missionCounts['final'] ?? 0) >= 1, color: '#ffffff', metalness: 1, roughness: 0.0, emissive: '#5affc8', emissiveIntensity: 1.2 },
];

export interface Theme {
  id: string;
  name: string;
  unlock: string;
  check: (p: Profile) => boolean;
  primary: string;
  secondary: string;
  accent: string;
  ambient: string;
}

export const THEMES: Theme[] = [
  { id: 'nebula', name: 'Nebula Blue', unlock: 'Standard issue', check: () => true, primary: '#29e3ff', secondary: '#7a5cff', accent: '#ff3df2', ambient: '#0b1638' },
  { id: 'solar', name: 'Solar Flare', unlock: 'Score 2,500,000 in one game', check: (p) => Math.max(...Object.values(p.stats.bestScore)) >= 2_500_000, primary: '#ffb02e', secondary: '#ff4b1f', accent: '#ffe66a', ambient: '#2a1206' },
  { id: 'emerald', name: 'Emerald Pulsar', unlock: 'Reach Commander', check: (p) => p.stats.highestRank >= 5, primary: '#3dffa8', secondary: '#00b3ff', accent: '#d6ff3d', ambient: '#05261c' },
  { id: 'crimson', name: 'Crimson Nova', unlock: 'Play 10 games', check: (p) => p.stats.gamesPlayed >= 10, primary: '#ff2d55', secondary: '#ff7a2f', accent: '#ffd0dc', ambient: '#2a0610' },
  { id: 'synthwave', name: 'Synthwave', unlock: 'Complete 3 Daily Challenges', check: (p) => p.stats.dailyCompleted >= 3, primary: '#ff3df2', secondary: '#29e3ff', accent: '#ffe14d', ambient: '#1d0730' },
  { id: 'voidgold', name: 'Void Gold', unlock: 'Reach Fleet Admiral', check: (p) => p.stats.highestRank >= 8, primary: '#ffcf3a', secondary: '#ffffff', accent: '#ff9d00', ambient: '#0c0a04' },
];

/**
 * The lighting theme to use for a table. Each table has its own standard colours:
 * with the standard theme picked, a table other than the first uses its own palette,
 * and any unlocked theme the player picks still applies on every table.
 */
export function activeTheme(s: Pick<Settings, 'theme' | 'table'>): Theme {
  const picked = THEMES.find((x) => x.id === s.theme) ?? THEMES[0];
  const table = isTableId(s.table) ? TABLES[s.table] : TABLES.galactic;
  if (picked.id !== 'nebula' || table.id === 'galactic') return picked;
  return { ...picked, ...table.palette };
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

export interface GameSummary {
  mode: Mode;
  score: number;
  rank: number;
  missions: number;
  maxCombo: number;
  multiballs: number;
  jackpots: number;
  superJackpots: number;
  skillShots: number;
  tilted: boolean;
  duration: number;
  extraBalls: number;
  bumpers: number;
  ramps: number;
  dailyGoalMet: boolean;
  campaignComplete: boolean;
  noDrainMissions: number;
}

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  check: (p: Profile, g?: GameSummary) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', name: 'Welcome Aboard', desc: 'Play your first game.', check: (p) => p.stats.gamesPlayed >= 1 },
  { id: 'skill', name: 'Precision Launch', desc: 'Make a skill shot.', check: (p) => p.stats.skillShots >= 1 },
  { id: 'mission1', name: 'Mission Accomplished', desc: 'Complete your first mission.', check: (p) => p.stats.missionsCompleted >= 1 },
  { id: 'captain', name: 'Captain on Deck', desc: 'Reach the rank of Captain.', check: (p) => p.stats.highestRank >= 3 },
  { id: 'commander', name: 'Chain of Command', desc: 'Reach the rank of Commander.', check: (p) => p.stats.highestRank >= 5 },
  { id: 'fleet', name: 'Fleet Admiral', desc: 'Reach the highest rank.', check: (p) => p.stats.highestRank >= 8 },
  { id: 'final', name: 'Classified', desc: 'Complete the Secret Final Mission.', check: (p) => (p.stats.missionCounts['final'] ?? 0) >= 1 },
  { id: 'multiball', name: 'Squadron', desc: 'Start a multiball.', check: (p) => p.stats.multiballs >= 1 },
  { id: 'jackpot', name: 'Jackpot!', desc: 'Score a jackpot.', check: (p) => p.stats.jackpots >= 1 },
  { id: 'superjackpot', name: 'Supernova', desc: 'Score a super jackpot.', check: (p) => p.stats.superJackpots >= 1 },
  { id: 'million', name: 'Millionaire', desc: 'Score 1,000,000 in one game.', check: (p, g) => (g?.score ?? 0) >= 1_000_000 },
  { id: 'fivemillion', name: 'Stellar', desc: 'Score 5,000,000 in one game.', check: (p, g) => (g?.score ?? 0) >= 5_000_000 },
  { id: 'twentymillion', name: 'Galactic Legend', desc: 'Score 20,000,000 in one game.', check: (p, g) => (g?.score ?? 0) >= 20_000_000 },
  { id: 'combo5', name: 'Combo Pilot', desc: 'Make a 5-shot combo.', check: (p) => p.stats.bestCombo >= 5 },
  { id: 'bumper1000', name: 'Bumper Cars', desc: 'Hit 1,000 bumpers in total.', check: (p) => p.stats.bumperHits >= 1000 },
  { id: 'ramps100', name: 'Frequent Flyer', desc: 'Make 100 ramp shots in total.', check: (p) => p.stats.rampShots >= 100 },
  { id: 'tilt', name: 'Easy There', desc: 'Tilt the table.', check: (p) => p.stats.tilts >= 1 },
  { id: 'extra', name: 'Second Wind', desc: 'Earn an extra ball.', check: (p) => p.stats.extraBalls >= 1 },
  { id: 'daily', name: 'Daily Duty', desc: 'Complete a Daily Challenge.', check: (p) => p.stats.dailyCompleted >= 1 },
  { id: 'endless5', name: 'Survivor', desc: 'Survive 5 minutes in Endless Mode.', check: (p, g) => g?.mode === 'endless' && g.duration >= 300 },
  { id: 'campaign', name: 'Hero of the Fleet', desc: 'Complete the Campaign.', check: (p) => p.campaign.completed },
  { id: 'veteran', name: 'Veteran', desc: 'Play 25 games.', check: (p) => p.stats.gamesPlayed >= 25 },
];

/** evaluate achievements & unlocks; returns names of anything new */
export function evaluateProgress(p: Profile, g?: GameSummary): { achievements: Achievement[]; skins: BallSkin[]; themes: Theme[] } {
  const out = { achievements: [] as Achievement[], skins: [] as BallSkin[], themes: [] as Theme[] };
  for (const a of ACHIEVEMENTS) {
    if (p.achievements[a.id]) continue;
    if (a.check(p, g)) {
      p.achievements[a.id] = Date.now();
      out.achievements.push(a);
    }
  }
  for (const s of BALL_SKINS) {
    if (!p.unlockedSkins.includes(s.id) && s.check(p)) {
      p.unlockedSkins.push(s.id);
      out.skins.push(s);
    }
  }
  for (const t of THEMES) {
    if (!p.unlockedThemes.includes(t.id) && t.check(p)) {
      p.unlockedThemes.push(t.id);
      out.themes.push(t);
    }
  }
  return out;
}

export function addLeaderboard(p: Profile, e: ScoreEntry): number {
  p.leaderboard.push(e);
  p.leaderboard.sort((a, b) => b.score - a.score);
  p.leaderboard = p.leaderboard.slice(0, 20);
  return p.leaderboard.indexOf(e);
}

export function qualifiesForLeaderboard(p: Profile, score: number) {
  if (score <= 0) return false;
  return p.leaderboard.length < 20 || score > p.leaderboard[p.leaderboard.length - 1].score;
}

// ---------------------------------------------------------------------------
// Daily challenge
// ---------------------------------------------------------------------------

export interface DailyModifier {
  id: string;
  name: string;
  desc: string;
  gravity?: number;
  bumperMult?: number;
  ballSave?: number;
  flipperBoost?: number;
  startMultiplier?: number;
  rampMult?: number;
}

export interface DailyGoal {
  id: string;
  text: string;
  stat: 'score' | 'missions' | 'bumpers' | 'ramps' | 'rank' | 'jackpots';
  target: number;
}

export interface DailyChallenge {
  date: string;
  seed: number;
  modifier: DailyModifier;
  goal: DailyGoal;
}

const MODIFIERS: DailyModifier[] = [
  { id: 'lowg', name: 'Low Gravity', desc: 'Gravity reduced by 25%. Floaty, but slippery.', gravity: 0.75 },
  { id: 'heavy', name: 'Heavy Metal', desc: 'Gravity increased by 20%. React fast!', gravity: 1.2 },
  { id: 'bumpers', name: 'Fighter Swarm', desc: 'Bumpers score 5x.', bumperMult: 5 },
  { id: 'noSave', name: 'No Safety Net', desc: 'Ball save is only 3 seconds.', ballSave: 3 },
  { id: 'hyper', name: 'Hyper Flippers', desc: 'Flippers are 15% stronger.', flipperBoost: 1.15 },
  { id: 'mult', name: 'Head Start', desc: 'Start every ball at 2x playfield multiplier.', startMultiplier: 2 },
  { id: 'ramps', name: 'Ramp Rally', desc: 'Ramps score 3x.', rampMult: 3 },
];

const GOALS: DailyGoal[] = [
  { id: 's1', text: 'Score 1,500,000 points', stat: 'score', target: 1_500_000 },
  { id: 's2', text: 'Score 3,000,000 points', stat: 'score', target: 3_000_000 },
  { id: 'm2', text: 'Complete 2 missions in one game', stat: 'missions', target: 2 },
  { id: 'm3', text: 'Complete 3 missions in one game', stat: 'missions', target: 3 },
  { id: 'b', text: 'Hit 150 bumpers in one game', stat: 'bumpers', target: 150 },
  { id: 'r', text: 'Make 12 ramp shots in one game', stat: 'ramps', target: 12 },
  { id: 'rk', text: 'Reach the rank of Lieutenant', stat: 'rank', target: 2 },
  { id: 'j', text: 'Score a jackpot', stat: 'jackpots', target: 1 },
];

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dailyChallenge(date = todayKey()): DailyChallenge {
  const seed = hashString('scgr-' + date);
  return {
    date,
    seed,
    modifier: MODIFIERS[seed % MODIFIERS.length],
    goal: GOALS[Math.floor(seed / 7) % GOALS.length],
  };
}

export function dailyGoalProgress(goal: DailyGoal, g: GameSummary): number {
  switch (goal.stat) {
    case 'score': return g.score;
    case 'missions': return g.missions;
    case 'bumpers': return g.bumpers;
    case 'ramps': return g.ramps;
    case 'rank': return g.rank;
    case 'jackpots': return g.jackpots;
  }
}
