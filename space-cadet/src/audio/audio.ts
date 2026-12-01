/**
 * Procedural audio: every sound and the soundtrack are synthesised live with
 * Web Audio (no audio files), so the game works offline and stays original.
 */
import type { SfxName } from '../game/game';

type Opts = { vol?: number; pan?: number; pitch?: number };

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// A minor cinematic progression: Am - F - C - G  (MIDI roots)
const PROG = [
  { root: 57, chord: [57, 60, 64] },
  { root: 53, chord: [53, 57, 60] },
  { root: 48, chord: [55, 60, 64] },
  { root: 55, chord: [55, 59, 62] },
];
const PROG_B = [
  { root: 50, chord: [50, 53, 57] },
  { root: 53, chord: [53, 57, 60] },
  { root: 57, chord: [57, 60, 64] },
  { root: 52, chord: [52, 56, 59] },
];

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private delay!: DelayNode;
  private delaySend!: GainNode;
  private noise!: AudioBuffer;
  private comp!: DynamicsCompressorNode;
  private roll: { src: AudioBufferSourceNode; bp: BiquadFilterNode; gain: GainNode } | null = null;
  // music layers
  private layers: Record<'pad' | 'bass' | 'drums' | 'lead' | 'hats', GainNode> = {} as never;
  private musicFilter!: BiquadFilterNode;
  private seqTimer: number | null = null;
  private nextStep = 0;
  private step = 0;
  private tempo = 110;
  intensity = 0.5;
  private targetIntensity = 0.5;
  musicVol = 0.6;
  sfxVol = 0.85;
  voiceVol = 0.9;
  voiceOn = true;
  private lastVoice = 0;
  private voice: SpeechSynthesisVoice | null = null;
  private lastPlay = new Map<string, number>();
  private musicPlaying = false;

  /** must be called from a user gesture */
  unlock() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.setup();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.pickVoice();
  }

  private setup() {
    const ctx = this.ctx!;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.comp.connect(this.master).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxVol;
    this.sfxBus.connect(this.comp);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVol * 0.55;
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 6000;
    this.musicFilter.connect(this.musicBus).connect(this.comp);
    // reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.6, 2.2);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.35;
    this.reverbSend.connect(this.reverb).connect(this.comp);
    // tempo delay
    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = (60 / this.tempo) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 2600;
    this.delay.connect(dlp).connect(fb).connect(this.delay);
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 0.25;
    this.delaySend.connect(this.delay);
    dlp.connect(this.musicFilter);
    // noise
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    for (const k of ['pad', 'bass', 'drums', 'lead', 'hats'] as const) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.musicFilter);
      this.layers[k] = g;
    }
    this.layers.pad.connect(this.reverbSend);
    this.layers.lead.connect(this.delaySend);
    this.startRolling();
  }

  private impulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  setVolumes(music: number, sfx: number, voice: number, voiceOn: boolean) {
    this.musicVol = music;
    this.sfxVol = sfx;
    this.voiceVol = voice;
    this.voiceOn = voiceOn;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(music * 0.55, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(sfx, t, 0.05);
  }

  suspend(paused: boolean) {
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
    if (paused) window.speechSynthesis?.cancel();
  }

  // ---------------------------------------------------------------------------
  // primitives
  // ---------------------------------------------------------------------------

  private out(pan = 0, rev = 0): AudioNode {
    const ctx = this.ctx!;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(this.sfxBus);
    if (rev > 0) {
      const s = ctx.createGain();
      s.gain.value = rev;
      p.connect(s).connect(this.reverbSend);
    }
    return p;
  }

  private tone(dest: AudioNode, type: OscillatorType, f0: number, f1: number, t0: number, dur: number, vol: number, attack = 0.002) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  private burst(dest: AudioNode, t0: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 1, freqEnd?: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 1;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.02);
  }

  private fm(dest: AudioNode, t0: number, carrier: number, ratio: number, index: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const c = ctx.createOscillator();
    const m = ctx.createOscillator();
    const mg = ctx.createGain();
    c.frequency.value = carrier;
    m.frequency.value = carrier * ratio;
    mg.gain.setValueAtTime(carrier * index, t0);
    mg.gain.exponentialRampToValueAtTime(1, t0 + dur);
    m.connect(mg).connect(c.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    c.connect(g).connect(dest);
    c.start(t0);
    m.start(t0);
    c.stop(t0 + dur + 0.02);
    m.stop(t0 + dur + 0.02);
  }

  private chord(dest: AudioNode, t0: number, notes: number[], dur: number, vol: number, type: OscillatorType = 'sawtooth', cutoff = 2400) {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff * 0.4, t0);
    f.frequency.exponentialRampToValueAtTime(cutoff, t0 + 0.06);
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.3, t0 + dur);
    f.connect(dest);
    for (const n of notes)
      for (const det of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = NOTE(n);
        o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol / notes.length, t0 + 0.02);
        g.gain.setValueAtTime(vol / notes.length, t0 + dur * 0.6);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g).connect(f);
        o.start(t0);
        o.stop(t0 + dur + 0.05);
      }
  }

  private arp(dest: AudioNode, t0: number, notes: number[], step: number, vol: number, type: OscillatorType = 'triangle', len = 0.25) {
    notes.forEach((n, i) => {
      this.tone(dest, type, NOTE(n), NOTE(n), t0 + i * step, len, vol);
      this.tone(dest, 'sine', NOTE(n + 12), NOTE(n + 12), t0 + i * step, len * 0.8, vol * 0.35);
    });
  }

  // ---------------------------------------------------------------------------
  // sound effects
  // ---------------------------------------------------------------------------

  play(name: SfxName, o: Opts = {}) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // simple voice limiting for rapid repeats
    const last = this.lastPlay.get(name) ?? 0;
    const minGap = name === 'wall' || name === 'rubber' || name === 'rampDrop' ? 0.035 : name === 'spinner' ? 0.025 : 0.012;
    if (now - last < minGap) return;
    this.lastPlay.set(name, now);
    const v = o.vol ?? 1;
    const p = o.pitch ?? 1;
    const t = now + 0.001;
    switch (name) {
      case 'flipperUp': {
        const d = this.out(o.pan, 0.05);
        this.burst(d, t, 0.045, 0.5 * v, 'bandpass', 1900, 1.2);
        this.tone(d, 'sine', 120, 55, t, 0.07, 0.55 * v);
        this.tone(d, 'square', 2600, 1800, t, 0.012, 0.06 * v);
        this.burst(d, t + 0.012, 0.03, 0.2 * v, 'highpass', 4500);
        break;
      }
      case 'flipperDown': {
        const d = this.out(o.pan);
        this.tone(d, 'sine', 95, 60, t, 0.05, 0.25 * v);
        this.burst(d, t, 0.03, 0.12 * v, 'bandpass', 900, 1);
        break;
      }
      case 'flipperHit': {
        const d = this.out(o.pan);
        this.tone(d, 'sine', 240, 110, t, 0.05, 0.4 * v);
        this.burst(d, t, 0.03, 0.25 * v, 'lowpass', 1600);
        break;
      }
      case 'bumper': {
        const d = this.out(o.pan, 0.25);
        this.tone(d, 'sine', 170 * p, 42, t, 0.16, 0.95 * v);
        this.burst(d, t, 0.04, 0.6 * v, 'bandpass', 2600, 0.8);
        this.fm(d, t, 880 * p, 1.41, 3, 0.28, 0.12 * v);
        this.tone(d, 'triangle', 1320 * p, 1320 * p, t + 0.01, 0.12, 0.06 * v);
        break;
      }
      case 'sling': {
        const d = this.out(o.pan, 0.15);
        this.tone(d, 'sine', 260, 70, t, 0.1, 0.75 * v);
        this.burst(d, t, 0.05, 0.45 * v, 'bandpass', 1500, 1);
        this.tone(d, 'square', 1800, 900, t, 0.02, 0.05 * v);
        break;
      }
      case 'wall': {
        const d = this.out(o.pan);
        this.burst(d, t, 0.02, 0.45 * v, 'highpass', 2200);
        this.tone(d, 'sine', 1900 + Math.random() * 400, 1500, t, 0.03, 0.12 * v);
        this.tone(d, 'sine', 300, 180, t, 0.03, 0.15 * v);
        break;
      }
      case 'rampDrop': {
        const d = this.out(o.pan);
        this.burst(d, t, 0.025, 0.3 * v, 'bandpass', 3200, 2);
        this.tone(d, 'triangle', 900, 700, t, 0.03, 0.08 * v);
        break;
      }
      case 'rubber': {
        const d = this.out(o.pan);
        this.tone(d, 'sine', 190, 105, t, 0.05, 0.32 * v);
        this.burst(d, t, 0.025, 0.12 * v, 'lowpass', 1200);
        break;
      }
      case 'ballBall': {
        const d = this.out(o.pan);
        this.tone(d, 'sine', 3100, 2800, t, 0.05, 0.25 * v);
        this.burst(d, t, 0.015, 0.3 * v, 'highpass', 3000);
        break;
      }
      case 'drop': {
        const d = this.out(o.pan, 0.1);
        this.burst(d, t, 0.03, 0.6 * v, 'bandpass', 2400, 1.5);
        this.tone(d, 'square', 420, 110, t, 0.09, 0.12 * v);
        this.tone(d, 'sine', 150, 60, t + 0.02, 0.1, 0.4 * v);
        break;
      }
      case 'dropReset': {
        const d = this.out(0.6);
        for (let i = 0; i < 3; i++) {
          this.burst(d, t + i * 0.03, 0.03, 0.35, 'bandpass', 1800, 1.5);
          this.tone(d, 'sine', 140, 70, t + i * 0.03, 0.05, 0.25);
        }
        break;
      }
      case 'standup': {
        const d = this.out(o.pan, 0.1);
        this.burst(d, t, 0.025, 0.4 * v, 'bandpass', 3000, 2);
        this.tone(d, 'sine', 640 * p, 520 * p, t, 0.08, 0.25 * v);
        break;
      }
      case 'spinner': {
        const d = this.out(o.pan ?? -0.8);
        this.burst(d, t, 0.012, 0.35, 'highpass', 3500);
        this.tone(d, 'square', 1800 * p, 1500 * p, t, 0.015, 0.05);
        break;
      }
      case 'rampEnter': {
        const d = this.out(o.pan, 0.2);
        this.burst(d, t, 0.35, 0.25, 'bandpass', 400, 2, 2400);
        break;
      }
      case 'rampMade': {
        const d = this.out(o.pan, 0.4);
        const base = 72 + (p > 1 ? 2 : 0);
        this.arp(d, t, [base, base + 4, base + 7, base + 12], 0.055, 0.22, 'square', 0.18);
        this.burst(d, t, 0.4, 0.18, 'bandpass', 1500, 3, 6000);
        break;
      }
      case 'orbit': {
        const d = this.out(0, 0.4);
        this.tone(d, 'sine', 300, 1200, t, 0.4, 0.25);
        this.tone(d, 'triangle', 600, 2400, t + 0.05, 0.35, 0.08);
        break;
      }
      case 'lane': {
        const d = this.out(o.pan, 0.2);
        this.tone(d, 'sine', 1320 * p, 990 * p, t, 0.1, 0.22 * v);
        this.tone(d, 'triangle', 2640 * p, 2640 * p, t, 0.05, 0.05 * v);
        break;
      }
      case 'laneComplete': {
        const d = this.out(0, 0.4);
        this.arp(d, t, [76, 79, 83, 88], 0.06, 0.2, 'triangle', 0.3);
        break;
      }
      case 'combo': {
        const d = this.out(0, 0.3);
        this.tone(d, 'square', 880 * p, 1760 * p, t, 0.12, 0.1);
        break;
      }
      case 'holeIn': {
        const d = this.out(0, 0.6);
        this.tone(d, 'sine', 700, 50, t, 0.7, 0.4);
        this.burst(d, t, 0.6, 0.3, 'lowpass', 3000, 1, 120);
        this.fm(d, t, 110, 0.5, 8, 0.8, 0.15);
        break;
      }
      case 'holeOut': {
        const d = this.out(0, 0.3);
        this.tone(d, 'sine', 160, 50, t, 0.12, 0.7);
        this.burst(d, t, 0.25, 0.3, 'bandpass', 500, 2, 3500);
        break;
      }
      case 'plungerPull': {
        const d = this.out(0.9);
        this.burst(d, t, 0.35, 0.12, 'bandpass', 500, 4, 1100);
        break;
      }
      case 'launch': {
        const d = this.out(0.9, 0.2);
        this.burst(d, t, 0.06, 0.55 * v, 'bandpass', 1500, 1);
        this.tone(d, 'sine', 120, 320, t, 0.12, 0.45 * v);
        this.fm(d, t, 300, 2.7, 4, 0.35, 0.08 * v);
        break;
      }
      case 'drain': {
        const d = this.out(0, 0.4);
        this.tone(d, 'triangle', 440, 90, t, 0.9, 0.3);
        this.tone(d, 'sine', 220, 50, t + 0.1, 0.9, 0.3);
        break;
      }
      case 'ballSave': {
        const d = this.out(0, 0.5);
        this.arp(d, t, [67, 71, 74, 79, 83], 0.05, 0.2, 'triangle', 0.3);
        break;
      }
      case 'kickback': {
        const d = this.out(-0.9, 0.3);
        this.tone(d, 'sine', 140, 40, t, 0.2, 0.9 * v);
        this.burst(d, t, 0.08, 0.6 * v, 'bandpass', 1200, 1);
        break;
      }
      case 'nudge': {
        const d = this.out(0);
        this.tone(d, 'sine', 70, 40, t, 0.18, 0.6);
        this.burst(d, t, 0.1, 0.25, 'lowpass', 500);
        break;
      }
      case 'tiltWarn': {
        const d = this.out(0);
        this.tone(d, 'square', 110, 110, t, 0.35, 0.18);
        this.tone(d, 'square', 116, 116, t, 0.35, 0.12);
        break;
      }
      case 'tilt': {
        const d = this.out(0, 0.3);
        this.tone(d, 'sawtooth', 90, 60, t, 1.6, 0.25);
        this.tone(d, 'square', 95, 62, t, 1.6, 0.12);
        break;
      }
      case 'missionStart': {
        const d = this.out(0, 0.5);
        this.tone(d, 'square', 1600, 1600, t, 0.05, 0.08);
        this.tone(d, 'square', 2000, 2000, t + 0.07, 0.05, 0.08);
        this.chord(d, t + 0.15, [57, 64, 69, 72], 0.9, 0.5, 'sawtooth', 2800);
        this.tone(d, 'sine', 110, 55, t + 0.15, 0.5, 0.5);
        break;
      }
      case 'missionComplete': {
        const d = this.out(0, 0.6);
        const seq = [[60, 64, 67], [62, 65, 69], [64, 67, 71], [65, 69, 72, 77]];
        seq.forEach((c, i) => this.chord(d, t + i * 0.16, c, i === 3 ? 1.6 : 0.2, 0.45, 'sawtooth', 3200));
        this.arp(d, t + 0.5, [84, 88, 91, 96], 0.07, 0.12, 'sine', 0.5);
        this.tone(d, 'sine', 130, 65, t + 0.48, 0.6, 0.6);
        break;
      }
      case 'promotion': {
        const d = this.out(0, 0.7);
        const seq = [[55, 62, 67], [57, 64, 69], [60, 67, 72, 76]];
        seq.forEach((c, i) => this.chord(d, t + 0.9 + i * 0.22, c, i === 2 ? 2 : 0.28, 0.4, 'sawtooth', 2600));
        this.fm(d, t + 1.56, 523, 3.5, 2, 1.8, 0.08);
        break;
      }
      case 'missionFail': {
        const d = this.out(0, 0.5);
        this.arp(d, t, [64, 60, 57, 52], 0.14, 0.2, 'sawtooth', 0.35);
        break;
      }
      case 'jackpot': {
        const d = this.out(0, 0.7);
        this.burst(d, t, 0.8, 0.35, 'bandpass', 300, 1, 8000);
        this.chord(d, t + 0.05, [64, 68, 71, 76], 1.2, 0.5, 'sawtooth', 4000);
        this.arp(d, t + 0.1, [88, 91, 95, 100, 103], 0.05, 0.12, 'square', 0.25);
        this.tone(d, 'sine', 90, 40, t, 0.5, 0.8);
        break;
      }
      case 'superJackpot': {
        const d = this.out(0, 0.8);
        this.burst(d, t, 1.4, 0.4, 'bandpass', 200, 1, 9000);
        [[60, 64, 67, 72], [65, 69, 72, 77], [67, 71, 74, 79, 84]].forEach((c, i) => this.chord(d, t + i * 0.25, c, i === 2 ? 2 : 0.3, 0.55, 'sawtooth', 4500));
        this.tone(d, 'sine', 80, 35, t, 0.8, 0.9);
        break;
      }
      case 'extraBall': {
        const d = this.out(0, 0.6);
        this.arp(d, t, [72, 76, 79, 84, 79, 84, 88], 0.08, 0.2, 'triangle', 0.4);
        break;
      }
      case 'multiball': {
        const d = this.out(0, 0.6);
        for (let i = 0; i < 2; i++) this.tone(d, 'sawtooth', 300, 1200, t + i * 0.35, 0.33, 0.12);
        this.chord(d, t + 0.7, [57, 64, 69, 73, 76], 1.4, 0.5, 'sawtooth', 3600);
        this.tone(d, 'sine', 110, 45, t + 0.7, 0.6, 0.7);
        break;
      }
      case 'skillShot': {
        const d = this.out(0, 0.6);
        this.arp(d, t, [84, 88, 91, 96, 100], 0.045, 0.16, 'square', 0.2);
        this.fm(d, t, 1046, 2.01, 1.5, 0.9, 0.08);
        break;
      }
      case 'lock': {
        const d = this.out(0, 0.4);
        this.burst(d, t, 0.06, 0.5, 'bandpass', 900, 1);
        this.tone(d, 'sine', 120, 60, t, 0.15, 0.6);
        this.chord(d, t + 0.12, [62, 69, 74], 0.6, 0.35, 'square', 2400);
        break;
      }
      case 'gate': {
        const d = this.out(o.pan);
        this.tone(d, 'triangle', 2400, 2000, t, 0.04, 0.08);
        break;
      }
      case 'bonusTick': {
        const d = this.out(0);
        this.tone(d, 'square', 1200 * p, 1200 * p, t, 0.04, 0.07);
        break;
      }
      case 'gameOver': {
        const d = this.out(0, 0.7);
        [[69, 72, 76], [65, 69, 72], [64, 67, 71], [57, 60, 64]].forEach((c, i) => this.chord(d, t + i * 0.45, c, i === 3 ? 2.4 : 0.5, 0.35, 'sawtooth', 1800));
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // ball rolling loop
  // ---------------------------------------------------------------------------

  private startRolling() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.value = 300;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(bp).connect(lp).connect(gain).connect(this.sfxBus);
    src.start();
    this.roll = { src, bp, gain };
  }

  /** speed in table units/s; ramp = rolling on plastic ramps */
  setRolling(speed: number, ramp: boolean, pan: number) {
    if (!this.roll || !this.ctx) return;
    const t = this.ctx.currentTime;
    const s = Math.min(1, speed / 420);
    this.roll.gain.gain.setTargetAtTime(s > 0.02 ? 0.05 + s * 0.32 : 0, t, 0.05);
    this.roll.bp.frequency.setTargetAtTime((ramp ? 900 : 180) + s * (ramp ? 1800 : 700), t, 0.05);
    void pan;
  }

  // ---------------------------------------------------------------------------
  // music
  // ---------------------------------------------------------------------------

  startMusic() {
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    this.nextStep = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.seqTimer = window.setInterval(() => this.schedule(), 25);
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.seqTimer !== null) clearInterval(this.seqTimer);
    this.seqTimer = null;
  }

  setIntensity(i: number) {
    this.targetIntensity = i;
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // smooth intensity changes and layer mix
    this.intensity += (this.targetIntensity - this.intensity) * 0.08;
    const I = this.intensity;
    const t = ctx.currentTime;
    const lv = (x: number) => Math.max(0, Math.min(1, x));
    this.layers.pad.gain.setTargetAtTime(0.5 * lv(0.3 + I), t, 0.4);
    this.layers.bass.gain.setTargetAtTime(0.55 * lv(I - 0.3), t, 0.3);
    this.layers.hats.gain.setTargetAtTime(0.3 * lv(I - 0.6), t, 0.3);
    this.layers.drums.gain.setTargetAtTime(0.7 * lv(I - 1.4), t, 0.3);
    this.layers.lead.gain.setTargetAtTime(0.22 * lv(I - 2.2), t, 0.3);
    this.musicFilter.frequency.setTargetAtTime(1400 + I * 2400, t, 0.5);
    this.tempo = I >= 2.8 ? 128 : I >= 1.8 ? 118 : 110;
    this.delay.delayTime.setTargetAtTime((60 / this.tempo) * 0.75, t, 0.2);
    const stepDur = 60 / this.tempo / 4;
    while (this.nextStep < t + 0.14) {
      this.playStep(this.step, this.nextStep, stepDur);
      this.nextStep += stepDur;
      this.step = (this.step + 1) % 128;
    }
  }

  private playStep(step: number, t: number, sd: number) {
    const ctx = this.ctx!;
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const prog = bar >= 4 && this.intensity >= 2 ? PROG_B : PROG;
    const ch = prog[bar % 4];
    // pad: new chord each bar
    if (s === 0) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900 + this.intensity * 500;
      f.Q.value = 2;
      f.connect(this.layers.pad);
      for (const n of [...ch.chord, ch.chord[0] + 12])
        for (const det of [-9, 0, 9]) {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = NOTE(n);
          o.detune.value = det;
          const g = ctx.createGain();
          const dur = sd * 16;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.045, t + dur * 0.3);
          g.gain.linearRampToValueAtTime(0.03, t + dur * 0.85);
          g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
          o.connect(g).connect(f);
          o.start(t);
          o.stop(t + dur * 1.1);
        }
    }
    // bass: driving 8ths
    if (s % 2 === 0) {
      const n = ch.root - 12 + (s % 8 === 6 ? 12 : 0);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = NOTE(n);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1400, t);
      f.frequency.exponentialRampToValueAtTime(220, t + sd * 1.8);
      f.Q.value = 6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sd * 1.9);
      o.connect(f).connect(g).connect(this.layers.bass);
      o.start(t);
      o.stop(t + sd * 2);
    }
    // drums
    if (s % 4 === 0) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.9, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g).connect(this.layers.drums);
      o.start(t);
      o.stop(t + 0.32);
    }
    if (s === 4 || s === 12) {
      this.burst(this.layers.drums, t, 0.18, 0.45, 'bandpass', 1900, 0.7);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g).connect(this.layers.drums);
      o.start(t);
      o.stop(t + 0.12);
    }
    // hats
    const hatEvery = this.intensity >= 2.8 ? 1 : 2;
    if (s % hatEvery === 0) this.burst(this.layers.hats, t, s % 4 === 2 ? 0.07 : 0.03, s % 4 === 2 ? 0.25 : 0.14, 'highpass', 8000);
    // lead arpeggio
    if (this.intensity > 2) {
      const pattern = [0, 1, 2, 3, 2, 1, 0, 2];
      const tones = [...ch.chord.map((n) => n + 12), ch.chord[0] + 24];
      const n = tones[pattern[s % 8] % tones.length];
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = NOTE(n);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 3200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sd * 0.9);
      o.connect(f).connect(g).connect(this.layers.lead);
      o.start(t);
      o.stop(t + sd);
    }
  }

  // ---------------------------------------------------------------------------
  // commander voice
  // ---------------------------------------------------------------------------

  private pickVoice() {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const choose = () => {
      const voices = synth.getVoices().filter((v) => v.lang.startsWith('en'));
      const prefs = ['Google UK English Male', 'Daniel', 'Microsoft Guy', 'Microsoft David', 'Alex', 'Fred', 'Google US English', 'Arthur', 'Oliver'];
      this.voice = prefs.map((p) => voices.find((v) => v.name.includes(p))).find(Boolean) ?? voices[0] ?? null;
    };
    choose();
    synth.onvoiceschanged = choose;
  }

  speak(text: string) {
    if (!this.voiceOn || this.voiceVol <= 0) return;
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    const now = performance.now();
    if (now - this.lastVoice < 700) synth.cancel();
    this.lastVoice = now;
    // radio chirp before transmission
    if (this.ctx && this.ctx.state === 'running') {
      const d = this.out(0, 0.2);
      const t = this.ctx.currentTime;
      this.tone(d, 'square', 1800, 1800, t, 0.04, 0.05);
      this.burst(d, t + 0.04, 0.08, 0.06, 'bandpass', 2500, 3);
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) u.voice = this.voice;
      u.rate = 1.04;
      u.pitch = 0.72;
      u.volume = this.voiceVol;
      synth.speak(u);
    } catch {
      /* speech not available */
    }
  }
}
