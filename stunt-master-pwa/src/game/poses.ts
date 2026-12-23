import type { MoveDef } from './types';

/**
 * Poses are joint angles in degrees. Conventions (character faces +Z):
 *   x  negative swings a limb forward, positive bends a knee / leans the torso forward
 *   y  twists; z  positive lifts the left arm/leg outward, negative the right
 */
export const JOINTS = ['hips', 'torso', 'head', 'aL', 'aL2', 'aR', 'aR2', 'lL', 'lL2', 'lR', 'lR2'] as const;
export type Joint = (typeof JOINTS)[number];
type A = readonly [number, number?, number?];
export type Pose = Partial<Record<Joint, A>> & {
  /** Whole-body somersault around the hips. */
  spin?: number;
  /** Whole-body turn. */
  yaw?: number;
  /** Extra height above the ground. */
  hop?: number;
  /** Explicit hip height for lying or airborne poses; otherwise feet stay planted. */
  y?: number;
  /** Forward offset. */
  fwd?: number;
};

const GUARD: Pose = {
  hips: [0, -18], torso: [8, -6], head: [-4, 20], aL: [-58, 0, 16], aL2: [-82], aR: [-38, 0, -14], aR2: [-100],
  lL: [-26, 0, 5], lL2: [28], lR: [14, 0, -9], lR2: [26],
};
const BRAWLER: Pose = {
  hips: [0, -14], torso: [14, -4], head: [-8, 14], aL: [-46, 0, 26], aL2: [-74], aR: [-34, 0, -26], aR2: [-86],
  lL: [-24, 0, 9], lL2: [34], lR: [10, 0, -13], lR2: [34],
};
const merge = (a: Pose, b: Pose): Pose => ({ ...a, ...b });
const g = (p: Pose): Pose => merge(GUARD, p);

type Key = readonly [number, Pose];
/**
 * Strike clips are keyed on phase, not seconds: 0 start, 1 the frame the hit goes
 * live, 2 end of the hit, 3 end of recovery. They always match the frame data.
 */
const STRIKES: Record<string, Key[]> = {
  jab: [
    [0, GUARD],
    [0.5, g({ torso: [6, 14], aL: [-40, 0, 20], aL2: [-110] })],
    [1, g({ hips: [0, -30], torso: [12, -26], head: [-6, 50], aL: [-90, 0, 52], aL2: [-4], aR: [-30, 0, -14], aR2: [-120], lL: [-34, 0, 4], lL2: [30] })],
    [2, g({ hips: [0, -30], torso: [12, -26], head: [-6, 50], aL: [-90, 0, 52], aL2: [-4], aR2: [-120], lL: [-34, 0, 4], lL2: [30] })],
    [3, GUARD],
  ],
  cross: [
    [0, g({ torso: [8, -20] })],
    [0.5, g({ torso: [8, -34], aR: [-10, 0, -22], aR2: [-120] })],
    [1, g({ hips: [0, 26], torso: [18, 34], head: [-10, -52], aR: [-92, 0, -56], aR2: [-4], aL: [-34, 0, 18], aL2: [-118], lR: [26, 0, -4], lR2: [16], lL: [-38], lL2: [38] })],
    [2, g({ hips: [0, 26], torso: [18, 34], head: [-10, -52], aR: [-92, 0, -56], aR2: [-4], aL: [-34, 0, 18], aL2: [-118], lR: [26, 0, -4], lR2: [16], lL: [-38], lL2: [38] })],
    [3, GUARD],
  ],
  haymaker: [
    [0, GUARD],
    [0.65, g({ hips: [0, -40], torso: [-2, -46], head: [0, 70], aR: [34, 0, -50], aR2: [-84], aL: [-70, 0, 24], lL: [-10], lL2: [16] })],
    [1, g({ hips: [6, 34], torso: [26, 48], head: [-16, -66], aR: [-88, 0, -72], aR2: [-22], aL: [20, 0, 34], aL2: [-60], lL: [-52], lL2: [54], lR: [40], lR2: [12] })],
    [2, g({ hips: [6, 46], torso: [28, 60], head: [-16, -80], aR: [-80, 0, -30], aR2: [-34], aL: [24, 0, 34], aL2: [-60], lL: [-52], lL2: [54], lR: [40], lR2: [12] })],
    [3, GUARD],
  ],
  elbow: [
    [0, GUARD],
    [0.6, g({ hips: [16, -30], torso: [28, -20], aR: [30, 0, -10], aR2: [-120], lL: [-80], lL2: [100], lR: [-30], lR2: [100] })],
    [1, g({ hips: [0, 20], torso: [-10, 30], head: [-14, -40], aR: [-158, 0, -14], aR2: [-36], aL: [10, 0, 26], aL2: [-60], lL: [-14], lL2: [12], lR: [10], lR2: [6], hop: 0.28 })],
    [2, g({ hips: [0, 24], torso: [-14, 34], head: [-18, -40], aR: [-172, 0, -8], aR2: [-20], aL: [16, 0, 26], aL2: [-60], lL: [-40], lL2: [70], lR: [8], lR2: [10], hop: 0.42 })],
    [3, GUARD],
  ],
  frontKick: [
    [0, GUARD],
    [0.55, g({ torso: [-4, 8], lR: [-88, 0, -4], lR2: [104], lL: [-6], lL2: [12] })],
    [1, g({ hips: [-12, 8], torso: [-20, 6], head: [16, 0], lR: [-94, 0, -4], lR2: [4], lL: [16], lL2: [8], aL: [-30, 0, 44], aL2: [-60], aR: [10, 0, -44], aR2: [-60] })],
    [2, g({ hips: [-12, 8], torso: [-20, 6], head: [16, 0], lR: [-94, 0, -4], lR2: [4], lL: [16], lL2: [8], aL: [-30, 0, 44], aL2: [-60], aR: [10, 0, -44], aR2: [-60] })],
    [2.4, g({ lR: [-80], lR2: [90], lL: [-4], lL2: [10] })],
    [3, GUARD],
  ],
  sideKick: [
    [0, GUARD],
    [0.55, g({ hips: [0, 62], torso: [0, 0, 18], head: [0, -50], lR: [-30, 0, -70], lR2: [110], lL: [0, 0, 6], lL2: [14] })],
    [1, g({ hips: [0, 84, 12], torso: [0, -10, 30], head: [0, -60, -20], lR: [0, 0, -104], lR2: [0], lL: [0, 0, 2], lL2: [8], aL: [-20, 0, 60], aL2: [-70], aR: [-40, 0, -40], aR2: [-90] })],
    [2, g({ hips: [0, 84, 12], torso: [0, -10, 30], head: [0, -60, -20], lR: [0, 0, -104], lR2: [0], lL: [0, 0, 2], lL2: [8], aL: [-20, 0, 60], aL2: [-70], aR: [-40, 0, -40], aR2: [-90] })],
    [3, GUARD],
  ],
  roundhouse: [
    [0, GUARD],
    [0.5, g({ hips: [0, -36], torso: [4, -30], head: [0, 60], lR: [20, 0, -40], lR2: [80], aR: [20, 0, -40] })],
    [1, g({ hips: [0, 66, 10], torso: [0, 14, 22], head: [0, -60, -12], lR: [-10, 0, -98], lR2: [6], lL: [0, 0, 4], lL2: [10], aL: [-10, 0, 66], aL2: [-50], aR: [30, 0, -50], aR2: [-50] })],
    [2, g({ hips: [0, 118, 8], torso: [0, 20, 18], head: [0, -90, -8], lR: [-10, 0, -92], lR2: [18], lL: [0, 0, 4], lL2: [12], aL: [-10, 0, 66], aL2: [-50], aR: [30, 0, -50], aR2: [-50] })],
    [3, GUARD],
  ],
  spinKick: [
    [0, g({ yaw: 0 })],
    [0.5, g({ yaw: -140, torso: [10, -20], aL: [-60, 0, 10], aR: [-60, 0, -10], lR: [-20, 0, -30], lR2: [90], lL2: [40] })],
    [1, g({ yaw: -270, hips: [0, 0, 12], torso: [0, 0, 26], lR: [0, 0, -106], lR2: [0], lL: [0, 0, 4], lL2: [8], aL: [0, 0, 70], aL2: [-30], aR: [0, 0, -40], aR2: [-70], hop: 0.18 })],
    [2, g({ yaw: -320, hips: [0, 0, 12], torso: [0, 0, 26], lR: [0, 0, -100], lR2: [8], lL: [0, 0, 4], lL2: [10], aL: [0, 0, 70], aL2: [-30], aR: [0, 0, -40], aR2: [-70], hop: 0.1 })],
    [2.5, g({ yaw: -360 })],
    [3, g({ yaw: -360 })],
  ],
  backfist: [
    [0, g({ yaw: 0 })],
    [0.5, g({ yaw: -150, torso: [12, -20], aR: [-70, 0, 20], aR2: [-120], aL2: [-110] })],
    [1, g({ yaw: -276, torso: [4, 10], aR: [-6, 0, -92], aR2: [-4], aL: [-40, 0, 30], aL2: [-100], lL: [-30, 0, 10], lR: [10, 0, -26] })],
    [2, g({ yaw: -330, torso: [4, 20], aR: [-6, 0, -92], aR2: [-10], aL: [-40, 0, 30], aL2: [-100], lL: [-30, 0, 10], lR: [10, 0, -26] })],
    [2.4, g({ yaw: -360 })],
    [3, g({ yaw: -360 })],
  ],
  buttBump: [
    [0, g({ yaw: 0 })],
    [0.6, g({ yaw: 170, torso: [34], hips: [10], lL: [-60], lL2: [86], lR: [-50], lR2: [86], aL: [-50, 0, 30], aR: [-50, 0, -30], fwd: -0.15 })],
    [1, g({ yaw: 180, hips: [38, 0], torso: [34], head: [-50, 0], lL: [-52, 0, 12], lL2: [34], lR: [-52, 0, -12], lR2: [34], aL: [-70, 0, 60], aL2: [-40], aR: [-70, 0, -60], aR2: [-40], fwd: 0.42, hop: 0.12 })],
    [2, g({ yaw: 180, hips: [38, 0], torso: [34], head: [-50, 0], lL: [-52, 0, 12], lL2: [34], lR: [-52, 0, -12], lR2: [34], aL: [-70, 0, 60], aL2: [-40], aR: [-70, 0, -60], aR2: [-40], fwd: 0.42 })],
    [2.4, g({ yaw: 200, torso: [6], fwd: 0.1 })],
    [3, g({ yaw: 360 })],
  ],
  sweep: [
    [0, g({ yaw: 0 })],
    [0.6, g({ yaw: -80, hips: [20], torso: [40], lL: [-108], lL2: [142], lR: [-20, 0, -66], lR2: [20], aL: [-60, 0, 30], aL2: [-10], aR: [-60, 0, -30], aR2: [-10] })],
    [1, g({ yaw: -150, hips: [16], torso: [42], lL: [-108], lL2: [142], lR: [0, 0, -84], lR2: [0], aL: [-70, 0, 30], aL2: [-6], aR: [-30, 0, -60], aR2: [-6] })],
    [2, g({ yaw: -420, hips: [16], torso: [42], lL: [-108], lL2: [142], lR: [0, 0, -84], lR2: [0], aL: [-70, 0, 30], aL2: [-6], aR: [-30, 0, -60], aR2: [-6] })],
    [2.5, g({ yaw: -360 - 90, hips: [10], torso: [20], lL: [-70], lL2: [90], lR: [-40], lR2: [80] })],
    [3, g({ yaw: -360 })],
  ],
  stunPunch: [
    [0, GUARD],
    [0.35, g({ hips: [4, -50], torso: [6, -40], head: [-4, 84], aR: [36, 0, -30], aR2: [-112], aL: [-84, 0, 34], aL2: [-10], lL: [-50, 0, 6], lL2: [56], lR: [26, 0, -14], lR2: [44] })],
    [0.8, g({ hips: [4, -56], torso: [4, -46], head: [-4, 96], aR: [48, 0, -34], aR2: [-118], aL: [-84, 0, 34], aL2: [-10], lL: [-56, 0, 6], lL2: [66], lR: [26, 0, -14], lR2: [54] })],
    [1, g({ hips: [8, 34], torso: [20, 40], head: [-12, -66], aR: [-92, 0, -70], aR2: [0], aL: [36, 0, 30], aL2: [-70], lL: [-62], lL2: [58], lR: [46], lR2: [6] })],
    [2, g({ hips: [8, 34], torso: [20, 40], head: [-12, -66], aR: [-92, 0, -70], aR2: [0], aL: [36, 0, 30], aL2: [-70], lL: [-62], lL2: [58], lR: [46], lR2: [6] })],
    [3, GUARD],
  ],
  flipKick: [
    [0, g({ spin: 0 })],
    [0.6, g({ spin: 14, hips: [10], torso: [24], lL: [-70], lL2: [96], lR: [-50], lR2: [96], aL: [40, 0, 20], aR: [40, 0, -20], aL2: [-20], aR2: [-20], hop: 0 })],
    [1, g({ spin: -50, torso: [-20], lR: [-88], lR2: [0], lL: [-40], lL2: [60], aL: [-160, 0, 20], aL2: [-10], aR: [-160, 0, -20], aR2: [-10], hop: 0.5 })],
    [1.5, g({ spin: -170, torso: [-14], lR: [-60], lR2: [6], lL: [-30], lL2: [40], aL: [-170, 0, 16], aL2: [-6], aR: [-170, 0, -16], aR2: [-6], hop: 0.95 })],
    [2, g({ spin: -290, torso: [20], lR: [-70], lR2: [80], lL: [-70], lL2: [90], aL: [-100, 0, 20], aR: [-100, 0, -20], hop: 0.62 })],
    [2.35, g({ spin: -360, torso: [24], lR: [-50], lR2: [80], lL: [-60], lL2: [86], hop: 0 })],
    [3, g({ spin: -360 })],
  ],
  slide: [
    [0, GUARD],
    [1, g({ hips: [-54], torso: [14], head: [36], lL: [-26], lL2: [6], lR: [-50], lR2: [84], aL: [40, 0, 40], aL2: [-20], aR: [30, 0, -40], aR2: [-30], y: 0.34 })],
    [2, g({ hips: [-54], torso: [14], head: [36], lL: [-26], lL2: [6], lR: [-50], lR2: [84], aL: [40, 0, 40], aL2: [-20], aR: [30, 0, -40], aR2: [-30], y: 0.34 })],
    [3, GUARD],
  ],
  counterHit: [
    [0, g({ aL: [-110, 0, 10], aL2: [-60] })],
    [1, g({ hips: [6, 30], torso: [16, 36], head: [-10, -58], aL: [-120, 0, 70], aL2: [-30], aR: [-92, 0, -62], aR2: [0], lL: [-58], lL2: [56], lR: [42], lR2: [6] })],
    [2, g({ hips: [6, 30], torso: [16, 36], head: [-10, -58], aL: [-120, 0, 70], aL2: [-30], aR: [-92, 0, -62], aR2: [0], lL: [-58], lL2: [56], lR: [42], lR2: [6] })],
    [3, GUARD],
  ],
  swing: [
    [0, GUARD],
    [0.6, g({ hips: [0, -34], torso: [2, -52], head: [0, 70], aR: [-60, 0, -96], aR2: [-40], aL: [-70, 0, 30] })],
    [1, g({ hips: [0, 30], torso: [14, 36], head: [-6, -50], aR: [-88, 0, -56], aR2: [-6], aL: [10, 0, 40], aL2: [-60], lL: [-46], lL2: [46], lR: [34], lR2: [10] })],
    [2, g({ hips: [0, 44], torso: [16, 60], head: [-6, -70], aR: [-84, 0, 16], aR2: [-14], aL: [14, 0, 40], aL2: [-60], lL: [-46], lL2: [46], lR: [34], lR2: [10] })],
    [3, GUARD],
  ],
  swingWide: [
    [0, GUARD],
    [0.6, g({ hips: [0, -50], torso: [6, -60], head: [0, 90], aR: [-70, 0, -80], aR2: [-20], aL: [-70, 0, -20], aL2: [-40] })],
    [1, g({ hips: [0, 10], torso: [12, 14], head: [-6, -10], aR: [-84, 0, -30], aR2: [-6], aL: [-78, 0, -14], aL2: [-20], lL: [-44, 0, 10], lL2: [46], lR: [30, 0, -12], lR2: [16] })],
    [2, g({ hips: [0, 58], torso: [14, 64], head: [-6, -80], aR: [-80, 0, 10], aR2: [-10], aL: [-60, 0, 20], aL2: [-50], lL: [-44, 0, 10], lL2: [46], lR: [30, 0, -12], lR2: [16] })],
    [3, GUARD],
  ],
  overhead: [
    [0, GUARD],
    [0.6, g({ torso: [-18], head: [6, 14], aR: [-176, 0, -8], aR2: [-40], aL: [-170, 0, 8], aL2: [-40], lL: [-14], lL2: [14], lR: [8], lR2: [10] })],
    [1, g({ hips: [14], torso: [34], head: [-24, 14], aR: [-74, 0, -4], aR2: [-6], aL: [-74, 0, 4], aL2: [-10], lL: [-54], lL2: [60], lR: [24], lR2: [30] })],
    [2, g({ hips: [18], torso: [44], head: [-34, 14], aR: [-48, 0, -4], aR2: [-6], aL: [-48, 0, 4], aL2: [-10], lL: [-58], lL2: [66], lR: [24], lR2: [36] })],
    [3, GUARD],
  ],
  rush: [
    [0, GUARD],
    [0.6, g({ torso: [-8, 30], aR: [-40, 0, -50], aL: [-40, 0, 50], lR: [30], lR2: [60] })],
    [1, g({ hips: [20], torso: [44, 20], head: [-44], aR: [-50, 0, -30], aR2: [-110], aL: [-60, 0, 50], aL2: [-100], lL: [-50], lL2: [50], lR: [40], lR2: [30] })],
    [2, g({ hips: [20], torso: [44, 20], head: [-44], aR: [-50, 0, -30], aR2: [-110], aL: [-60, 0, 50], aL2: [-100], lL: [-50], lL2: [50], lR: [40], lR2: [30] })],
    [3, GUARD],
  ],
};

/** Convert a frame in a move to a strike phase (0..3). */
export function strikePhase(m: Pick<MoveDef, 'startup' | 'active' | 'recovery'>, frame: number): number {
  if (frame < m.startup) return frame / m.startup;
  if (frame < m.startup + m.active) return 1 + (frame - m.startup) / m.active;
  return Math.min(3, 2 + (frame - m.startup - m.active) / m.recovery);
}

const lerpA = (a: A | undefined, b: A | undefined, t: number): A => {
  const p = a ?? [0];
  const q = b ?? [0];
  return [p[0] + (q[0] - p[0]) * t, (p[1] ?? 0) + ((q[1] ?? 0) - (p[1] ?? 0)) * t, (p[2] ?? 0) + ((q[2] ?? 0) - (p[2] ?? 0)) * t];
};
export function mix(a: Pose, b: Pose, t: number): Pose {
  const out: Pose = {};
  for (const j of JOINTS) out[j] = lerpA(a[j], b[j], t);
  for (const k of ['spin', 'yaw', 'hop', 'fwd'] as const) out[k] = (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
  if (a.y !== undefined || b.y !== undefined) out.y = t < 0.5 ? a.y : b.y;
  return out;
}
function track(keys: readonly Key[], at: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && at >= keys[i + 1]![0]) i++;
  const [t0, p0] = keys[i]!;
  const [t1, p1] = keys[i + 1]!;
  const k = Math.max(0, Math.min(1, (at - t0) / (t1 - t0)));
  return mix(p0, p1, k * k * (3 - 2 * k));
}
export const strikePose = (clip: string, phase: number): Pose => track(STRIKES[clip] ?? STRIKES.jab!, phase);

const S = Math.sin;

export const poses = {
  idle: (t: number, enemy: boolean): Pose => {
    const b = S(t * 3.4);
    const p = enemy ? BRAWLER : GUARD;
    return merge(p, {
      torso: [(p.torso![0] ?? 0) + b * 1.6, p.torso![1] ?? 0],
      aL: [p.aL![0] + b * 4, 0, p.aL![2] ?? 0],
      aR: [p.aR![0] - b * 4, 0, p.aR![2] ?? 0],
      lL2: [p.lL2![0] + b * 3], lR2: [p.lR2![0] + b * 3],
    });
  },
  /** amount 0..1 blends walking into a full sprint. */
  run: (phase: number, amount: number, armed = false): Pose => {
    const s = S(phase);
    const c = Math.cos(phase);
    const a = 24 + amount * 34;
    const knee = (v: number, u: number): number => 12 + Math.max(0, v) * (30 + amount * 62) + Math.max(0, u) * 10;
    return {
      hips: [4 + amount * 8, s * -10, 0], torso: [6 + amount * 12, s * 20], head: [-6 - amount * 12, s * -8],
      lL: [-s * a - amount * 8, 0, 2], lL2: [knee(c, s)], lR: [s * a - amount * 8, 0, -2], lR2: [knee(-c, -s)],
      aL: [s * (22 + amount * 40), 0, 12], aL2: [-50 - amount * 44], aR: armed ? [-34 - s * 10, 0, -20] : [-s * (22 + amount * 40), 0, -12], aR2: [-50 - amount * 44],
      hop: Math.abs(c) * 0.05 * amount,
    };
  },
  strafe: (phase: number): Pose => {
    const s = S(phase);
    return merge(GUARD, { lL: [-22 + s * 14, 0, 8 + s * 14], lL2: [30 + s * 12], lR: [12 - s * 14, 0, -10 - s * 14], lR2: [28 - s * 12] });
  },
  jump: (vy: number): Pose =>
    vy > 0
      ? { torso: [8], head: [-10], aL: [-140, 0, 24], aL2: [-30], aR: [-20, 0, -40], aR2: [-60], lL: [-74], lL2: [88], lR: [10], lR2: [34], y: 0.92 }
      : { torso: [12], head: [-4], aL: [-70, 0, 74], aL2: [-20], aR: [-70, 0, -74], aR2: [-20], lL: [-44], lL2: [54], lR: [-8], lR2: [48], y: 0.92 },
  jumpKick: (): Pose => ({
    hips: [-8, 26], torso: [-12, 6], head: [14, -30], lR: [-98, 0, -8], lR2: [0], lL: [-40, 0, 6], lL2: [112], aL: [-30, 0, 70], aL2: [-60], aR: [30, 0, -46], aR2: [-70], y: 0.95,
  }),
  wallCling: (t: number): Pose => ({
    hips: [14], torso: [24 + S(t * 9) * 2], head: [-26], lL: [-70, 0, 16], lL2: [118], lR: [-20, 0, -16], lR2: [100], aL: [50, 0, 46], aL2: [-20], aR: [50, 0, -46], aR2: [-20], y: 0.78, fwd: -0.06,
  }),
  wallRun: (k: number): Pose => ({
    spin: -34 * k, torso: [-6], head: [10], lL: [S(k * 14) * 50 - 34, 0, 0], lL2: [60], lR: [-S(k * 14) * 50 - 34, 0, 0], lR2: [60], aL: [-S(k * 14) * 40, 0, 20], aL2: [-80], aR: [S(k * 14) * 40, 0, -20], aR2: [-80], y: 0.9, fwd: 0.1,
  }),
  roll: (k: number): Pose => ({
    spin: k * 360, hips: [10], torso: [58], head: [34], lL: [-112], lL2: [128], lR: [-112], lR2: [128], aL: [-80, 0, 10], aL2: [-70], aR: [-80, 0, -10], aR2: [-70], y: 0.44,
  }),
  /** Crane stance: one knee up, palms ready. */
  counter: (t: number): Pose => ({
    hips: [0, -24], torso: [-4, -14], head: [-2, 36], aL: [-104 + S(t * 20) * 2, 0, 34], aL2: [-50], aR: [-150, 0, -40], aR2: [-64], lL: [-82, 0, 4], lL2: [96], lR: [2, 0, -4], lR2: [10],
  }),
  grab: (): Pose => ({
    torso: [12], head: [-8], aL: [-82, 0, -8], aL2: [-26], aR: [-82, 0, 8], aR2: [-26], lL: [-30, 0, 8], lL2: [36], lR: [16, 0, -10], lR2: [30],
  }),
  throw: (kind: string, k: number): Pose => {
    if (kind === 'vault') return { spin: k * 360, torso: [30], lL: [-70], lL2: [70], lR: [-70], lR2: [70], aL: [-130, 0, 14], aL2: [-20], aR: [-130, 0, -14], aR2: [-20], y: 0.9 };
    if (kind === 'toss') return { hips: [-10], torso: [-34 * S(k * Math.PI)], head: [20], aL: [-90 - k * 90, 0, 10], aL2: [-10], aR: [-90 - k * 90, 0, -10], aR2: [-10], lL: [-30], lL2: [44], lR: [4], lR2: [44] };
    if (kind === 'shove') return mix(poses.grab(), { hips: [10], torso: [30], head: [-24], aL: [-88, 0, -4], aL2: [0], aR: [-88, 0, 4], aR2: [0], lL: [-54], lL2: [54], lR: [36], lR2: [8] }, S(Math.min(1, k * 1.6) * Math.PI));
    return { hips: [10, k * 120], torso: [36 * S(k * Math.PI), k * 60], head: [-10, -k * 60], aL: [-84, 0, 20], aL2: [-20], aR: [-84, 0, -30], aR2: [-20], lL: [-36, 0, 12], lL2: [50], lR: [6, 0, -14], lR2: [40] };
  },
  pickup: (k: number): Pose => {
    const d = S(k * Math.PI);
    return { hips: [d * 26], torso: [d * 50], head: [-d * 20], aR: [-70 * d - 20, 0, -8], aR2: [-20], aL: [20 * d, 0, 20], aL2: [-40], lL: [-70 * d - 10], lL2: [90 * d + 14], lR: [-30 * d], lR2: [84 * d + 10] };
  },
  tossItem: (k: number): Pose =>
    k < 0.35
      ? merge(GUARD, { torso: [-10, -44], head: [0, 50], aR: [-170, 0, -30], aR2: [-70] })
      : merge(GUARD, { hips: [6, 26], torso: [30, 40], head: [-14, -50], aR: [-70, 0, -30], aR2: [-4], lL: [-50], lL2: [50], lR: [36], lR2: [8] }),
  ladder: (y: number): Pose => {
    const s = S(y * 4.2);
    return { torso: [4], head: [-16], aL: [-128 + s * 26, 0, 8], aL2: [-38 - s * 26], aR: [-128 - s * 26, 0, -8], aR2: [-38 + s * 26], lL: [-44 - s * 26, 0, 8], lL2: [66 + s * 26], lR: [-44 + s * 26, 0, -8], lR2: [66 - s * 26], y: 0.95 };
  },
  ledge: (): Pose => ({ torso: [-4], head: [-24], aL: [-176, 0, 8], aL2: [-6], aR: [-176, 0, -8], aR2: [-6], lL: [-34], lL2: [44], lR: [8], lR2: [24], y: 0.92 }),
  climb: (k: number): Pose =>
    k < 0.55
      ? mix(poses.ledge(), { torso: [30], head: [-20], aL: [-40, 0, 20], aL2: [-60], aR: [-40, 0, -20], aR2: [-60], lL: [-90], lL2: [100], lR: [0], lR2: [40], y: 0.92 }, k / 0.55)
      : { torso: [40 * (1 - k) * 2], head: [-10], aL: [-30, 0, 20], aL2: [-40], aR: [-30, 0, -20], aR2: [-40], lL: [-90 * (1 - k) * 2], lL2: [110 * (1 - k) * 2], lR: [-50 * (1 - k) * 2], lR2: [110 * (1 - k) * 2] },
  hurt: (k: number): Pose => ({
    hips: [-8, 14], torso: [-26 * (1 - k), 18], head: [-24 * (1 - k), -20], aL: [-24, 0, 60], aL2: [-50], aR: [-10, 0, -60], aR2: [-60], lL: [-30], lL2: [22], lR: [24], lR2: [34],
  }),
  airborne: (t: number): Pose => ({
    spin: -70, torso: [-18], head: [-20], aL: [-120, 0, 50 + S(t * 14) * 14], aL2: [-20], aR: [-120, 0, -50 - S(t * 14) * 14], aR2: [-20], lL: [-40 + S(t * 12) * 12, 0, 12], lL2: [46], lR: [-14 - S(t * 12) * 12, 0, -12], lR2: [30], y: 0.6,
  }),
  thrown: (t: number): Pose => ({
    spin: -90 - t * 760, torso: [14], aL: [-150, 0, 40], aL2: [-10], aR: [-150, 0, -40], aR2: [-10], lL: [-30, 0, 16], lL2: [40], lR: [-10, 0, -16], lR2: [50], y: 0.62,
  }),
  down: (): Pose => ({
    spin: -90, torso: [2], head: [4, 20], aL: [-20, 0, 70], aL2: [-20], aR: [-10, 0, -80], aR2: [-30], lL: [-14, 0, 10], lL2: [24], lR: [2, 0, -14], lR2: [4], y: 0.2,
  }),
  getup: (k: number): Pose =>
    k < 0.5
      ? { spin: -90 + k * 2 * 60, torso: [44 * k * 2], head: [10], aL: [40, 0, 30], aL2: [-10], aR: [40, 0, -30], aR2: [-10], lL: [-80 * k * 2], lL2: [110 * k * 2], lR: [-50 * k * 2], lR2: [100 * k * 2], y: 0.2 + k * 0.4 }
      : { spin: -30 * (2 - k * 2), torso: [44 - (k - 0.5) * 70], aL: [-20, 0, 20], aL2: [-50], aR: [-20, 0, -20], aR2: [-50], lL: [-80 + (k - 0.5) * 110], lL2: [110 - (k - 0.5) * 150], lR: [-50 + (k - 0.5) * 110], lR2: [100 - (k - 0.5) * 140] },
  dizzy: (t: number): Pose => ({
    hips: [0, 0, S(t * 3) * 6], torso: [16 + Math.cos(t * 3) * 10, 0, S(t * 3) * 14], head: [14 + S(t * 6) * 10, 0, Math.cos(t * 6) * 18], aL: [-14, 0, 12 + S(t * 3) * 8], aL2: [-12], aR: [-14, 0, -12 + S(t * 3) * 8], aR2: [-12],
    lL: [-10, 0, 10], lL2: [26 + S(t * 3) * 10], lR: [4, 0, -10], lR2: [26 - S(t * 3) * 10],
  }),
  held: (t: number): Pose => ({
    hips: [-6], torso: [-14], head: [-10 + S(t * 16) * 6], aL: [-60 + S(t * 18) * 20, 0, 60], aL2: [-50], aR: [-60 - S(t * 18) * 20, 0, -60], aR2: [-50], lL: [-20 + S(t * 18) * 16], lL2: [30], lR: [6 - S(t * 18) * 16], lR2: [36],
  }),
  victory: (t: number): Pose => ({
    hips: [0, 10], torso: [-6, 8], head: [-10, -10], aR: [-174 + S(t * 9) * 4, 0, -10], aR2: [-8], aL: [-20, 0, 40], aL2: [-112], lL: [-10, 0, 12], lL2: [10], lR: [4, 0, -12], lR2: [8], hop: Math.max(0, S(t * 9)) * 0.14,
  }),
  dead: (k: number): Pose => mix(poses.airborne(0), poses.down(), Math.min(1, k)),
};
