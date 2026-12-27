/** Procedural, original artwork drawn to canvases (no external image assets). */
import * as THREE from 'three';
import {
  inserts, RAMPS, RANK_NAMES, RANK_Y, BLACK_HOLE, LANE_X, DROPS, STANDUPS, SATELLITE, MISSION_TARGETS, walls, TABLE,
  TEXT, currentTable,
} from '../table/layout';
import { drawAbyssPlayfield, drawAbyssBackglassScene } from './abyss-art';
import { drawNeonPlayfield, drawNeonBackglassScene } from './neon-art';
import { drawClockPlayfield, drawClockBackglassScene } from './clock-art';
import { drawEmberPlayfield, drawEmberBackglassScene } from './ember-art';
import type { Theme } from '../game/profile';

export const PF = { x0: -1, x1: 55, y0: -3, y1: 114 }; // playfield texture extents (table units)
export const PF_W = PF.x1 - PF.x0;
export const PF_H = PF.y1 - PF.y0;

export function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function hexToRgba(hex: string, a: number) {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
}

export function shapePath(g: CanvasRenderingContext2D, shape: string, s: number) {
  g.beginPath();
  switch (shape) {
    case 'circle':
      g.arc(0, 0, s, 0, Math.PI * 2);
      break;
    case 'arrow':
      g.moveTo(0, -s * 1.25);
      g.lineTo(s * 0.95, s * 0.2);
      g.lineTo(s * 0.4, s * 0.2);
      g.lineTo(s * 0.4, s * 1.1);
      g.lineTo(-s * 0.4, s * 1.1);
      g.lineTo(-s * 0.4, s * 0.2);
      g.lineTo(-s * 0.95, s * 0.2);
      g.closePath();
      break;
    case 'tri':
      g.moveTo(0, -s * 1.05);
      g.lineTo(s * 0.95, s * 0.7);
      g.lineTo(-s * 0.95, s * 0.7);
      g.closePath();
      break;
    case 'rect':
      g.roundRect(-s * 1.2, -s * 0.6, s * 2.4, s * 1.2, s * 0.25);
      break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? s * 0.45 : s;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      break;
  }
}

/** Paint the playfield artwork of the selected table. */
export function drawPlayfield(theme: Theme, res: number): HTMLCanvasElement {
  if (currentTable.id === 'neon') return drawNeonPlayfield(theme, res);
  if (currentTable.id === 'clockwork') return drawClockPlayfield(theme, res);
  if (currentTable.id === 'ember') return drawEmberPlayfield(theme, res);
  return currentTable.id === 'abyss' ? drawAbyssPlayfield(theme, res) : drawGalacticPlayfield(theme, res);
}

/** Insert lenses: tinted plastic set into the wood, black bezel, white printed outline, gloss highlight. */
export function paintInserts(g: CanvasRenderingContext2D, X: (x: number) => number, Y: (y: number) => number, S: number) {
  for (const ins of inserts) {
    g.save();
    g.translate(X(ins.x), Y(ins.y));
    g.rotate(-ins.rot);
    shapePath(g, ins.shape, ins.size * S * 1.12);
    g.fillStyle = 'rgba(0,0,0,0.85)';
    g.fill();
    shapePath(g, ins.shape, ins.size * S);
    const ig = g.createRadialGradient(-ins.size * S * 0.3, -ins.size * S * 0.35, 0, 0, 0, ins.size * S * 1.25);
    ig.addColorStop(0, hexToRgba(ins.color, 0.75));
    ig.addColorStop(0.6, hexToRgba(ins.color, 0.4));
    ig.addColorStop(1, hexToRgba(ins.color, 0.22));
    g.fillStyle = ig;
    g.fill();
    g.lineWidth = S * 0.12;
    g.strokeStyle = 'rgba(245,245,240,0.85)';
    g.stroke();
    // specular glint on the lens
    g.beginPath();
    g.ellipse(-ins.size * S * 0.3, -ins.size * S * 0.38, ins.size * S * 0.32, ins.size * S * 0.14, -0.5, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fill();
    g.restore();
  }
}

/** Shadowed outline where walls meet the playfield (soft contact AO). */
export function paintWallShadows(g: CanvasRenderingContext2D, X: (x: number) => number, Y: (y: number) => number, S: number) {
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const wd of walls) {
    if (wd.layer !== 0) continue;
    g.lineWidth = (wd.r * 2 + 1.0) * S;
    g.filter = `blur(${S * 0.4}px)`;
    g.beginPath();
    wd.pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.stroke();
  }
  g.filter = 'none';
}

/** Screen-printed playfield lettering: thick black keyline, then the ink colour. */
export function makeLettering(g: CanvasRenderingContext2D, X: (x: number) => number, Y: (y: number) => number, S: number) {
  return (t: string, x: number, y: number, size: number, color: string, rot = 0, align: CanvasTextAlign = 'center', weight = 700, glow = true) => {
    g.save();
    g.translate(X(x), Y(y));
    g.rotate(rot);
    g.font = `${weight} ${size * S}px Orbitron, 'Segoe UI', sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = size * S * (glow ? 0.28 : 0.2);
    g.strokeStyle = 'rgba(0,0,0,0.9)';
    g.strokeText(t, 0, 0);
    g.fillStyle = color;
    g.fillText(t, 0, 0);
    g.restore();
  };
}

function drawGalacticPlayfield(theme: Theme, res: number): HTMLCanvasElement {
  const W = res;
  const H = Math.round((res * PF_H) / PF_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const S = W / PF_W;
  const X = (x: number) => (x - PF.x0) * S;
  const Y = (y: number) => (PF.y1 - y) * S;
  const R = rand(1337);

  // deep space base
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#0a1444');
  base.addColorStop(0.35, mixHex(theme.ambient, '#1c2f86', 0.7));
  base.addColorStop(0.7, mixHex(theme.ambient, '#2a1a78', 0.6));
  base.addColorStop(1, '#0a0f3a');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  // nebula clouds
  g.globalCompositeOperation = 'lighter';
  const neb = [theme.secondary, theme.primary, theme.accent, '#3a1aff', '#ff2a6a'];
  for (let i = 0; i < 46; i++) {
    const x = R() * W, y = R() * H, r = (0.08 + R() * 0.28) * W;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, hexToRgba(neb[i % neb.length], 0.07 + R() * 0.06));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // dust filaments
  for (let i = 0; i < 1400; i++) {
    const x = R() * W, y = R() * H;
    g.fillStyle = hexToRgba(neb[i % 3], 0.025);
    g.beginPath();
    g.arc(x, y, (2 + R() * 10) * (S / 20), 0, Math.PI * 2);
    g.fill();
  }
  // stars
  for (let i = 0; i < 2600; i++) {
    const x = R() * W, y = R() * H;
    const m = R();
    const r = (m > 0.985 ? 2.2 : m > 0.9 ? 1.2 : 0.6) * (S / 18);
    g.fillStyle = `rgba(255,255,255,${0.35 + R() * 0.6})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    if (m > 0.985) {
      const gl = g.createRadialGradient(x, y, 0, x, y, r * 8);
      gl.addColorStop(0, 'rgba(200,230,255,0.35)');
      gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gl;
      g.fillRect(x - r * 8, y - r * 8, r * 16, r * 16);
    }
  }
  g.globalCompositeOperation = 'source-over';

  // ---- cartoon illustrations: flat fills, thick ink outlines, bold highlights ----
  const INK = '#070a1c';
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
  const shine = (x: number, y: number, rx: number, ry: number, rot = -0.5, a = 0.55) => {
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

  // energy crackle radiating out of the black hole
  {
    g.globalCompositeOperation = 'lighter';
    const CR = rand(77);
    for (let k = 0; k < 14; k++) {
      let a = (k / 14) * Math.PI * 2 + CR() * 0.3;
      let x = BLACK_HOLE.x + Math.cos(a) * (BLACK_HOLE.ringR + 1.5);
      let y = BLACK_HOLE.y + Math.sin(a) * (BLACK_HOLE.ringR + 1.5);
      const pts: [number, number][] = [[x, y]];
      const len = 6 + CR() * 10;
      for (let d = 0; d < len; d += 1.2) {
        a += (CR() - 0.5) * 0.9;
        x += Math.cos(a) * 1.2;
        y += Math.sin(a) * 1.2;
        pts.push([x, y]);
      }
      for (const [w, al] of [[0.9, 0.08], [0.45, 0.18], [0.14, 0.55]] as const) {
        g.strokeStyle = `rgba(120,200,255,${al})`;
        g.lineWidth = w * S;
        g.beginPath();
        pts.forEach(([px, py], i) => (i ? g.lineTo(X(px), Y(py)) : g.moveTo(X(px), Y(py))));
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  // ringed cartoon planet at the bottom (behind flippers / apron)
  art(25, -6, -0.12, 1, () => {
    const r = 17;
    const halo = g.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 1.35);
    halo.addColorStop(0, hexToRgba('#ff8a3a', 0.55));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo;
    g.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
    // back half of the ring
    g.beginPath();
    g.ellipse(0, 0, r * 1.55, r * 0.34, 0, Math.PI, Math.PI * 2);
    g.lineWidth = 2.6;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = 1.8;
    g.strokeStyle = '#ffd36a';
    g.stroke();
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    inked(lin(-r, -r, r, r, [[0, '#ffb04a'], [0.5, '#ff6a3a'], [1, '#9a1f6a']]), 0.5);
    g.save();
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.clip();
    for (let i = -4; i <= 4; i++) {
      g.beginPath();
      g.ellipse(0, i * 4.2, r * 1.2, 1.1 + (i % 2 ? 0.5 : 0), 0, 0, Math.PI * 2);
      g.fillStyle = i % 2 ? 'rgba(255,230,160,0.35)' : 'rgba(120,20,80,0.3)';
      g.fill();
    }
    g.beginPath();
    g.arc(r * 0.35, r * 0.25, r * 1.05, 0, Math.PI * 2);
    g.fillStyle = 'rgba(40,0,60,0.35)';
    g.fill();
    g.restore();
    shine(-r * 0.45, -r * 0.55, r * 0.28, r * 0.1, -0.6, 0.45);
    // front half of the ring
    g.beginPath();
    g.ellipse(0, 0, r * 1.55, r * 0.34, 0, 0, Math.PI);
    g.lineWidth = 2.6;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = 1.8;
    g.strokeStyle = '#ffe28a';
    g.stroke();
    g.lineWidth = 0.5;
    g.strokeStyle = '#c47a2a';
    g.beginPath();
    g.ellipse(0, 0, r * 1.45, r * 0.3, 0, 0, Math.PI);
    g.stroke();
  });

  // rocket blasting up-right towards the hyperspace ramp
  art(11.2, 46.5, 0.55, 1, () => {
    // exhaust flame
    for (const [w, l, col] of [[2.4, 7.5, '#ff3b2f'], [1.6, 5.6, '#ff9a2e'], [0.8, 3.6, '#fff2a0']] as const) {
      g.beginPath();
      g.moveTo(-w, 3.6);
      g.quadraticCurveTo(-w * 0.6, 3.6 + l * 0.6, 0, 3.6 + l);
      g.quadraticCurveTo(w * 0.6, 3.6 + l * 0.6, w, 3.6);
      g.closePath();
      g.fillStyle = col;
      g.fill();
    }
    // fins
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.moveTo(sx * 1.5, 0.6);
      g.lineTo(sx * 3.6, 3.4);
      g.lineTo(sx * 3.4, 4.6);
      g.lineTo(sx * 1.5, 3.4);
      g.closePath();
      inked('#e8283c');
    }
    // body
    g.beginPath();
    g.moveTo(0, -6.2);
    g.bezierCurveTo(2.6, -4, 2.2, 1.5, 1.7, 3.8);
    g.lineTo(-1.7, 3.8);
    g.bezierCurveTo(-2.2, 1.5, -2.6, -4, 0, -6.2);
    g.closePath();
    inked(lin(-2, 0, 2, 0, [[0, '#9aa6c8'], [0.35, '#f4f7ff'], [1, '#7a86aa']]));
    // nose cone
    g.save();
    g.clip();
    g.fillStyle = '#e8283c';
    g.fillRect(-3, -7, 6, 3.2);
    g.fillRect(-3, 2.8, 6, 1.2);
    g.restore();
    g.beginPath();
    g.moveTo(0, -6.2);
    g.bezierCurveTo(2.6, -4, 2.2, 1.5, 1.7, 3.8);
    g.lineTo(-1.7, 3.8);
    g.bezierCurveTo(-2.2, 1.5, -2.6, -4, 0, -6.2);
    g.lineWidth = 0.35;
    g.strokeStyle = INK;
    g.stroke();
    // porthole
    g.beginPath();
    g.arc(0, -1.4, 1.05, 0, Math.PI * 2);
    inked('#ffd35a', 0.3);
    g.beginPath();
    g.arc(0, -1.4, 0.7, 0, Math.PI * 2);
    inked(lin(-0.7, -2, 0.7, -0.8, [[0, '#9ff2ff'], [1, '#1a6aff']]), 0.15);
    shine(-0.25, -1.7, 0.28, 0.14, -0.6, 0.8);
    // centre fin
    g.beginPath();
    g.moveTo(-0.35, 1.6);
    g.lineTo(0.35, 1.6);
    g.lineTo(0.35, 4.6);
    g.lineTo(-0.35, 4.6);
    g.closePath();
    inked('#c41e32', 0.25);
    shine(-1.0, -3.4, 0.35, 1.3, 0.15, 0.6);
  });

  // flying saucer with a little green pilot
  art(11.8, 84.5, 0.14, 0.85, () => {
    // tractor beam
    g.beginPath();
    g.moveTo(-1.4, 0.8);
    g.lineTo(-3.6, 6.5);
    g.lineTo(3.6, 6.5);
    g.lineTo(1.4, 0.8);
    g.closePath();
    g.fillStyle = lin(0, 0.8, 0, 6.5, [[0, 'rgba(160,255,120,0.55)'], [1, 'rgba(160,255,120,0)']]);
    g.fill();
    // dome + pilot
    g.beginPath();
    g.ellipse(0, -0.9, 2.3, 2.3, 0, Math.PI, Math.PI * 2);
    g.closePath();
    g.fillStyle = 'rgba(150,230,255,0.55)';
    g.fill();
    g.beginPath();
    g.ellipse(0, -1.5, 1.1, 1.25, 0, 0, Math.PI * 2);
    inked('#6aff5a', 0.25);
    for (const ex of [-0.42, 0.42]) {
      g.beginPath();
      g.ellipse(ex, -1.6, 0.32, 0.45, ex * 0.6, 0, Math.PI * 2);
      g.fillStyle = INK;
      g.fill();
      shine(ex - 0.08, -1.75, 0.09, 0.09, 0, 0.9);
    }
    for (const ax of [-1, 1]) {
      g.beginPath();
      g.moveTo(ax * 0.5, -2.5);
      g.lineTo(ax * 0.9, -3.3);
      g.lineWidth = 0.2;
      g.strokeStyle = INK;
      g.stroke();
      g.beginPath();
      g.arc(ax * 0.9, -3.3, 0.25, 0, Math.PI * 2);
      inked('#ff4ad8', 0.15);
    }
    g.beginPath();
    g.ellipse(0, -0.9, 2.3, 2.3, 0, Math.PI, Math.PI * 2);
    g.lineWidth = 0.3;
    g.strokeStyle = INK;
    g.stroke();
    shine(-1.1, -2.2, 0.55, 0.25, -0.7, 0.6);
    // hull
    g.beginPath();
    g.ellipse(0, 0, 5.2, 1.5, 0, 0, Math.PI * 2);
    inked(lin(0, -1.5, 0, 1.5, [[0, '#f0f4ff'], [0.5, '#a8b4d8'], [1, '#5a6690']]));
    g.beginPath();
    g.ellipse(0, -0.55, 4.2, 0.6, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.fill();
    // running lights
    const lc = ['#ff3b5c', '#ffd35a', '#3ad8ff', '#ffd35a', '#ff3b5c'];
    lc.forEach((col, i) => {
      g.beginPath();
      g.arc(-3.4 + i * 1.7, 0.45, 0.38, 0, Math.PI * 2);
      inked(col, 0.15);
    });
  });

  // cartoon asteroids drifting through the belt
  const rock = (cx: number, cy: number, r: number, seed: number) => {
    const RR = rand(seed);
    art(cx, cy, RR() * 6, 1, () => {
      g.beginPath();
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = r * (0.78 + RR() * 0.3);
        if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath();
      inked(lin(-r, -r, r, r, [[0, '#c89a72'], [0.55, '#8a5a3e'], [1, '#4a2a22']]), 0.3);
      for (let k = 0; k < 3; k++) {
        const a = RR() * Math.PI * 2, d = RR() * r * 0.45, cr = r * (0.14 + RR() * 0.14);
        g.beginPath();
        g.arc(Math.cos(a) * d, Math.sin(a) * d, cr, 0, Math.PI * 2);
        g.fillStyle = 'rgba(40,20,15,0.55)';
        g.fill();
        g.beginPath();
        g.arc(Math.cos(a) * d - cr * 0.2, Math.sin(a) * d - cr * 0.25, cr * 0.7, Math.PI * 0.9, Math.PI * 1.8);
        g.lineWidth = r * 0.06;
        g.strokeStyle = 'rgba(255,220,180,0.5)';
        g.stroke();
      }
      shine(-r * 0.35, -r * 0.4, r * 0.3, r * 0.12, -0.6, 0.4);
    });
  };
  rock(46.6, 58.4, 1.5, 3);
  rock(46.9, 77.0, 2.1, 5);
  rock(38.6, 82.2, 1.3, 9);
  rock(48.6, 88.5, 1.0, 13);

  // comet streaking across the top
  art(21.5, 104.5, -0.28, 1, () => {
    g.globalCompositeOperation = 'lighter';
    for (const [w, col] of [[2.4, 'rgba(90,160,255,0.22)'], [1.5, 'rgba(140,220,255,0.3)'], [0.7, 'rgba(230,250,255,0.5)']] as const) {
      g.beginPath();
      g.moveTo(0, -w);
      g.quadraticCurveTo(-8, -w * 1.6, -16, -w * 0.2);
      g.quadraticCurveTo(-8, w * 1.2, 0, w);
      g.closePath();
      g.fillStyle = col;
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.beginPath();
    g.arc(0, 0, 1.25, 0, Math.PI * 2);
    inked(lin(-1, -1, 1, 1, [[0, '#ffffff'], [1, '#8ad8ff']]), 0.3);
    shine(-0.35, -0.4, 0.4, 0.2, -0.6, 0.9);
  });

  // twinkle sparkles
  const sparkle = (x: number, y: number, r: number, col: string) => {
    g.save();
    g.translate(X(x), Y(y));
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, rr = (i % 2 ? 0.22 : 1) * r * S;
      if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
    g.fillStyle = col;
    g.fill();
    g.restore();
  };
  ([[6.5, 38, 1.0], [30.5, 63.5, 0.7], [14, 82, 0.8], [36, 92, 0.9], [45.5, 50.5, 0.8], [9, 92, 0.6], [29.5, 28.5, 0.7], [34, 104, 0.8]] as const).forEach(
    ([x, y, r], i) => sparkle(x, y, r, i % 2 ? '#fff6c0' : '#c8f0ff'),
  );

  // hull plating seams + rivets
  g.strokeStyle = 'rgba(140,170,255,0.05)';
  g.lineWidth = Math.max(1, S * 0.08);
  for (let y = 6; y < 112; y += 9) {
    g.beginPath();
    g.moveTo(X(0), Y(y));
    g.lineTo(X(54), Y(y + 3));
    g.stroke();
  }
  for (let x = 4; x < 54; x += 12) {
    g.beginPath();
    g.moveTo(X(x), Y(0));
    g.lineTo(X(x + 2), Y(112));
    g.stroke();
  }
  g.fillStyle = 'rgba(180,200,255,0.12)';
  for (let y = 6; y < 112; y += 9)
    for (let x = 4; x < 54; x += 12) {
      g.beginPath();
      g.arc(X(x + (y / 112) * 2), Y(y + (x / 54) * 3), S * 0.18, 0, Math.PI * 2);
      g.fill();
    }

  // circuitry traces between features
  const trace = (pts: [number, number][], color: string) => {
    g.strokeStyle = hexToRgba(color, 0.32);
    g.lineWidth = S * 0.22;
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.stroke();
    g.fillStyle = hexToRgba(color, 0.6);
    for (const [x, y] of [pts[0], pts[pts.length - 1]]) {
      g.beginPath();
      g.arc(X(x), Y(y), S * 0.4, 0, Math.PI * 2);
      g.fill();
    }
  };
  trace([[25, 54], [25, 50], [19, 46], [16, 43]], RAMPS[0].color);
  trace([[25, 54], [25, 50], [31, 46], [34, 43]], RAMPS[1].color);
  trace([[3, 44], [3, 52], [6, 55]], '#8cff5a');
  trace([[44, 36], [40, 33], [40, 28]], '#ff7a2f');
  trace([[20, 88], [14, 88], [10, 84]], theme.primary);
  trace([[30, 88], [38, 88], [41, 84]], theme.primary);

  // black hole: accretion glow painted (animated layer is rendered on top)
  {
    const cx = X(BLACK_HOLE.x), cy = Y(BLACK_HOLE.y);
    const r = (BLACK_HOLE.ringR + 2.5) * S;
    const bg = g.createRadialGradient(cx, cy, BLACK_HOLE.r * S, cx, cy, r);
    bg.addColorStop(0, 'rgba(0,0,0,1)');
    bg.addColorStop(0.35, hexToRgba('#6a2aff', 0.55));
    bg.addColorStop(0.7, hexToRgba(theme.accent, 0.18));
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bg;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(200,180,255,0.35)';
    g.lineWidth = S * 0.15;
    g.beginPath();
    g.arc(cx, cy, BLACK_HOLE.ringR * S, 0, Math.PI * 2);
    g.stroke();
  }

  // painted lane strips (inlanes/outlanes, plunger lane)
  const strip = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => {
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(240,240,235,0.12)';
    g.lineWidth = (w + 0.3) * S;
    g.beginPath();
    g.moveTo(X(x0), Y(y0));
    g.lineTo(X(x1), Y(y1));
    g.stroke();
    g.strokeStyle = hexToRgba(color, 0.16);
    g.lineWidth = w * S;
    g.stroke();
  };
  strip(2.75, 31, 2.75, 15, 2.4, '#ff3b5c');
  strip(47.45, 31, 47.45, 15, 2.4, '#ff3b5c');
  strip(6.55, 31, 6.55, 24, 2.4, theme.primary);
  strip(43.45, 31, 43.45, 24, 2.4, theme.primary);

  paintInserts(g, X, Y, S);

  // ---- lettering ----
  const text = (t: string, x: number, y: number, size: number, color: string, rot = 0, align: CanvasTextAlign = 'center', weight = 700, glow = true) => {
    g.save();
    g.translate(X(x), Y(y));
    g.rotate(rot);
    g.font = `${weight} ${size * S}px Orbitron, 'Segoe UI', sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    // screen-printed look: thick black keyline, then the ink colour
    g.lineJoin = 'round';
    g.lineWidth = size * S * (glow ? 0.28 : 0.2);
    g.strokeStyle = 'rgba(0,0,0,0.9)';
    g.strokeText(t, 0, 0);
    g.fillStyle = color;
    g.fillText(t, 0, 0);
    g.restore();
  };
  RANK_NAMES.forEach((n, i) => text(n, 26.6, RANK_Y(i), 0.85, '#f2f4ff', 0, 'left', 700, false));
  text('RANK', 23.4, RANK_Y(4), 0.85, '#9fa8ff', -Math.PI / 2, 'center', 700, false);
  text('SHOOT AGAIN', 25, 17.6, 0.9, '#ff7a8f', 0, 'center', 700);
  text('HYPERSPACE', 15.6, 39.8, 1.15, RAMPS[0].color, 0.16);
  text('WORMHOLE', 34.6, 40.4, 1.15, RAMPS[1].color, -0.15);
  text('BLACK HOLE', 25, 71.2, 0.7, '#d8c4ff', 0, 'center', 700);
  MISSION_TARGETS.forEach((m) => text('MISSION', m.cx, 54.6, 0.62, '#ffe08a', 0, 'center', 700, false));
  text('ASTEROID BELT', 37.0, 66, 0.8, '#ffb46a', Math.PI / 2 - 0.12, 'center');
  ['2X', '3X', '4X', '5X', '6X'].forEach((l, i) => text(l, 18.6, 27.0 + i * 2.6, 0.55, '#ffc48a', 0, 'right', 600, false));
  text('BONUS', 20.4, 41.0, 0.55, '#ffc48a', 0, 'center', 700, false);
  text('EXTRA BALL', 19.0, 50.0, 0.62, '#ffcf3a', 0, 'center', 600, false);
  text('SUPER JACKPOT', 31.0, 50.0, 0.62, '#ff7af5', 0, 'center', 600, false);
  text('KICKBACK', 2.6, 20.2, 0.62, '#ffcf3a', 0, 'center', 600, false);
  text('ORBIT', 2.85, 33.4, 0.7, '#8cff5a', 0, 'center', 700, false);
  text('ASTEROID FIELD', 42.3, 43.5, 0.95, '#ff9a5a', Math.PI / 2 - 0.15, 'center');
  text('TARGET PRACTICE', 10.0, 62, 0.95, '#5affc8', -Math.PI / 2, 'center');
  text('SATELLITE', 45.2, 66, 0.8, '#8cff5a', Math.PI / 2, 'center');
  ['N', 'A', 'V'].forEach((l, i) => text(l, LANE_X[i], 96.4, 1.2, '#9fdcff', 0, 'center', 800));
  ['2X', '3X', '4X', '5X'].forEach((l, i) => text(l, 19.8 + i * 3.5, 87.4, 0.6, '#ffe08a', 0, 'center', 600, false));
  text('MISSION', 25, 54.4, 0.0001, '#fff');
  // drop target labels
  DROPS.forEach((d, i) => text(['I', 'II', 'III'][i], d.cx - 4.1, d.cy, 0.55, '#ffb48a', 0, 'center', 600, false));
  void STANDUPS;
  void SATELLITE;

  paintWallShadows(g, X, Y, S);
  void TABLE;
  return c;
}

export function canvasTexture(c: HTMLCanvasElement, srgb = true, aniso = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** subtle surface roughness variation for the waxed playfield */
export function drawRoughness(res: number) {
  const c = document.createElement('canvas');
  c.width = c.height = res;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(70,70,70)';
  g.fillRect(0, 0, res, res);
  const R = rand(77);
  for (let i = 0; i < res * 3; i++) {
    const v = 50 + Math.floor(R() * 60);
    g.strokeStyle = `rgba(${v},${v},${v},0.25)`;
    g.lineWidth = 1;
    const x = R() * res, y = R() * res, l = 4 + R() * 30, a = R() * Math.PI;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixHex(a: string, b: string, t: number) {
  const x = rgbOf(a), y = rgbOf(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** smooth value noise with fractal octaves, values roughly 0..1 */
function valueNoise(seed: number) {
  const R = rand(seed);
  const N = 256;
  const p = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) p[i] = R();
  const at = (x: number, y: number) => p[(y & 255) * N + (x & 255)];
  const n = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let u = x - xi, v = y - yi;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x: number, y: number, oct = 5) => {
    let s = 0, amp = 0.5, f = 1;
    for (let o = 0; o < oct; o++) {
      s += amp * n(x * f + o * 17.3, y * f + o * 9.1);
      f *= 2;
      amp *= 0.5;
    }
    return s / (1 - Math.pow(0.5, oct));
  };
}

/** painted nebula clouds (domain-warped noise), drawn small and scaled up */
function drawNebula(w: number, h: number, theme: Theme) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const fbm = valueNoise(4242);
  const A = rgbOf(theme.primary), B = rgbOf(theme.secondary), C = rgbOf(theme.accent);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x / w) * 4, ny = (y / h) * 2.5;
      const wx = fbm(nx + 1.7, ny + 9.2, 4), wy = fbm(nx + 8.3, ny + 2.8, 4);
      const d = fbm(nx + 2.4 * wx, ny + 2.4 * wy, 5);
      const m = fbm(nx * 0.5 + 3, ny * 0.5 + 7, 3);
      // the clouds sweep diagonally behind the art, lower left to upper right
      const band = Math.exp(-((y / h - 0.95 + 0.7 * (x / w)) ** 2) / 0.09);
      let dens = Math.max(0, (d - 0.4) / 0.6);
      dens = dens * dens * (0.25 + 1.5 * band);
      const hi = Math.max(0, d - 0.68) * 2.2 * band;
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) {
        const col = A[k] + (B[k] - A[k]) * Math.min(1, m * 1.3);
        img.data[i + k] = Math.min(255, col * dens * 1.6 + C[k] * hi + 255 * hi * 0.3);
      }
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function drawBackglass(theme: Theme, scale = 1.5): HTMLCanvasElement {
  const W = 1024, H = 640;
  const c = document.createElement('canvas');
  c.width = W * scale;
  c.height = H * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  const R = rand(99);

  if (currentTable.id === 'abyss') drawAbyssBackglassScene(g, W, H, theme);
  else if (currentTable.id === 'neon') drawNeonBackglassScene(g, W, H, theme);
  else if (currentTable.id === 'clockwork') drawClockBackglassScene(g, W, H, theme);
  else if (currentTable.id === 'ember') drawEmberBackglassScene(g, W, H, theme);
  else {
  // deep space
  const bg = g.createRadialGradient(W * 0.55, H * 0.6, 40, W * 0.5, H * 0.5, W * 0.8);
  bg.addColorStop(0, mixHex(theme.ambient, '#000000', 0.2));
  bg.addColorStop(1, '#010106');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  g.imageSmoothingQuality = 'high';
  g.drawImage(drawNebula(320, 200, theme), 0, 0, W, H);
  // stars: dust, then a few bright ones with flares
  for (let i = 0; i < 900; i++) {
    const a = R() * R();
    g.fillStyle = `rgba(255,255,255,${a})`;
    const s = R() < 0.9 ? 1 : 2;
    g.fillRect(R() * W, R() * H, s, s);
  }
  for (let i = 0; i < 16; i++) {
    const x = R() * W, y = R() * H, s = 3 + R() * 7;
    const col = [theme.primary, '#ffffff', theme.accent][i % 3];
    const gr = g.createRadialGradient(x, y, 0, x, y, s * 3);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.25, hexToRgba(col.startsWith('#') ? col : '#ffffff', 0.35));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - s * 3, y - s * 3, s * 6, s * 6);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x - s * 4, y);
    g.lineTo(x + s * 4, y);
    g.moveTo(x, y - s * 4);
    g.lineTo(x, y + s * 4);
    g.stroke();
  }

  // wormhole the ship is coming out of
  g.save();
  g.translate(118, 560);
  g.scale(1, 0.5);
  const core = g.createRadialGradient(0, 0, 0, 0, 0, 120);
  core.addColorStop(0, 'rgba(255,255,255,0.95)');
  core.addColorStop(0.15, hexToRgba(theme.accent, 0.7));
  core.addColorStop(0.5, hexToRgba(theme.secondary, 0.25));
  core.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = core;
  g.fillRect(-240, -240, 480, 480);
  for (let arm = 0; arm < 7; arm++) {
    const col = [theme.primary, theme.accent, theme.secondary][arm % 3];
    g.strokeStyle = hexToRgba(col, 0.55);
    g.lineWidth = 2.5;
    g.beginPath();
    for (let r = 8; r < 210; r += 3) {
      const a = (arm / 7) * Math.PI * 2 + r * 0.03;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (r === 8) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
  }
  g.restore();
  g.globalCompositeOperation = 'source-over';

  // ringed gas giant, partly below the frame
  const px = 830, py = 560, pr = 205;
  const ring = (front: boolean) => {
    g.save();
    g.translate(px, py);
    g.rotate(-0.32);
    for (let k = 0; k < 46; k++) {
      const t = k / 46;
      const rx = pr * (1.3 + 0.62 * t), ry = rx * 0.2;
      const a = (0.25 + 0.55 * Math.abs(Math.sin(k * 1.7) * Math.sin(k * 0.37))) * (t > 0.62 && t < 0.68 ? 0.1 : 1);
      g.strokeStyle = hexToRgba(k % 2 ? theme.accent : '#e8e2d0', a * (front ? 0.9 : 0.55));
      g.lineWidth = 2.6;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      g.stroke();
    }
    g.restore();
  };
  ring(false);
  g.save();
  g.translate(px, py);
  g.beginPath();
  g.arc(0, 0, pr, 0, Math.PI * 2);
  g.clip();
  g.rotate(-0.32);
  const bands = valueNoise(77);
  const c1 = mixHex(theme.secondary, '#000000', 0.25), c2 = mixHex(theme.primary, '#ffffff', 0.15), c3 = mixHex(theme.ambient, '#ffffff', 0.12);
  const stops = [c1, c3, c2, mixHex(theme.accent, '#ffffff', 0.3)];
  for (let y = -pr * 1.2; y < pr * 1.2; y += 1.5) {
    const v = Math.min(0.999, Math.max(0, (bands(y * 0.03, 3.3, 5) - 0.2) / 0.6)) * 3;
    const k = Math.floor(v);
    const shade = 0.75 + 0.5 * bands(y * 0.2, 8.1, 2);
    g.fillStyle = mixHex(mixHex(stops[k], stops[k + 1], v - k), shade > 1 ? '#ffffff' : '#000000', Math.abs(shade - 1) * 0.6);
    // gentle sideways waves so the bands are not ruler straight
    g.beginPath();
    for (let x = -pr * 1.3; x <= pr * 1.3; x += 20) {
      const yy = y + Math.sin(x * 0.02 + y * 0.05) * 1.5;
      if (x === -pr * 1.3) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.lineTo(pr * 1.3, y + 3);
    g.lineTo(-pr * 1.3, y + 3);
    g.fill();
  }
  // storm
  const st = g.createRadialGradient(-60, 70, 0, -60, 70, 44);
  st.addColorStop(0, hexToRgba(theme.accent, 0.8));
  st.addColorStop(0.6, hexToRgba(theme.secondary, 0.4));
  st.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = st;
  g.save();
  g.scale(1.8, 0.7);
  g.fillRect(-120, 40, 120, 140);
  g.restore();
  g.rotate(0.32);
  // lit from the upper left, night side to the right
  const sh = g.createRadialGradient(-pr * 0.6, -pr * 0.45, pr * 0.05, -pr * 0.45, -pr * 0.3, pr * 1.35);
  sh.addColorStop(0, 'rgba(255,255,255,0.25)');
  sh.addColorStop(0.25, 'rgba(0,0,0,0)');
  sh.addColorStop(0.62, 'rgba(0,0,8,0.78)');
  sh.addColorStop(0.85, 'rgba(0,0,8,0.97)');
  sh.addColorStop(1, 'rgba(0,0,8,1)');
  g.fillStyle = sh;
  g.fillRect(-pr, -pr, pr * 2, pr * 2);
  g.restore();
  // atmosphere rim
  g.save();
  g.globalCompositeOperation = 'lighter';
  const atm = g.createRadialGradient(px, py, pr * 0.94, px, py, pr * 1.1);
  atm.addColorStop(0, hexToRgba(theme.primary, 0));
  atm.addColorStop(0.35, hexToRgba(theme.primary, 0.3));
  atm.addColorStop(1, hexToRgba(theme.primary, 0));
  g.fillStyle = atm;
  g.fillRect(px - pr * 1.2, py - pr * 1.2, pr * 2.4, pr * 2.4);
  g.restore();
  ring(true);
  // small moon
  g.save();
  g.translate(560, 520);
  const mg = g.createRadialGradient(-10, -10, 2, 0, 0, 30);
  mg.addColorStop(0, '#d9dbe4');
  mg.addColorStop(0.6, '#6c7080');
  mg.addColorStop(1, '#14151c');
  g.fillStyle = mg;
  g.beginPath();
  g.arc(0, 0, 28, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(20,22,30,0.35)';
  for (const [cx, cy, cr] of [[-8, 4, 6], [9, -9, 4], [6, 12, 3.5], [-14, -10, 3]]) {
    g.beginPath();
    g.arc(cx, cy, cr, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // starfighter, nose to the upper right
  g.save();
  g.translate(360, 445);
  g.rotate(-0.42);
  g.globalCompositeOperation = 'lighter';
  for (const ey of [-30, 30]) {
    const tr = g.createLinearGradient(-150, 0, -470, 0);
    tr.addColorStop(0, hexToRgba(theme.primary, 0.9));
    tr.addColorStop(0.3, hexToRgba(theme.secondary, 0.4));
    tr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = tr;
    g.beginPath();
    g.moveTo(-150, ey - 13);
    g.lineTo(-470, ey);
    g.lineTo(-150, ey + 13);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.beginPath();
    g.moveTo(-150, ey - 4);
    g.lineTo(-300, ey);
    g.lineTo(-150, ey + 4);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  const metal = (y0: number, y1: number) => {
    const m = g.createLinearGradient(0, y0, 0, y1);
    m.addColorStop(0, '#f6f8ff');
    m.addColorStop(0.45, '#aab3c6');
    m.addColorStop(1, '#3c4254');
    return m;
  };
  // wings
  for (const s of [-1, 1]) {
    g.fillStyle = metal(s < 0 ? -125 : 0, s < 0 ? 0 : 125);
    g.beginPath();
    g.moveTo(30, 14 * s);
    g.lineTo(-80, 118 * s);
    g.lineTo(-128, 126 * s);
    g.lineTo(-118, 30 * s);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(10,12,20,0.7)';
    g.lineWidth = 1.5;
    g.stroke();
    // wing stripe and tip light
    g.fillStyle = theme.secondary;
    g.beginPath();
    g.moveTo(-40, 62 * s);
    g.lineTo(-70, 104 * s);
    g.lineTo(-92, 108 * s);
    g.lineTo(-60, 62 * s);
    g.closePath();
    g.fill();
    g.fillStyle = s < 0 ? '#ff4040' : '#40ff80';
    g.beginPath();
    g.arc(-112, 122 * s, 4, 0, Math.PI * 2);
    g.fill();
  }
  // engines
  for (const ey of [-30, 30]) {
    g.fillStyle = metal(ey - 14, ey + 14);
    g.beginPath();
    g.roundRect(-158, ey - 14, 70, 28, 8);
    g.fill();
    const nz = g.createRadialGradient(-158, ey, 0, -158, ey, 14);
    nz.addColorStop(0, '#ffffff');
    nz.addColorStop(0.5, theme.primary);
    nz.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = nz;
    g.beginPath();
    g.arc(-158, ey, 14, 0, Math.PI * 2);
    g.fill();
  }
  // fuselage
  g.beginPath();
  g.moveTo(178, 0);
  g.quadraticCurveTo(90, -30, 20, -32);
  g.lineTo(-120, -34);
  g.quadraticCurveTo(-146, -30, -146, 0);
  g.quadraticCurveTo(-146, 30, -120, 34);
  g.lineTo(20, 32);
  g.quadraticCurveTo(90, 30, 178, 0);
  g.closePath();
  g.fillStyle = metal(-34, 34);
  g.fill();
  g.strokeStyle = 'rgba(10,12,20,0.8)';
  g.lineWidth = 2;
  g.stroke();
  g.save();
  g.clip();
  g.fillStyle = theme.secondary;
  g.fillRect(-150, 8, 330, 7);
  g.fillStyle = hexToRgba(theme.accent, 0.9);
  g.fillRect(-150, 16, 330, 3);
  g.strokeStyle = 'rgba(20,24,36,0.45)';
  g.lineWidth = 1;
  for (const x of [-100, -60, -10, 110]) {
    g.beginPath();
    g.moveTo(x, -40);
    g.lineTo(x + 6, 40);
    g.stroke();
  }
  g.restore();
  // canopy
  const cp = g.createLinearGradient(40, -20, 90, 6);
  cp.addColorStop(0, mixHex(theme.primary, '#ffffff', 0.5));
  cp.addColorStop(0.5, mixHex(theme.primary, '#000000', 0.45));
  cp.addColorStop(1, '#05070e');
  g.fillStyle = cp;
  g.beginPath();
  g.ellipse(70, -6, 46, 14, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#1a1e2a';
  g.lineWidth = 2.5;
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 2.5;
  g.beginPath();
  g.ellipse(70, -6, 36, 8, 0, Math.PI * 1.1, Math.PI * 1.55);
  g.stroke();
  g.restore();

  }

  // title: chrome letters with a dark outline, slanted like screen-printed backglass lettering
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 112px Orbitron, sans-serif';
  const title = TEXT.title;
  const tw = g.measureText(title).width;
  const ts = Math.min(1, 880 / tw);
  g.translate(W / 2, 160);
  g.scale(ts, ts);
  g.transform(1, 0, -0.14, 1, 0, 0);
  g.lineJoin = 'round';
  g.fillStyle = 'rgba(0,0,0,0.65)';
  g.fillText(title, 8, 10);
  g.strokeStyle = '#06070d';
  g.lineWidth = 22;
  g.strokeText(title, 0, 0);
  g.strokeStyle = theme.primary;
  g.shadowColor = theme.primary;
  g.shadowBlur = 24;
  g.lineWidth = 10;
  g.strokeText(title, 0, 0);
  g.shadowBlur = 0;
  const ch = g.createLinearGradient(0, -52, 0, 52);
  ch.addColorStop(0, '#ffffff');
  ch.addColorStop(0.42, '#c7d0e2');
  ch.addColorStop(0.5, '#4b5468');
  ch.addColorStop(0.58, '#8f9bb4');
  ch.addColorStop(1, '#eef3ff');
  g.fillStyle = ch;
  g.fillText(title, 0, 0);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 1.5;
  g.strokeText(title, 0, -1);
  g.restore();

  // ribbon banner
  g.save();
  g.font = '800 34px Orbitron, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const sub = TEXT.subtitle.replace(/ /g, '  ');
  const bw = g.measureText(sub).width + 90, bh = 52, by = 266;
  const bx0 = W / 2 - bw / 2, bx1 = W / 2 + bw / 2;
  const dark = mixHex(theme.secondary, '#000000', 0.55);
  for (const s of [-1, 1]) {
    const x = s < 0 ? bx0 : bx1;
    g.fillStyle = dark;
    g.beginPath();
    g.moveTo(x - 10 * s, by - bh / 2 + 14);
    g.lineTo(x + 70 * s, by - bh / 2 + 14);
    g.lineTo(x + 50 * s, by + 8);
    g.lineTo(x + 70 * s, by + bh / 2 + 14);
    g.lineTo(x - 10 * s, by + bh / 2 + 14);
    g.closePath();
    g.fill();
    g.fillStyle = '#000000';
    g.beginPath();
    g.moveTo(x, by + bh / 2);
    g.lineTo(x + 0 * s, by + bh / 2 + 14);
    g.lineTo(x - 10 * s, by + bh / 2 + 14);
    g.closePath();
    g.fill();
  }
  const rb = g.createLinearGradient(0, by - bh / 2, 0, by + bh / 2);
  rb.addColorStop(0, mixHex(theme.secondary, '#ffffff', 0.25));
  rb.addColorStop(0.5, theme.secondary);
  rb.addColorStop(1, mixHex(theme.secondary, '#000000', 0.35));
  g.fillStyle = rb;
  g.fillRect(bx0, by - bh / 2, bw, bh);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 2;
  g.strokeRect(bx0 + 5, by - bh / 2 + 5, bw - 10, bh - 10);
  g.lineJoin = 'round';
  g.strokeStyle = '#07080f';
  g.lineWidth = 6;
  g.strokeText(sub, W / 2, by + 2);
  g.fillStyle = '#ffffff';
  g.fillText(sub, W / 2, by + 2);
  g.restore();

  // print grain and a soft vignette
  for (let i = 0; i < 6000; i++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    g.fillRect(R() * W, R() * H, 2, 2);
  }
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.65);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);

  // frame: black border, chrome pinstripe, corner studs
  g.strokeStyle = '#05050a';
  g.lineWidth = 28;
  g.strokeRect(0, 0, W, H);
  const pin = g.createLinearGradient(0, 0, W, H);
  pin.addColorStop(0, '#f4f6fb');
  pin.addColorStop(0.5, '#7d8597');
  pin.addColorStop(1, '#e6eaf2');
  g.strokeStyle = pin;
  g.lineWidth = 4;
  g.strokeRect(20, 20, W - 40, H - 40);
  g.strokeStyle = hexToRgba(theme.primary, 0.7);
  g.lineWidth = 1.5;
  g.strokeRect(27, 27, W - 54, H - 54);
  for (const [x, y] of [[20, 20], [W - 20, 20], [20, H - 20], [W - 20, H - 20]]) {
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.fillStyle = pin;
    g.fillRect(-9, -9, 18, 18);
    g.fillStyle = theme.primary;
    g.fillRect(-4, -4, 8, 8);
    g.restore();
  }
  return c;
}

export function drawApron(theme: Theme): HTMLCanvasElement {
  const W = 1024, H = 300;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  // painted steel
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1d2236');
  bg.addColorStop(1, '#0d1020');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const R = rand(31);
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(255,255,255,${R() * 0.03})`;
    g.fillRect(R() * W, R() * H, 2, 2);
  }
  // instruction cards in their slots
  const card = (x: number, lines: string[]) => {
    g.fillStyle = '#05060a';
    g.fillRect(x - 6, 44, 252, 212);
    g.fillStyle = '#f1ede2';
    g.fillRect(x, 50, 240, 200);
    g.fillStyle = theme.secondary;
    g.fillRect(x, 50, 240, 34);
    g.fillStyle = '#ffffff';
    g.font = '800 22px Orbitron, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(lines[0], x + 120, 68);
    g.fillStyle = '#1a1a22';
    g.font = '600 17px Orbitron, sans-serif';
    lines.slice(1).forEach((l, k) => g.fillText(l, x + 120, 112 + k * 30));
  };
  const startsWhat = { galactic: 'STARTS MISSIONS', abyss: 'STARTS DIVES', neon: 'STARTS JOBS', clockwork: 'STARTS MODES', ember: 'STARTS QUESTS' }[currentTable.id];
  const armsWhat = { galactic: 'ASTEROIDS ARM', abyss: 'REEF WALL ARMS', neon: 'BILLBOARDS ARM', clockwork: 'T-I-M-E ARMS', ember: 'F-I-R-E ARMS' }[currentTable.id];
  card(28, ['HOW TO PLAY', TEXT.hole, startsWhat, TEXT.lanes, 'RAISE MULTIPLIER']);
  card(W - 268, ['BONUSES', 'BOTH RAMPS', 'LIGHT LOCK', armsWhat, 'KICKBACK']);
  // centre logo, screen-printed
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 58px Orbitron, sans-serif';
  const logoFit = Math.min(1, 430 / g.measureText(TEXT.title).width);
  g.font = `900 ${Math.floor(58 * logoFit)}px Orbitron, sans-serif`;
  g.lineJoin = 'round';
  g.lineWidth = 10;
  g.strokeStyle = '#000';
  g.strokeText(TEXT.title, W / 2, 120);
  const tg = g.createLinearGradient(0, 90, 0, 150);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(1, theme.primary);
  g.fillStyle = tg;
  g.fillText(TEXT.title, W / 2, 120);
  g.font = '700 22px Orbitron, sans-serif';
  g.fillStyle = theme.accent;
  g.fillText(TEXT.subtitle, W / 2, 172);
  // bolts
  g.fillStyle = '#7e8696';
  for (const [x, y] of [[300, 30], [724, 30], [300, 270], [724, 270]]) {
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/** a soft round sprite used by particles and glows */
export function drawGlowSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export function drawBumperCap(color: string): HTMLCanvasElement {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2);
  const k = S / 256;
  g.scale(k, k);
  g.fillStyle = '#0c0c12';
  g.fillRect(-128, -128, 256, 256);
  // translucent coloured field, brightest where the lamp is
  const gr = g.createRadialGradient(0, 0, 6, 0, 0, 122);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.35, color);
  gr.addColorStop(1, hexToRgba(color, 0.55));
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, 122, 0, Math.PI * 2);
  g.fill();
  // sunburst
  g.fillStyle = 'rgba(255,255,255,0.13)';
  for (let i = 0; i < 16; i += 2) {
    const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 1) / 16) * Math.PI * 2;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 104, a0, a1);
    g.closePath();
    g.fill();
  }
  // white rim band with a ring of dots
  g.lineWidth = 16;
  g.strokeStyle = '#f4f2ec';
  g.beginPath();
  g.arc(0, 0, 112, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = color;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    g.beginPath();
    g.arc(Math.cos(a) * 112, Math.sin(a) * 112, 3.5, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  for (const r of [103, 121]) {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  // star with a dark keyline
  g.lineJoin = 'round';
  shapePath(g, 'star', 62);
  g.lineWidth = 9;
  g.strokeStyle = 'rgba(10,10,20,0.85)';
  g.stroke();
  const sg = g.createLinearGradient(0, -62, 0, 62);
  sg.addColorStop(0, '#ffffff');
  sg.addColorStop(1, '#e8e4da');
  g.fillStyle = sg;
  g.fill();
  return c;
}

export function drawStripes(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 8;
  const g = c.getContext('2d')!;
  g.fillStyle = '#111';
  g.fillRect(0, 0, 128, 8);
  for (let i = 0; i < 8; i++) {
    const gr = g.createLinearGradient(i * 16, 0, i * 16 + 16, 0);
    gr.addColorStop(0, '#000');
    gr.addColorStop(0.5, '#fff');
    gr.addColorStop(1, '#000');
    g.fillStyle = gr;
    g.fillRect(i * 16, 0, 16, 8);
  }
  return c;
}

/** soft glowing chevrons for a ramp's light lane: they point along the ramp (+u) */
export function drawChevrons(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 64);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  // a wide dim stroke under a narrow bright one reads as a glowing light
  for (const [w, col] of [[22, '#555'], [11, '#fff']] as const) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(40, 8);
    g.lineTo(84, 32);
    g.lineTo(40, 56);
    g.stroke();
  }
  return c;
}

export function drawSky(theme: Theme): HTMLCanvasElement {
  // a dark arcade: carpet below, ceiling above, out-of-focus lights of other machines in between
  const W = 2048, H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#060504');
  bg.addColorStop(0.45, '#120d0a');
  bg.addColorStop(0.6, '#0d0907');
  bg.addColorStop(1, '#030202');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const R = rand(4242);
  // carpet speckle
  for (let i = 0; i < 9000; i++) {
    const y = H * 0.6 + R() * H * 0.4;
    g.fillStyle = hexToRgba([theme.primary, theme.accent, '#ffb050'][i % 3], 0.04 + R() * 0.05);
    g.fillRect(R() * W, y, 2, 2);
  }
  // bokeh: cabinet lights, marquees and backglasses across the room
  g.globalCompositeOperation = 'lighter';
  const cols = [theme.primary, theme.accent, theme.secondary, '#ffb050', '#ffe6c0', '#ff4a3a'];
  for (let i = 0; i < 120; i++) {
    const x = R() * W, y = H * (0.33 + R() * 0.2), r = 6 + R() * 34;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const col = cols[i % cols.length];
    gr.addColorStop(0, hexToRgba(col, 0.32));
    gr.addColorStop(0.7, hexToRgba(col, 0.22));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // wide marquee glows
  for (let i = 0; i < 14; i++) {
    const x = R() * W, y = H * (0.3 + R() * 0.12), w = 120 + R() * 200, h = 30 + R() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, w);
    gr.addColorStop(0, hexToRgba(cols[(i * 5) % cols.length], 0.12));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - w, y - h * 2, w * 2, h * 4);
  }
  // ceiling tubes
  for (let i = 0; i < 6; i++) {
    const x = (i + 0.5) * (W / 6), y = H * 0.08;
    const gr = g.createRadialGradient(x, y, 0, x, y, 160);
    gr.addColorStop(0, 'rgba(255,240,220,0.18)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - 160, y - 80, 320, 160);
  }
  return c;
}

/** stained plywood grain for the cabinet (tileable along its length) */
export function drawWood(res = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = res;
  c.height = res;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a1a10';
  g.fillRect(0, 0, res, res);
  const R = rand(2024);
  for (let i = 0; i < 160; i++) {
    const y = R() * res;
    const v = R();
    g.strokeStyle = v > 0.5 ? `rgba(90,56,30,${0.15 + R() * 0.25})` : `rgba(12,7,4,${0.2 + R() * 0.3})`;
    g.lineWidth = 1 + R() * 4;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= res; x += 16) g.lineTo(x, y + Math.sin(x * 0.02 + i) * (2 + R() * 2));
    g.stroke();
  }
  return c;
}

/** fine directional streaks: roughness map for brushed steel */
export function drawBrushed(res = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = res;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(80,80,80)';
  g.fillRect(0, 0, res, res);
  const R = rand(555);
  for (let i = 0; i < res * 2; i++) {
    const v = 40 + Math.floor(R() * 110);
    g.fillStyle = `rgba(${v},${v},${v},0.5)`;
    g.fillRect(R() * res, 0, 1, res);
  }
  return c;
}

/** soft diagonal reflections of room lights on the playfield glass (additive) */
export function drawGlassSheen(): HTMLCanvasElement {
  const W = 256, H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const band = (y: number, w: number, a: number) => {
    g.save();
    g.translate(W / 2, y);
    g.rotate(-0.55);
    const gr = g.createLinearGradient(0, -w, 0, w);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.5, `rgba(200,215,235,${a})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(-W, -w, W * 2, w * 2);
    g.restore();
  };
  band(H * 0.22, 26, 0.16);
  band(H * 0.27, 8, 0.12);
  band(H * 0.63, 40, 0.09);
  band(H * 0.7, 10, 0.08);
  // fade toward the edges so the pane never shows a hard border
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createRadialGradient(W / 2, H / 2, W * 0.2, W / 2, H / 2, H * 0.6);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, W, H);
  return c;
}
