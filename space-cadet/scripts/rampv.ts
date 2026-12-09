import { buildTable, RAMPS } from '../src/table/layout';
for (const r of RAMPS) for (const v of [120, 160, 200, 240, 280, 320]) {
  const t = buildTable(); const w = t.world; const ev: string[] = [];
  w.listener.onSensor = (e) => { const s = e.sensor; if (s.id.endsWith('Enter')) { const rr = RAMPS.find((x) => s.id.startsWith(x.id))!; e.ball.layer = e.dir > 0 ? rr.layer : 0; } if (s.id.endsWith('Exit') && e.dir > 0) e.ball.layer = 0; ev.push(s.id + (e.dir > 0 ? '+' : '-')); };
  const p0 = r.pts[0], p1 = r.pts[1]; const l = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const b = w.createBall(p0.x - (p1.x - p0.x) / l * 3, p0.y - (p1.y - p0.y) / l * 3); b.vx = (p1.x - p0.x) / l * v; b.vy = (p1.y - p0.y) / l * v;
  let maxH = 0;
  for (let i = 0; i < 240 * 3; i++) { w.step(1 / 240); if (b.layer) maxH = Math.max(maxH, w.rampInfo(b).h); }
  console.log(r.id, v, maxH.toFixed(1), ev.join(' '), `(${b.x.toFixed(1)},${b.y.toFixed(1)})`, w.stats.tunnelCatches);
}
