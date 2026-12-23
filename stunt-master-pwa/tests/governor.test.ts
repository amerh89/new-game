import { describe, expect, it } from 'vitest';
import { Governor, LOWEST } from '../src/game/modern/governor';

const run = (g: Governor, frames: number, dt: number | (() => number)): void => {
  for (let i = 0; i < frames; i++) g.tick(typeof dt === 'number' ? dt : dt());
};

describe('picture governor', () => {
  it('keeps full sharpness on a phone that keeps up', () => {
    const g = new Governor();
    run(g, 60 * 60, 1 / 60);
    expect(g.scale).toBe(1);
    expect(g.lite).toBe(false);
  });
  it('ignores a single long hitch', () => {
    const g = new Governor();
    for (let i = 0; i < 20; i++) {
      run(g, 100, 1 / 60);
      g.tick(0.09);
    }
    expect(g.scale).toBe(1);
  });
  it('drops until it fits, then stops moving', () => {
    const g = new Governor();
    // A device that only holds 60 frames a second at or below 80% sharpness
    const device = (): number => (g.scale > 0.8 ? 1 / 40 : 1 / 60);
    run(g, 60 * 60, device);
    const settled = g.scale;
    expect(settled).toBeLessThanOrEqual(0.8);
    expect(settled).toBeGreaterThan(0.6);
    let changes = 0;
    let last = settled;
    for (let i = 0; i < 60 * 240; i++) {
      g.tick(device());
      if (g.scale !== last) changes++;
      last = g.scale;
    }
    expect(changes).toBeLessThanOrEqual(3);
  });
  it('drops the mirror only when nothing else is left', () => {
    const g = new Governor();
    run(g, 90 * 3, 1 / 30);
    expect(g.lite).toBe(false);
    run(g, 60 * 30, 1 / 30);
    expect(g.scale).toBe(LOWEST);
    expect(g.lite).toBe(true);
  });
});
