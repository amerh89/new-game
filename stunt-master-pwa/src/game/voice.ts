/**
 * Shouts and grunts, made from scratch the way a throat makes them: a buzzing
 * source with breath mixed in, shaped by the moving resonances of the mouth.
 * Everything here is plain arithmetic, so it runs and is tested without a browser.
 */
export type Speaker = 'jack' | 'thug' | 'bruiser' | 'redcap' | 'chef';
export type Line = 'light' | 'heavy' | 'jump' | 'counter' | 'threat' | 'swing' | 'hurt' | 'bigHurt' | 'fall' | 'held';
export const VOICE_RATE = 24000;

interface Throat {
  /** Relaxed pitch in Hz. */
  pitch: number;
  /** Length of the vocal tract: above 1 is a smaller head, below 1 a bigger one. */
  size: number;
  /** Roughness, 0..1. */
  gravel: number;
}
const THROATS: Record<Speaker, Throat> = {
  jack: { pitch: 168, size: 1.04, gravel: 0.12 },
  thug: { pitch: 138, size: 1, gravel: 0.3 },
  bruiser: { pitch: 98, size: 0.92, gravel: 0.5 },
  redcap: { pitch: 152, size: 1.02, gravel: 0.22 },
  chef: { pitch: 80, size: 0.84, gravel: 0.55 },
};

type Vowel = 'a' | 'uh' | 'oo' | 'oh' | 'eh' | 'ee' | 'er' | 'm';
/** First three resonances of an adult voice, in Hz. */
const VOWELS: Record<Vowel, readonly [number, number, number]> = {
  a: [760, 1180, 2500], uh: [640, 1190, 2390], oo: [330, 900, 2240], oh: [520, 860, 2410], eh: [560, 1780, 2480], ee: [300, 2200, 2950], er: [490, 1350, 1700], m: [260, 1100, 2200],
};

interface Shout {
  /** Seconds of voice, after the breath. */
  dur: number;
  /** Seconds of "h" before the voice. */
  h: number;
  /** Pitch over time, as multiples of the relaxed pitch. */
  tune: readonly number[];
  mouth: readonly Vowel[];
  /** 0 soft .. 1 shouted. */
  push: number;
  breath: number;
  gravel?: number;
  /** How sharply it stops: a "huh!" is cut off, a scream trails away. */
  tail?: number;
}

const LINES: Partial<Record<Speaker | 'any', Partial<Record<Line, readonly Shout[]>>>> = {
  jack: {
    light: [
      { dur: 0.13, h: 0.045, tune: [1.35, 1.6, 1.3], mouth: ['uh', 'uh'], push: 0.6, breath: 0.35 }, // huh
      { dur: 0.15, h: 0.05, tune: [1.5, 1.75, 1.45], mouth: ['oo', 'oo'], push: 0.6, breath: 0.35 }, // hoo
      { dur: 0.12, h: 0.045, tune: [1.55, 1.7, 1.35], mouth: ['eh', 'eh'], push: 0.6, breath: 0.3 }, // heh
      { dur: 0.13, h: 0.04, tune: [1.45, 1.75, 1.4], mouth: ['a', 'uh'], push: 0.7, breath: 0.3 }, // hah
    ],
    heavy: [
      { dur: 0.32, h: 0.05, tune: [1.5, 2.15, 2.2, 1.6], mouth: ['ee', 'a', 'a', 'uh'], push: 0.95, breath: 0.2 }, // hyaah
      { dur: 0.28, h: 0.06, tune: [1.6, 2.1, 1.9, 1.4], mouth: ['oo', 'a', 'a'], push: 0.95, breath: 0.2 }, // hwaah
      { dur: 0.24, h: 0.05, tune: [1.7, 2.0, 1.5], mouth: ['a', 'a', 'uh'], push: 1, breath: 0.22 }, // haah
    ],
    jump: [
      { dur: 0.1, h: 0.04, tune: [1.3, 1.6], mouth: ['uh', 'm'], push: 0.45, breath: 0.45 }, // hup
      { dur: 0.11, h: 0.03, tune: [1.25, 1.5], mouth: ['oh', 'oo'], push: 0.4, breath: 0.45 },
    ],
    counter: [{ dur: 0.34, h: 0.05, tune: [1.5, 2.3, 2.35, 2.0, 1.5], mouth: ['oo', 'a', 'a', 'uh'], push: 1, breath: 0.18 }],
  },
  any: {
    threat: [
      { dur: 0.26, h: 0.05, tune: [1.2, 1.65, 1.45], mouth: ['eh', 'eh', 'ee'], push: 0.85, breath: 0.2 }, // hey
      { dur: 0.3, h: 0.02, tune: [1.0, 1.25, 1.5], mouth: ['er', 'er', 'a'], push: 0.8, breath: 0.2, gravel: 0.6 }, // grraa
      { dur: 0.22, h: 0.04, tune: [1.1, 1.4, 1.3], mouth: ['ee', 'a', 'a'], push: 0.8, breath: 0.2 }, // yah
    ],
    swing: [
      { dur: 0.17, h: 0.03, tune: [1.4, 1.7, 1.2], mouth: ['a', 'uh'], push: 0.95, breath: 0.25 },
      { dur: 0.15, h: 0.04, tune: [1.3, 1.5, 1.1], mouth: ['uh', 'oh'], push: 0.9, breath: 0.3 },
    ],
    hurt: [
      { dur: 0.15, h: 0.015, tune: [1.5, 1.25, 0.95], mouth: ['uh', 'oh'], push: 0.6, breath: 0.4 }, // ugh
      { dur: 0.17, h: 0.02, tune: [1.35, 1.2, 0.9], mouth: ['oo', 'oo', 'm'], push: 0.55, breath: 0.5 }, // oof
      { dur: 0.18, h: 0.01, tune: [1.7, 1.6, 1.15], mouth: ['a', 'oh', 'oo'], push: 0.75, breath: 0.3 }, // ow
      { dur: 0.13, h: 0.02, tune: [1.45, 1.1], mouth: ['eh', 'uh'], push: 0.6, breath: 0.4 }, // eh
    ],
    bigHurt: [
      { dur: 0.34, h: 0.02, tune: [1.6, 1.85, 1.5, 1.05], mouth: ['a', 'a', 'uh'], push: 0.95, breath: 0.25, gravel: 0.45 }, // aargh
      { dur: 0.3, h: 0.03, tune: [1.75, 1.6, 1.0], mouth: ['oh', 'oh', 'uh'], push: 0.9, breath: 0.3 },
    ],
    fall: [
      { dur: 0.62, h: 0.03, tune: [1.7, 2.05, 1.8, 1.4, 0.95], mouth: ['a', 'a', 'oh', 'oo'], push: 0.95, breath: 0.25, tail: 0.5 }, // waaaoh
      { dur: 0.52, h: 0.02, tune: [1.6, 1.75, 1.3, 0.8], mouth: ['uh', 'a', 'uh'], push: 0.85, breath: 0.35, gravel: 0.4, tail: 0.5 },
    ],
    held: [{ dur: 0.24, h: 0.04, tune: [1.5, 1.95, 1.9], mouth: ['oo', 'oh', 'a'], push: 0.7, breath: 0.3 }], // whoa
  },
};
export const linesFor = (who: Speaker, line: Line): readonly Shout[] => LINES[who]?.[line] ?? LINES.any?.[line] ?? [];

/** Smooth value along a list of evenly spaced points. */
function along(pts: readonly number[], t: number): number {
  const x = Math.max(0, Math.min(1, t)) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(x));
  if (pts.length === 1) return pts[0]!;
  const f = x - i;
  return pts[i]! + (pts[i + 1]! - pts[i]!) * f * f * (3 - 2 * f);
}

/** A resonance of the mouth (two-pole filter). */
class Resonator {
  private a = 0;
  private b = 0;
  private c = 0;
  private y1 = 0;
  private y2 = 0;
  tune(f: number, bw: number): void {
    const r = Math.exp((-Math.PI * bw) / VOICE_RATE);
    this.c = -r * r;
    this.b = 2 * r * Math.cos((2 * Math.PI * Math.min(f, VOICE_RATE * 0.46)) / VOICE_RATE);
    this.a = 1 - this.b - this.c;
  }
  run(x: number): number {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Turn one shout into sound. */
export function speak(who: Speaker, s: Shout, seed: number): Float32Array<ArrayBuffer> {
  const th = THROATS[who];
  let q = (seed * 7919 + 13) % 2147483647 || 1;
  const rnd = (): number => ((q = (q * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const R = VOICE_RATE;
  const total = s.h + s.dur + 0.05;
  const out = new Float32Array(Math.ceil(total * R));
  const mouth = [0, 1, 2].map((k) => (s.mouth.length > 1 ? s.mouth : [s.mouth[0]!, s.mouth[0]!]).map((v) => VOWELS[v][k]!));
  const f = [new Resonator(), new Resonator(), new Resonator(), new Resonator(), new Resonator()];
  const rough = Math.max(th.gravel, s.gravel ?? 0);
  const open = 0.64 - 0.2 * s.push; // a shout closes the vocal folds faster and longer
  const tail = s.tail ?? 0.28;
  let phase = 0;
  let cycle = 0;
  let wobble = 1;
  let loud = 1;
  let flow = 0;
  let hiss = 0;
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const time = i / R;
    const t = (time - s.h * 0.55) / s.dur;
    if (i % 24 === 0) {
      const open1 = 1 + 0.1 * s.push; // a wider jaw when shouting
      [80 + 60 * s.push, 110, 150].forEach((bw, k) => f[k]!.tune(along(mouth[k]!, t) * th.size * (k === 0 ? open1 : 1), bw));
      f[3]!.tune(3450 * th.size, 240);
      f[4]!.tune(4300 * th.size, 320);
    }
    // Vocal folds: rounded opening, quick closing
    const pitch = th.pitch * along(s.tune, t) * wobble;
    phase += pitch / R;
    if (phase >= 1) {
      phase -= 1;
      cycle++;
      wobble = 1 + rnd() * (0.012 + 0.035 * rough);
      loud = 1 + rnd() * (0.05 + 0.25 * rough) - (cycle % 2 ? rough * 0.38 : 0);
    }
    const peakAt = open * 0.7;
    const g = phase < peakAt ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / peakAt) : phase < open ? Math.cos((Math.PI / 2) * ((phase - peakAt) / (open - peakAt))) : 0;
    const buzz = (g - flow) * (R / pitch) * 0.16;
    flow = g;
    const on = t <= 0 ? 0 : Math.min(1, (t * s.dur) / 0.014);
    const off = t >= 1 ? 0 : Math.min(1, (1 - t) / tail);
    const voice = on * off ** 1.3;
    // Breath: the "h" at the start, and air through the open folds
    hiss = hiss * 0.35 + rnd() * 0.65;
    const puff = time < s.h ? Math.sin((Math.PI * 0.5 * time) / s.h) : Math.max(0, 1 - (time - s.h) / 0.05);
    const end = Math.max(0, 1 - Math.max(0, t - 1) * 6);
    const air = hiss * (puff * 0.42 + voice * s.breath * (0.12 + 0.55 * g)) * end;
    let x = buzz * loud * voice + air;
    for (const r of f) x = r.run(x);
    out[i] = Math.tanh(x * (1.1 + s.push));
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  const k = peak > 0 ? 0.92 / peak : 1;
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * k * Math.min(1, (out.length - i) / 200);
  return out;
}

export const SPEAKERS = Object.keys(THROATS) as Speaker[];
export const ALL_LINES: readonly Line[] = ['light', 'heavy', 'jump', 'counter', 'threat', 'swing', 'hurt', 'bigHurt', 'fall', 'held'];
