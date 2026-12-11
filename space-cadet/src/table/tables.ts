/**
 * The tables you can play. Every table shares the same cabinet (outer walls,
 * flippers, slingshots, plunger, orbits, ramps' entries and exits, top lanes),
 * so the rules engine and its tests work on all of them. Each table brings its
 * own layout for the middle of the playfield, its own names, colours, ranks,
 * mission wording and artwork.
 */

export type TableId = 'galactic' | 'abyss';

export interface TableText {
  /** big title on the menus and HUD */
  title: string;
  subtitle: string;
  /** one line for the table picker */
  blurb: string;
  hole: string;
  rampL: string;
  rampR: string;
  dropBank: string;
  standupBank: string;
  satellite: string;
  orbit: string;
  orbitSub: string;
  lanes: string;
  /** what the bumpers are called in bonus counts and mission labels */
  bumpers: string;
  endless: string;
  allDone: string;
  gravity: string;
  voiceWelcome: string;
  voiceEndless: string;
  voiceGravity: string;
  voiceMissionDone: string;
  voiceGameOverTop: string;
  /** the 2-ball multiball started by clearing the drop-target bank twice */
  frenzy: string;
  frenzySub: string;
  voiceFrenzy: string;
}

export interface MissionText {
  name: string;
  brief: string;
  voice: string;
  /** one label per goal, in order */
  labels: string[];
}

export interface TablePalette {
  primary: string;
  secondary: string;
  accent: string;
  ambient: string;
}

export interface TableSpec {
  id: TableId;
  text: TableText;
  /** default lighting palette; replaces the standard theme on this table */
  palette: TablePalette;
  ramps: { rampL: { name: string; color: string }; rampR: { name: string; color: string; tube: [number, number] } };
  bumpers: { id: string; x: number; y: number; r: number }[];
  hole: { x: number; y: number; r: number; ringR: number; ejectDeg: number };
  /** the two mission-select targets sit at hole.x ± dx, hole.y - dy */
  missionTarget: { dx: number; dy: number };
  standupYs: number[];
  satelliteY: number;
  dropA: [number, number];
  dropB: [number, number];
  /** a short row of lights beside the right-hand bumper pair, and its arrow */
  belt: { from: [number, number]; to: [number, number]; arrow: [number, number, number] };
  colors: {
    ranks: [string, string, string];
    mission: string;
    orbit: string;
    lock: string;
    gold: string;
    jackpot: string;
    belt: string;
    lane: string;
    danger: string;
    drop: string;
    standup: string;
    satellite: string;
    ringA: string;
    ringB: string;
    holeGlow: string;
  };
  /** rank names, title case */
  ranks: string[];
  /** mission wording by mission id; goals and timing stay the same on every table */
  missions: Record<string, MissionText>;
}

const GALACTIC: TableSpec = {
  id: 'galactic',
  text: {
    title: 'SPACE CADET',
    subtitle: 'GALACTIC REMASTER',
    blurb: 'Ranks, missions and a black hole in deep space.',
    hole: 'BLACK HOLE',
    rampL: 'HYPERSPACE',
    rampR: 'WORMHOLE',
    dropBank: 'ASTEROID FIELD',
    standupBank: 'TARGET BANK',
    satellite: 'SATELLITE',
    orbit: 'ORBIT',
    orbitSub: 'SATELLITE SWEEP',
    lanes: 'NAV LANES',
    bumpers: 'FIGHTERS',
    endless: 'ENDLESS PATROL',
    allDone: 'THE GALAXY IS SAFE · ELITE MISSIONS UNLOCKED',
    gravity: 'GRAVITY WELL INTENSIFIES',
    voiceWelcome: 'Welcome aboard, cadet.',
    voiceEndless: 'Endless patrol. Survive as long as you can.',
    voiceGravity: 'Warning. Gravity increasing.',
    voiceMissionDone: 'Mission complete. Outstanding work, admiral.',
    voiceGameOverTop: 'Game over, Fleet Admiral. The galaxy salutes you.',
    frenzy: 'METEOR STORM',
    frenzySub: 'BUMPERS 5X · SHOOT THE BLACK HOLE FOR THE POT',
    voiceFrenzy: 'Meteor storm! Light up those bumpers.',
  },
  palette: { primary: '#29e3ff', secondary: '#7a5cff', accent: '#ff3df2', ambient: '#0b1638' },
  ramps: {
    rampL: { name: 'HYPERSPACE', color: '#29e3ff' },
    rampR: { name: 'WORMHOLE', color: '#ff3df2', tube: [4, 8] },
  },
  bumpers: [
    { id: 'bumper0', x: 20, y: 82, r: 2.6 },
    { id: 'bumper1', x: 30, y: 83, r: 2.6 },
    { id: 'bumper2', x: 25, y: 75, r: 2.6 },
    // the asteroid belt: a second bumper pair on the right, under the ramps
    { id: 'bumper3', x: 42.0, y: 61, r: 2.2 },
    { id: 'bumper4', x: 43.4, y: 71.5, r: 2.2 },
  ],
  hole: { x: 25, y: 64, r: 1.75, ringR: 6, ejectDeg: -118 },
  missionTarget: { dx: 7.6, dy: 5.6 },
  standupYs: [57, 62, 67],
  satelliteY: 66,
  dropA: [47.4, 37.5],
  dropB: [45.6, 49.5],
  belt: { from: [38.6, 56.5], to: [41.0, 75.0], arrow: [39.7, 52.6, -0.3] },
  colors: {
    ranks: ['#4cc9ff', '#b06bff', '#ffcf3a'],
    mission: '#ff7a2f',
    orbit: '#8cff5a',
    lock: '#5affc8',
    gold: '#ffcf3a',
    jackpot: '#ff3df2',
    belt: '#ff9a2e',
    lane: '#4cc9ff',
    danger: '#ff3b5c',
    drop: '#ff7a2f',
    standup: '#5affc8',
    satellite: '#8cff5a',
    ringA: '#4cc9ff',
    ringB: '#ff3df2',
    holeGlow: '#7a3aff',
  },
  ranks: [
    'Cadet', 'Ensign', 'Lieutenant', 'Captain', 'Lieutenant Commander',
    'Commander', 'Commodore', 'Admiral', 'Fleet Admiral',
  ],
  missions: {},
};

/**
 * MIDNIGHT TRENCH: an original deep-sea table. The jellyfish bumpers sit in the
 * upper left, the Trench (the saucer) is off-centre to the right, the Sonar
 * targets are lower on the left wall and the Pearl is higher on the right.
 */
const ABYSS: TableSpec = {
  id: 'abyss',
  text: {
    title: 'MIDNIGHT TRENCH',
    subtitle: 'DEEP SEA EXPEDITION',
    blurb: 'Dive past jellyfish and reefs into the deepest trench.',
    hole: 'TRENCH',
    rampL: 'RIPTIDE',
    rampR: 'CORAL TUNNEL',
    dropBank: 'REEF WALL',
    standupBank: 'SONAR BANK',
    satellite: 'PEARL',
    orbit: 'CURRENT',
    orbitSub: 'RIDING THE CURRENT',
    lanes: 'SEA LANES',
    bumpers: 'JELLYFISH',
    endless: 'ENDLESS DIVE',
    allDone: 'THE OCEAN IS SAFE · ELITE DIVES UNLOCKED',
    gravity: 'PRESSURE RISING',
    voiceWelcome: 'Welcome aboard, deckhand. Prepare to dive.',
    voiceEndless: 'Endless dive. Stay down as long as you can.',
    voiceGravity: 'Warning. Pressure increasing.',
    voiceMissionDone: 'Dive complete. Outstanding work, captain.',
    voiceGameOverTop: 'Game over, Trench Master. The ocean salutes you.',
    frenzy: 'FEEDING FRENZY',
    frenzySub: 'JELLYFISH 5X · SHOOT THE TRENCH FOR THE POT',
    voiceFrenzy: 'Feeding frenzy! Stir up the jellyfish.',
  },
  palette: { primary: '#2ef2d0', secondary: '#2b7bff', accent: '#ff6f91', ambient: '#03182a' },
  ramps: {
    rampL: { name: 'RIPTIDE', color: '#35e8ff' },
    rampR: { name: 'CORAL TUNNEL', color: '#ff7a59', tube: [3, 9] },
  },
  bumpers: [
    // jellyfish in the upper left
    { id: 'bumper0', x: 11.5, y: 78, r: 2.6 },
    { id: 'bumper1', x: 18, y: 84.5, r: 2.6 },
    { id: 'bumper2', x: 19, y: 74, r: 2.6 },
    // a pair of sea urchins on the right
    { id: 'bumper3', x: 42.5, y: 57, r: 2.2 },
    { id: 'bumper4', x: 43.5, y: 66, r: 2.2 },
  ],
  hole: { x: 30, y: 73, r: 1.75, ringR: 6, ejectDeg: -118 },
  missionTarget: { dx: 7.6, dy: 5.6 },
  standupYs: [52, 57, 62],
  satelliteY: 76,
  dropA: [47.4, 37.5],
  dropB: [45.6, 49.5],
  belt: { from: [39.3, 53.0], to: [40.3, 69.0], arrow: [39.9, 49.4, -0.25] },
  colors: {
    ranks: ['#35e8ff', '#2ef2d0', '#ffd66b'],
    mission: '#ff9b54',
    orbit: '#7dffb2',
    lock: '#9dfcff',
    gold: '#ffd66b',
    jackpot: '#ff6f91',
    belt: '#ff9b54',
    lane: '#35e8ff',
    danger: '#ff4d6d',
    drop: '#ff7a59',
    standup: '#7dffb2',
    satellite: '#f4e8ff',
    ringA: '#2ef2d0',
    ringB: '#7a8cff',
    holeGlow: '#1fb8ff',
  },
  ranks: [
    'Deckhand', 'Diver', 'Rescue Diver', 'Divemaster', 'Navigator',
    'Sub Pilot', 'Captain', 'Commodore', 'Trench Master',
  ],
  missions: {
    launch: {
      name: 'Dive Check', brief: 'Bounce off the jellyfish 6 times.',
      voice: 'Dive check. Wake up the jellyfish.', labels: ['Jellyfish'],
    },
    targets: {
      name: 'Sonar Ping', brief: 'Hit any 3 targets.',
      voice: 'Sonar ping. Hit three targets.', labels: ['Targets'],
    },
    asteroids: {
      name: 'Reef Breaker', brief: 'Knock down all three reef blocks.',
      voice: 'Reef breaker. Clear the reef wall.', labels: ['Reef blocks'],
    },
    satellite: {
      name: 'Current Patrol', brief: 'Ride the current or spin the propeller 12 times, then hit the pearl.',
      voice: 'Current patrol. Ride the current, then find the pearl.', labels: ['Spins', 'Pearl'],
    },
    aliens: {
      name: 'Jellyfish Bloom', brief: 'Pop 15 jellyfish in the bumpers.',
      voice: 'Jellyfish bloom detected. Clear them out.', labels: ['Jellyfish'],
    },
    hyperspace: {
      name: 'Riptide Run', brief: 'Make 2 ramp shots.',
      voice: 'Riptide run. Make two ramp shots.', labels: ['Ramp shots'],
    },
    blackhole: {
      name: 'Trench Dive', brief: 'Dive into the trench twice.',
      voice: 'Trench dive. Go down into the trench twice.', labels: ['Dives'],
    },
    warfare: {
      name: 'Leviathan Hunt', brief: 'Two-ball hunt: 3 ramps and 15 jellyfish.',
      voice: 'Leviathan hunt. All divers, go.', labels: ['Ramp strikes', 'Jellyfish'],
    },
    final: {
      name: 'The Midnight Zone', brief: 'Three-ball finale: both ramps, the reef and the trench.',
      voice: 'This is the deepest dive. Good luck.', labels: ['Riptide', 'Coral tunnel', 'Reef wall', 'Trench'],
    },
  },
};

export const TABLES: Record<TableId, TableSpec> = { galactic: GALACTIC, abyss: ABYSS };
export const TABLE_IDS: TableId[] = ['galactic', 'abyss'];

export function isTableId(v: unknown): v is TableId {
  return v === 'galactic' || v === 'abyss';
}
