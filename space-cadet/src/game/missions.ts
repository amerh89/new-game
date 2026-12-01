export type GoalKind =
  | 'ramp' | 'rampL' | 'rampR' | 'bumper' | 'drop' | 'dropBank' | 'standup' | 'standupBank'
  | 'spinner' | 'orbit' | 'blackHole' | 'satellite' | 'lane' | 'sling' | 'jackpot';

export interface Goal {
  kind: GoalKind;
  count: number;
  label: string;
}

export interface MissionDef {
  id: string;
  name: string;
  rank: number;
  brief: string;
  voice: string;
  goals: Goal[];
  /** goals must be finished in order */
  sequential?: boolean;
  time: number;
  reward: number;
  multiball?: number;
  secret?: boolean;
  color: string;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'launch', name: 'Launch Training', rank: 0, color: '#4cc9ff',
    brief: 'Make 2 ramp shots to prove your piloting.',
    voice: 'Launch training. Make two ramp shots, cadet.',
    goals: [{ kind: 'ramp', count: 2, label: 'Ramp shots' }],
    time: 75, reward: 250_000,
  },
  {
    id: 'targets', name: 'Target Practice', rank: 1, color: '#5affc8',
    brief: 'Clear the Target Practice bank, then tag the Satellite.',
    voice: 'Target practice. Clear the target bank and hit the satellite.',
    goals: [
      { kind: 'standupBank', count: 1, label: 'Target bank' },
      { kind: 'satellite', count: 1, label: 'Satellite' },
    ],
    time: 75, reward: 400_000,
  },
  {
    id: 'satellite', name: 'Satellite Recovery', rank: 2, color: '#8cff5a',
    brief: 'Orbit twice to locate the satellite, then recover it in the Black Hole.',
    voice: 'Satellite recovery. Orbit twice, then shoot the black hole.',
    goals: [
      { kind: 'orbit', count: 2, label: 'Orbit sweeps' },
      { kind: 'blackHole', count: 1, label: 'Recover in Black Hole' },
    ],
    sequential: true, time: 90, reward: 600_000,
  },
  {
    id: 'aliens', name: 'Alien Invasion', rank: 3, color: '#ff3b5c',
    brief: 'Destroy 25 alien fighters (bumpers) and hit the Wormhole.',
    voice: 'Alien invasion detected. Destroy the fighters.',
    goals: [
      { kind: 'bumper', count: 25, label: 'Fighters destroyed' },
      { kind: 'rampR', count: 1, label: 'Wormhole' },
    ],
    time: 80, reward: 800_000,
  },
  {
    id: 'asteroids', name: 'Asteroid Defense', rank: 4, color: '#ff7a2f',
    brief: 'Clear the Asteroid Field twice before impact.',
    voice: 'Asteroid storm incoming. Clear the asteroid field.',
    goals: [{ kind: 'dropBank', count: 2, label: 'Asteroid fields cleared' }],
    time: 80, reward: 1_000_000,
  },
  {
    id: 'blackhole', name: 'Black Hole Exploration', rank: 5, color: '#b06bff',
    brief: 'Charge the probe with 15 spins, then dive into the Black Hole twice.',
    voice: 'Black hole exploration. Charge the probe with the spinner.',
    goals: [
      { kind: 'spinner', count: 15, label: 'Probe charge' },
      { kind: 'blackHole', count: 2, label: 'Black Hole dives' },
    ],
    sequential: true, time: 90, reward: 1_400_000,
  },
  {
    id: 'hyperspace', name: 'Hyperspace Travel', rank: 6, color: '#29e3ff',
    brief: 'Make 3 Hyperspace jumps and finish with an orbit.',
    voice: 'Hyperspace travel. Make three hyperspace jumps.',
    goals: [
      { kind: 'rampL', count: 3, label: 'Hyperspace jumps' },
      { kind: 'orbit', count: 1, label: 'Orbit' },
    ],
    sequential: true, time: 90, reward: 1_800_000,
  },
  {
    id: 'warfare', name: 'Galactic Warfare', rank: 7, color: '#ff3df2',
    brief: 'Two-ball battle: 4 ramps, 20 bumpers and an Asteroid Field.',
    voice: 'Galactic warfare. All ships, engage.',
    goals: [
      { kind: 'ramp', count: 4, label: 'Ramp strikes' },
      { kind: 'bumper', count: 20, label: 'Fighters' },
      { kind: 'dropBank', count: 1, label: 'Asteroid Field' },
    ],
    time: 120, reward: 2_500_000, multiball: 2,
  },
  {
    id: 'final', name: 'Secret Final Mission', rank: 8, color: '#ffcf3a', secret: true,
    brief: 'Three-ball finale: both ramps twice, an orbit, the Asteroid Field and the Black Hole.',
    voice: 'Fleet admiral. This is the final mission. Good luck.',
    goals: [
      { kind: 'rampL', count: 2, label: 'Hyperspace' },
      { kind: 'rampR', count: 2, label: 'Wormhole' },
      { kind: 'orbit', count: 1, label: 'Orbit' },
      { kind: 'dropBank', count: 1, label: 'Asteroid Field' },
      { kind: 'blackHole', count: 1, label: 'Black Hole' },
    ],
    time: 150, reward: 5_000_000, multiball: 3,
  },
];

export const RANKS = [
  'Cadet', 'Ensign', 'Lieutenant', 'Captain', 'Lieutenant Commander',
  'Commander', 'Commodore', 'Admiral', 'Fleet Admiral',
];

export interface MissionProgress {
  def: MissionDef;
  counts: number[];
  timeLeft: number;
  /** 1.0 on the first loop; harder afterwards */
  difficulty: number;
}

export function goalTarget(p: MissionProgress, i: number) {
  return Math.ceil(p.def.goals[i].count * p.difficulty);
}

export function goalDone(p: MissionProgress, i: number) {
  return p.counts[i] >= goalTarget(p, i);
}

export function missionDone(p: MissionProgress) {
  return p.def.goals.every((_, i) => goalDone(p, i));
}

/** apply an event to a mission; returns true if any goal advanced */
export function applyGoal(p: MissionProgress, kind: GoalKind, n = 1): boolean {
  let advanced = false;
  for (let i = 0; i < p.def.goals.length; i++) {
    if (goalDone(p, i)) continue;
    const g = p.def.goals[i];
    const match = g.kind === kind || (g.kind === 'ramp' && (kind === 'rampL' || kind === 'rampR'));
    if (match) {
      p.counts[i] = Math.min(goalTarget(p, i), p.counts[i] + n);
      advanced = true;
    }
    if (p.def.sequential) break; // only the first unfinished goal counts
  }
  return advanced;
}
