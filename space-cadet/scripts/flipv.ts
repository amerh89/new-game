import { buildTable } from '../src/table/layout';
// ball rolling down the left flipper from the inlane; flip at time T; report launch speed/angle
for (let T = 0.46; T <= 0.76; T += 0.03) {
  const t = buildTable(); const w = t.world;
  const b = w.createBall(6.55, 30); b.vy = -20;
  let best = 0, ang = 0;
  for (let i = 0; i < 240 * 1.2; i++) {
    t.flipL.pressed = w.time > T; w.step(1 / 240);
    const sp = Math.hypot(b.vx, b.vy);
    if (b.y < 30 && sp > best && b.vy > 0) { best = sp; ang = Math.atan2(b.vy, b.vx) * 180 / Math.PI; }
  }
  console.log(T.toFixed(2), best.toFixed(0), ang.toFixed(0));
}
