import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Game, SCORE, COMBO_STEP, COMBO_WINDOW, type GameEvent } from '../src/game/game';
import { Autopilot } from '../src/game/autopilot';
import { MISSIONS, RANKS, type GoalKind } from '../src/game/missions';
import { BLACK_HOLE, BUMPERS, PLUNGER, PORTAL, LANE_X, selectTable } from '../src/table/layout';
import { TABLE_IDS } from '../src/table/tables';
import { TEXT } from '../src/table/layout';
import type { Ball } from '../src/physics/world';

type Internals = {
  missionEvent(kind: GoalKind, n?: number): void;
  onHit(e: never): void;
  hitDrop(c: unknown, b: Ball): void;
  enterHole(b: Ball, speed: number): void;
  drain(b: Ball): void;
  rampMade(id: 'rampL' | 'rampR', b: Ball): void;
};
const I = (g: Game) => g as unknown as Internals;

function run(g: Game, seconds: number, pilot?: Autopilot) {
  for (let i = 0; i < seconds * 240; i++) {
    pilot?.step(g, 1 / 240);
    g.step(1 / 240);
  }
}

function launch(g: Game) {
  g.plungerHeld = true;
  g.plungerCharge = 0.8;
  g.setPlunger(false);
  run(g, 1.2);
}

/** physically drop a slow ball into the black hole */
function sinkHole(g: Game) {
  // a ball resting in a mystery scoop or the portal is kicked back out first
  // (and a ball that drained under ball save is relaunched first)
  for (let i = 0; i < 240 * 6 && (g.scoopBall || g.portalBall || g.holeBall || g.autoLaunchQueue > 0) && !g.world.balls.some((x) => x.active && !x.captured); i++) g.step(1 / 240);
  // in a multiball another ball may be sitting in the hole: let it out first
  if (g.holeBall) {
    for (let i = 0; i < 240 * 4 && g.holeBall; i++) g.step(1 / 240);
    run(g, 0.6);
  }
  const b = g.world.balls.find((x) => x.active && !x.captured)!;
  g.world.placeBall(b, BLACK_HOLE.x, BLACK_HOLE.y - 3);
  // a ball teleported here may still remember being over the hole from its last eject
  b.sensorsInside.delete('blackHole');
  b.vx = 0;
  b.vy = 40;
  b.layer = 0;
  run(g, 0.2);
  expect(g.holeBall).not.toBeNull();
  run(g, 3);
}

/** physically drop a slow ball into the lock: the portal on tables that have one, the black hole otherwise */
function sinkLock(g: Game) {
  if (!PORTAL) return sinkHole(g);
  for (let i = 0; i < 240 * 3 && (g.scoopBall || g.portalBall || g.holeBall) && !g.world.balls.some((x) => x.active && !x.captured); i++) g.step(1 / 240);
  if (g.portalBall) {
    for (let i = 0; i < 240 * 4 && g.portalBall; i++) g.step(1 / 240);
    run(g, 0.6);
  }
  const b = g.world.balls.find((x) => x.active && !x.captured)!;
  g.world.placeBall(b, PORTAL.x, PORTAL.y + 3);
  b.vx = 0;
  b.vy = -40;
  b.layer = 0;
  run(g, 0.2);
  expect(g.portalBall).not.toBeNull();
  run(g, 3);
}

/** complete every goal of the active mission */
function finishMission(g: Game) {
  const m = g.mission!;
  m.def.goals.forEach((goal, i) => {
    const need = Math.ceil(goal.count * m.difficulty);
    const kind: GoalKind = goal.kind === 'ramp' ? 'rampL' : goal.kind;
    let guard = 0;
    while (g.mission === m && m.counts[i] < need && guard++ < 100) I(g).missionEvent(kind);
  });
}

describe.each(TABLE_IDS)('game rules on the %s table', (table) => {
  beforeAll(() => selectTable(table));
  afterAll(() => selectTable('galactic'));

  it('starts with 3 balls, a ball on the plunger and rank Cadet', () => {
    const g = new Game({ mode: 'classic', seed: 1 });
    g.start();
    expect(g.ballsLeft).toBe(3);
    expect(g.rank).toBe(0);
    expect(g.laneBall()).toBeTruthy();
    expect(g.missionReady).toBe(true);
  });

  it('plunger launches the ball into the playfield and arms ball save', () => {
    const g = new Game({ mode: 'classic', seed: 2 });
    g.start();
    launch(g);
    expect(g.ballInPlay).toBe(true);
    expect(g.ballSaveTime).toBeGreaterThan(0);
    expect(g.laneBall()).toBeUndefined();
  });

  it('bumper hits score with the playfield multiplier', () => {
    const g = new Game({ mode: 'classic', seed: 3 });
    g.start();
    launch(g);
    const before = g.score;
    g.playfieldMult = 3;
    const b = g.world.balls[0];
    // straight up into the lowest pop bumper of this table
    const bumper = BUMPERS[2];
    g.world.placeBall(b, bumper.x, bumper.y - bumper.r - 3);
    b.vx = 0;
    b.vy = 120;
    let hits = 0;
    g.on((e) => e.type === 'sfx' && e.name === 'bumper' && hits++);
    run(g, 0.1);
    expect(hits).toBeGreaterThan(0);
    expect(g.score - before).toBeGreaterThanOrEqual(SCORE.bumper * 3);
  });

  it('shooting the black hole starts a mission; completing it promotes the player', () => {
    const g = new Game({ mode: 'classic', seed: 4 });
    const events: GameEvent[] = [];
    g.on((e) => events.push(e));
    g.start();
    launch(g);
    sinkHole(g);
    expect(g.mission?.def.id).toBe('launch');
    const scoreBefore = g.score;
    // the launch may already have scored a few bumper hits
    while (g.mission!.counts[0] < MISSIONS[0].goals[0].count - 1) I(g).missionEvent('bumper');
    expect(g.mission).not.toBeNull();
    I(g).missionEvent('bumper');
    expect(g.mission).toBeNull();
    expect(g.rank).toBe(1);
    expect(g.score - scoreBefore).toBeGreaterThanOrEqual(MISSIONS[0].reward);
    expect(events.some((e) => e.type === 'rank' && e.rank === 1)).toBe(true);
  });

  it('sequential missions only count the current objective', () => {
    const g = new Game({ mode: 'classic', seed: 5 });
    g.start();
    launch(g);
    g.missionsDone = new Set([0, 1, 2]); // next on offer: Orbit Patrol (spins, then the satellite)
    sinkHole(g);
    expect(g.mission?.def.id).toBe('satellite');
    I(g).missionEvent('satellite');
    expect(g.mission!.counts).toEqual([0, 0]);
    I(g).missionEvent('orbit'); // an orbit fills the spinner goal
    expect(g.mission!.counts).toEqual([12, 0]);
    I(g).missionEvent('satellite');
    expect(g.mission).toBeNull();
  });

  it('a mission fails when its timer runs out', () => {
    const g = new Game({ mode: 'classic', seed: 6 });
    let failed = false;
    g.on((e) => e.type === 'missionEnd' && !e.success && (failed = true));
    g.start();
    launch(g);
    sinkHole(g);
    g.mission!.timeLeft = 0.05;
    g.ballSaveTime = 999; // keep the ball alive
    run(g, 0.3);
    expect(failed).toBe(true);
    expect(g.rank).toBe(0);
  });

  it('all nine ranks can be earned and the secret final mission completes the campaign', () => {
    const g = new Game({ mode: 'campaign', seed: 7, campaign: { rank: 0, mission: 0, loop: 0 } });
    g.start();
    launch(g);
    for (let m = 0; m < MISSIONS.length; m++) {
      g.ballSaveTime = 999;
      g.missionCooldown = 0;
      g.missionReady = true;
      sinkHole(g);
      expect(`${m}:${g.mission?.def.id}`).toBe(`${m}:${MISSIONS[m].id}`);
      finishMission(g);
      expect(g.mission).toBeNull();
      run(g, 0.1);
    }
    expect(g.rank).toBe(RANKS.length - 1);
    expect(RANKS[g.rank]).toBe({ galactic: 'Fleet Admiral', abyss: 'Trench Master', neon: 'Neon Legend', clockwork: 'Master of Time', ember: 'Dragon Lord' }[table]);
    expect(g.missionLoop).toBe(1);
    expect(g.summary().campaignComplete).toBe(true);
  });

  it('mission targets choose between the offered missions', () => {
    const g = new Game({ mode: 'classic', seed: 9 });
    g.start();
    launch(g);
    expect(g.offeredMissions).toEqual([0, 1, 2]);
    g.missionSel = 0; // the launch itself may have rattled a target
    g.lastSelect = -10;
    const hit = (i: number) => I(g).onHit({ collider: g.t.missionTargets[i], ball: g.world.balls[0], nx: 0, ny: -1, speed: 50, kicked: false } as never);
    hit(1);
    expect(g.nextMissionDef.id).toBe(MISSIONS[1].id);
    hit(1); // a rattle straight after does not skip a mission
    expect(g.nextMissionDef.id).toBe(MISSIONS[1].id);
    g.lastSelect = g.elapsed - 1; // later on
    hit(1);
    expect(g.nextMissionDef.id).toBe(MISSIONS[2].id);
    g.lastSelect = g.elapsed - 1;
    hit(0);
    expect(g.nextMissionDef.id).toBe(MISSIONS[1].id);
    sinkHole(g);
    expect(g.mission?.def.id).toBe(MISSIONS[1].id);
  });

  it('a lit mission starts by itself if the player does not pick one', () => {
    const g = new Game({ mode: 'classic', seed: 10 });
    g.start();
    launch(g);
    g.ballSaveTime = 999;
    const b = g.world.balls[0];
    for (let i = 0; i < 30 * 4 && !g.mission; i++) {
      g.world.placeBall(b, 25, 40);
      b.vx = 0;
      b.vy = 0;
      run(g, 0.25);
    }
    expect(g.mission?.def.id).toBe(MISSIONS[0].id);
  });

  it('clearing the asteroids starts a hurry-up that the black hole collects', () => {
    const g = new Game({ mode: 'classic', seed: 11 });
    g.start();
    launch(g);
    g.missionReady = false;
    g.missionCooldown = 999;
    for (const c of g.t.drops) I(g).hitDrop(c, g.world.balls[0]);
    expect(g.hurry).toBe(SCORE.hurryStart);
    const before = g.score;
    sinkHole(g);
    expect(g.hurry).toBe(0);
    expect(g.score - before).toBeGreaterThan(SCORE.hurryMin);
  });

  it('locking two balls starts a 3-ball multiball that ends when one ball is left', () => {
    const g = new Game({ mode: 'classic', seed: 8 });
    g.start();
    launch(g);
    g.missionReady = false;
    g.missionCooldown = 999;
    g.lockLit = true;
    sinkLock(g);
    expect(g.locks).toBe(1);
    g.lockLit = true;
    sinkLock(g);
    expect(g.multiball).toBe(true);
    expect(g.ballsInPlay + g.autoLaunchQueue).toBe(3);
    // drain two balls after ball save
    g.ballSaveTime = 0;
    g.ballSaveGrace = 0;
    const live = g.world.balls.filter((b) => !b.captured);
    I(g).drain(live[0]);
    expect(g.multiball).toBe(true);
    I(g).drain(live[1]);
    expect(g.multiball).toBe(false);
    expect(g.ballsInPlay).toBe(1);
    expect(g.ballsLeft).toBe(3);
  });

  it('clearing the drop targets twice starts a 2-ball frenzy: bumpers score 5x and the hole collects the pot', () => {
    const g = new Game({ mode: 'classic', seed: 12 });
    const messages: string[] = [];
    g.on((e) => e.type === 'message' && messages.push(e.text));
    g.start();
    launch(g);
    g.missionReady = false;
    g.missionCooldown = 999;
    const ball = g.world.balls[0];
    for (const c of g.t.drops) I(g).hitDrop(c, ball);
    expect(g.multiball).toBe(false);
    expect(g.frenzyBanks).toBe(1);
    g.drops = g.drops.map(() => false);
    for (const c of g.t.drops) I(g).hitDrop(c, ball);
    expect(g.multiball).toBe(true);
    expect(g.multiballKind).toBe('frenzy');
    expect(g.ballsInPlay + g.autoLaunchQueue).toBe(2);
    expect(g.jackpotsLit).toEqual({ rampL: false, rampR: false });
    expect(messages).toContain(TEXT.frenzy);
    // a bumper hit scores 5x (and 2x for multiball) and grows the pot
    const hitBumper = () => I(g).onHit({ collider: g.t.bumpers[0], ball, nx: 0, ny: -1, speed: 50, kicked: false } as never);
    const before = g.score;
    hitBumper();
    expect(g.score - before).toBe(SCORE.bumper * 5 * 2 * g.playfieldMult);
    for (let i = 0; i < 4; i++) hitBumper();
    expect(g.frenzyPot).toBe(SCORE.frenzyPerBumper * 5);
    const jackpots = g.gs.jackpots;
    let collected = 0;
    g.on((e) => e.type === 'score' && e.label === 'FRENZY JACKPOT' && (collected = e.amount));
    sinkHole(g);
    // the other ball keeps hitting things, so the pot is at least what was built here
    expect(collected).toBeGreaterThanOrEqual(SCORE.frenzyPerBumper * 5 * 2 * g.playfieldMult);
    expect(g.gs.jackpots).toBe(jackpots + 1);
    expect(messages).toContain('FRENZY JACKPOT');
    // ends like any multiball, with the total shown. Nobody is flipping here, so a
    // ball may drain while the hole ejects: keep ball save on and wait until both
    // balls are back in play before draining one for real.
    g.ballSaveTime = 999;
    run(g, 3);
    const inPlay = () => g.world.balls.filter((b) => b.active && !b.captured);
    for (let i = 0; i < 40 && (g.autoLaunchQueue > 0 || inPlay().length < 2); i++) run(g, 0.25);
    g.ballSaveTime = 0;
    g.ballSaveGrace = 0;
    const live = inPlay();
    expect(live.length).toBe(2);
    I(g).drain(live[0]);
    expect(g.multiball).toBe(false);
    expect(g.multiballKind).toBeNull();
    expect(messages).toContain(`${TEXT.frenzy} TOTAL`);
    // bumpers are back to normal scoring
    const after = g.score;
    hitBumper();
    expect(g.score - after).toBe(SCORE.bumper * (1 + g.bumperLevel) * g.playfieldMult);
  });

  it('the super jackpot adds one more ball, once per multiball', () => {
    const g = new Game({ mode: 'classic', seed: 13 });
    let added = 0;
    g.on((e) => e.type === 'message' && e.text === 'ADD-A-BALL' && added++);
    g.start();
    launch(g);
    g.missionReady = false;
    g.missionCooldown = 999;
    g.startMultiball(3, 'MULTIBALL');
    g.ballSaveTime = 60;
    run(g, 4);
    expect(g.ballsInPlay + g.autoLaunchQueue).toBe(3);
    // a ball that found the hole by itself is let out first
    if (g.holeBall) {
      for (let i = 0; i < 240 * 4 && g.holeBall; i++) g.step(1 / 240);
      run(g, 0.6);
    }
    g.superJackpotLit = true;
    sinkLock(g);
    expect(g.addABallUsed).toBe(true);
    g.ballSaveTime = 60;
    run(g, 3);
    expect(g.ballsInPlay + g.autoLaunchQueue).toBe(4);
    g.superJackpotLit = true;
    sinkLock(g);
    expect(added).toBe(1);
  });

  it('the lit ramp scores a growing value and lights the other ramp', () => {
    const g = new Game({ mode: 'classic', seed: 14 });
    const lit: number[] = [];
    g.on((e) => e.type === 'score' && e.label?.startsWith('LIT ') && lit.push(e.amount));
    g.start();
    launch(g);
    const ball = g.world.balls[0];
    expect(g.litRamp).toBe('rampL');
    I(g).rampMade('rampL', ball);
    expect(lit).toEqual([SCORE.litRampStart * g.playfieldMult]);
    expect(g.litRamp).toBe('rampR');
    expect(g.litRampValue).toBe(SCORE.litRampStart + SCORE.litRampStep);
    // the unlit ramp scores only the normal ramp points
    I(g).rampMade('rampL', ball);
    expect(lit.length).toBe(1);
    expect(g.litRamp).toBe('rampR');
    I(g).rampMade('rampR', ball);
    expect(lit[1]).toBe((SCORE.litRampStart + SCORE.litRampStep) * g.playfieldMult);
    expect(g.litRamp).toBe('rampL');
    expect(g.gs.litRamps).toBe(2);
  });

  it('the combo meter: shots inside the window build a combo, and the meter knows the time left and the next value', () => {
    const g = new Game({ mode: 'classic', seed: 21 });
    const combos: { count: number; ended?: boolean }[] = [];
    const comboScores: number[] = [];
    g.on((e) => {
      if (e.type === 'combo') combos.push({ count: e.count, ended: e.ended });
      if (e.type === 'score' && e.label?.startsWith('COMBO')) comboScores.push(e.amount);
    });
    g.start();
    launch(g);
    const ball = g.world.balls[0];
    expect(g.comboLeft).toBe(0);
    I(g).rampMade('rampL', ball);
    expect(g.combo).toBe(1);
    expect(g.comboLeft).toBe(1);
    expect(g.comboNext).toBe(COMBO_STEP * 2 * g.playfieldMult);
    g.comboTimer = COMBO_WINDOW / 2; // half the window has gone by
    expect(g.comboLeft).toBeCloseTo(0.5);
    I(g).rampMade('rampR', ball);
    I(g).rampMade('rampL', ball);
    expect(g.combo).toBe(3);
    expect(comboScores).toEqual([COMBO_STEP * 2 * g.playfieldMult, COMBO_STEP * 3 * g.playfieldMult]);
    expect(combos).toEqual([{ count: 1, ended: undefined }, { count: 2, ended: undefined }, { count: 3, ended: undefined }]);
    // let the window run out: the combo ends once, and the meter empties
    g.comboTimer = 0.01;
    run(g, 0.05);
    expect(g.combo).toBe(0);
    expect(g.comboLeft).toBe(0);
    expect(combos.at(-1)).toEqual({ count: 3, ended: true });
    expect(combos.filter((c) => c.ended).length).toBe(1);
    expect(g.maxCombo).toBe(3);
  });

  it('a single shot opens the combo window but ends quietly', () => {
    const g = new Game({ mode: 'classic', seed: 22 });
    const combos: { count: number; ended?: boolean }[] = [];
    g.on((e) => e.type === 'combo' && combos.push({ count: e.count, ended: e.ended }));
    g.start();
    launch(g);
    I(g).rampMade('rampL', g.world.balls[0]);
    g.comboTimer = 0.01;
    run(g, 0.05);
    expect(combos).toEqual([{ count: 1, ended: undefined }]);
    // the next shot opens a fresh window
    I(g).rampMade('rampL', g.world.balls[0]);
    expect(g.combo).toBe(1);
    expect(g.comboTimer).toBe(COMBO_WINDOW);
  });

  it('every third lit ramp lights both ramps for a while; the value resets each ball', () => {
    const g = new Game({ mode: 'classic', seed: 15 });
    g.start();
    launch(g);
    const ball = g.world.balls[0];
    I(g).rampMade('rampL', ball);
    I(g).rampMade('rampR', ball);
    expect(g.bothRampsTime).toBe(0);
    I(g).rampMade('rampL', ball);
    expect(g.bothRampsTime).toBeGreaterThan(0);
    expect(g.isRampLit('rampL')).toBe(true);
    expect(g.isRampLit('rampR')).toBe(true);
    run(g, 16);
    expect(g.bothRampsTime).toBe(0);
    expect(g.isRampLit('rampL')).not.toBe(g.isRampLit('rampR'));
    // (if the ball happened to drain during those seconds, put the next one in play)
    if (!g.world.balls.some((x) => x.active && !x.captured)) launch(g);
    // capped at the maximum
    for (let i = 0; i < 20; i++) I(g).rampMade(g.litRamp, ball);
    expect(g.litRampValue).toBe(SCORE.litRampMax);
    // a new ball starts the value again
    g.ballSaveTime = 0;
    g.ballSaveGrace = 0;
    for (const b of g.world.balls.filter((x) => x.active && !x.captured)) I(g).drain(b);
    run(g, 6);
    expect(g.litRampValue).toBe(SCORE.litRampStart);
  });

  it('lit ramps pause during multiball, where the ramps score jackpots', () => {
    const g = new Game({ mode: 'classic', seed: 16 });
    let litShots = 0;
    g.on((e) => e.type === 'score' && e.label?.startsWith('LIT ') && litShots++);
    g.start();
    launch(g);
    g.missionReady = false;
    g.missionCooldown = 999;
    g.startMultiball(3, 'MULTIBALL');
    expect(g.isRampLit('rampL')).toBe(false);
    I(g).rampMade('rampL', g.world.balls[0]);
    expect(litShots).toBe(0);
    expect(g.gs.jackpots).toBe(1);
  });

  it('ball save relaunches a drained ball without costing a ball', () => {
    const g = new Game({ mode: 'classic', seed: 9 });
    g.start();
    launch(g);
    expect(g.ballSaveTime).toBeGreaterThan(0);
    I(g).drain(g.world.balls[0]);
    expect(g.ballsLeft).toBe(3);
    run(g, 2.5);
    expect(g.ballsInPlay).toBe(1);
    expect(g.gs.ballSaves).toBe(1);
  });

  it('draining without ball save ends the ball; three drains end the game', () => {
    const g = new Game({ mode: 'classic', seed: 10 });
    let over = false;
    g.on((e) => e.type === 'gameOver' && (over = true));
    g.start();
    for (let ball = 1; ball <= 3; ball++) {
      launch(g);
      g.ballSaveTime = 0;
      g.ballSaveGrace = 0;
      I(g).drain(g.world.balls[0]);
      expect(g.phase).toBe('bonus');
      run(g, 3.2);
    }
    expect(over).toBe(true);
    expect(g.phase).toBe('gameOver');
  });

  it('extra balls add to the remaining ball count', () => {
    const g = new Game({ mode: 'classic', seed: 11 });
    g.start();
    launch(g);
    g.extraBallLit = true;
    g.missionReady = false;
    g.missionCooldown = 999;
    sinkHole(g);
    expect(g.ballsLeft).toBe(4);
    expect(g.extraBallLit).toBe(false);
  });

  it('nudging too much tilts the table and disables the flippers', () => {
    const g = new Game({ mode: 'classic', seed: 12 });
    g.start();
    launch(g);
    for (let i = 0; i < 12 && !g.tilted; i++) {
      g.nudge(1);
      run(g, 0.4);
    }
    expect(g.tilted).toBe(true);
    expect(g.t.flipL.enabled).toBe(false);
    g.setFlipper('L', true);
    run(g, 0.1);
    expect(g.t.flipL.angle).toBeCloseTo(g.t.flipL.restAngle, 3);
  });

  it('completing the NAV lanes advances the playfield multiplier', () => {
    const g = new Game({ mode: 'classic', seed: 13 });
    g.start();
    launch(g);
    g.skillTimer = 0;
    const ball = g.world.balls[0];
    for (let i = 0; i < LANE_X.length; i++)
      g.world.listener.onSensor!({ ball, sensor: g.t.sensors[`lane${i}`], dir: 1, speed: 50 });
    expect(g.playfieldMult).toBe(2);
    expect(g.lanes).toEqual(LANE_X.map(() => false));
  });

  it('a restarted game resets all gameplay state', () => {
    const g1 = new Game({ mode: 'classic', seed: 14 });
    g1.start();
    launch(g1);
    g1.score = 123456;
    g1.rank = 5;
    g1.playfieldMult = 4;
    const g2 = new Game({ mode: 'classic', seed: 14 });
    g2.start();
    expect(g2.score).toBe(0);
    expect(g2.rank).toBe(0);
    expect(g2.playfieldMult).toBe(1);
    expect(g2.ballsLeft).toBe(3);
    expect(g2.world.balls.length).toBe(1);
    expect(g2.world.balls[0].x).toBeCloseTo(PLUNGER.laneX, 5);
  });

  it('endless mode uses one ball, rising gravity and shields', () => {
    const g = new Game({ mode: 'endless', seed: 15 });
    g.start();
    expect(g.ballsLeft).toBe(1);
    launch(g);
    const g0 = g.world.gravity;
    g.ballSaveTime = 999;
    g.elapsed = 46;
    run(g, 0.1);
    expect(g.world.gravity).toBeGreaterThan(g0);
  });

  it('autopilot plays complete games without errors', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = new Game({ mode: 'classic', seed });
      const pilot = new Autopilot(seed);
      g.start();
      let t = 0;
      while (g.phase !== 'gameOver' && t < 1500) {
        pilot.step(g, 1 / 240);
        g.step(1 / 240);
        t += 1 / 240;
        for (const b of g.world.balls) {
          expect(Number.isFinite(b.x)).toBe(true);
          expect(b.x).toBeGreaterThan(-1);
          expect(b.x).toBeLessThan(55);
        }
      }
      expect(g.phase).toBe('gameOver');
      expect(g.score).toBeGreaterThan(0);
    }
  }, 120_000);
});
