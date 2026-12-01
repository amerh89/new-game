import type { Game } from './game';

/** Simple AI used for the attract-mode demo and automated QA runs. */
export class Autopilot {
  private plungeDelay = -1;
  private hold = { L: 0, R: 0 };
  private cradle = 0;
  private block = 0;
  private cradleLimit = 0.8;
  private rnd: () => number;
  constructor(seed = 1) {
    let s = seed >>> 0 || 1;
    this.rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  }

  step(g: Game, dt: number) {
    if (g.phase !== 'playing') {
      g.setFlipper('L', false);
      g.setFlipper('R', false);
      return;
    }
    let wantL = false, wantR = false;
    let slowOnFlipper = false;
    for (const b of g.world.balls) {
      if (b.active && !b.captured && b.y < 22 && Math.hypot(b.vx, b.vy) < 15) slowOnFlipper = true;
      if (!b.active || b.captured || b.layer) continue;
      // predict where the ball will be shortly and flip if it is over a flipper
      const px = b.x + b.vx * 0.03, py = b.y + b.vy * 0.03;
      if (py < 21 && py > 8.5 && b.vy < 60) {
        if (px > 13 && px < 24.6) wantL = true;
        else if (px > 25.4 && px < 37) wantR = true;
      }
    }
    // cradle the ball for a moment, then drop it and flip for an aimed shot
    this.cradle = slowOnFlipper ? this.cradle + dt : 0;
    if (this.cradle > this.cradleLimit) {
      this.cradle = 0;
      this.block = 0.12 + this.rnd() * 0.12;
      this.cradleLimit = 0.4 + this.rnd() * 1.2;
    }
    if (this.block > 0) {
      this.block -= dt;
      wantL = wantR = false;
      this.hold.L = this.hold.R = 0;
    }
    // hold briefly after flipping so shots complete
    this.hold.L = wantL ? 0.12 : Math.max(0, this.hold.L - dt);
    this.hold.R = wantR ? 0.12 : Math.max(0, this.hold.R - dt);
    g.setFlipper('L', this.hold.L > 0);
    g.setFlipper('R', this.hold.R > 0);
    if (g.laneBall() && !g.pendingAutoFire.length) {
      if (this.plungeDelay < 0) this.plungeDelay = 0.7 + this.rnd() * 0.8;
      this.plungeDelay -= dt;
      if (this.plungeDelay < 0) {
        g.plungerHeld = true;
        g.plungerCharge = 0.55 + this.rnd() * 0.45;
        g.setPlunger(false);
      }
    }
  }
}
