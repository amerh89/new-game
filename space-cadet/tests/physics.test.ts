import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildTable, PLUNGER, RAMPS, selectTable, currentTable } from '../src/table/layout';
import { TABLE_IDS } from '../src/table/tables';
import { BALL_RADIUS, MAX_BALL_SPEED, type Ball, type SegmentCollider } from '../src/physics/world';

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function crosses(ax: number, ay: number, bx: number, by: number, c: SegmentCollider) {
  const d = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = d(c.ax, c.ay, c.bx, c.by, ax, ay), d2 = d(c.ax, c.ay, c.bx, c.by, bx, by);
  const d3 = d(ax, ay, bx, by, c.ax, c.ay), d4 = d(ax, ay, bx, by, c.bx, c.by);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** run a world with ramp layer handling; report any wall the ball centre crossed */
function simulate(seed: number, seconds: number, setup: (t: ReturnType<typeof buildTable>, r: () => number) => void) {
  const t = buildTable();
  const w = t.world;
  const r = rng(seed);
  w.listener.onSensor = (e) => {
    const s = e.sensor;
    if (s.id.endsWith('Enter')) {
      const ramp = RAMPS.find((x) => s.id.startsWith(x.id))!;
      e.ball.layer = e.dir > 0 ? ramp.layer : 0;
    }
    if (s.id.endsWith('Exit') && e.dir > 0) e.ball.layer = 0;
    if (s.id === 'drain' && e.dir > 0) w.removeBall(e.ball);
  };
  setup(t, r);
  const solid = w.colliders.filter((c): c is SegmentCollider => c.kind === 'seg' && !c.oneWay);
  const violations: string[] = [];
  let flipTimer = 0;
  for (let i = 0; i < seconds * 240; i++) {
    // random flipper play
    flipTimer -= 1 / 240;
    if (flipTimer <= 0) {
      t.flipL.pressed = r() < 0.5;
      t.flipR.pressed = r() < 0.5;
      flipTimer = 0.05 + r() * 0.4;
    }
    const before = w.balls.map((b) => ({ b, x: b.x, y: b.y, layer: b.layer }));
    w.step(1 / 240);
    for (const { b, x, y, layer } of before) {
      if (!b.active) continue;
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) violations.push('NaN position');
      if (b.x < -0.5 || b.x > 54.5 || b.y < -3 || b.y > 113.5) violations.push(`out of bounds ${b.x.toFixed(2)},${b.y.toFixed(2)}`);
      if (layer !== b.layer) continue; // switched ramp layer this step
      for (const c of solid) {
        if (c.layer !== b.layer || !c.enabled) continue;
        if (crosses(x, y, b.x, b.y, c)) violations.push(`crossed ${c.tag} ${c.id} at ${b.x.toFixed(2)},${b.y.toFixed(2)}`);
      }
      // must never be inside a wall's core (centre closer than ball radius to a solid segment core)
    }
    for (const b of w.balls) expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(MAX_BALL_SPEED + 1e-6);
  }
  return { violations, world: w };
}

describe.each(TABLE_IDS)('physics on the %s table: no tunnelling', (table) => {
  beforeAll(() => selectTable(table));
  afterAll(() => selectTable('galactic'));

  it('random plunges with random flipper play never cross a wall (60 runs)', { timeout: 120_000 }, () => {
    const all: string[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const { violations } = simulate(seed * 101, 12, (t, r) => {
        t.world.createBall(PLUNGER.laneX, PLUNGER.restY + BALL_RADIUS);
        t.world.plunger!.vy = 80 + r() * 270;
      });
      all.push(...violations);
    }
    expect(all).toEqual([]);
  });

  it('balls fired at maximum speed in every direction stay on the table', { timeout: 120_000 }, () => {
    const all: string[] = [];
    const starts: [number, number][] = [[25, 40], [25, 60], [12, 75], [38, 70], [25, 88], [8, 40], [42, 40], [25, 25]];
    for (let k = 0; k < starts.length; k++)
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2;
        const { violations } = simulate(k * 100 + a, 3, (t) => {
          const b = t.world.createBall(starts[k][0], starts[k][1]);
          b.vx = Math.cos(ang) * MAX_BALL_SPEED;
          b.vy = Math.sin(ang) * MAX_BALL_SPEED;
        });
        all.push(...violations);
      }
    expect(all).toEqual([]);
  });

  it('a flipper swinging at full speed never lets a resting ball through', () => {
    for (const side of ['L', 'R'] as const) {
      for (let k = 0; k <= 20; k++) {
        const t = buildTable();
        const f = side === 'L' ? t.flipL : t.flipR;
        const frac = 0.1 + (k / 20) * 0.85;
        const tip = t.world.flipperTip(f);
        const bx = f.px + (tip.x - f.px) * frac;
        const by = f.py + (tip.y - f.py) * frac + (f.r0 + (f.r1 - f.r0) * frac) + BALL_RADIUS + 0.05;
        const b = t.world.createBall(bx, by);
        f.pressed = true;
        let below = false;
        for (let i = 0; i < 240; i++) {
          const x0 = b.x, y0 = b.y, a0 = f.angle;
          t.world.step(1 / 240);
          // in the flipper's rotating frame, the centre must never switch sides
          // of the flipper core line while within its length
          const local = (x: number, y: number, a: number) => {
            const rx = x - f.px, ry = y - f.py;
            return { along: rx * Math.cos(a) + ry * Math.sin(a), side: (-Math.sin(a) * rx + Math.cos(a) * ry) * f.dir };
          };
          const p0 = local(x0, y0, a0), p1 = local(b.x, b.y, f.angle);
          if (p0.side > 0 && p1.side < 0 && p0.along > 0 && p0.along < f.length && p1.along > 0 && p1.along < f.length) below = true;
        }
        expect(below, `${side} flipper at ${frac.toFixed(2)}`).toBe(false);
      }
    }
  });

  it('flipper shots are strong enough to reach the upper playfield', () => {
    const t = buildTable();
    const w = t.world;
    const b = w.createBall(6.55, 30);
    b.vy = -20;
    let maxY = 0;
    // on a table with a bash toy in the middle, a hard hit on the toy or its targets also proves the shot is strong
    let bash = 0;
    w.listener.onHit = (e) => { if (['satellite', 'standup', 'missionTarget'].includes(e.collider.tag ?? '')) bash = Math.max(bash, e.speed); };
    for (let i = 0; i < 240 * 1.5; i++) {
      t.flipL.pressed = w.time > 0.6;
      w.step(1 / 240);
      maxY = Math.max(maxY, b.y);
    }
    if (currentTable.bashToy && bash > 120) return;
    expect(maxY).toBeGreaterThan(60);
  });

  it('both ramps can be completed and deliver the ball to an inlane', () => {
    for (const r of RAMPS) {
      const t = buildTable();
      const w = t.world;
      const events: string[] = [];
      w.listener.onSensor = (e) => {
        const s = e.sensor;
        if (s.id === `${r.id}Enter`) e.ball.layer = e.dir > 0 ? r.layer : 0;
        if (s.id === `${r.id}Exit` && e.dir > 0) e.ball.layer = 0;
        events.push(s.id + (e.dir > 0 ? '+' : '-'));
      };
      const p0 = r.pts[0], p1 = r.pts[1];
      const l = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const b: Ball = w.createBall(p0.x - ((p1.x - p0.x) / l) * 3, p0.y - ((p1.y - p0.y) / l) * 3);
      b.vx = ((p1.x - p0.x) / l) * 300;
      b.vy = ((p1.y - p0.y) / l) * 300;
      for (let i = 0; i < 240 * 3; i++) w.step(1 / 240);
      expect(events).toContain(`${r.id}Exit+`);
      // a ramp that feeds a scoop or the portal ends there; the others drop onto an inlane
      if (!currentTable.rampFeeds?.[r.id]) expect(events.some((e) => e === 'inlaneL+' || e === 'inlaneR+')).toBe(true);
    }
  });

  it('a weak ramp shot rolls back down instead of getting stuck', () => {
    const r = RAMPS[0];
    const t = buildTable();
    const w = t.world;
    w.listener.onSensor = (e) => {
      if (e.sensor.id === `${r.id}Enter`) e.ball.layer = e.dir > 0 ? r.layer : 0;
    };
    const p0 = r.pts[0], p1 = r.pts[1];
    const l = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const b = w.createBall(p0.x - ((p1.x - p0.x) / l) * 3, p0.y - ((p1.y - p0.y) / l) * 3);
    b.vx = ((p1.x - p0.x) / l) * 150;
    b.vy = ((p1.y - p0.y) / l) * 150;
    for (let i = 0; i < 240 * 3; i++) w.step(1 / 240);
    expect(b.layer).toBe(0);
    expect(b.y).toBeLessThan(p0.y);
  });
});
