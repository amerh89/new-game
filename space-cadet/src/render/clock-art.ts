/**
 * Original artwork for the fourth table, "Clockwork Chronicles: The Chrono
 * Engine", drawn from Amer's own layout: a deep blue blueprint with brass,
 * copper and dark wood, gears in the corners, rivets, steam, and dashed
 * shot-flow arrows like the layout drawing. Everything is drawn procedurally.
 */
import {
  RANK_NAMES, RANK_Y, BLACK_HOLE, LANE_X, DROPS, STANDUPS, MISSION_TARGETS, BUMPERS, RAMPS, TEXT,
  SCOOP, PLUNGER, PORTAL, BASH_TOY, CAPTIVE, MINI_FLIPPER, SPINNER, currentTable,
} from '../table/layout';
import type { Theme } from '../game/profile';
import { PF, PF_W, PF_H, rand, hexToRgba, mixHex, paintInserts, paintWallShadows, makeLettering } from './textures';

const BRASS = '#e0aa4f';
const BRASS_DARK = '#8a5a22';
const COPPER = '#d07a3e';
const IVORY = '#f6ead0';
const STEAM = '#bfe9ff';
const AMBER = '#ffb347';
const CYAN = '#6fd6ff';
const PINK = '#ff7ad1';
const YELLOW = '#ffd35a';

type Pt = [number, number];

/** a soft glowing line */
function glowStroke(g: CanvasRenderingContext2D, path: () => void, color: string, width: number, strength = 1, dash?: number[]) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (dash) g.setLineDash(dash);
  const passes: [number, number, string][] = [
    [width * 4, 0.07 * strength, color],
    [width * 2, 0.18 * strength, color],
    [width * 1.1, 0.55 * strength, color],
    [width * 0.5, 0.85 * strength, mixHex(color, '#ffffff', 0.5)],
  ];
  for (const [w, a, col] of passes) {
    g.strokeStyle = hexToRgba(col, Math.min(1, a));
    g.lineWidth = w;
    g.beginPath();
    path();
    g.stroke();
  }
  g.restore();
}

/** a printed brass gear (canvas pixels): teeth, rim, spokes and a hub */
function paintGear(g: CanvasRenderingContext2D, cx: number, cy: number, rOut: number, teeth: number, rot: number, color: string, alpha = 1, spokes = 5) {
  const rIn = rOut * 0.84;
  g.save();
  g.globalAlpha = alpha;
  g.translate(cx, cy);
  g.rotate(rot);
  const metal = g.createRadialGradient(-rOut * 0.3, -rOut * 0.3, rOut * 0.1, 0, 0, rOut);
  metal.addColorStop(0, mixHex(color, '#ffffff', 0.35));
  metal.addColorStop(0.6, color);
  metal.addColorStop(1, mixHex(color, '#000000', 0.45));
  g.fillStyle = metal;
  g.beginPath();
  for (let k = 0; k < teeth; k++) {
    const a0 = (k / teeth) * Math.PI * 2, st = (Math.PI * 2) / teeth;
    const pts: [number, number][] = [[rIn, a0], [rOut, a0 + st * 0.14], [rOut, a0 + st * 0.44], [rIn, a0 + st * 0.58]];
    pts.forEach(([r, a], q) => (k === 0 && q === 0 ? g.moveTo(Math.cos(a) * r, Math.sin(a) * r) : g.lineTo(Math.cos(a) * r, Math.sin(a) * r)));
  }
  g.closePath();
  // cut-outs between the spokes
  for (let k = 0; k < spokes; k++) {
    const a0 = (k / spokes) * Math.PI * 2 + 0.22, a1 = ((k + 1) / spokes) * Math.PI * 2 - 0.22;
    g.moveTo(Math.cos(a0) * rIn * 0.78, Math.sin(a0) * rIn * 0.78);
    g.arc(0, 0, rIn * 0.78, a0, a1);
    g.lineTo(Math.cos(a1) * rIn * 0.34, Math.sin(a1) * rIn * 0.34);
    g.arc(0, 0, rIn * 0.34, a1, a0, true);
    g.closePath();
  }
  g.fill('evenodd');
  g.strokeStyle = hexToRgba(mixHex(color, '#000000', 0.6), 0.8);
  g.lineWidth = Math.max(1, rOut * 0.03);
  g.stroke();
  g.fillStyle = mixHex(color, '#000000', 0.5);
  g.beginPath();
  g.arc(0, 0, rIn * 0.16, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function drawClockPlayfield(theme: Theme, res: number): HTMLCanvasElement {
  const W = res;
  const H = Math.round((res * PF_H) / PF_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const S = W / PF_W;
  const X = (x: number) => (x - PF.x0) * S;
  const Y = (y: number) => (PF.y1 - y) * S;
  const R = rand(1189);

  // deep blueprint blue, a touch lighter in the middle
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#2a5a8c');
  base.addColorStop(0.5, '#2f6398');
  base.addColorStop(1, '#214a74');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  {
    const mid = g.createRadialGradient(X(27), Y(60), 0, X(27), Y(60), 42 * S);
    mid.addColorStop(0, 'rgba(90,150,210,0.22)');
    mid.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mid;
    g.fillRect(0, 0, W, H);
  }
  // a faint blueprint grid
  g.lineWidth = Math.max(1, S * 0.04);
  for (let x = Math.ceil(PF.x0); x <= PF.x1; x++) {
    g.strokeStyle = x % 5 === 0 ? 'rgba(170,205,240,0.14)' : 'rgba(170,205,240,0.05)';
    g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke();
  }
  for (let y = Math.ceil(PF.y0); y <= PF.y1; y++) {
    g.strokeStyle = y % 5 === 0 ? 'rgba(170,205,240,0.14)' : 'rgba(170,205,240,0.05)';
    g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); g.stroke();
  }
  // paper grain
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '0,0,0'},${0.02 + R() * 0.03})`;
    g.fillRect(R() * W, R() * H, S * 0.12, S * 0.12);
  }

  // dark wood and brass trim along the side walls, like the drawing's cabinet edge
  const woodStrip = (x0: number, x1: number) => {
    const wg = g.createLinearGradient(X(x0), 0, X(x1), 0);
    wg.addColorStop(0, '#3b2414');
    wg.addColorStop(0.5, '#6a4022');
    wg.addColorStop(1, '#3b2414');
    g.fillStyle = wg;
    g.fillRect(X(x0), 0, X(x1) - X(x0), H);
    // grain lines
    g.strokeStyle = 'rgba(20,10,4,0.35)';
    g.lineWidth = Math.max(1, S * 0.05);
    for (let k = 0; k < 6; k++) {
      const xx = X(x0) + ((X(x1) - X(x0)) * (k + 0.5)) / 6;
      g.beginPath();
      for (let yy = 0; yy <= H; yy += S * 2) g.lineTo(xx + Math.sin(yy * 0.01 + k) * S * 0.12, yy);
      g.stroke();
    }
    g.fillStyle = BRASS;
    g.fillRect(X(x1) - S * 0.18, 0, S * 0.18, H);
  };
  woodStrip(PF.x0, 1.2);
  woodStrip(48.6, 49.5);

  // brass plates behind the Steam Valve (top left) and the Time Portal (top right), as in the drawing
  const plate = (pts: Pt[]) => {
    g.save();
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.closePath();
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const pg = g.createLinearGradient(X(Math.min(...xs)), Y(Math.max(...ys)), X(Math.max(...xs)), Y(Math.min(...ys)));
    pg.addColorStop(0, '#f0c370');
    pg.addColorStop(0.45, '#c8913f');
    pg.addColorStop(1, '#7a4c1c');
    g.fillStyle = pg;
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = '#5a3510';
    g.lineWidth = 0.25 * S;
    g.stroke();
    g.restore();
    for (const [x, y] of pts) {
      g.fillStyle = '#ffe2a8';
      g.beginPath(); g.arc(X(x + (x < 27 ? 0.6 : -0.6)), Y(y + (y < 95 ? 0.6 : -0.6)), 0.22 * S, 0, Math.PI * 2); g.fill();
    }
  };
  plate([[5.6, 84.6], [11.6, 84.0], [12.4, 90.5], [10.4, 95.6], [6.2, 96.2]]);
  plate([[36.2, 88.2], [44.6, 88.6], [45.4, 95.8], [41.2, 98.8], [36.0, 96.4]]);

  // gears tucked into the corners and along the edges
  const gearAt = (x: number, y: number, r: number, teeth: number, rot: number, col: string, a = 0.85) =>
    paintGear(g, X(x), Y(y), r * S, teeth, rot, col, a);
  gearAt(4.2, 103.5, 3.4, 14, 0.2, BRASS);
  gearAt(8.6, 107.5, 2.2, 10, 0.5, COPPER);
  gearAt(46.5, 104.5, 3.0, 13, 0.4, BRASS);
  gearAt(43.0, 108.5, 1.8, 9, 0.1, COPPER);
  gearAt(3.2, 58, 1.6, 9, 0.3, BRASS_DARK, 0.6);
  gearAt(46.8, 46.5, 2.0, 10, 0.2, BRASS, 0.75);
  gearAt(46.4, 40.6, 1.3, 8, 0.6, COPPER, 0.75);
  gearAt(4.2, 66, 1.2, 8, 0.1, COPPER, 0.6);
  // rivets
  for (let i = 0; i < 44; i++) {
    const side = i % 2;
    const x = side ? 48.3 : 1.6, y = 4 + (i >> 1) * 5;
    if (y > 100) continue;
    g.fillStyle = 'rgba(255,220,150,0.55)';
    g.beginPath(); g.arc(X(x), Y(y), 0.26 * S, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(60,30,10,0.6)';
    g.beginPath(); g.arc(X(x) + 0.08 * S, Y(y) + 0.08 * S, 0.12 * S, 0, Math.PI * 2); g.fill();
  }

  const line = (pts: Pt[]) => () => pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  const circle = (x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2) => () => g.arc(X(x), Y(y), r * S, a0, a1);
  const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): Pt[] => {
    const out: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
  };
  const w = S * 0.22;
  const dash = [S * 1.0, S * 0.8];

  // the Chrono Engine's floor: a big brass dial with hour marks under the clock
  if (BASH_TOY) {
    const { x, y } = BASH_TOY;
    const rr = 9.2;
    const dg = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), rr * S);
    dg.addColorStop(0, 'rgba(255,190,90,0.22)');
    dg.addColorStop(0.7, 'rgba(160,100,40,0.18)');
    dg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dg;
    g.beginPath(); g.arc(X(x), Y(y), rr * S, 0, Math.PI * 2); g.fill();
    glowStroke(g, circle(x, y, 8.9), BRASS, w * 0.45, 0.55);
    glowStroke(g, circle(x, y, 6.3), BRASS, w * 0.3, 0.4);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const r0 = k % 3 === 0 ? 8.0 : 8.4;
      glowStroke(g, line([[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * 8.85, y + Math.sin(a) * 8.85]]), BRASS, w * (k % 3 === 0 ? 0.5 : 0.3), 0.7);
    }
  }

  // the Time Portal: a glowing swirl
  if (PORTAL) {
    const { x, y } = PORTAL;
    const pg = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), 5 * S);
    pg.addColorStop(0, 'rgba(255,200,110,0.4)');
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = pg;
    g.fillRect(X(x) - 5 * S, Y(y) - 5 * S, 10 * S, 10 * S);
    g.globalCompositeOperation = 'source-over';
    for (let k = 0; k < 3; k++) {
      const pts: Pt[] = [];
      for (let t = 0; t <= 1; t += 0.05) {
        const a = k * ((Math.PI * 2) / 3) + t * Math.PI * 1.7;
        const r = PORTAL.r + 0.6 + (1 - t) * 2.2;
        pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      glowStroke(g, line(pts), k === 1 ? '#ffe2a0' : AMBER, w * 0.35, 0.6);
    }
  }

  // the Steam Valve: a brass pipe and puffs of steam
  if (SCOOP) {
    const { x, y } = SCOOP;
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 7; k++) {
      const px = x - 1.2 + R() * 2.4 - k * 0.15, py = y - 2.4 - k * 1.3;
      const r = (1.0 + k * 0.25) * S;
      const sg = g.createRadialGradient(X(px), Y(py), 0, X(px), Y(py), r);
      sg.addColorStop(0, hexToRgba(STEAM, 0.16));
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sg;
      g.fillRect(X(px) - r, Y(py) - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
    glowStroke(g, circle(x, y, SCOOP.r + 1.9), COPPER, w * 0.4, 0.6);
  }

  // the Alchemist: an alchemy circle around the scoop
  {
    const { x, y } = BLACK_HOLE;
    glowStroke(g, circle(x, y, 3.1), PINK, w * 0.35, 0.6);
    const tri = (rot: number): Pt[] => [0, 1, 2, 3].map((k) => {
      const a = rot + (k / 3) * Math.PI * 2;
      return [x + Math.cos(a) * 2.9, y + Math.sin(a) * 2.9];
    });
    glowStroke(g, line(tri(Math.PI / 2)), PINK, w * 0.25, 0.45);
    glowStroke(g, line(tri(-Math.PI / 2)), PINK, w * 0.25, 0.45);
  }

  // gear pop bumpers: a dashed brass ring under each, with a chain between them
  for (const b of BUMPERS) {
    glowStroke(g, circle(b.x, b.y, b.r + 1.8), BRASS, w * 0.35, 0.55, [S * 0.6, S * 0.45]);
    const gl = g.createRadialGradient(X(b.x), Y(b.y), 0, X(b.x), Y(b.y), (b.r + 3.4) * S);
    gl.addColorStop(0, hexToRgba(AMBER, 0.22));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gl;
    g.fillRect(X(b.x) - (b.r + 3.4) * S, Y(b.y) - (b.r + 3.4) * S, (b.r + 3.4) * 2 * S, (b.r + 3.4) * 2 * S);
    g.globalCompositeOperation = 'source-over';
  }

  // the Time Crystal's lane: a cyan glow
  if (CAPTIVE) {
    const { x, y } = CAPTIVE;
    const cg = g.createRadialGradient(X(x), Y(y + 2), 0, X(x), Y(y + 2), 4.5 * S);
    cg.addColorStop(0, 'rgba(140,230,255,0.28)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = cg;
    g.fillRect(X(x) - 4.5 * S, Y(y + 2) - 4.5 * S, 9 * S, 9 * S);
    g.globalCompositeOperation = 'source-over';
  }

  // ---- dashed shot-flow arrows, as in the layout drawing ----
  const arrowHead = (x: number, y: number, ang: number, color: string) => {
    const s = 1.1;
    const pts: Pt[] = [
      [x + Math.cos(ang + 2.6) * s, y + Math.sin(ang + 2.6) * s], [x, y], [x + Math.cos(ang - 2.6) * s, y + Math.sin(ang - 2.6) * s],
    ];
    glowStroke(g, line(pts), color, w * 0.5, 0.9);
  };
  // Chrono Orbit: cyan, up the left and over the top
  {
    const pts = arcPts(27, 86, 24.2, 178, 14, 40);
    glowStroke(g, line([[2.9, 48], [2.9, 86], ...pts]), CYAN, w * 0.4, 0.65, dash);
    const e = pts[pts.length - 1];
    arrowHead(e[0], e[1], -Math.PI / 2 - 0.25, CYAN);
  }
  // ramp entrances: arrows up into the crossover and the flyover
  for (const [r, col] of [[RAMPS[0], COPPER], [RAMPS[1], YELLOW]] as const) {
    const p0 = r.pts[0], p1 = r.pts[4];
    const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    glowStroke(g, line([[p0.x - Math.cos(ang) * 8, p0.y - Math.sin(ang) * 8], [p0.x - Math.cos(ang) * 3, p0.y - Math.sin(ang) * 3]]), col, w * 0.45, 0.75, dash);
    arrowHead(p0.x - Math.cos(ang) * 3, p0.y - Math.sin(ang) * 3, ang, col);
  }
  // mini-flipper shots: yellow dashes up to the H-O-U-R lanes and the Time Portal
  if (MINI_FLIPPER && PORTAL) {
    const fx = MINI_FLIPPER.px + 4.5, fy = MINI_FLIPPER.py - 0.6;
    glowStroke(g, line([[fx, fy], [PORTAL.x - 3.2, PORTAL.y - 1.4]]), YELLOW, w * 0.35, 0.6, dash);
    arrowHead(PORTAL.x - 3.2, PORTAL.y - 1.4, Math.atan2(PORTAL.y - 1.4 - fy, PORTAL.x - 3.2 - fx), YELLOW);
  }
  // plunger: amber dashes up the steam plunger lane
  glowStroke(g, line([[PLUNGER.laneX, 14], [PLUNGER.laneX, 74]]), AMBER, w * 0.4, 0.7, dash);
  arrowHead(PLUNGER.laneX, 76, Math.PI / 2, AMBER);
  // steam gauge on the plunger lane
  {
    const gx = PLUNGER.laneX, gy = 22;
    g.fillStyle = IVORY;
    g.beginPath(); g.arc(X(gx), Y(gy), 1.25 * S, 0, Math.PI * 2); g.fill();
    g.strokeStyle = BRASS;
    g.lineWidth = 0.3 * S;
    g.stroke();
    g.strokeStyle = '#2a1a0c';
    g.lineWidth = 0.1 * S;
    for (let k = 0; k < 9; k++) {
      const a = Math.PI * 0.8 + (k / 8) * Math.PI * 1.4;
      g.beginPath();
      g.moveTo(X(gx) + Math.cos(a) * 0.8 * S, Y(gy) + Math.sin(a) * 0.8 * S);
      g.lineTo(X(gx) + Math.cos(a) * 1.05 * S, Y(gy) + Math.sin(a) * 1.05 * S);
      g.stroke();
    }
    g.strokeStyle = '#c0261c';
    g.lineWidth = 0.14 * S;
    g.beginPath(); g.moveTo(X(gx), Y(gy)); g.lineTo(X(gx) + 0.8 * S, Y(gy) - 0.4 * S); g.stroke();
  }

  // glowing guide strips along the inlanes and outlanes
  const strip = (x0: number, y0: number, x1: number, y1: number, color: string) =>
    glowStroke(g, line([[x0, y0], [x1, y1]]), color, w * 0.35, 0.55);
  strip(2.75, 15, 2.75, 31, '#ff5a3a');
  strip(47.45, 15, 47.45, 31, '#ff5a3a');
  strip(6.55, 24, 6.55, 31, CYAN);
  strip(43.45, 24, 43.45, 31, CYAN);

  // gear spinner marker on the orbit
  gearAt(2.9, SPINNER.ay - 3.2, 1.1, 8, 0.3, BRASS, 0.9);

  paintInserts(g, X, Y, S);

  // ---- lettering ----
  const text = makeLettering(g, X, Y, S);
  RANK_NAMES.forEach((n, i) => text(n, 26.6, RANK_Y(i), 0.74, IVORY, 0, 'left', 700, false));
  text('RANK', 23.4, RANK_Y(4), 0.85, BRASS, -Math.PI / 2, 'center', 700, false);
  text('SHOOT AGAIN', 25, 17.6, 0.9, AMBER, 0, 'center', 700);
  text(TEXT.rampL, RAMPS[0].pts[0].x, RAMPS[0].pts[0].y - 9.6, 0.82, COPPER, 0.05);
  text(TEXT.rampR, RAMPS[1].pts[0].x - 0.3, RAMPS[1].pts[0].y - 10.0, 0.82, YELLOW, -0.02);
  text(TEXT.hole, BLACK_HOLE.x + 0.4, BLACK_HOLE.y - 4.0, 0.7, '#ffc3ea', 0, 'center', 700);
  text('STARTS MODES', BLACK_HOLE.x + 0.4, BLACK_HOLE.y - 5.2, 0.45, '#ffc3ea', 0, 'center', 600, false);
  if (BASH_TOY) text(TEXT.satellite, BASH_TOY.x, BASH_TOY.y - 10.3, 0.62, BRASS, 0, 'center', 700, false);
  if (PORTAL) {
    text(PORTAL.name, PORTAL.x - 0.4, PORTAL.y - 4.3, 0.62, '#ffe2a0', 0, 'center', 700, false);
    text('LOCK · MULTIBALL', PORTAL.x - 0.4, PORTAL.y - 5.4, 0.42, '#ffe2a0', 0, 'center', 600, false);
  }
  if (SCOOP) {
    text(SCOOP.name, SCOOP.x + 0.6, SCOOP.y + 3.6, 0.58, STEAM, 0, 'center', 700, false);
    text('MYSTERY', SCOOP.x + 0.6, SCOOP.y + 2.5, 0.45, STEAM, 0, 'center', 600, false);
  }
  if (CAPTIVE) text(CAPTIVE.name, CAPTIVE.x, CAPTIVE.y - 5.2, 0.55, STEAM, 0, 'center', 700, false);
  if (MINI_FLIPPER) text('UPPER FLIPPER', MINI_FLIPPER.px + 2.8, MINI_FLIPPER.py - 3.4, 0.42, IVORY, -0.5, 'center', 600, false);
  text('GEAR SPINNER', 2.9, SPINNER.ay - 6.4, 0.42, BRASS, Math.PI / 2, 'center', 600, false);
  MISSION_TARGETS.forEach((m, i) => text('MODE', m.cx + (i ? 2.2 : -2.2), m.cy + 2.6, 0.45, YELLOW, 0, 'center', 700, false));
  ['2X', '3X', '4X', '5X', '6X'].forEach((l, i) => text(l, 18.6, 27.0 + i * 2.6, 0.55, '#ffd29a', 0, 'right', 600, false));
  text('BONUS', 20.4, 41.0, 0.55, '#ffd29a', 0, 'center', 700, false);
  const eb = currentTable.insertAt?.extraBall ?? [19, 52];
  const jp = currentTable.insertAt?.jackpot ?? [31, 52];
  text('EXTRA BALL', eb[0], eb[1] - 1.6, 0.48, YELLOW, 0, 'center', 600, false);
  text('SUPER JACKPOT', jp[0], jp[1] - 1.7, 0.46, '#ffb0e4', 0, 'center', 600, false);
  text('STEAM', 2.6, 20.2, 0.5, YELLOW, 0, 'center', 600, false);
  text('KICKBACK', 2.6, 19.1, 0.45, YELLOW, 0, 'center', 600, false);
  text('DANGER', 47.45, 20.2, 0.5, '#ff8a6a', 0, 'center', 600, false);
  text(TEXT.orbit, 2.85, 33.4, 0.48, CYAN, 0, 'center', 700, false);
  // H-O-U-R skill-shot letters above the lanes
  const lt = currentTable.lanes?.letters ?? '';
  LANE_X.forEach((x, i) => {
    const l = lt[i];
    if (!l) return;
    const gl = g.createRadialGradient(X(x), Y(99.6), 0, X(x), Y(99.6), 1.9 * S);
    gl.addColorStop(0, hexToRgba(AMBER, 0.5));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gl;
    g.fillRect(X(x) - 1.9 * S, Y(99.6) - 1.9 * S, 3.8 * S, 3.8 * S);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#2a1608';
    g.beginPath(); g.arc(X(x), Y(99.6), 1.35 * S, 0, Math.PI * 2); g.fill();
    g.strokeStyle = BRASS;
    g.lineWidth = 0.28 * S;
    g.stroke();
    text(l, x, 99.6, 1.4, AMBER, 0, 'center', 900);
  });
  text('SKILL SHOT', 24, 101.9, 0.5, IVORY, 0, 'center', 600, false);
  ['2X', '3X', '4X', '5X'].forEach((l, i) => text(l, 19.8 + i * 3.5, 87.4, 0.55, YELLOW, 0, 'center', 600, false));
  // T-I-M-E glows on the floor beside the drop bank (T at the top); the letters are on the targets too
  const letters = currentTable.bankLetters;
  if (letters) {
    DROPS.forEach((d, i) => {
      const l = letters.drops[i];
      if (!l) return;
      text(l, d.cx + 4.4, d.cy - 0.6, 1.05, IVORY, 0, 'center', 900);
    });
    STANDUPS.forEach((st, i) => {
      const l = letters.standups[i];
      if (!l || st.faceAngle === undefined) return;
      text(l, st.cx + Math.cos(st.faceAngle) * 2.3, st.cy + Math.sin(st.faceAngle) * 2.3 - 0.02, 0.85, '#2a1608', 0, 'center', 900, false);
    });
  }
  text(TEXT.standupBank, BASH_TOY ? BASH_TOY.x : 25, BASH_TOY ? BASH_TOY.y + 10.6 : 70, 0.55, AMBER, 0, 'center', 700, false);

  paintWallShadows(g, X, Y, S);
  return c;
}

/** the Chrono Engine's clock face: ivory, Roman numerals, a little gear train inside */
export function drawClockFace(): HTMLCanvasElement {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const cx = N / 2, cy = N / 2, r = N / 2;
  const bg = g.createRadialGradient(cx - r * 0.2, cy - r * 0.25, r * 0.1, cx, cy, r);
  bg.addColorStop(0, '#fff8e6');
  bg.addColorStop(0.75, IVORY);
  bg.addColorStop(1, '#cdb88c');
  g.fillStyle = bg;
  g.fillRect(0, 0, N, N);
  // a small gear train showing through the middle
  paintGear(g, cx - r * 0.18, cy + r * 0.2, r * 0.26, 12, 0.3, BRASS, 0.55);
  paintGear(g, cx + r * 0.2, cy + r * 0.12, r * 0.18, 9, 0.1, COPPER, 0.55);
  g.strokeStyle = '#3a2410';
  g.lineWidth = r * 0.025;
  g.beginPath(); g.arc(cx, cy, r * 0.93, 0, Math.PI * 2); g.stroke();
  g.lineWidth = r * 0.012;
  g.beginPath(); g.arc(cx, cy, r * 0.7, 0, Math.PI * 2); g.stroke();
  // minute ticks
  for (let k = 0; k < 60; k++) {
    const a = (k / 60) * Math.PI * 2;
    const r0 = k % 5 === 0 ? r * 0.82 : r * 0.87;
    g.lineWidth = k % 5 === 0 ? r * 0.02 : r * 0.008;
    g.beginPath();
    g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
    g.lineTo(cx + Math.sin(a) * r * 0.91, cy - Math.cos(a) * r * 0.91);
    g.stroke();
  }
  const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  g.fillStyle = '#2a1608';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  numerals.forEach((n, k) => {
    const a = (k / 12) * Math.PI * 2;
    g.save();
    g.translate(cx + Math.sin(a) * r * 0.62, cy - Math.cos(a) * r * 0.62);
    g.rotate(a);
    g.font = `700 ${Math.round(r * (n.length > 2 ? 0.14 : 0.17))}px Georgia, 'Times New Roman', serif`;
    g.fillText(n, 0, 0);
    g.restore();
  });
  g.font = `700 ${Math.round(r * 0.075)}px Georgia, serif`;
  g.fillText('CHRONO ENGINE', cx, cy - r * 0.3);
  return c;
}

/** Backglass scene for the Clockwork table; the shared title and ribbon are drawn on top by the caller. */
export function drawClockBackglassScene(g: CanvasRenderingContext2D, W: number, H: number, theme: Theme) {
  void theme;
  const R = rand(4242);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f2236');
  bg.addColorStop(0.6, '#1a3552');
  bg.addColorStop(1, '#2a1a10');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // warm glow behind the clock tower
  const glow = g.createRadialGradient(W * 0.5, H * 0.55, 10, W * 0.5, H * 0.55, W * 0.6);
  glow.addColorStop(0, 'rgba(255,180,90,0.45)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  // big gears turning behind everything
  paintGear(g, W * 0.12, H * 0.32, W * 0.2, 16, 0.2, BRASS_DARK, 0.7);
  paintGear(g, W * 0.9, H * 0.4, W * 0.17, 14, 0.5, BRASS_DARK, 0.7);
  paintGear(g, W * 0.78, H * 0.78, W * 0.12, 11, 0.1, COPPER, 0.8);
  paintGear(g, W * 0.2, H * 0.8, W * 0.1, 10, 0.6, COPPER, 0.8);
  // the clock tower
  const tx = W * 0.5, tw = W * 0.26;
  const tower = g.createLinearGradient(tx - tw / 2, 0, tx + tw / 2, 0);
  tower.addColorStop(0, '#4a2c16');
  tower.addColorStop(0.5, '#7a4a24');
  tower.addColorStop(1, '#4a2c16');
  g.fillStyle = tower;
  g.fillRect(tx - tw / 2, H * 0.42, tw, H * 0.58);
  g.beginPath();
  g.moveTo(tx - tw * 0.62, H * 0.43);
  g.lineTo(tx, H * 0.2);
  g.lineTo(tx + tw * 0.62, H * 0.43);
  g.closePath();
  g.fill();
  // the big clock face on the tower
  const face = drawClockFace();
  const fr = tw * 0.42;
  g.drawImage(face, tx - fr, H * 0.62 - fr, fr * 2, fr * 2);
  g.strokeStyle = BRASS;
  g.lineWidth = fr * 0.12;
  g.beginPath(); g.arc(tx, H * 0.62, fr, 0, Math.PI * 2); g.stroke();
  // steam drifting up
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const x = W * (0.15 + R() * 0.7), y = H * (0.5 + R() * 0.5), r = W * (0.03 + R() * 0.06);
    const sg = g.createRadialGradient(x, y, 0, x, y, r);
    sg.addColorStop(0, hexToRgba(STEAM, 0.12));
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = 'source-over';
}

/** a gear bumper cap: a brass gear printed round a glowing amber bulb */
export function drawGearCap(): HTMLCanvasElement {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a2410';
  g.fillRect(0, 0, N, N);
  paintGear(g, N / 2, N / 2, N * 0.48, 12, 0.2, BRASS, 1, 6);
  const bulb = g.createRadialGradient(N / 2 - 10, N / 2 - 10, 2, N / 2, N / 2, N * 0.2);
  bulb.addColorStop(0, '#fff6d8');
  bulb.addColorStop(0.4, '#ffd27a');
  bulb.addColorStop(1, '#c26a14');
  g.fillStyle = bulb;
  g.beginPath(); g.arc(N / 2, N / 2, N * 0.2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#6a3e14';
  g.lineWidth = 3;
  g.stroke();
  // the filament
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 2.5;
  g.beginPath();
  for (let k = 0; k <= 6; k++) g.lineTo(N / 2 - 18 + k * 6, N / 2 + (k % 2 ? -6 : 6));
  g.stroke();
  return c;
}
