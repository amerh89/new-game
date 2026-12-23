/**
 * Watches frame times and decides how sharp the picture can be. It moves in small
 * steps, and never climbs back to a level that has already proved too much, so the
 * picture settles instead of hunting up and down.
 */
export const LOWEST = 0.62;
const WINDOW = 90;
/** A 60 Hz frame is 16.7 ms; past this one was missed. */
const LATE = 0.0215;

export class Governor {
  /** Share of full sharpness, per side. */
  scale = 1;
  /** Give up the mirror as a last resort. */
  lite = false;
  private ceiling = 1;
  private seen = 0;
  private late = 0;
  private calm = 0;
  private readonly recent: number[] = [];
  private hitches = 0;

  tick(dt: number): void {
    if (dt <= 0) return;
    this.recent.push(dt);
    if (this.recent.length > 600) this.recent.shift();
    // One long frame is a hitch, not a sign that the picture is too heavy.
    if (dt > 0.05) {
      this.hitches++;
      return;
    }
    this.seen++;
    if (dt > LATE) this.late++;
    if (this.seen < WINDOW) return;
    const share = this.late / this.seen;
    this.seen = this.late = 0;
    if (share > 0.12) {
      this.calm = 0;
      if (this.scale > LOWEST) {
        this.ceiling = Math.max(LOWEST, this.scale - 0.04);
        this.scale = Math.max(LOWEST, this.scale - (share > 0.4 ? 0.14 : 0.07));
      } else this.lite = true;
    } else if (share < 0.02 && ++this.calm >= 8) {
      this.calm = 0;
      this.scale = Math.min(this.ceiling, this.scale + 0.04);
    }
  }

  /** For the pause screen. */
  report(): string {
    if (!this.recent.length) return '-';
    const mean = this.recent.reduce((a, b) => a + b, 0) / this.recent.length;
    const worst = Math.max(...this.recent);
    return `${Math.round(1 / mean)} FPS  WORST ${Math.round(worst * 1000)} MS  HITCHES ${this.hitches}  DETAIL ${Math.round(this.scale * 100)}%${this.lite ? ' LITE' : ''}`;
  }
}
