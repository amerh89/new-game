/**
 * The tables you can play. Every table shares the same cabinet (outer walls,
 * flippers, slingshots, plunger, orbits, ramps' entries and exits, top lanes),
 * so the rules engine and its tests work on all of them. Each table brings its
 * own layout for the middle of the playfield, its own names, colours, ranks,
 * mission wording and artwork.
 */

export type TableId = 'galactic' | 'abyss' | 'neon' | 'clockwork' | 'ember';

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
  /** the top rollover lanes: their centres across the table (3 if not given) and a letter on each light */
  lanes?: { x: number[]; letters?: string };
  /** how far up the left orbit the spinner sits (60 if not given) */
  spinnerY?: number;
  /** a small upper flipper, worked by the left flipper button */
  miniFlipper?: { px: number; py: number; rest: number; up: number; len: number };
  /** this table's own ramp routes (h = height above the playfield); the shared routes otherwise */
  rampRoutes?: { rampL: { x: number; y: number; h: number }[]; rampR: { x: number; y: number; h: number }[] };
  /** a ramp that drops its ball straight into the portal or the scoop at its end, instead of onto an inlane */
  rampFeeds?: { rampL?: 'portal' | 'scoop'; rampR?: 'portal' | 'scoop' };
  /** draw the ramps as open wire rails instead of solid ramps (true = both, or name the ones that are) */
  wireRamps?: boolean | ('rampL' | 'rampR')[];
  /** draw these ramps as solid stone (floor, walls and pillars) instead of clear plastic */
  stoneRamps?: ('rampL' | 'rampR')[];
  /**
   * A second hole that locks balls for multiball and gives the super jackpot.
   * The main hole then starts missions and gives its awards, but no longer locks.
   */
  portal?: { x: number; y: number; r: number; ejectDeg: number; name: string };
  /** centre and radius of the ring of mission lights, if not around the hole */
  ringAt?: { x: number; y: number; r: number };
  /** place each standup by hand: centre and the direction its face points (radians) */
  standupsAt?: { x: number; y: number; face: number }[];
  /** place the two mission-select targets by hand, like standupsAt */
  missionTargetsAt?: { x: number; y: number; face: number }[];
  /** the drop-target bank faces right, toward the middle (it faces left otherwise) */
  dropsFaceRight?: boolean;
  /** a big round toy in the middle that counts as the satellite target on every hit */
  bashToy?: { x: number; y: number; r: number };
  /** a captive ball at the bottom of a short lane: hitting it scores and builds toward lighting the lock */
  captive?: { x: number; y: number; name: string };
  /** how far a ramp entrance's mouth flares out on each side (1.3 if not given) */
  pocketFlare?: number;
  /** give the ramp entrances a peaked back so a ball cannot rest on top of them */
  pocketRoof?: boolean;
  /** extra short rails (polylines) that stop balls coming to rest between parts */
  caps?: [number, number][][];
  /** move some playfield lights: light id -> [x, y, rotation] */
  insertAt?: Record<string, [number, number, number?]>;
  /** lights this table leaves out, by id; an id ending in * leaves out every light that starts with it */
  hideInserts?: string[];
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
 * CLOCKWORK CHRONICLES: THE CHRONO ENGINE. A steampunk table drawn from Amer's
 * own layout: brass, copper and gears on a deep blue blueprint. H-O-U-R lanes
 * at the top, the Time Portal lock top right, the Steam Valve scoop top left
 * with the upper mini-flipper under it, two crossing wire ramps, three gear
 * pop bumpers, T-I-M-E drop targets, the Alchemist scoop that starts modes,
 * the Chrono Engine bash toy in the middle with four GEAR CHARGE targets
 * around it, and the Time Crystal captive ball on the right.
 */
const CLOCKWORK: TableSpec = {
  id: 'clockwork',
  text: {
    title: 'CLOCKWORK',
    subtitle: 'CHRONICLES · THE CHRONO ENGINE',
    blurb: 'Wind the gears, lock the Time Portal, start the Chrono Engine.',
    hole: 'ALCHEMIST',
    rampL: 'CROSSOVER',
    rampR: 'FLYOVER',
    dropBank: 'T-I-M-E',
    standupBank: 'GEAR CHARGE',
    satellite: 'CHRONO ENGINE',
    orbit: 'CHRONO ORBIT',
    orbitSub: 'OUTER LOOP',
    lanes: 'H-O-U-R LANES',
    bumpers: 'GEAR BUMPERS',
    endless: 'ENDLESS HOUR',
    allDone: 'TIME IS YOURS · MASTER MODES UNLOCKED',
    gravity: 'THE CLOCK SPEEDS UP',
    voiceWelcome: 'Welcome, apprentice. Wind up the Chrono Engine.',
    voiceEndless: 'Endless hour. Keep the clock running as long as you can.',
    voiceGravity: 'Warning. The clock speeds up.',
    voiceMissionDone: 'Mode complete. Fine work, clockmaker.',
    voiceGameOverTop: 'Game over, Master of Time. The clock tower salutes you.',
    frenzy: 'STEAM OVERDRIVE',
    frenzySub: 'BUMPERS 5X · SHOOT THE ALCHEMIST FOR THE POT',
    voiceFrenzy: 'Steam overdrive! Light up the gears.',
  },
  palette: { primary: '#ffb347', secondary: '#e8743b', accent: '#ffcf6b', ambient: '#0b1a2c' },
  ramps: {
    rampL: { name: 'CROSSOVER', color: '#e8743b' },
    rampR: { name: 'FLYOVER', color: '#ffcf6b', tube: [0, 0] },
  },
  bumpers: [
    // spaced so a ball can always roll out from between them
    { id: 'bumper0', x: 34, y: 78, r: 2.2 },
    { id: 'bumper1', x: 42.6, y: 78.4, r: 2.2 },
    { id: 'bumper2', x: 38, y: 84.8, r: 2.2 },
  ],
  // the Alchemist scoop, low on the left: starts modes (missions)
  hole: { x: 8.4, y: 46.4, r: 1.75, ringR: 6, ejectDeg: -108 },
  missionTarget: { dx: 6.2, dy: 0 },
  standupYs: [54, 54, 63, 63],
  satelliteY: 58.5,
  bashToy: { x: 26.5, y: 58.5, r: 3.8 },
  // four GEAR CHARGE targets on the engine's corners, read G-E (top) and A-R (bottom)
  standupsAt: [
    { x: 23.18, y: 61.82, face: (3 * Math.PI) / 4 },
    { x: 29.82, y: 61.82, face: Math.PI / 4 },
    { x: 23.18, y: 55.18, face: (5 * Math.PI) / 4 },
    { x: 29.82, y: 55.18, face: (7 * Math.PI) / 4 },
  ],
  missionTargetsAt: [
    { x: 21.80, y: 58.5, face: Math.PI },
    { x: 31.20, y: 58.5, face: 0 },
  ],
  ringAt: { x: 26.5, y: 58.5, r: 7.3 },
  scoop: { x: 8.6, y: 88.6, r: 1.6, ejectDeg: -28, name: 'STEAM VALVE' },
  portal: { x: 40, y: 92, r: 1.75, ejectDeg: -120, name: 'TIME PORTAL' },
  miniFlipper: { px: 12.6, py: 86, rest: -0.5, up: 0.45, len: 5.6 },
  lanes: { x: [17.4, 21.8, 26.2, 30.6], letters: 'HOUR' },
  spinnerY: 68,
  captive: { x: 44.6, y: 61, name: 'TIME CRYSTAL' },
  dropA: [6.9, 50],
  dropB: [8.4, 59.2],
  dropCount: 4,
  dropsFaceRight: true,
  // T-I-M-E reads down the bank, so the lowest target carries the E
  bankLetters: { standups: 'GEAR', drops: 'EMIT' },
  wireRamps: true,
  pocketFlare: 0.4,
  pocketRoof: true,
  caps: [
    // over the top of the T-I-M-E bank, so a ball rolls off it instead of resting against the orbit wall
    [[5.35, 62.4], [8.95, 59.55]],
    // a peaked crown on top of the Chrono Engine
    [[24.0, 62.8], [26.5, 64.9], [29.0, 62.8]],
    // a roof on the captive ball's lane, sloping away from the right wall
    [[49.2, 68.4], [42.2, 66.9]],
  ],
  rampFeeds: { rampL: 'portal', rampR: 'scoop' },
  rampRoutes: {
    // Chrono Crossover: from the left of the engine, up across the middle to the Time Portal
    rampL: [
      { x: 15.15, y: 60.5, h: 0 },
      { x: 15.8, y: 65.5, h: 1.6 },
      { x: 17.9, y: 70.2, h: 3.0 },
      { x: 21.4, y: 74.6, h: 4.3 },
      { x: 25.6, y: 78.6, h: 5.3 },
      { x: 29.9, y: 82.4, h: 6.0 },
      { x: 34, y: 86, h: 6.2 },
      { x: 37.4, y: 89.2, h: 5.4 },
      { x: 39.6, y: 91.6, h: 4.2 },
    ],
    // Gear-Train Flyover: from the right of the engine, up over the crossover to the Steam Valve
    rampR: [
      { x: 38.4, y: 50, h: 0 },
      { x: 38.6, y: 55.5, h: 1.8 },
      { x: 37.6, y: 61, h: 3.6 },
      { x: 34.9, y: 65.6, h: 5.4 },
      { x: 30.4, y: 69.6, h: 7.2 },
      { x: 25.2, y: 73.6, h: 8.6 },
      { x: 20, y: 77.2, h: 9.2 },
      { x: 15.2, y: 79.8, h: 8.8 },
      { x: 11.2, y: 82.2, h: 7.8 },
      { x: 8.6, y: 85.4, h: 6.4 },
    ],
  },
  // the dragon painting fills the middle, so the rings of small lights around it stay off
  hideInserts: ['ring*', 'mission0', 'mission1', 'mission2', 'mission3', 'mission4', 'mission5', 'mission6', 'mission7', 'mission8', 'missionTL*', 'portalRing*', 'belt*', 'arrowBelt*', 'bonusX*', 'dropL*', 'satelliteL', 'arrowHole*', 'standupL*', 'extraBall', 'jackpot'],
  insertAt: {
    // the rank ladder sits a little lower so its top light stays clear of the dragon's chin
    rank0: [25, 22.6], rank1: [25, 25.35], rank2: [25, 28.1], rank3: [25, 30.85], rank4: [25, 33.6],
    rank5: [25, 36.35], rank6: [25, 39.1], rank7: [25, 41.85], rank8: [25, 44.6],
    arrowRampL: [15.2, 53.4, -0.02],
    arrowRampR: [38.3, 43.4, 0],
    arrowHole: [13.2, 41.6, 0.6],
    extraBall: [18.9, 51.0],
    jackpot: [33.2, 50.2],
    lock0: [43.4, 92.6],
    lock1: [42.8, 89.6],
  },
  belt: { from: [45.4, 58.5], to: [45.9, 76], arrow: [44.2, 56.2, -0.1] },
  colors: {
    ranks: ['#ffcf6b', '#e8743b', '#7fd8ff'],
    mission: '#ffb347',
    orbit: '#7fd8ff',
    lock: '#ffd27a',
    gold: '#ffcf3a',
    jackpot: '#ff8a3d',
    belt: '#ffb347',
    lane: '#ffd27a',
    danger: '#ff4b3a',
    drop: '#f3e6c8',
    standup: '#ffb347',
    satellite: '#ffd27a',
    ringA: '#ffb347',
    ringB: '#7fd8ff',
    holeGlow: '#ff9a3d',
  },
  ranks: [
    'Apprentice', 'Tinker', 'Cogwright', 'Machinist', 'Engineer',
    'Clockmaker', 'Horologist', 'Chronomancer', 'Master of Time',
  ],
  missions: {
    launch: {
      name: 'Wind Up', brief: 'Hit the gear bumpers 6 times.',
      voice: 'Wind up. Get those gears turning.', labels: ['Gear hits'],
    },
    targets: {
      name: 'Gear Check', brief: 'Hit any 3 targets.',
      voice: 'Gear check. Hit three targets.', labels: ['Targets'],
    },
    asteroids: {
      name: 'Set the Time', brief: 'Knock down 3 T-I-M-E targets.',
      voice: 'Set the time. Knock down the time targets.', labels: ['T-I-M-E targets'],
    },
    satellite: {
      name: 'Chrono Orbit', brief: 'Make an orbit or 12 spinner spins, then bash the Chrono Engine.',
      voice: 'Chrono orbit. Loop the orbit, then bash the engine.', labels: ['Spins', 'Chrono Engine'],
    },
    aliens: {
      name: 'Overclock', brief: 'Hit the gear bumpers 15 times.',
      voice: 'Overclock. Spin those gears faster.', labels: ['Gear hits'],
    },
    hyperspace: {
      name: 'Rail Run', brief: 'Make 2 ramp shots.',
      voice: 'Rail run. Make two ramp shots.', labels: ['Ramp shots'],
    },
    blackhole: {
      name: 'Alchemy', brief: 'Shoot the Alchemist twice.',
      voice: 'Alchemy. Shoot the alchemist twice.', labels: ['Alchemist shots'],
    },
    warfare: {
      name: 'Clock Tower Clash', brief: 'Two-ball fight: 3 ramps and 15 bumpers.',
      voice: 'Clock tower clash. Two balls, all gears.', labels: ['Ramp shots', 'Gear hits'],
    },
    final: {
      name: 'The Chrono Engine', brief: 'Three-ball finale: both ramps, T-I-M-E and the Alchemist.',
      voice: 'Start the Chrono Engine. This is the big one.', labels: ['Crossover', 'Flyover', 'T-I-M-E', 'Alchemist'],
    },
  },
};

/**
 * EMBER THRONE: THE DRAGON'S HOARD. Drawn from the painted layout Amer picked on
 * Dec 27: a red dragon coiled on a mountain of gold in the middle, its open mouth
 * a scoop; a stone ramp shaped like its tail; a gold wire ramp up to a castle
 * tower that locks balls; dragon-egg bumpers in a nest at the top left; a wall of
 * F-I-R-E shields on the right; three A-S-H lanes across the top.
 */
const EMBER: TableSpec = {
  id: 'ember',
  text: {
    title: 'EMBER THRONE',
    subtitle: "THE DRAGON'S HOARD",
    blurb: 'Feed the dragon, storm the castle tower, claim the gold.',
    hole: "DRAGON'S MOUTH",
    rampL: 'DRAGON TAIL',
    rampR: 'TOWER RAIL',
    dropBank: 'F-I-R-E SHIELDS',
    standupBank: 'G-O-L-D',
    satellite: 'THE DRAGON',
    orbit: 'SKY ORBIT',
    orbitSub: 'OUTER LOOP',
    lanes: 'A-S-H LANES',
    bumpers: 'DRAGON EGGS',
    endless: 'ENDLESS FLAME',
    allDone: 'THE HOARD IS YOURS · LEGEND QUESTS UNLOCKED',
    gravity: 'THE DRAGON STIRS',
    voiceWelcome: 'Welcome, squire. The dragon is waiting.',
    voiceEndless: 'Endless flame. Hold the throne as long as you can.',
    voiceGravity: 'Warning. The dragon stirs.',
    voiceMissionDone: 'Quest complete. Well fought, knight.',
    voiceGameOverTop: 'Game over, Dragon Lord. The throne is yours.',
    frenzy: 'DRAGONFIRE',
    frenzySub: 'EGGS 5X · FEED THE DRAGON FOR THE POT',
    voiceFrenzy: 'Dragonfire! Smash those eggs.',
  },
  palette: { primary: '#ff7a2e', secondary: '#ff3b1f', accent: '#ffcf5a', ambient: '#1c0905' },
  ramps: {
    rampL: { name: 'DRAGON TAIL', color: '#ff8a3a' },
    rampR: { name: 'TOWER RAIL', color: '#ffd35a', tube: [0, 0] },
  },
  bumpers: [
    // three dragon eggs in a nest at the top left, spaced so a ball always rolls out
    { id: 'bumper0', x: 11.4, y: 87.2, r: 2.2 },
    { id: 'bumper1', x: 19.2, y: 87.6, r: 2.2 },
    { id: 'bumper2', x: 15.9, y: 81.0, r: 2.2 },
  ],
  // the dragon's open mouth, right under its head: starts quests (missions)
  hole: { x: 26.5, y: 52.6, r: 1.75, ringR: 6, ejectDeg: -100 },
  missionTarget: { dx: 6.2, dy: 0 },
  standupYs: [57.7, 57.7, 64.3, 64.3],
  satelliteY: 61,
  // the dragon coiled on its gold: every hit counts
  bashToy: { x: 26.5, y: 61, r: 3.8 },
  // four G-O-L-D targets on the hoard's corners, read G-O (top) and L-D (bottom)
  standupsAt: [
    { x: 23.18, y: 64.32, face: (3 * Math.PI) / 4 },
    { x: 29.82, y: 64.32, face: Math.PI / 4 },
    { x: 23.18, y: 57.68, face: (5 * Math.PI) / 4 },
    { x: 29.82, y: 57.68, face: (7 * Math.PI) / 4 },
  ],
  missionTargetsAt: [
    { x: 21.80, y: 61, face: Math.PI },
    { x: 31.20, y: 61, face: 0 },
  ],
  ringAt: { x: 26.5, y: 61, r: 7.3 },
  portal: { x: 40.8, y: 92.0, r: 1.75, ejectDeg: -115, name: 'CASTLE TOWER' },
  lanes: { x: [23.4, 28.4, 33.4], letters: 'ASH' },
  spinnerY: 66,
  dropA: [47.25, 46.8],
  dropB: [46.65, 56.6],
  dropCount: 4,
  // F-I-R-E reads down the bank, so the lowest shield carries the E
  bankLetters: { standups: 'GOLD', drops: 'ERIF' },
  wireRamps: ['rampR'],
  stoneRamps: ['rampL'],
  pocketFlare: 0.4,
  pocketRoof: true,
  caps: [
    // a peaked crown on top of the dragon
    [[24.0, 65.3], [26.5, 67.4], [29.0, 65.3]],
    // a roof over the shield wall, so a ball coming down the right side rolls off it
    [[49.2, 60.6], [44.4, 58.6]],
  ],
  rampFeeds: { rampR: 'portal' },
  rampRoutes: {
    // Dragon Tail: up from the left of the dragon, a curl at the top, then down the left side to the left inlane
    rampL: [
      { x: 15.15, y: 60.5, h: 0 },
      { x: 15.4, y: 65.2, h: 1.6 },
      { x: 16.6, y: 69.4, h: 3.0 },
      { x: 16.8, y: 73.4, h: 4.2 },
      { x: 14.8, y: 76.0, h: 5.0 },
      { x: 11.2, y: 76.6, h: 5.5 },
      { x: 8.3, y: 74.0, h: 5.6 },
      { x: 6.9, y: 69.0, h: 5.4 },
      { x: 6.5, y: 62, h: 4.9 },
      { x: 6.5, y: 54, h: 4.1 },
      { x: 6.6, y: 46, h: 3.2 },
      { x: 6.7, y: 40, h: 2.6 },
      { x: 6.55, y: 34.5, h: 2.0 },
    ],
    // Tower Rail: from the right of the dragon, straight up the right side to the castle tower
    rampR: [
      { x: 38.4, y: 50, h: 0 },
      { x: 38.9, y: 55.5, h: 1.8 },
      { x: 39.7, y: 61.5, h: 3.4 },
      { x: 40.6, y: 67.5, h: 4.8 },
      { x: 41.3, y: 73.5, h: 5.8 },
      { x: 41.7, y: 79.5, h: 6.4 },
      { x: 41.7, y: 84.5, h: 6.2 },
      { x: 41.3, y: 88.4, h: 5.4 },
      { x: 41.0, y: 90.6, h: 4.6 },
    ],
  },
  insertAt: {
    // the rank ladder sits a little lower so its top light stays clear of the dragon's chin
    rank0: [25, 22.6], rank1: [25, 25.35], rank2: [25, 28.1], rank3: [25, 30.85], rank4: [25, 33.6],
    rank5: [25, 36.35], rank6: [25, 39.1], rank7: [25, 41.85], rank8: [25, 44.6],
    arrowRampL: [15.2, 53.4, -0.02],
    arrowRampR: [38.3, 43.4, 0],
    extraBall: [19.4, 51.2],
    jackpot: [33.6, 51.2],
    lock0: [44.4, 90.2],
    lock1: [44.2, 87.0],
    mult0: [22.2, 89.6],
    mult1: [25.6, 89.6],
    mult2: [29.0, 89.6],
    mult3: [32.4, 89.6],
  },
  belt: { from: [45.0, 63.0], to: [45.6, 77.0], arrow: [44.8, 61.0, -0.05] },
  colors: {
    ranks: ['#ffcf5a', '#ff8a2e', '#ff3b2f'],
    mission: '#ff8a2e',
    orbit: '#ffd27a',
    lock: '#ffd27a',
    gold: '#ffcf3a',
    jackpot: '#ff5a2e',
    belt: '#ff9a3d',
    lane: '#ffd27a',
    danger: '#ff3b2f',
    drop: '#ffe2a8',
    standup: '#ffcf3a',
    satellite: '#ff7a2e',
    ringA: '#ff8a2e',
    ringB: '#ffcf5a',
    holeGlow: '#ff6a1a',
  },
  ranks: [
    'Squire', 'Page', 'Footman', 'Archer', 'Knight',
    'Captain', 'Champion', 'Dragon Rider', 'Dragon Lord',
  ],
  missions: {
    launch: {
      name: 'Hatchling', brief: 'Hit the dragon eggs 6 times.',
      voice: 'Hatchling. Wake those eggs.', labels: ['Egg hits'],
    },
    targets: {
      name: 'Gold Rush', brief: 'Hit any 3 targets.',
      voice: 'Gold rush. Hit three targets.', labels: ['Targets'],
    },
    asteroids: {
      name: 'Raise Shields', brief: 'Knock down 3 F-I-R-E shields.',
      voice: 'Raise shields. Knock down the fire shields.', labels: ['F-I-R-E shields'],
    },
    satellite: {
      name: 'Sky Orbit', brief: 'Make an orbit or 12 spinner spins, then strike the dragon.',
      voice: 'Sky orbit. Loop the orbit, then strike the dragon.', labels: ['Spins', 'The dragon'],
    },
    aliens: {
      name: 'Egg Storm', brief: 'Hit the dragon eggs 15 times.',
      voice: 'Egg storm. Smash those eggs.', labels: ['Egg hits'],
    },
    hyperspace: {
      name: 'Ramp Charge', brief: 'Make 2 ramp shots.',
      voice: 'Ramp charge. Make two ramp shots.', labels: ['Ramp shots'],
    },
    blackhole: {
      name: 'Feed the Dragon', brief: "Shoot the dragon's mouth twice.",
      voice: "Feed the dragon. Shoot its mouth twice.", labels: ["Dragon's mouth"],
    },
    warfare: {
      name: 'Siege of the Tower', brief: 'Two-ball fight: 3 ramps and 15 egg hits.',
      voice: 'Siege of the tower. Two balls, full attack.', labels: ['Ramp shots', 'Egg hits'],
    },
    final: {
      name: 'The Ember Throne', brief: "Three-ball finale: both ramps, F-I-R-E and the dragon's mouth.",
      voice: 'Claim the ember throne. This is the big one.', labels: ['Dragon Tail', 'Tower Rail', 'F-I-R-E', "Dragon's Mouth"],
    },
  },
};

export const TABLES: Record<TableId, TableSpec> = { galactic: GALACTIC, abyss: ABYSS, neon: NEON, clockwork: CLOCKWORK, ember: EMBER };
/** the tables in the picker; Clockwork stays in the code but is not offered */
export const TABLE_IDS: TableId[] = ['galactic', 'abyss', 'neon', 'ember'];

export function isTableId(v: unknown): v is TableId {
  return v === 'galactic' || v === 'abyss' || v === 'neon' || v === 'clockwork' || v === 'ember';
}
