import { buildTable, walls, RAMPS, TABLE, PLUNGER } from './table/layout';
import { BALL_RADIUS } from './physics/world';

const t = buildTable();
const w = t.world;
const c = document.getElementById('c') as HTMLCanvasElement;
const S = 8;
c.width = (TABLE.maxX - TABLE.minX) * S;
c.height = (TABLE.maxY - TABLE.minY) * S;
const g = c.getContext('2d')!;
const X = (x: number) => (x - TABLE.minX) * S;
const Y = (y: number) => (TABLE.maxY - y) * S;
const layerCol = ['#9ab', '#29e3ff', '#ff3df2'];
let ball = w.createBall(PLUNGER.laneX, PLUNGER.restY + BALL_RADIUS);
const params = new URLSearchParams(location.search);
const keys: Record<string, boolean> = {};
let charge = 0;
addEventListener('keydown', (e) => { keys[e.key] = true; });
addEventListener('keyup', (e) => {
  keys[e.key] = false;
  if (e.key === ' ') { w.plunger!.vy = 80 + charge * 260; charge = 0; }
});
(window as any).dbg = { w, t, launch: (p: number) => { w.plunger!.vy = 80 + p * 260; }, place: (x: number, y: number, vx: number, vy: number) => { if (!w.balls.length) ball = w.createBall(x, y); w.placeBall(ball, x, y); ball.vx = vx; ball.vy = vy; ball.layer = 0; } };
w.listener.onSensor = (e) => {
  const s = e.sensor;
  if (s.id.endsWith('Enter')) { const r = RAMPS.find((r) => s.id.startsWith(r.id))!; e.ball.layer = e.dir > 0 ? r.layer : 0; }
  if (s.id.endsWith('Exit') && e.dir > 0) e.ball.layer = 0;
  if (s.id === 'drain' && e.dir > 0) { w.removeBall(e.ball); }
  log.push(`${w.time.toFixed(2)} ${s.id} ${e.dir}`); if (log.length > 12) log.shift();
};
const log: string[] = [];
function draw() {
  g.fillStyle = '#0a0d14'; g.fillRect(0, 0, c.width, c.height);
  for (const col of w.colliders) {
    g.strokeStyle = col.enabled ? layerCol[col.layer] : '#333';
    if (col.kind === 'seg') { g.lineWidth = Math.max(1, col.r * 2 * S); g.lineCap = 'round'; g.beginPath(); g.moveTo(X(col.ax), Y(col.ay)); g.lineTo(X(col.bx), Y(col.by)); g.stroke(); }
    else { g.lineWidth = 2; g.beginPath(); g.arc(X(col.x), Y(col.y), col.r * S, 0, 7); g.stroke(); }
  }
  for (const s of w.sensors) {
    g.strokeStyle = '#ff0'; g.lineWidth = 1;
    if (s.kind === 'line') { g.beginPath(); g.moveTo(X(s.ax), Y(s.ay)); g.lineTo(X(s.bx), Y(s.by)); g.stroke(); }
    else { g.beginPath(); g.arc(X(s.x), Y(s.y), s.r * S, 0, 7); g.stroke(); }
  }
  for (const f of w.flippers) { const tp = w.flipperTip(f); g.strokeStyle = '#f84'; g.lineWidth = f.r0 * 2 * S; g.beginPath(); g.moveTo(X(f.px), Y(f.py)); g.lineTo(X(tp.x), Y(tp.y)); g.stroke(); }
  const pl = w.plunger!; g.fillStyle = '#888'; g.fillRect(X(pl.x0), Y(pl.y), (pl.x1 - pl.x0) * S, 4);
  for (const b of w.balls) { g.fillStyle = layerCol[b.layer] === '#9ab' ? '#fff' : layerCol[b.layer]; g.beginPath(); g.arc(X(b.x), Y(b.y), BALL_RADIUS * S, 0, 7); g.fill(); }
  (document.getElementById('info')!).textContent = `t=${w.time.toFixed(2)} sub=${w.stats.substeps} tunnel=${w.stats.tunnelCatches} | ${log.join(' | ')}`;
}
void walls;
let last = performance.now(), acc = 0;
function frame(now: number) {
  acc += Math.min(0.1, (now - last) / 1000); last = now;
  t.flipL.pressed = !!(keys['z'] || keys['ArrowLeft']);
  t.flipR.pressed = !!(keys['/'] || keys['ArrowRight']);
  if (keys[' ']) { charge = Math.min(1, charge + 0.02); w.plunger!.y = PLUNGER.restY - PLUNGER.pull * charge; }
  while (acc >= 1 / 240) { w.step(1 / 240); acc -= 1 / 240; }
  draw();
  requestAnimationFrame(frame);
}
if (!params.has('static')) requestAnimationFrame(frame); else draw();
