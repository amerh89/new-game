/**
 * Original artwork for the second table, "Midnight Trench": a deep-sea dive.
 * Everything is drawn procedurally (no image assets), in the same flat-cartoon
 * style as the first table so both feel like they belong to one game.
 */
import {
  RANK_NAMES, RANK_Y, BLACK_HOLE, LANE_X, DROPS, STANDUPS, SATELLITE, MISSION_TARGETS, BUMPERS, RAMPS, TEXT,
} from '../table/layout';
import type { Theme } from '../game/profile';
import { PF, PF_W, PF_H, rand, hexToRgba, mixHex, paintInserts, paintWallShadows, makeLettering } from './textures';

const INK = '#03101c';

export function drawAbyssPlayfield(theme: Theme, res: number): HTMLCanvasElement {
  const W = res;
  const H = Math.round((res * PF_H) / PF_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const S = W / PF_W;
  const X = (x: number) => (x - PF.x0) * S;
  const Y = (y: number) => (PF.y1 - y) * S;
  const R = rand(4242);

  // water column: lighter teal near the top, inky blue toward the sea floor
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, mixHex(theme.secondary, '#0a5a7a', 0.6));
  base.addColorStop(0.3, mixHex(theme.ambient, '#0b3d63', 0.75));
  base.addColorStop(0.7, mixHex(theme.ambient, '#06243f', 0.7));
  base.addColorStop(1, '#020c18');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  g.globalCompositeOperation = 'lighter';
  // light shafts falling from the surface
  for (let i = 0; i < 7; i++) {
    const x0 = (0.05 + R() * 0.9) * W;
    const w0 = (0.03 + R() * 0.05) * W;
    const tilt = (R() - 0.3) * 0.25 * W;
    const len = (0.45 + R() * 0.35) * H;
    const gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, `rgba(160,240,255,${0.07 + R() * 0.05})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x0 - w0, 0);
    g.lineTo(x0 + w0, 0);
    g.lineTo(x0 + w0 * 2.6 + tilt, len);
    g.lineTo(x0 - w0 * 1.4 + tilt, len);
    g.closePath();
    g.fill();
  }
  // soft glowing plankton clouds
  const glow = [theme.primary, theme.secondary, '#18d6ff', '#6a5cff', theme.accent];
  for (let i = 0; i < 34; i++) {
    const x = R() * W, y = R() * H, r = (0.07 + R() * 0.22) * W;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, hexToRgba(glow[i % glow.length], 0.05 + R() * 0.05));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // caustic ripples: wobbly light net, strongest near the top
  for (let i = 0; i < 260; i++) {
    const x = R() * W;
    const y = Math.pow(R(), 1.7) * H * 0.75;
    const r = (0.4 + R() * 1.4) * S;
    g.strokeStyle = `rgba(170,250,255,${0.05 + (1 - y / H) * 0.07})`;
    g.lineWidth = S * 0.09;
    g.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const rr = r * (0.75 + R() * 0.5);
      const px = x + Math.cos(a) * rr * 1.6, py = y + Math.sin(a) * rr;
      if (k) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.stroke();
  }
  // marine snow
  for (let i = 0; i < 2200; i++) {
    const x = R() * W, y = R() * H;
    const m = R();
    const r = (m > 0.98 ? 1.8 : m > 0.88 ? 1 : 0.5) * (S / 18);
    g.fillStyle = `rgba(210,250,255,${0.2 + R() * 0.45})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

  // ---- cartoon illustrations ----
  const art = (cx: number, cy: number, rot: number, scale: number, fn: () => void) => {
    g.save();
    g.translate(X(cx), Y(cy));
    g.rotate(rot);
    g.scale(S * scale, S * scale);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    fn();
    g.restore();
  };
  const inked = (fill: string | CanvasGradient, lw = 0.35) => {
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = lw;
    g.strokeStyle = INK;
    g.stroke();
  };
  const shine = (x: number, y: number, rx: number, ry: number, rot = -0.5, a = 0.5) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.fill();
  };
  const lin = (x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    return gr;
  };

  // sandy sea floor with rocks along the bottom edge (behind flippers / apron)
  {
    const floor = g.createLinearGradient(0, Y(14), 0, Y(-3));
    floor.addColorStop(0, 'rgba(0,0,0,0)');
    floor.addColorStop(0.35, 'rgba(70,60,40,0.35)');
    floor.addColorStop(1, 'rgba(120,100,60,0.55)');
    g.fillStyle = floor;
    g.beginPath();
    g.moveTo(X(-1), Y(8));
    for (let x = -1; x <= 55; x += 2) g.lineTo(X(x), Y(5 + Math.sin(x * 0.45) * 1.6 + Math.sin(x * 1.3) * 0.6));
    g.lineTo(X(55), Y(-3));
    g.lineTo(X(-1), Y(-3));
    g.closePath();
    g.fill();
  }

  // big friendly octopus peeking up from below the flippers
  art(25, -5.5, 0.06, 1, () => {
    const body = '#ff6f91';
    const dark = '#c2406a';
    // tentacles curling out to both sides
    const tentacle = (dir: number, lift: number, len: number) => {
      g.beginPath();
      g.moveTo(dir * 3, -2);
      g.bezierCurveTo(dir * (5 + len * 0.3), -lift, dir * (6 + len * 0.6), -lift - 3, dir * (4 + len * 0.7), -lift - 5);
      g.bezierCurveTo(dir * (2.5 + len * 0.7), -lift - 6.2, dir * (2 + len * 0.55), -lift - 4, dir * (3.4 + len * 0.55), -lift - 3.6);
      g.bezierCurveTo(dir * (4.6 + len * 0.5), -lift - 2, dir * (3 + len * 0.2), -lift + 1.2, dir * 1.5, 0);
      g.closePath();
      inked(body);
      // suckers
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.arc(dir * (3.6 + len * (0.15 + k * 0.12)), -lift * (0.4 + k * 0.18), 0.35, 0, Math.PI * 2);
        g.fillStyle = '#ffd0dc';
        g.fill();
      }
    };
    tentacle(-1, 2, 9);
    tentacle(1, 2.5, 10);
    tentacle(-1, 6, 4);
    tentacle(1, 6.5, 5);
    // head
    g.beginPath();
    g.ellipse(0, -7, 6.6, 7.6, 0, 0, Math.PI * 2);
    inked(lin(-6, -14, 6, 0, [[0, '#ffa4bd'], [0.55, body], [1, dark]]), 0.4);
    // spots
    for (const [sx, sy, sr] of [[-3, -11, 0.9], [2.6, -12, 0.7], [3.8, -8.5, 0.55], [-4.4, -7.4, 0.5]] as const) {
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fillStyle = dark;
      g.fill();
    }
    // eyes
    for (const ex of [-2.4, 2.4]) {
      g.beginPath();
      g.ellipse(ex, -6, 1.5, 1.8, 0, 0, Math.PI * 2);
      inked('#ffffff', 0.25);
      g.beginPath();
      g.arc(ex + 0.25, -5.6, 0.8, 0, Math.PI * 2);
      g.fillStyle = INK;
      g.fill();
      shine(ex - 0.2, -6.4, 0.35, 0.3, 0, 0.9);
    }
    // smile
    g.beginPath();
    g.arc(0, -3.6, 1.4, 0.15 * Math.PI, 0.85 * Math.PI);
    g.lineWidth = 0.3;
    g.strokeStyle = INK;
    g.stroke();
    shine(-3, -12, 1.6, 0.8, -0.6, 0.35);
  });

  // kelp forest swaying up both side walls
  const kelp = (x: number, y0: number, h: number, phase: number, color: string) => {
    const pts: [number, number][] = [];
    for (let t = 0; t <= 1.0001; t += 0.05) pts.push([x + Math.sin(phase + t * 5) * 1.1 * t, y0 + t * h]);
    g.lineCap = 'round';
    g.strokeStyle = INK;
    g.lineWidth = S * 0.85;
    g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(X(px), Y(py)) : g.moveTo(X(px), Y(py))));
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = S * 0.5;
    g.stroke();
    // leaves
    for (let i = 3; i < pts.length; i += 3) {
      const [px, py] = pts[i];
      const side = i % 2 ? 1 : -1;
      g.save();
      g.translate(X(px), Y(py));
      g.rotate(side * 0.9 - 0.2);
      g.beginPath();
      g.ellipse(side * S * 0.9, 0, S * 1.1, S * 0.42, 0, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
      g.lineWidth = S * 0.12;
      g.strokeStyle = INK;
      g.stroke();
      g.restore();
    }
  };
  kelp(1.4, 2, 34, 0.4, '#2f9d6a');
  kelp(3.6, 4, 24, 2.1, '#3dbb7c');
  kelp(48.8, 3, 30, 1.2, '#2f9d6a');
  kelp(46.8, 6, 18, 3.3, '#3dbb7c');

  // coral heads in the lower corners
  const coral = (cx: number, cy: number, s: number, color: string, seed: number) => {
    const CR = rand(seed);
    const branch = (x: number, y: number, a: number, len: number, depth: number) => {
      const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
      g.lineWidth = Math.max(0.25, 0.25 * depth + 0.15) * S * s;
      g.beginPath();
      g.moveTo(X(x), Y(y));
      g.lineTo(X(x1), Y(y1));
      g.stroke();
      if (depth > 0) {
        branch(x1, y1, a + 0.35 + CR() * 0.3, len * 0.72, depth - 1);
        branch(x1, y1, a - 0.35 - CR() * 0.3, len * 0.72, depth - 1);
      } else {
        g.beginPath();
        g.arc(X(x1), Y(y1), S * s * 0.32, 0, Math.PI * 2);
        g.fill();
      }
    };
    g.lineCap = 'round';
    g.strokeStyle = INK;
    g.fillStyle = INK;
    g.save();
    g.translate(S * 0.12, S * 0.12);
    branch(cx, cy, Math.PI / 2, 2.6 * s, 4);
    g.restore();
    g.strokeStyle = color;
    g.fillStyle = mixHex(color, '#ffffff', 0.35);
    branch(cx, cy, Math.PI / 2, 2.6 * s, 4);
  };
  coral(9.5, 4.5, 1, '#ff7a59', 11);
  coral(40.5, 4, 1.1, '#ffb36b', 12);
  coral(17.5, 2, 0.7, '#ff6f91', 13);

  // little yellow submarine heading up toward the riptide ramp
  art(11.2, 46.5, -0.35, 0.95, () => {
    // headlight beam
    g.beginPath();
    g.moveTo(4.4, -0.6);
    g.lineTo(13, -4.5);
    g.lineTo(13, 3.8);
    g.closePath();
    g.fillStyle = lin(4.4, 0, 13, 0, [[0, 'rgba(255,250,200,0.45)'], [1, 'rgba(255,250,200,0)']]);
    g.fill();
    // propeller
    g.beginPath();
    g.ellipse(-5.8, 0, 0.6, 2, 0, 0, Math.PI * 2);
    inked('#ffd66b', 0.25);
    // tail fins
    g.beginPath();
    g.moveTo(-4, -1.2);
    g.lineTo(-5.4, -3);
    g.lineTo(-3.2, -2.2);
    g.closePath();
    inked('#ff9b54', 0.25);
    g.beginPath();
    g.moveTo(-4, 1.2);
    g.lineTo(-5.4, 3);
    g.lineTo(-3.2, 2.2);
    g.closePath();
    inked('#ff9b54', 0.25);
    // hull
    g.beginPath();
    g.ellipse(0, 0, 5, 2.6, 0, 0, Math.PI * 2);
    inked(lin(0, -2.6, 0, 2.6, [[0, '#fff2a8'], [0.5, '#ffd66b'], [1, '#d99a2b']]));
    // conning tower + periscope
    g.beginPath();
    g.roundRect(-1.4, -4.2, 2.6, 2, 0.5);
    inked('#ffd66b', 0.3);
    g.beginPath();
    g.moveTo(0.4, -4.2);
    g.lineTo(0.4, -5.6);
    g.lineTo(1.6, -5.6);
    g.lineWidth = 0.35;
    g.strokeStyle = INK;
    g.stroke();
    // portholes
    for (const px of [-2.2, 0, 2.2]) {
      g.beginPath();
      g.arc(px, 0.1, 0.75, 0, Math.PI * 2);
      inked('#5fd8ff', 0.22);
      shine(px - 0.2, -0.15, 0.3, 0.18, -0.4, 0.8);
    }
    shine(-1.5, -1.6, 2.2, 0.45, 0, 0.45);
  });

  // anglerfish with a glowing lure near the top
  art(23, 104, 0.1, 0.9, () => {
    // lure glow
    const lg = g.createRadialGradient(6.5, -5.8, 0, 6.5, -5.8, 4);
    lg.addColorStop(0, 'rgba(255,255,190,0.85)');
    lg.addColorStop(0.3, 'rgba(120,255,230,0.35)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg;
    g.fillRect(2.5, -9.8, 8, 8);
    g.beginPath();
    g.moveTo(1, -2.6);
    g.quadraticCurveTo(4, -7.5, 6.5, -5.8);
    g.lineWidth = 0.3;
    g.strokeStyle = INK;
    g.stroke();
    g.beginPath();
    g.arc(6.5, -5.8, 0.7, 0, Math.PI * 2);
    inked('#fffbd0', 0.2);
    // tail
    g.beginPath();
    g.moveTo(-4.2, 0);
    g.lineTo(-7, -2.4);
    g.lineTo(-6.4, 0);
    g.lineTo(-7, 2.4);
    g.closePath();
    inked('#4a3a8a', 0.3);
    // body
    g.beginPath();
    g.ellipse(0, 0, 4.6, 3.3, 0, 0, Math.PI * 2);
    inked(lin(0, -3.3, 0, 3.3, [[0, '#7a68d6'], [1, '#2f2466']]));
    // jaw with teeth
    g.beginPath();
    g.moveTo(1.4, 0.6);
    g.quadraticCurveTo(3.6, 2.8, 4.8, 0.4);
    g.lineTo(1.4, 0.6);
    g.closePath();
    inked('#1a1236', 0.25);
    g.fillStyle = '#ffffff';
    for (let k = 0; k < 4; k++) {
      const tx = 2 + k * 0.75;
      g.beginPath();
      g.moveTo(tx, 0.6);
      g.lineTo(tx + 0.25, 1.3);
      g.lineTo(tx + 0.5, 0.6);
      g.closePath();
      g.fill();
    }
    // eye
    g.beginPath();
    g.arc(1.6, -1.2, 0.9, 0, Math.PI * 2);
    inked('#ffffff', 0.22);
    g.beginPath();
    g.arc(1.85, -1.1, 0.45, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
    shine(-1.4, -1.9, 1.6, 0.5, -0.2, 0.35);
  });

  // a school of small fish crossing the upper right
  {
    const FR = rand(808);
    for (let i = 0; i < 9; i++) {
      const fx = 36 + FR() * 10, fy = 84 + FR() * 13;
      const col = ['#ffd66b', '#35e8ff', '#ff9b54'][i % 3];
      art(fx, fy, -0.15 + FR() * 0.3, 0.42 + FR() * 0.2, () => {
        g.beginPath();
        g.moveTo(-2.2, 0);
        g.lineTo(-3.4, -1.1);
        g.lineTo(-3.4, 1.1);
        g.closePath();
        inked(col, 0.3);
        g.beginPath();
        g.ellipse(0, 0, 2.4, 1.2, 0, 0, Math.PI * 2);
        inked(col, 0.35);
        g.beginPath();
        g.arc(1.3, -0.25, 0.32, 0, Math.PI * 2);
        g.fillStyle = INK;
        g.fill();
        shine(-0.2, -0.5, 1.2, 0.3, 0, 0.45);
      });
    }
  }

  // jellyfish tendrils painted under the bumpers (the caps are 3D on top)
  g.globalCompositeOperation = 'lighter';
  for (const b of BUMPERS.slice(0, 3)) {
    for (let k = -2; k <= 2; k++) {
      g.strokeStyle = hexToRgba(theme.accent, 0.22);
      g.lineWidth = S * 0.22;
      g.beginPath();
      for (let t = 0; t <= 1.0001; t += 0.1) {
        const px = b.x + k * 0.7 + Math.sin(t * 7 + k) * 0.4;
        const py = b.y - b.r * 0.6 - t * 4.5;
        if (t) g.lineTo(X(px), Y(py));
        else g.moveTo(X(px), Y(py));
      }
      g.stroke();
    }
    const gl = g.createRadialGradient(X(b.x), Y(b.y), 0, X(b.x), Y(b.y), (b.r + 3) * S);
    gl.addColorStop(0, hexToRgba(theme.accent, 0.22));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gl;
    g.fillRect(X(b.x) - (b.r + 3) * S, Y(b.y) - (b.r + 3) * S, (b.r + 3) * 2 * S, (b.r + 3) * 2 * S);
  }
  g.globalCompositeOperation = 'source-over';

  // rising bubble trails
  const bubbles = (x: number, y0: number, y1: number, seed: number) => {
    const BR = rand(seed);
    for (let y = y0; y < y1; y += 1.2 + BR() * 2) {
      const r = (0.25 + BR() * 0.55) * S;
      const px = X(x + Math.sin(y * 0.7) * 0.8), py = Y(y);
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(200,250,255,0.12)';
      g.fill();
      g.lineWidth = S * 0.08;
      g.strokeStyle = 'rgba(220,255,255,0.55)';
      g.stroke();
      g.beginPath();
      g.arc(px - r * 0.35, py - r * 0.35, r * 0.25, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fill();
    }
  };
  bubbles(14, 50, 62, 21);
  bubbles(6.5, 64, 80, 23);
  bubbles(26, 92, 102, 24);

  // sonar rings behind the sonar bank
  {
    const s0 = STANDUPS[0], s2 = STANDUPS[STANDUPS.length - 1];
    const cx = X(s0.cx - 1.5), cy = Y((s0.cy + s2.cy) / 2);
    g.strokeStyle = hexToRgba('#7dffb2', 0.18);
    for (let k = 1; k <= 4; k++) {
      g.lineWidth = S * 0.18;
      g.beginPath();
      g.arc(cx, cy, k * 2.4 * S, -0.55, 0.55);
      g.stroke();
    }
  }

  // the trench: a swirling whirlpool around the hole (animated layer is rendered on top)
  {
    const cx = X(BLACK_HOLE.x), cy = Y(BLACK_HOLE.y);
    const r = (BLACK_HOLE.ringR + 2.5) * S;
    const bg = g.createRadialGradient(cx, cy, BLACK_HOLE.r * S, cx, cy, r);
    bg.addColorStop(0, 'rgba(0,0,0,1)');
    bg.addColorStop(0.35, hexToRgba('#0a4c8a', 0.7));
    bg.addColorStop(0.7, hexToRgba(theme.primary, 0.16));
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bg;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'lighter';
    for (let arm = 0; arm < 5; arm++) {
      g.strokeStyle = hexToRgba(arm % 2 ? theme.primary : '#9dfcff', 0.28);
      g.lineWidth = S * 0.25;
      g.beginPath();
      for (let t = 0; t <= 1.0001; t += 0.04) {
        const a = (arm / 5) * Math.PI * 2 + t * Math.PI * 1.6;
        const rr = (BLACK_HOLE.r + 0.6 + t * (BLACK_HOLE.ringR + 1.2 - BLACK_HOLE.r)) * S;
        const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (t) g.lineTo(px, py);
        else g.moveTo(px, py);
      }
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(160,240,255,0.35)';
    g.lineWidth = S * 0.15;
    g.beginPath();
    g.arc(cx, cy, BLACK_HOLE.ringR * S, 0, Math.PI * 2);
    g.stroke();
  }

  // painted lane strips (inlanes/outlanes)
  const strip = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => {
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(240,250,255,0.12)';
    g.lineWidth = (w + 0.3) * S;
    g.beginPath();
    g.moveTo(X(x0), Y(y0));
    g.lineTo(X(x1), Y(y1));
    g.stroke();
    g.strokeStyle = hexToRgba(color, 0.16);
    g.lineWidth = w * S;
    g.stroke();
  };
  strip(2.75, 31, 2.75, 15, 2.4, '#ff4d6d');
  strip(47.45, 31, 47.45, 15, 2.4, '#ff4d6d');
  strip(6.55, 31, 6.55, 24, 2.4, theme.primary);
  strip(43.45, 31, 43.45, 24, 2.4, theme.primary);

  paintInserts(g, X, Y, S);

  // ---- lettering ----
  const text = makeLettering(g, X, Y, S);
  RANK_NAMES.forEach((n, i) => text(n, 26.6, RANK_Y(i), 0.85, '#effbff', 0, 'left', 700, false));
  text('RANK', 23.4, RANK_Y(4), 0.85, '#8fe8ff', -Math.PI / 2, 'center', 700, false);
  text('SHOOT AGAIN', 25, 17.6, 0.9, '#ff8fa6', 0, 'center', 700);
  text(TEXT.rampL, 15.6, 39.8, 1.15, RAMPS[0].color, 0.16);
  text(TEXT.rampR, 34.6, 40.4, 1.0, RAMPS[1].color, -0.15);
  text(TEXT.hole, BLACK_HOLE.x, BLACK_HOLE.y + 7.2, 0.7, '#bfefff', 0, 'center', 700);
  MISSION_TARGETS.forEach((m) => text('DIVE', m.cx, m.cy - 3.8, 0.62, '#ffd66b', 0, 'center', 700, false));
  ['2X', '3X', '4X', '5X', '6X'].forEach((l, i) => text(l, 18.6, 27.0 + i * 2.6, 0.55, '#ffc48a', 0, 'right', 600, false));
  text('BONUS', 20.4, 41.0, 0.55, '#ffc48a', 0, 'center', 700, false);
  text('EXTRA BALL', 19.0, 50.0, 0.62, '#ffd66b', 0, 'center', 600, false);
  text('SUPER JACKPOT', 31.0, 50.0, 0.62, '#ff8fd0', 0, 'center', 600, false);
  text('KICKBACK', 2.6, 20.2, 0.62, '#ffd66b', 0, 'center', 600, false);
  text(TEXT.orbit, 2.85, 33.4, 0.62, '#7dffb2', 0, 'center', 700, false);
  text(TEXT.dropBank, 42.3, (DROPS[0].cy + DROPS[DROPS.length - 1].cy) / 2, 0.95, '#ff9b7a', Math.PI / 2 - 0.15, 'center');
  text(TEXT.standupBank, 10.0, (STANDUPS[0].cy + STANDUPS[STANDUPS.length - 1].cy) / 2, 0.95, '#7dffb2', -Math.PI / 2, 'center');
  text(TEXT.satellite, 45.4, SATELLITE.cy, 0.8, '#f4e8ff', Math.PI / 2, 'center');
  text('BUBBLES', 37.6, 61, 0.75, '#ff9b54', Math.PI / 2 - 0.06, 'center');
  ['S', 'E', 'A'].forEach((l, i) => text(l, LANE_X[i], 96.4, 1.2, '#9dfcff', 0, 'center', 800));
  ['2X', '3X', '4X', '5X'].forEach((l, i) => text(l, 19.8 + i * 3.5, 87.4, 0.6, '#ffd66b', 0, 'center', 600, false));
  DROPS.forEach((d, i) => text(['I', 'II', 'III'][i], d.cx - 4.1, d.cy, 0.55, '#ffb48a', 0, 'center', 600, false));

  paintWallShadows(g, X, Y, S);
  return c;
}

/** Backglass scene for the deep-sea table; the shared title and ribbon are drawn on top by the caller. */
export function drawAbyssBackglassScene(g: CanvasRenderingContext2D, W: number, H: number, theme: Theme) {
  const R = rand(515);
  // open water, bright near the surface
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, mixHex(theme.secondary, '#1a8fb8', 0.5));
  bg.addColorStop(0.45, mixHex(theme.ambient, '#0b3d63', 0.6));
  bg.addColorStop(1, '#010810');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  g.globalCompositeOperation = 'lighter';
  // light shafts
  for (let i = 0; i < 9; i++) {
    const x0 = R() * W, w0 = 18 + R() * 40, tilt = (R() - 0.3) * 160, len = H * (0.6 + R() * 0.4);
    const gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, `rgba(170,245,255,${0.08 + R() * 0.07})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x0 - w0, 0);
    g.lineTo(x0 + w0, 0);
    g.lineTo(x0 + w0 * 2.4 + tilt, len);
    g.lineTo(x0 - w0 * 1.2 + tilt, len);
    g.closePath();
    g.fill();
  }
  // drifting specks
  for (let i = 0; i < 700; i++) {
    g.fillStyle = `rgba(210,250,255,${R() * R() * 0.8})`;
    const s = R() < 0.92 ? 1 : 2;
    g.fillRect(R() * W, R() * H, s, s);
  }
  g.globalCompositeOperation = 'source-over';

  const ink = (lw = 4) => {
    g.lineWidth = lw;
    g.strokeStyle = INK;
    g.stroke();
  };

  // sea floor silhouette with coral
  g.fillStyle = '#041420';
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 16) g.lineTo(x, H - 70 - Math.sin(x * 0.012) * 26 - Math.sin(x * 0.041) * 10);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  const coral = (x: number, y: number, s: number, color: string, seed: number) => {
    const CR = rand(seed);
    const branch = (bx: number, by: number, a: number, len: number, depth: number) => {
      const x1 = bx + Math.cos(a) * len, y1 = by - Math.sin(a) * len;
      g.lineWidth = (depth + 1.2) * 2.4 * s;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(x1, y1);
      g.stroke();
      if (depth > 0) {
        branch(x1, y1, a + 0.3 + CR() * 0.35, len * 0.72, depth - 1);
        branch(x1, y1, a - 0.3 - CR() * 0.35, len * 0.72, depth - 1);
      }
    };
    g.lineCap = 'round';
    g.strokeStyle = color;
    branch(x, y, Math.PI / 2, 38 * s, 4);
  };
  coral(110, H - 60, 1, '#ff7a59', 31);
  coral(205, H - 75, 0.7, '#ffb36b', 32);
  coral(860, H - 58, 1.1, '#ff6f91', 33);
  coral(950, H - 70, 0.6, '#ff9b54', 34);

  // kelp
  for (const [kx, kh, ph] of [[40, 300, 0.3], [300, 220, 1.7], [720, 260, 2.5], [1000, 320, 0.9]] as const) {
    g.lineCap = 'round';
    g.beginPath();
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const px = kx + Math.sin(ph + t * 5) * 22 * t, py = H - 40 - t * kh;
      if (t) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.lineWidth = 16;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = 10;
    g.strokeStyle = '#2f9d6a';
    g.stroke();
  }

  // jellyfish drifting on the left
  const jelly = (x: number, y: number, s: number, color: string) => {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    g.globalCompositeOperation = 'lighter';
    const gl = g.createRadialGradient(0, 0, 0, 0, 0, 80);
    gl.addColorStop(0, hexToRgba(color, 0.35));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gl;
    g.fillRect(-80, -80, 160, 160);
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = hexToRgba(color, 0.7);
    g.lineWidth = 3;
    for (let k = -3; k <= 3; k++) {
      g.beginPath();
      for (let t = 0; t <= 1.0001; t += 0.1) {
        const px = k * 7 + Math.sin(t * 8 + k) * 6, py = 8 + t * 80;
        if (t) g.lineTo(px, py);
        else g.moveTo(px, py);
      }
      g.stroke();
    }
    g.beginPath();
    g.ellipse(0, 0, 34, 28, 0, Math.PI, 0);
    g.quadraticCurveTo(24, 12, 0, 10);
    g.quadraticCurveTo(-24, 12, -34, 0);
    g.closePath();
    const bell = g.createLinearGradient(0, -28, 0, 10);
    bell.addColorStop(0, mixHex(color, '#ffffff', 0.5));
    bell.addColorStop(1, hexToRgba(color, 0.6));
    g.fillStyle = bell;
    g.fill();
    ink(3);
    g.beginPath();
    g.ellipse(-12, -14, 10, 4, -0.5, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fill();
    g.restore();
  };
  jelly(120, 400, 1, theme.accent);
  jelly(215, 470, 0.6, '#b18cff');
  jelly(940, 360, 0.75, theme.primary);

  // submarine with its headlight on, center stage below the title
  g.save();
  g.translate(560, 450);
  g.rotate(-0.05);
  const beam = g.createLinearGradient(110, 0, 420, 0);
  beam.addColorStop(0, 'rgba(255,250,200,0.5)');
  beam.addColorStop(1, 'rgba(255,250,200,0)');
  g.fillStyle = beam;
  g.beginPath();
  g.moveTo(110, -10);
  g.lineTo(440, -110);
  g.lineTo(440, 110);
  g.closePath();
  g.fill();
  g.lineJoin = 'round';
  // propeller + fins
  g.beginPath();
  g.ellipse(-150, 0, 12, 40, 0, 0, Math.PI * 2);
  g.fillStyle = '#ffd66b';
  g.fill();
  ink();
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(-110, s * 24);
    g.lineTo(-145, s * 66);
    g.lineTo(-88, s * 50);
    g.closePath();
    g.fillStyle = '#ff9b54';
    g.fill();
    ink();
  }
  // hull
  g.beginPath();
  g.ellipse(0, 0, 130, 64, 0, 0, Math.PI * 2);
  const hull = g.createLinearGradient(0, -64, 0, 64);
  hull.addColorStop(0, '#fff2a8');
  hull.addColorStop(0.5, '#ffd66b');
  hull.addColorStop(1, '#c98a22');
  g.fillStyle = hull;
  g.fill();
  ink(6);
  // tower
  g.beginPath();
  g.roundRect(-40, -110, 72, 52, 12);
  g.fillStyle = '#ffd66b';
  g.fill();
  ink(5);
  g.beginPath();
  g.moveTo(8, -110);
  g.lineTo(8, -146);
  g.lineTo(38, -146);
  g.lineWidth = 8;
  g.strokeStyle = INK;
  g.stroke();
  // portholes with a crew silhouette in the middle one
  for (const px of [-62, 0, 62]) {
    g.beginPath();
    g.arc(px, 4, 22, 0, Math.PI * 2);
    g.fillStyle = '#5fd8ff';
    g.fill();
    ink(5);
    if (px === 0) {
      g.beginPath();
      g.arc(0, 2, 8, 0, Math.PI * 2);
      g.fillStyle = 'rgba(3,16,28,0.75)';
      g.fill();
      g.beginPath();
      g.ellipse(0, 22, 13, 9, 0, Math.PI, 0);
      g.fill();
    }
    g.beginPath();
    g.ellipse(px - 7, -4, 7, 4, -0.5, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fill();
  }
  g.beginPath();
  g.ellipse(-30, -38, 70, 10, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.4)';
  g.fill();
  g.restore();

  // bubbles rising from the sub
  for (let i = 0; i < 26; i++) {
    const bx = 380 + R() * 80 - i * 3, by = 420 - i * 15 - R() * 10, br = 3 + R() * 7;
    g.beginPath();
    g.arc(bx, by, br, 0, Math.PI * 2);
    g.fillStyle = 'rgba(200,250,255,0.15)';
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(220,255,255,0.6)';
    g.stroke();
  }

  // a little school of fish in the headlight
  for (let i = 0; i < 7; i++) {
    const fx = 790 + R() * 150, fy = 400 + R() * 120, s = 0.8 + R() * 0.6;
    g.save();
    g.translate(fx, fy);
    g.scale(-s, s);
    g.beginPath();
    g.moveTo(-14, 0);
    g.lineTo(-24, -9);
    g.lineTo(-24, 9);
    g.closePath();
    g.fillStyle = ['#ffd66b', '#35e8ff', '#ff9b54'][i % 3];
    g.fill();
    ink(2.5);
    g.beginPath();
    g.ellipse(0, 0, 16, 9, 0, 0, Math.PI * 2);
    g.fill();
    ink(2.5);
    g.beginPath();
    g.arc(8, -2, 2.4, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
    g.restore();
  }
}
