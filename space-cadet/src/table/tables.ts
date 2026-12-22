/**
 * The tables you can play. Every table shares the same cabinet (outer walls,
 * flippers, slingshots, plunger, orbits, ramps' entries and exits, top lanes),
 * so the rules engine and its tests work on all of them. Each table brings its
 * own layout for the middle of the playfield, its own names, colours, ranks,
 * mission wording and artwork.
 */

export type TableId = 'galactic' | 'abyss' | 'neon' | 'hyperdrive';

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
  /** how many drop targets stand between dropA and dropB (3 if not given) */
  dropCount?: number;
  /**
   * Put the satellite target in the open playfield instead of on the right
   * wall: a short target lying across the table at (x, y), facing the flippers.
   */
  satelliteAt?: { x: number; y: number };
  /**
   * An extra scoop (saucer) that holds the ball for a moment, gives a random
   * mystery award and kicks the ball back out.
   */
  scoop?: { x: number; y: number; r: number; ejectDeg: number; name: string };
  /**
   * A letter printed on each standup and drop target light, in target order
   * (standup 0 is the lowest; drop 0 is the one nearest dropA). The lights
   * become round lenses big enough to carry a letter.
   */
  bankLetters?: { standups: string; drops: string };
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

const NEON: TableSpec = {
  id: 'neon',
  text: {
    title: 'NEON SKYLINE',
    subtitle: 'AFTER DARK DOWNTOWN',
    blurb: 'Run the glowing streets of a city that never sleeps.',
    hole: 'THE VAULT',
    rampL: 'SKYWAY',
    rampR: 'MAGLEV',
    dropBank: 'BILLBOARDS',
    standupBank: 'SIGNAL BANK',
    satellite: 'ANTENNA',
    orbit: 'RING ROAD',
    orbitSub: 'CRUISING THE RING ROAD',
    lanes: 'CITY LANES',
    bumpers: 'POWER NODES',
    endless: 'ENDLESS NIGHT',
    allDone: 'THE CITY IS YOURS · ELITE RUNS UNLOCKED',
    gravity: 'GRID OVERLOAD',
    voiceWelcome: 'Welcome downtown, rookie. The night is young.',
    voiceEndless: 'Endless night. Keep the lights on as long as you can.',
    voiceGravity: 'Warning. Grid overload.',
    voiceMissionDone: 'Job complete. Clean work, runner.',
    voiceGameOverTop: 'Game over, Neon Legend. The city remembers your name.',
    frenzy: 'POWER SURGE',
    frenzySub: 'NODES 5X · SHOOT THE VAULT FOR THE POT',
    voiceFrenzy: 'Power surge! Light up the nodes.',
  },
  palette: { primary: '#18f0ff', secondary: '#9b4dff', accent: '#ff2bd6', ambient: '#0a0620' },
  ramps: {
    rampL: { name: 'SKYWAY', color: '#18f0ff' },
    rampR: { name: 'MAGLEV', color: '#ff2bd6', tube: [4, 8] },
  },
  bumpers: [
    // three power nodes over the vault
    { id: 'bumper0', x: 18, y: 79, r: 2.6 },
    { id: 'bumper1', x: 25, y: 84.5, r: 2.6 },
    { id: 'bumper2', x: 32, y: 79, r: 2.6 },
    // a pair of transformers on the right
    { id: 'bumper3', x: 43, y: 68, r: 2.2 },
    { id: 'bumper4', x: 42.2, y: 77, r: 2.2 },
  ],
  hole: { x: 25, y: 68, r: 1.75, ringR: 6, ejectDeg: -118 },
  missionTarget: { dx: 7.6, dy: 5.6 },
  standupYs: [60, 65, 70],
  satelliteY: 58,
  dropA: [47.4, 37.5],
  dropB: [45.6, 49.5],
  belt: { from: [38.4, 62.0], to: [39.4, 78.0], arrow: [38.0, 58.4, -0.2] },
  colors: {
    ranks: ['#18f0ff', '#ff2bd6', '#ffe14d'],
    mission: '#ff8a1f',
    orbit: '#39ff88',
    lock: '#7df9ff',
    gold: '#ffe14d',
    jackpot: '#ff2bd6',
    belt: '#ffe14d',
    lane: '#18f0ff',
    danger: '#ff3355',
    drop: '#ff2bd6',
    standup: '#39ff88',
    satellite: '#ffe14d',
    ringA: '#18f0ff',
    ringB: '#ff2bd6',
    holeGlow: '#ff2bd6',
  },
  ranks: [
    'Rookie', 'Runner', 'Courier', 'Tracer', 'Circuit Breaker',
    'Grid Captain', 'Skyline Ace', 'District Boss', 'Neon Legend',
  ],
  missions: {
    launch: {
      name: 'Power Up', brief: 'Hit the power nodes 6 times.',
      voice: 'Power up. Wake the grid.', labels: ['Power nodes'],
    },
    targets: {
      name: 'Signal Check', brief: 'Hit any 3 targets.',
      voice: 'Signal check. Hit three targets.', labels: ['Targets'],
    },
    asteroids: {
      name: 'Billboard Blitz', brief: 'Knock down all three billboards.',
      voice: 'Billboard blitz. Take them all down.', labels: ['Billboards'],
    },
    satellite: {
      name: 'Night Cruise', brief: 'Cruise the ring road or spin the spinner 12 times, then hit the antenna.',
      voice: 'Night cruise. Ride the ring road, then hit the antenna.', labels: ['Spins', 'Antenna'],
    },
    aliens: {
      name: 'Blackout', brief: 'Hit the power nodes 15 times.',
      voice: 'Blackout downtown. Get the power back.', labels: ['Power nodes'],
    },
    hyperspace: {
      name: 'Skyway Sprint', brief: 'Make 2 ramp shots.',
      voice: 'Skyway sprint. Make two ramp shots.', labels: ['Ramp shots'],
    },
    blackhole: {
      name: 'Vault Heist', brief: 'Crack the vault twice.',
      voice: 'Vault heist. Crack the vault twice.', labels: ['Vault hits'],
    },
    warfare: {
      name: 'Street Race', brief: 'Two-ball race: 3 ramps and 15 power nodes.',
      voice: 'Street race. Two balls, full throttle.', labels: ['Ramp shots', 'Power nodes'],
    },
    final: {
      name: 'Midnight Run', brief: 'Three-ball finale: both ramps, the billboards and the vault.',
      voice: 'This is the big one. Own the night.', labels: ['Skyway', 'Maglev', 'Billboards', 'Vault'],
    },
  },
};

/**
 * HYPERDRIVE: a sci-fi space odyssey drawn like a glowing ship blueprint. Built
 * from a Hyperdrive layout drawing: the triple pop bumpers sit at the top, the
 * Core Lock (missions, locks, jackpots) is up the middle on the left, the
 * Hyper-Core Reactor target sits in the centre of the playfield, the Black Hole
 * mystery scoop is left of centre, W-A-R-P targets line the left wall and the
 * F-U-E-L drop targets line the right.
 */
const HYPERDRIVE: TableSpec = {
  id: 'hyperdrive',
  text: {
    title: 'HYPERDRIVE',
    subtitle: 'SCI-FI SPACE ODYSSEY',
    blurb: 'Fuel the warp drive and overload the Hyper-Core.',
    hole: 'CORE LOCK',
    rampL: 'WARP RAMP',
    rampR: 'HYPERLANE',
    dropBank: 'F-U-E-L',
    standupBank: 'W-A-R-P',
    satellite: 'REACTOR',
    orbit: 'ORBIT',
    orbitSub: 'OUTER ORBIT',
    lanes: 'A-B-C LANES',
    bumpers: 'POP BUMPERS',
    endless: 'ENDLESS VOYAGE',
    allDone: 'THE GALAXY IS YOURS · ELITE FLIGHTS UNLOCKED',
    gravity: 'GRAVITY SURGE',
    voiceWelcome: 'Welcome aboard, recruit. Engage the hyperdrive.',
    voiceEndless: 'Endless voyage. Keep flying as long as you can.',
    voiceGravity: 'Warning. Gravity surge.',
    voiceMissionDone: 'Flight complete. Outstanding work, pilot.',
    voiceGameOverTop: 'Game over, Warp Legend. The stars salute you.',
    frenzy: 'OVERDRIVE',
    frenzySub: 'BUMPERS 5X · SHOOT THE CORE LOCK FOR THE POT',
    voiceFrenzy: 'Overdrive! Light up the bumpers.',
  },
  palette: { primary: '#29e3ff', secondary: '#ff4fd8', accent: '#ff9a2e', ambient: '#071a36' },
  ramps: {
    rampL: { name: 'WARP RAMP', color: '#ff4fd8' },
    rampR: { name: 'HYPERLANE', color: '#29e3ff', tube: [4, 8] },
  },
  bumpers: [
    // the triple reactor pop bumpers at the top
    { id: 'bumper0', x: 21.5, y: 80.5, r: 2.6 },
    { id: 'bumper1', x: 27.5, y: 85.2, r: 2.6 },
    { id: 'bumper2', x: 32.3, y: 79.2, r: 2.6 },
    // two small thruster bumpers on the right, where the layout drawing has its
    // wire return rails: they keep the ball busy coming down the right side
    { id: 'bumper3', x: 42.0, y: 61, r: 2.2 },
    { id: 'bumper4', x: 43.4, y: 71.5, r: 2.2 },
  ],
  hole: { x: 20.5, y: 69, r: 1.75, ringR: 6, ejectDeg: -72 },
  missionTarget: { dx: 5.0, dy: 5.6 },
  standupYs: [52.5, 57, 61.5, 66],
  satelliteY: 66,
  satelliteAt: { x: 29.5, y: 55 },
  scoop: { x: 17.8, y: 58.3, r: 1.6, ejectDeg: -60, name: 'BLACK HOLE' },
  dropA: [47.4, 37.5],
  dropB: [45.6, 49.5],
  dropCount: 4,
  // W-A-R-P reads up the left wall; F-U-E-L reads down the right bank
  bankLetters: { standups: 'WARP', drops: 'LEUF' },
  belt: { from: [38.6, 56.5], to: [41.0, 75.0], arrow: [39.7, 52.6, -0.3] },
  colors: {
    ranks: ['#29e3ff', '#ff4fd8', '#ffcf3a'],
    mission: '#ff9a2e',
    orbit: '#29e3ff',
    lock: '#7df9ff',
    gold: '#ffcf3a',
    jackpot: '#ff4fd8',
    belt: '#ff9a2e',
    lane: '#ffb347',
    danger: '#ff3b5c',
    drop: '#ff9a2e',
    standup: '#ffd166',
    satellite: '#5ff4ff',
    ringA: '#29e3ff',
    ringB: '#ff9a2e',
    holeGlow: '#2bd9ff',
  },
  ranks: [
    'Recruit', 'Pilot', 'Navigator', 'Flight Lead', 'Squadron Leader',
    'Wing Commander', 'Star Captain', 'Fleet Captain', 'Warp Legend',
  ],
  missions: {
    launch: {
      name: 'Ignition', brief: 'Hit the pop bumpers 6 times.',
      voice: 'Ignition. Warm up the reactors.', labels: ['Bumper hits'],
    },
    targets: {
      name: 'Target Lock', brief: 'Hit any 3 targets.',
      voice: 'Target lock. Hit three targets.', labels: ['Targets'],
    },
    asteroids: {
      name: 'Refuel', brief: 'Knock down 3 F-U-E-L targets.',
      voice: 'Refuel. Knock down the fuel cells.', labels: ['Fuel cells'],
    },
    satellite: {
      name: 'Orbit Run', brief: 'Make an orbit or 12 spinner spins, then hit the reactor.',
      voice: 'Orbit run. Sweep the orbit, then hit the reactor.', labels: ['Spins', 'Reactor'],
    },
    aliens: {
      name: 'Pirate Raid', brief: 'Hit the pop bumpers 15 times.',
      voice: 'Space pirates incoming. Fight them off.', labels: ['Bumper hits'],
    },
    hyperspace: {
      name: 'Warp Jump', brief: 'Make 2 ramp shots.',
      voice: 'Warp jump. Make two ramp shots.', labels: ['Ramp shots'],
    },
    blackhole: {
      name: 'Core Dive', brief: 'Shoot the core lock twice.',
      voice: 'Core dive. Shoot the core lock twice.', labels: ['Core shots'],
    },
    warfare: {
      name: 'Dogfight', brief: 'Two-ball fight: 3 ramps and 15 bumpers.',
      voice: 'Dogfight. Two ships, all guns.', labels: ['Ramp shots', 'Bumper hits'],
    },
    final: {
      name: 'Hyperdrive', brief: 'Three-ball finale: both ramps, F-U-E-L and the core lock.',
      voice: 'Engage the hyperdrive. This is the big one.', labels: ['Warp ramp', 'Hyperlane', 'F-U-E-L', 'Core lock'],
    },
  },
};

export const TABLES: Record<TableId, TableSpec> = { galactic: GALACTIC, abyss: ABYSS, neon: NEON, hyperdrive: HYPERDRIVE };
export const TABLE_IDS: TableId[] = ['galactic', 'abyss', 'neon', 'hyperdrive'];

export function isTableId(v: unknown): v is TableId {
  return v === 'galactic' || v === 'abyss' || v === 'neon' || v === 'hyperdrive';
}
