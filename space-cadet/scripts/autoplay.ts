import { Game } from '../src/game/game';
import { selectTable } from '../src/table/layout';
import { isTableId } from '../src/table/tables';
// TABLE=abyss npx tsx scripts/autoplay.ts 8
const table = process.env.TABLE ?? 'galactic';
if (isTableId(table)) selectTable(table);
const seeds = +(process.argv[2] ?? 5);
for (let s = 1; s <= seeds; s++) {
  const g = new Game({ mode: 'classic', seed: s * 7919 });
  const msgs: string[] = [];
  g.on((e) => { if (e.type === 'message' && /MISSION|PROMOTED|MULTIBALL|JACKPOT|SKILL|LOCK|SAVED|EXTRA/.test(e.text)) msgs.push(`${g.elapsed.toFixed(0)}:${e.text}`); });
  g.start();
  let t = 0, plungeAt = 1, rnd = s;
  const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  let maxBalls = 0, tunnel = 0;
  while (g.phase !== 'gameOver' && t < 1800) {
    // simple AI: flip when a ball is above a flipper and coming down
    let L = false, R = false;
    for (const b of g.world.balls) {
      if (b.captured || b.layer) continue;
      if (b.y < 22 && b.y > 9 && b.vy < 40) { if (b.x < 24.5) L = true; else if (b.x < 40) R = true; }
    }
    if (r() < 0.02) { L = false; R = false; }
    g.setFlipper('L', L); g.setFlipper('R', R);
    if (g.laneBall() && g.phase === 'playing') {
      if (plungeAt < 0) plungeAt = 0.5 + r();
      plungeAt -= 1 / 240;
      if (plungeAt < 0) { g.plungerHeld = true; g.plungerCharge = 0.5 + r() * 0.5; g.setPlunger(false); }
    }
    g.step(1 / 240); t += 1 / 240;
    maxBalls = Math.max(maxBalls, g.ballsInPlay);
    for (const b of g.world.balls) if (!(b.x > -1 && b.x < 55 && b.y > -3 && b.y < 114) || Number.isNaN(b.x)) { console.log('OUT OF BOUNDS', b); process.exit(1); }
  }
  tunnel = g.world.stats.tunnelCatches;
  console.log(`seed ${s}: ${g.phase} t=${t.toFixed(0)}s score=${g.score} rank=${g.rank} missions=${g.gs.missions} ramps=${g.gs.ramps} orbits=${g.gs.orbits} bumpers=${g.gs.bumpers} holes=${g.gs.blackHoles} mb=${g.gs.multiballs} maxBalls=${maxBalls} tunnel=${tunnel}`);
  console.log('   ', msgs.slice(0, 14).join(' | '));
}
