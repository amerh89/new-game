import type { TableSpec } from '../table/tables';

export type GoalKind =
  | 'ramp' | 'rampL' | 'rampR' | 'bumper' | 'drop' | 'dropBank' | 'standup' | 'standupBank'
  | 'spinner' | 'orbit' | 'blackHole' | 'satellite' | 'lane' | 'sling' | 'jackpot' | 'target';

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

/**
 * Missions are offered three at a time. The mission targets beside the black hole
 * choose between them; hitting a lit mission target twice (or shooting the black
 * hole) starts the chosen one. Early missions are quick so the first minute pays off.
 */
const BASE_MISSIONS: MissionDef[] = [
  {
    id: 'launch', name: 'Flight Check', rank: 0, color: '#4cc9ff',
    brief: 'Hit the bumpers 6 times.',
    voice: 'Flight check. Warm up the bumpers, cadet.',
    goals: [{ kind: 'bumper', count: 6, label: 'Bumper hits' }],
    time: 90, reward: 150_000,
  },
  {
    id: 'targets', name: 'Sharpshooter', rank: 0, color: '#5affc8',
    brief: 'Hit any 3 targets.',
    voice: 'Sharpshooter. Hit four targets.',
    goals: [{ kind: 'target', count: 3, label: 'Targets' }],
    time: 90, reward: 200_000,
  },
  {
    id: 'asteroids', name: 'Asteroid Sweep', rank: 0, color: '#ff7a2f',
    brief: 'Knock down all three asteroids.',
    voice: 'Asteroid sweep. Clear the field.',
    goals: [{ kind: 'drop', count: 3, label: 'Asteroids' }],
    time: 90, reward: 250_000,
  },
  {
    id: 'satellite', name: 'Orbit Patrol', rank: 1, color: '#8cff5a',
    brief: 'Make an orbit or 12 spinner spins, then hit the satellite.',
    voice: 'Orbit patrol. Sweep the orbit, then find the satellite.',
    goals: [
      { kind: 'spinner', count: 12, label: 'Spins' },
      { kind: 'satellite', count: 1, label: 'Satellite' },
    ],
    sequential: true, time: 100, reward: 400_000,
  },
  {
    id: 'aliens', name: 'Alien Swarm', rank: 2, color: '#ff3b5c',
    brief: 'Destroy 15 alien fighters in the bumpers.',
    voice: 'Alien swarm detected. Destroy the fighters.',
    goals: [{ kind: 'bumper', count: 15, label: 'Fighters' }],
    time: 100, reward: 600_000,
  },
  {
    id: 'hyperspace', name: 'Hyperspace Jump', rank: 3, color: '#29e3ff',
    brief: 'Make 2 ramp shots.',
    voice: 'Hyperspace jump. Make two ramp shots.',
    goals: [{ kind: 'ramp', count: 2, label: 'Ramp shots' }],
    time: 100, reward: 900_000,
  },
  {
    id: 'blackhole', name: 'Deep Dive', rank: 4, color: '#b06bff',
    brief: 'Dive into the black hole twice.',
    voice: 'Deep dive. Enter the black hole twice.',
    goals: [{ kind: 'blackHole', count: 2, label: 'Dives' }],
    time: 100, reward: 1_200_000,
  },
  {
    id: 'warfare', name: 'Fleet Battle', rank: 5, color: '#ff3df2',
    brief: 'Two-ball battle: 3 ramps and 15 bumpers.',
    voice: 'Fleet battle. All ships, engage.',
    goals: [
      { kind: 'ramp', count: 3, label: 'Ramp strikes' },
      { kind: 'bumper', count: 15, label: 'Fighters' },
    ],
    time: 100, reward: 2_000_000, multiball: 2,
  },
  {
    id: 'final', name: 'Secret Final Mission', rank: 8, color: '#ffcf3a', secret: true,
    brief: 'Three-ball finale: both ramps, the asteroids and the black hole.',
    voice: 'This is the final mission. Good luck.',
    goals: [
      { kind: 'rampL', count: 1, label: 'Hyperspace' },
      { kind: 'rampR', count: 1, label: 'Wormhole' },
      { kind: 'dropBank', count: 1, label: 'Asteroid field' },
      { kind: 'blackHole', count: 1, label: 'Black hole' },
    ],
    time: 150, reward: 5_000_000, multiball: 3,
  },
];

/** missions with the current table's wording (live binding, set by selectTable) */
export let MISSIONS: MissionDef[] = BASE_MISSIONS;

/** rank names for the current table, title case (live binding) */
export let RANKS: string[] = [
  'Cadet', 'Ensign', 'Lieutenant', 'Captain', 'Lieutenant Commander',
  'Commander', 'Commodore', 'Admiral', 'Fleet Admiral',
];

/** Reword missions and ranks for a table. Goals, timers and rewards never change. */
export function applyTableMissions(spec: TableSpec) {
  RANKS = [...spec.ranks];
  MISSIONS = BASE_MISSIONS.map((m) => {
    const t = spec.missions[m.id];
    if (!t) return m;
    return {
      ...m,
      name: t.name,
      brief: t.brief,
      voice: t.voice,
      goals: m.goals.map((g, i) => ({ ...g, label: t.labels[i] ?? g.label })),
    };
  });
}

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
    const match = g.kind === kind
      || (g.kind === 'ramp' && (kind === 'rampL' || kind === 'rampR'))
      || (g.kind === 'target' && (kind === 'standup' || kind === 'drop' || kind === 'satellite'))
      // an orbit counts as a full set of spins
      || (g.kind === 'spinner' && kind === 'orbit');
    const add = g.kind === 'spinner' && kind === 'orbit' ? g.count : n;
    if (match) {
      p.counts[i] = Math.min(goalTarget(p, i), p.counts[i] + add);
      advanced = true;
    }
    if (p.def.sequential) break; // only the first unfinished goal counts
  }
  return advanced;
}
