/** Procedural, original artwork drawn to canvases (no external image assets). */
import * as THREE from 'three';
import {
  inserts, RAMPS, RANK_NAMES, BLACK_HOLE, LANE_X, DROPS, STANDUPS, SATELLITE, walls, TABLE,
} from '../table/layout';
import type { Theme } from '../game/profile';

export const PF = { x0: -1, x1: 55, y0: -3, y1: 114 }; // playfield texture extents (table units)
export const PF_W = PF.x1 - PF.x0;
export const PF_H = PF.y1 - PF.y0;

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function hexToRgba(hex: string, a: number) {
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

export function drawPlayfield(theme: Theme, res: number): HTMLCanvasElement {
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
  base.addColorStop(0, '#04050d');
  base.addColorStop(0.45, theme.ambient);
  base.addColorStop(1, '#020309');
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

  // planet at the bottom (behind flippers / apron)
  {
    const cx = X(25), cy = Y(-6), r = 24 * S;
    const atm = g.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.25);
    atm.addColorStop(0, hexToRgba(theme.primary, 0.45));
    atm.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = atm;
    g.fillRect(cx - r * 1.3, cy - r * 1.3, r * 2.6, r * 2.6);
    const pg = g.createRadialGradient(cx - r * 0.3, cy - r * 0.5, r * 0.1, cx, cy, r);
    pg.addColorStop(0, '#2b3d7a');
    pg.addColorStop(0.6, '#101a3c');
    pg.addColorStop(1, '#05081a');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.clip();
    g.globalAlpha = 0.25;
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = i % 2 ? hexToRgba(theme.primary, 0.5) : hexToRgba(theme.secondary, 0.4);
      g.lineWidth = S * (0.3 + R() * 0.9);
      g.beginPath();
      g.ellipse(cx, cy - r * 0.2 + i * r * 0.1, r * 1.1, r * 0.18, -0.08, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;
  }

  // hull plating seams + rivets
  g.strokeStyle = 'rgba(140,170,255,0.07)';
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

  // insert lenses: tinted plastic set into the wood, black bezel, white printed outline, gloss highlight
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
  RANK_NAMES.forEach((n, i) => text(n, 26.6, 25.5 + i * 3.25, 0.9, '#f2f4ff', 0, 'left', 700, false));
  text('RANK', 23.4, 25.5 + 4 * 3.25, 0.9, '#7f8cff', -Math.PI / 2, 'center', 700, false);
  text('SHOOT AGAIN', 25, 17.6, 0.9, '#ff7a8f', 0, 'center', 700);
  text('HYPERSPACE', 15.6, 39.8, 1.15, RAMPS[0].color, 0.16);
  text('WORMHOLE', 34.6, 40.4, 1.15, RAMPS[1].color, -0.15);
  text('BLACK HOLE', 25, 71.2, 0.7, '#d8c4ff', 0, 'center', 700);
  text('LOCK', 19.4, 57.3, 0.7, '#5affc8', 0, 'center', 600, false);
  text('LOCK', 30.6, 57.3, 0.7, '#5affc8', 0, 'center', 600, false);
  text('EXTRA BALL', 19.0, 50.0, 0.7, '#ffcf3a', 0, 'center', 600, false);
  text('SUPER JACKPOT', 31.0, 50.0, 0.7, '#ff7af5', 0, 'center', 600, false);
  text('KICKBACK', 2.6, 20.2, 0.62, '#ffcf3a', 0, 'center', 600, false);
  text('ORBIT', 2.85, 37.6, 0.75, '#8cff5a', 0, 'center', 700, false);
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

  // chevrons above flippers
  g.strokeStyle = hexToRgba(theme.primary, 0.28);
  g.lineWidth = S * 0.35;
  for (let i = 0; i < 3; i++) {
    const y = 22.5 + i * 1.6;
    g.beginPath();
    g.moveTo(X(22.6), Y(y - 1));
    g.lineTo(X(25), Y(y + 0.2));
    g.lineTo(X(27.4), Y(y - 1));
    g.stroke();
  }

  // shadowed outline where walls meet the playfield (soft contact AO)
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

export function drawBackglass(theme: Theme): HTMLCanvasElement {
  const W = 1024, H = 640;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const R = rand(99);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#02030a');
  bg.addColorStop(1, theme.ambient);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 30; i++) {
    const x = R() * W, y = R() * H, r = 60 + R() * 260;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, hexToRgba([theme.primary, theme.secondary, theme.accent][i % 3], 0.12));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(255,255,255,${R()})`;
    g.fillRect(R() * W, R() * H, 1.5, 1.5);
  }
  g.globalCompositeOperation = 'source-over';
  // planet + ring
  g.save();
  g.translate(W * 0.78, H * 0.62);
  const pg = g.createRadialGradient(-40, -50, 10, 0, 0, 150);
  pg.addColorStop(0, hexToRgba(theme.primary, 1));
  pg.addColorStop(0.5, hexToRgba(theme.secondary, 0.8));
  pg.addColorStop(1, '#05051a');
  g.fillStyle = pg;
  g.beginPath();
  g.arc(0, 0, 150, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = hexToRgba(theme.accent, 0.7);
  g.lineWidth = 6;
  g.beginPath();
  g.ellipse(0, 0, 250, 46, -0.3, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  // ship silhouette
  g.save();
  g.translate(W * 0.24, H * 0.64);
  g.rotate(-0.35);
  g.fillStyle = '#d7e3ff';
  g.beginPath();
  g.moveTo(140, 0);
  g.lineTo(-60, -40);
  g.lineTo(-90, -90);
  g.lineTo(-110, -36);
  g.lineTo(-130, 0);
  g.lineTo(-110, 36);
  g.lineTo(-90, 90);
  g.lineTo(-60, 40);
  g.closePath();
  g.fill();
  const fl = g.createLinearGradient(-130, 0, -260, 0);
  fl.addColorStop(0, hexToRgba(theme.primary, 1));
  fl.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fl;
  g.beginPath();
  g.moveTo(-128, -18);
  g.lineTo(-280, 0);
  g.lineTo(-128, 18);
  g.fill();
  g.restore();
  // title
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 118px Orbitron, sans-serif';
  g.shadowColor = theme.primary;
  g.shadowBlur = 40;
  const tg = g.createLinearGradient(0, 120, 0, 230);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(1, theme.primary);
  g.fillStyle = tg;
  g.fillText('SPACE CADET', W / 2, 170);
  g.font = '700 46px Orbitron, sans-serif';
  g.shadowColor = theme.accent;
  g.fillStyle = theme.accent;
  g.fillText('GALACTIC  REMASTER', W / 2, 262);
  g.shadowBlur = 0;
  g.strokeStyle = hexToRgba(theme.primary, 0.8);
  g.lineWidth = 6;
  g.strokeRect(14, 14, W - 28, H - 28);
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
  card(28, ['HOW TO PLAY', 'BLACK HOLE', 'STARTS MISSIONS', 'NAV LANES', 'RAISE MULTIPLIER']);
  card(W - 268, ['BONUSES', 'BOTH RAMPS', 'LIGHT LOCK', 'ASTEROIDS ARM', 'KICKBACK']);
  // centre logo, screen-printed
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 58px Orbitron, sans-serif';
  g.lineJoin = 'round';
  g.lineWidth = 10;
  g.strokeStyle = '#000';
  g.strokeText('SPACE CADET', W / 2, 120);
  const tg = g.createLinearGradient(0, 90, 0, 150);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(1, theme.primary);
  g.fillStyle = tg;
  g.fillText('SPACE CADET', W / 2, 120);
  g.font = '700 22px Orbitron, sans-serif';
  g.fillStyle = theme.accent;
  g.fillText('GALACTIC REMASTER', W / 2, 172);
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
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.5, color);
  gr.addColorStop(1, '#101020');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  shapePath(g, 'star', 70);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, 116, 0, Math.PI * 2);
  g.stroke();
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
