import type { SfxId } from './types';
import { ALL_LINES, SPEAKERS, VOICE_RATE, linesFor, speak } from './voice';
import type { Line, Speaker } from './voice';

/** How often each kind of shout is heard. Every single punch would be too much. */
const CHANCE: Partial<Record<Line, number>> = { light: 0.72, jump: 0.5, swing: 0.55, hurt: 0.85 };
/** Pain cuts off whatever that person was shouting. */
const URGENT: ReadonlySet<Line> = new Set(['hurt', 'bigHurt', 'fall', 'held', 'counter']);

/** One second of silence as a WAV file. */
function silentTrack(): string {
  const n = 8000;
  const v = new DataView(new ArrayBuffer(44 + n));
  const text = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, n, true);
  v.setUint32(28, n, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, 'data');
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([v.buffer as ArrayBuffer], { type: 'audio/wav' }));
}

/**
 * Every sound is synthesised with the Web Audio API; there are no audio files.
 * iOS only allows sound after a tap, and suspends it in the background, so
 * unlock() is called on every gesture and resume() whenever the page returns.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  /** When a gesture first found the sound stuck, in ms. 0 while it is fine. */
  private stuckSince = 0;
  private keeper: HTMLAudioElement | null = null;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private sfxOn = true;
  private musicOn = true;
  private playing = false;
  private timer = 0;
  private step = 0;
  private nextTime = 0;
  /** 0 calm, 1 brawl: the brawl adds the lead line and busier drums. */
  intensity = 0;
  private lastPlayed = new Map<SfxId, number>();

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** For the pause screen: what the browser says about our sound. */
  get status(): string {
    return this.ctx ? this.ctx.state : 'waiting for a tap';
  }

  /**
   * iPhones mute web page sound with the ring/silent switch unless the page says
   * it is playing media, like a video would. Older iOS has no such setting, but
   * a silent looping track has the same effect.
   */
  private ignoreSilentSwitch(): void {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) {
      if (session.type !== 'playback') session.type = 'playback';
      return;
    }
    if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return;
    if (!this.keeper) {
      this.keeper = new Audio(silentTrack());
      this.keeper.loop = true;
      this.keeper.setAttribute('playsinline', '');
    }
    if (this.keeper.paused) void this.keeper.play().catch(() => {});
  }

  /** Call from inside a user gesture. */
  unlock(): void {
    this.ignoreSilentSwitch();
    // iOS can leave a context stuck after a call or app switch. Start a fresh one.
    if (this.ctx && this.ctx.state !== 'running') {
      const now = performance.now();
      this.stuckSince ||= now;
      if (now - this.stuckSince > 1500) {
        void this.ctx.close().catch(() => {});
        this.ctx = null;
      }
    } else this.stuckSince = 0;
    if (!this.ctx) {
      this.stuckSince = 0;
      this.nextTime = 0;
      this.lastPlayed.clear();
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor({ latencyHint: 'interactive' });
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      const master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(limiter).connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.musicBus = ctx.createGain();
      this.sfxBus.connect(master);
      this.musicBus.connect(master);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolumes();
      // A silent blip convinces older iOS versions the context is in use.
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination);
      s.start();
    }
    this.resume();
  }

  /** Safari reports "interrupted" after a call or app switch, not just "suspended". */
  resume(): void {
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => {});
  }
  suspend(): void {
    this.keeper?.pause();
    if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {});
  }

  setOptions(sfx: boolean, music: boolean): void {
    this.sfxOn = sfx;
    this.musicOn = music;
    this.applyVolumes();
  }
  private duck = 1;
  /** Lower the music while menus are open. */
  setDuck(v: number): void {
    this.duck = v;
    this.applyVolumes();
  }
  private applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(this.sfxOn ? 0.9 : 0, t, 0.02);
    this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.34 * this.duck : 0, t, 0.08);
  }

  // ------------------------------------------------------------- building blocks
  private tone(bus: AudioNode, f0: number, f1: number, t: number, dur: number, gain: number, type: OscillatorType = 'sine', attack = 0.003): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(bus: AudioNode, type: BiquadFilterType, f0: number, f1: number, q: number, t: number, dur: number, gain: number, attack = 0.002): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  /** Struck metal: inharmonic partials with separate decays. */
  private metal(t: number, base: number, ratios: number[], dur: number, gain: number): void {
    ratios.forEach((r, i) => this.tone(this.sfxBus, base * r, base * r * 0.995, t, dur / (1 + i * 0.35), gain / (1 + i * 0.4), i % 2 ? 'triangle' : 'sine', 0.001));
  }
  private arp(t: number, notes: number[], gap: number, dur: number, gain: number, type: OscillatorType = 'triangle'): void {
    notes.forEach((n, i) => this.tone(this.sfxBus, n, n, t + i * gap, dur, gain, type));
  }

  // ------------------------------------------------------------- effects
  play(id: SfxId, volume = 1): void {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.lastPlayed.get(id) ?? -1) < 0.035) return;
    this.lastPlayed.set(id, now);
    const t = now + 0.001;
    const v = volume;
    const b = this.sfxBus;
    const r = 0.94 + Math.random() * 0.12;
    switch (id) {
      case 'whoosh':
        this.hiss(b, 'bandpass', 900 * r, 2600, 1.4, t, 0.13, 0.32 * v, 0.03);
        break;
      case 'whooshHeavy':
        this.hiss(b, 'bandpass', 420 * r, 1700, 1.2, t, 0.21, 0.5 * v, 0.05);
        break;
      case 'hit':
        this.hiss(b, 'lowpass', 3800, 600, 0.8, t, 0.08, 0.75 * v);
        this.tone(b, 230 * r, 90, t, 0.1, 0.7 * v, 'triangle');
        break;
      case 'hitHeavy':
        this.hiss(b, 'lowpass', 5200, 380, 0.9, t, 0.16, 1 * v);
        this.tone(b, 175 * r, 42, t, 0.24, 1 * v, 'triangle');
        this.hiss(b, 'highpass', 2600, 5200, 0.7, t, 0.045, 0.5 * v);
        break;
      case 'hurt':
        this.tone(b, 330 * r, 150, t, 0.19, 0.3 * v, 'sawtooth');
        break;
      case 'dizzy':
        for (let i = 0; i < 5; i++) this.tone(b, 1250 + (i % 2) * 330, 1250 + (i % 2) * 330, t + i * 0.11, 0.24, 0.2 * v, 'sine');
        this.metal(t, 820, [1, 2.76], 0.7, 0.2 * v);
        break;
      case 'pan':
        this.metal(t, 540 * r, [1, 2.32, 3.86, 5.4, 7.9], 0.85, 0.42 * v);
        this.hiss(b, 'highpass', 3200, 6000, 1, t, 0.04, 0.5 * v);
        break;
      case 'pot':
        this.metal(t, 290 * r, [1, 1.9, 3.1, 4.7], 0.6, 0.5 * v);
        this.tone(b, 150, 60, t, 0.15, 0.6 * v, 'triangle');
        break;
      case 'broom':
        this.hiss(b, 'bandpass', 2400, 900, 2.2, t, 0.07, 0.9 * v);
        this.tone(b, 620 * r, 240, t, 0.07, 0.5 * v, 'square');
        break;
      case 'chair':
      case 'crate':
        for (let i = 0; i < 5; i++) this.hiss(b, 'bandpass', (id === 'crate' ? 900 : 1500) * (0.7 + Math.random()), 300, 3, t + i * 0.028 * r, 0.12, (0.9 - i * 0.13) * v);
        this.tone(b, id === 'crate' ? 130 : 190, 55, t, 0.2, 0.8 * v, 'triangle');
        break;
      case 'dragon':
        this.arp(t, [659, 784, 988, 1319], 0.065, 0.32, 0.3 * v);
        this.metal(t + 0.2, 1319, [1, 2], 0.7, 0.14 * v);
        break;
      case 'gold':
        this.arp(t, [523, 659, 784, 1047, 1319, 1568, 2093], 0.075, 0.5, 0.3 * v);
        this.metal(t + 0.5, 1047, [1, 1.5, 2, 3], 1.6, 0.2 * v);
        break;
      case 'heal':
        this.arp(t, [392, 494, 587, 784], 0.08, 0.28, 0.3 * v, 'sine');
        this.hiss(b, 'bandpass', 700, 1500, 3, t, 0.2, 0.22 * v);
        break;
      case 'counter':
        this.metal(t, 880 * r, [1, 1.48, 2.6, 4.1], 0.95, 0.42 * v);
        this.hiss(b, 'highpass', 1800, 8000, 1, t, 0.18, 0.55 * v);
        this.tone(b, 200, 50, t, 0.3, 0.9 * v, 'triangle');
        break;
      case 'click':
        this.tone(b, 880, 1320, t, 0.06, 0.24 * v, 'square');
        break;
      case 'jump':
        this.tone(b, 230 * r, 520, t, 0.13, 0.2 * v, 'triangle');
        this.hiss(b, 'bandpass', 700, 1600, 1, t, 0.1, 0.2 * v, 0.02);
        break;
      case 'land':
        this.tone(b, 120, 45, t, 0.1, 0.6 * v, 'sine');
        this.hiss(b, 'lowpass', 900, 200, 0.7, t, 0.07, 0.4 * v);
        break;
      case 'roll':
        this.hiss(b, 'lowpass', 500, 1500, 1, t, 0.26, 0.5 * v, 0.06);
        break;
      case 'throw':
        this.hiss(b, 'bandpass', 380, 2100, 1.5, t, 0.24, 0.5 * v, 0.07);
        break;
      case 'step':
        this.hiss(b, 'lowpass', 1100 * r, 300, 0.7, t, 0.045, 0.32 * v);
        break;
      case 'splash':
        this.hiss(b, 'bandpass', 2400, 380, 0.7, t, 0.6, 0.8 * v);
        this.tone(b, 300, 70, t, 0.3, 0.4 * v);
        break;
      case 'gate':
        for (let i = 0; i < 7; i++) this.hiss(b, 'bandpass', 1500, 900, 4, t + i * 0.045, 0.04, 0.5 * v);
        this.metal(t + 0.33, 190, [1, 2.4, 3.9], 0.5, 0.4 * v);
        break;
      case 'cheat':
        this.arp(t, [784, 988, 1175, 1568, 1175, 1568, 1976], 0.07, 0.26, 0.28 * v, 'square');
        break;
      case 'telegraph':
        this.tone(b, 700, 1150, t, 0.13, 0.17 * v, 'square');
        break;
      case 'ko':
        this.tone(b, 420, 70, t, 0.45, 0.34 * v, 'sawtooth');
        break;
      case 'life':
        this.arp(t, [440, 370, 311, 247], 0.13, 0.3, 0.32 * v);
        break;
      case 'checkpoint':
        this.arp(t, [587, 880], 0.09, 0.3, 0.26 * v);
        break;
      case 'bounce':
        this.tone(b, 190, 620, t, 0.2, 0.36 * v, 'triangle');
        break;
      case 'secret':
        this.arp(t, [494, 622, 740, 988, 1244], 0.085, 0.36, 0.28 * v);
        break;
      case 'clear':
        this.arp(t, [523, 523, 523, 659, 784, 1047], 0.12, 0.42, 0.34 * v, 'square');
        this.metal(t + 0.72, 260, [1, 1.41, 2.2, 3.3, 4.7], 2.4, 0.34 * v);
        break;
      case 'gameover':
        this.arp(t, [392, 370, 330, 262, 196], 0.22, 0.55, 0.34 * v);
        break;
    }
  }

  // ------------------------------------------------------------- voices
  private clips: Map<string, Float32Array<ArrayBuffer>[]> | null = null;
  private spoken = new Map<string, AudioBuffer>();
  private talking = new Map<number, { src: AudioBufferSourceNode; gain: GainNode; until: number; line: Line }>();
  private lastTake = new Map<string, number>();

  /** Work out every shout ahead of time, so speaking costs nothing during a fight. */
  prepareVoices(): void {
    if (this.clips) return;
    this.clips = new Map();
    let seed = 1;
    for (const who of SPEAKERS) for (const line of ALL_LINES) this.clips.set(`${who}:${line}`, linesFor(who, line).map((s) => speak(who, s, seed++)));
  }

  say(who: Speaker, line: Line, id: number): void {
    const c = this.ctx;
    const takes = this.clips?.get(`${who}:${line}`);
    if (!c || !takes?.length || !this.sfxOn || c.state !== 'running') return;
    if (Math.random() > (CHANCE[line] ?? 1)) return;
    const now = c.currentTime;
    const busy = this.talking.get(id);
    if (busy && now < busy.until) {
      if (!URGENT.has(line) || (busy.line === line && line !== 'fall')) return;
      busy.gain.gain.setTargetAtTime(0, now, 0.012);
      busy.src.stop(now + 0.08);
    }
    let others = 0;
    for (const [k, t] of this.talking) {
      if (now >= t.until) this.talking.delete(k);
      else if (k !== id) others++;
    }
    if (others >= 3 && id !== 0) return;
    const key = `${who}:${line}`;
    let n = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && n === this.lastTake.get(key)) n = (n + 1) % takes.length;
    this.lastTake.set(key, n);
    let buf = this.spoken.get(`${key}:${n}`);
    if (!buf) {
      buf = c.createBuffer(1, takes[n]!.length, VOICE_RATE);
      buf.copyToChannel(takes[n]!, 0);
      this.spoken.set(`${key}:${n}`, buf);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    // Two goons of the same kind should not sound like twins.
    src.playbackRate.value = (id === 0 ? 1 : 0.94 + ((id * 37) % 7) * 0.02) * (0.98 + Math.random() * 0.04);
    const gain = c.createGain();
    gain.gain.value = (who === 'jack' ? 0.62 : who === 'chef' ? 0.68 : 0.5) * (line === 'jump' ? 0.6 : line === 'light' ? 0.85 : 1);
    src.connect(gain).connect(this.sfxBus);
    src.start(now + 0.004);
    this.talking.set(id, { src, gain, until: now + buf.duration / src.playbackRate.value, line });
  }

  // ------------------------------------------------------------- music
  startMusic(): void {
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.06;
    this.timer = window.setInterval(() => this.schedule(), 30);
  }
  stopMusic(): void {
    this.playing = false;
    window.clearInterval(this.timer);
  }

  private schedule(): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (this.nextTime < c.currentTime - 0.2) this.nextTime = c.currentTime + 0.05;
    while (this.nextTime < c.currentTime + 0.14) {
      if (this.musicOn) this.beat(this.step, this.nextTime);
      const sixteenth = 60 / 106 / 4;
      this.nextTime += sixteenth * (this.step % 2 ? 0.9 : 1.1); // a little swing
      this.step = (this.step + 1) % 128;
    }
  }

  /** Eight bars of E-minor funk with a pentatonic hook. */
  private beat(step: number, t: number): void {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const hot = this.intensity > 0.5;
    const m = this.musicBus;
    const hz = (n: number): number => 440 * 2 ** ((n - 69) / 12);

    if ([0, 6, 10].includes(s) || (hot && s === 13)) this.tone(m, 150, 42, t, 0.2, 1, 'sine', 0.002);
    if (s === 4 || s === 12) {
      this.hiss(m, 'highpass', 1500, 3400, 0.6, t, 0.14, 0.6);
      this.tone(m, 230, 130, t, 0.1, 0.5, 'triangle');
    }
    if (bar % 4 === 3 && s >= 13) this.hiss(m, 'highpass', 1500, 3000, 0.6, t, 0.07, 0.4);
    if (s % 2 === 0 || hot) this.hiss(m, 'highpass', 7500, 9000, 0.8, t, s % 4 === 2 ? 0.1 : 0.035, s % 4 === 2 ? 0.26 : 0.16);

    const root = [40, 40, 45, 45, 40, 40, 43, 47][bar]!;
    const line: Record<number, number> = { 0: 0, 3: 12, 4: 10, 6: 0, 8: 7, 10: 10, 11: 12, 14: 3 };
    const off = line[s];
    if (off !== undefined) {
      const f = hz(root + off);
      this.tone(m, f, f, t, 0.18, 0.72, 'sawtooth', 0.004);
      this.tone(m, f / 1, f, t, 0.2, 0.7, 'sine', 0.004);
    }
    // Wah guitar chops
    if ([2, 5, 7, 11, 15].includes(s)) {
      for (const n of [0, 3, 7, 10]) this.tone(m, hz(root + 24 + n), hz(root + 24 + n), t, 0.055, 0.1, 'square', 0.002);
      this.hiss(m, 'bandpass', 700, 2200, 5, t, 0.07, 0.3, 0.02);
    }
    // Hook
    const hook = [
      [76, 0, 79, 0, 81, 0, 0, 83, 0, 81, 79, 0, 76, 0, 0, 0],
      [74, 0, 76, 0, 0, 0, 71, 0, 74, 0, 0, 0, 0, 0, 0, 0],
      [76, 0, 79, 0, 81, 0, 0, 86, 0, 83, 81, 0, 79, 0, 81, 0],
      [83, 0, 0, 0, 81, 0, 79, 0, 76, 0, 0, 0, 0, 0, 0, 0],
    ][bar % 4]!;
    const n = hook[s]!;
    if (n && (hot || bar >= 4)) {
      this.tone(m, hz(n) * 0.985, hz(n), t, 0.26, hot ? 0.3 : 0.2, 'triangle', 0.012);
      this.tone(m, hz(n + 12), hz(n + 12), t, 0.12, 0.05, 'square', 0.004);
    }
    if (bar === 0 && s === 0) this.hiss(m, 'highpass', 4200, 6500, 0.5, t, 1, 0.3);
  }
}
