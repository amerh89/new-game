import { buildTable, RAMPS, PLUNGER } from '../src/table/layout';
import { BALL_RADIUS } from '../src/physics/world';

function run(setup: (t: ReturnType<typeof buildTable>) => void, ctrl: (t: ReturnType<typeof buildTable>, time: number) => void, dur = 6) {
  const t = buildTable();
  const w = t.world;
  const events: string[] = [];
  w.listener.onSensor = (e) => {
    const s = e.sensor;
    if (s.id.endsWith('Enter')) { const r = RAMPS.find((r) => s.id.startsWith(r.id))!; e.ball.layer = e.dir > 0 ? r.layer : 0; }
    if (s.id.endsWith('Exit') && e.dir > 0) e.ball.layer = 0;
    if (s.id === 'drain' && e.dir > 0) w.removeBall(e.ball);
    events.push(`${w.time.toFixed(2)}:${s.id}${e.dir > 0 ? '+' : '-'}`);
  };
  setup(t);
  let maxY = 0;
  const hits: string[] = [];
  w.listener.onHit = (e) => { if (e.speed > 30 && hits.length < 6) hits.push(e.collider.tag + ''); };
  for (let i = 0; i < dur * 240; i++) { ctrl(t, w.time); w.step(1 / 240); for (const b of w.balls) maxY = Math.max(maxY, b.y); }
  events.push('hits:' + hits.join(','));
  const b = w.balls[0];
  return { maxY: maxY.toFixed(0), events, end: b ? `(${b.x.toFixed(1)},${b.y.toFixed(1)}) L${b.layer}` : 'drained', tunnel: w.stats.tunnelCatches };
}

const mode = process.argv[2] ?? 'plunge';
if (mode === 'plunge') {
  for (const p of [0.2, 0.4, 0.6, 0.75, 0.9, 1.0]) {
    const r = run((t) => { const b = t.world.createBall(PLUNGER.laneX, PLUNGER.restY + BALL_RADIUS); void b; t.world.plunger!.y = PLUNGER.restY - PLUNGER.pull * p; }, (t, time) => { if (time > 0.3 && time < 0.31) t.world.plunger!.vy = 80 + p * 260; }, 4);
    console.log(p, r.end, r.tunnel, r.events.filter(e=>!e.includes('shooter')).join(' '));
  }
}
if (mode === 'shots') {
  // ball rolling down the left inlane, right flipper/left flipper timing sweep
  for (const side of ['L', 'R']) {
    for (let dt = 0.5; dt <= 0.76; dt += 0.01) {
      const r = run((t) => { const b = t.world.createBall(side === 'L' ? 6.55 : 43.45, 30); b.vy = -20; }, (t, time) => {
        const f = side === 'L' ? t.flipL : t.flipR;
        f.pressed = time > dt && time < dt + 0.4;
      }, 5);
      console.log(side, dt.toFixed(3), r.maxY, r.end, r.tunnel, r.events.join(' '));
    }
  }
}
if (mode === 'cradle') {
  // ball cradled on flipper, then flip: angle sweep by ball start position along flipper
  for (const side of ['L', 'R']) for (let x = 0; x <= 1; x += 0.1) {
    const r = run((t) => {
      const f = side === 'L' ? t.flipL : t.flipR; f.pressed = true; f.angle = f.upAngle;
      const tip = t.world.flipperTip(f);
      const bx = f.px + (tip.x - f.px) * (0.25 + x * 0.7), by = f.py + (tip.y - f.py) * (0.25 + x * 0.7) + 2.6;
      t.world.createBall(bx, by);
    }, (t, time) => { const f = side === 'L' ? t.flipL : t.flipR; f.pressed = !(time > 0.5 && time < 0.75); }, 4);
    console.log(side, x.toFixed(1), r.end, r.tunnel, r.events.join(' '));
  }
}
