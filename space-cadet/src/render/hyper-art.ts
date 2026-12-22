/**
 * Original artwork for the fourth table, "Hyperdrive": a sci-fi space odyssey
 * drawn like a glowing starship blueprint. Deep navy, a fine engineering grid,
 * cyan schematic outlines, orange warning accents and dashed shot-flow arrows.
 * Everything is drawn procedurally (no image assets); the names are made up.
 */
import {
  RANK_NAMES, RANK_Y, BLACK_HOLE, LANE_X, DROPS, STANDUPS, SATELLITE, MISSION_TARGETS, BUMPERS, RAMPS, TEXT,
  SCOOP, PLUNGER, currentTable,
} from '../table/layout';
import type { Theme } from '../game/profile';
import { PF, PF_W, PF_H, rand, hexToRgba, mixHex, paintInserts, paintWallShadows, makeLettering } from './textures';

const CYAN = '#29e3ff';
const PINK = '#ff4fd8';
const ORANGE = '#ff9a2e';
const YELLOW = '#ffd166';
const ICE = '#bff6ff';

type Pt = [number, number];

/** a glowing line: faint wide halo, brighter middle and a pale core */
function glowStroke(g: CanvasRenderingContext2D, path: () => void, color: string, width: number, strength = 1, dash?: number[]) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (dash) g.setLineDash(dash);
  const passes: [number, number, string][] = [
    [width * 5, 0.06 * strength, color],
    [width * 2.4, 0.16 * strength, color],
    [width * 1.2, 0.5 * strength, color],
    [width * 0.55, 0.85 * strength, mixHex(color, '#ffffff', 0.5)],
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

export function drawHyperPlayfield(theme: Theme, res: number): HTMLCanvasElement {
  const W = res;
  const H = Math.round((res * PF_H) / PF_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const S = W / PF_W;
  const X = (x: number) => (x - PF.x0) * S;
  const Y = (y: number) => (PF.y1 - y) * S;
  const R = rand(2468);

  // blueprint navy, a touch lighter in the middle of the playfield
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, mixHex(theme.ambient, '#1c4d8c', 0.75));
  base.addColorStop(0.5, mixHex(theme.ambient, '#17427a', 0.75));
  base.addColorStop(1, mixHex(theme.ambient, '#0c2548', 0.6));
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  {
    const mid = g.createRadialGradient(X(27), Y(58), 0, X(27), Y(58), 40 * S);
    mid.addColorStop(0, 'rgba(60,150,230,0.3)');
    mid.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mid;
    g.fillRect(0, 0, W, H);
  }

  // engineering grid: fine lines every unit, stronger every five
  g.lineWidth = Math.max(1, S * 0.05);
  for (let x = Math.ceil(PF.x0); x <= PF.x1; x++) {
    g.strokeStyle = x % 5 === 0 ? 'rgba(140,210,255,0.3)' : 'rgba(140,210,255,0.12)';
    g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke();
  }
  for (let y = Math.ceil(PF.y0); y <= PF.y1; y++) {
    g.strokeStyle = y % 5 === 0 ? 'rgba(140,210,255,0.3)' : 'rgba(140,210,255,0.12)';
    g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); g.stroke();
  }
  // screw heads and rivets along the edges, like a printed panel
  for (let i = 0; i < 40; i++) {
    const side = i % 2;
    const x = side ? 53.4 : 0.9, y = 4 + (i >> 1) * 5.4;
    if (y > 112) continue;
    g.fillStyle = 'rgba(150,200,240,0.18)';
    g.beginPath(); g.arc(X(x), Y(y), 0.32 * S, 0, Math.PI * 2); g.fill();
  }

  // stars and soft nebula haze, kept faint so the blueprint reads first
  g.globalCompositeOperation = 'lighter';
  const haze = [CYAN, PINK, '#5a6cff', theme.primary, ORANGE];
  for (let i = 0; i < 18; i++) {
    const x = R() * W, y = R() * H, r = (0.08 + R() * 0.2) * W;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, hexToRgba(haze[i % haze.length], 0.05 + R() * 0.05));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 900; i++) {
    const m = R();
    g.fillStyle = `rgba(220,240,255,${0.15 + R() * 0.5})`;
    g.beginPath();
    g.arc(R() * W, R() * H, (m > 0.97 ? 1.6 : m > 0.85 ? 0.9 : 0.45) * (S / 18), 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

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
  const dash = [S * 1.1, S * 0.9];

  // ---- schematic outlines ----
  // the starship hull, drawn as a faint blueprint behind the lower playfield
  {
    const hull: Pt[] = [[25, 50], [31, 44], [33, 34], [31, 22], [27, 17], [23, 17], [19, 22], [17, 34], [19, 44], [25, 50]];
    g.fillStyle = 'rgba(41,227,255,0.05)';
    g.beginPath(); line(hull)(); g.fill();
    glowStroke(g, line(hull), CYAN, w * 0.5, 0.5);
    glowStroke(g, line([[25, 50], [25, 17]]), CYAN, w * 0.3, 0.3, dash);
    // engine bells at the back of the hull
    for (const ex of [22.4, 27.6]) glowStroke(g, circle(ex, 18.2, 1.3), ORANGE, w * 0.4, 0.6);
  }

  // the core lock: a hexagon frame with a cyan core ring
  {
    const H0 = BLACK_HOLE;
    const bg = g.createRadialGradient(X(H0.x), Y(H0.y), H0.r * S, X(H0.x), Y(H0.y), (H0.ringR + 2) * S);
    bg.addColorStop(0, 'rgba(0,0,0,1)');
    bg.addColorStop(0.45, 'rgba(10,40,80,0.85)');
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bg;
    g.beginPath(); g.arc(X(H0.x), Y(H0.y), (H0.ringR + 2) * S, 0, Math.PI * 2); g.fill();
    const hex: Pt[] = [];
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      hex.push([H0.x + Math.cos(a) * (H0.ringR + 0.6), H0.y + Math.sin(a) * (H0.ringR + 0.6)]);
    }
    glowStroke(g, line(hex), CYAN, w * 0.8, 0.9);
    glowStroke(g, circle(H0.x, H0.y, H0.ringR - 1.7), ORANGE, w * 0.55, 0.7);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const r0 = H0.r + 0.9, r1 = H0.ringR - 2.4;
      glowStroke(g, line([[H0.x + Math.cos(a) * r0, H0.y + Math.sin(a) * r0], [H0.x + Math.cos(a) * r1, H0.y + Math.sin(a) * r1]]), CYAN, w * 0.35, 0.5);
    }
  }

  // the reactor: rings and spokes around its glowing core
  {
    const rx = SATELLITE.cx, ry = SATELLITE.cy + 2.3;
    const gl = g.createRadialGradient(X(rx), Y(ry), 0, X(rx), Y(ry), 6 * S);
    gl.addColorStop(0, 'rgba(120,240,255,0.35)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gl;
    g.fillRect(X(rx) - 6 * S, Y(ry) - 6 * S, 12 * S, 12 * S);
    g.globalCompositeOperation = 'source-over';
    glowStroke(g, circle(rx, ry, 3.2), CYAN, w * 0.6, 0.9);
    glowStroke(g, circle(rx, ry, 4.3, 0.2, Math.PI - 0.2), ORANGE, w * 0.45, 0.7);
    glowStroke(g, circle(rx, ry, 4.3, Math.PI + 0.2, Math.PI * 2 - 0.2), ORANGE, w * 0.45, 0.7);
  }

  // the black hole mystery scoop: a swirl pulled into the scoop
  if (SCOOP) {
    const sx = SCOOP.x, sy = SCOOP.y;
    for (let k = 0; k < 3; k++) {
      const pts: Pt[] = [];
      for (let t = 0; t <= 1; t += 0.05) {
        const a = k * ((Math.PI * 2) / 3) + t * Math.PI * 1.6;
        const r = SCOOP.r + 0.5 + (1 - t) * 2.4;
        pts.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r]);
      }
      glowStroke(g, line(pts), k === 1 ? PINK : CYAN, w * 0.4, 0.6);
    }
  }

  // pop bumpers: a dashed targeting ring under each, linked by a power line
  for (const b of BUMPERS) {
    glowStroke(g, circle(b.x, b.y, b.r + 1.4), CYAN, w * 0.45, 0.7, [S * 0.7, S * 0.5]);
    const gl = g.createRadialGradient(X(b.x), Y(b.y), 0, X(b.x), Y(b.y), (b.r + 3.4) * S);
    gl.addColorStop(0, hexToRgba(CYAN, 0.2));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gl;
    g.fillRect(X(b.x) - (b.r + 3.4) * S, Y(b.y) - (b.r + 3.4) * S, (b.r + 3.4) * 2 * S, (b.r + 3.4) * 2 * S);
    g.globalCompositeOperation = 'source-over';
  }
  if (BUMPERS.length >= 3) {
    const [a, b, d] = BUMPERS;
    glowStroke(g, line([[a.x, a.y], [b.x, b.y], [d.x, d.y], [a.x, a.y]]), ORANGE, w * 0.3, 0.4);
  }

  // ---- dashed shot-flow arrows, like the layout drawing ----
  const arrowHead = (x: number, y: number, ang: number, color: string) => {
    const s = 1.1;
    const pts: Pt[] = [
      [x + Math.cos(ang + 2.6) * s, y + Math.sin(ang + 2.6) * s], [x, y], [x + Math.cos(ang - 2.6) * s, y + Math.sin(ang - 2.6) * s],
    ];
    glowStroke(g, line(pts), color, w * 0.5, 0.9);
  };
  // outer orbit: cyan, up the left and around the top (inside the orbit lane)
  {
    const pts = arcPts(27, 86, 24.2, 178, 12, 40);
    glowStroke(g, line([[2.9, currentTable.bankLetters ? 69 : 50], [2.9, 86], ...pts]), CYAN, w * 0.4, 0.6, dash);
    const e = pts[pts.length - 1];
    arrowHead(e[0], e[1], -Math.PI / 2 - 0.25, CYAN);
  }
  // ramp entries: pink and cyan arrows pointing up into the ramps
  for (const [r, col] of [[RAMPS[0], PINK], [RAMPS[1], CYAN]] as const) {
    const p0 = r.pts[0], p1 = r.pts[6];
    const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    glowStroke(g, line([[p0.x - Math.cos(ang) * 9, p0.y - Math.sin(ang) * 9], [p0.x - Math.cos(ang) * 2.5, p0.y - Math.sin(ang) * 2.5]]), col, w * 0.45, 0.7, dash);
    arrowHead(p0.x - Math.cos(ang) * 2.5, p0.y - Math.sin(ang) * 2.5, ang, col);
  }
  // plunger skill shot: orange dashes up the shooter lane
  glowStroke(g, line([[PLUNGER.laneX, 14], [PLUNGER.laneX, 74]]), ORANGE, w * 0.4, 0.7, dash);
  arrowHead(PLUNGER.laneX, 76, Math.PI / 2, ORANGE);

  // glowing guide strips along the inlanes and outlanes
  const strip = (x0: number, y0: number, x1: number, y1: number, color: string) =>
    glowStroke(g, line([[x0, y0], [x1, y1]]), color, w * 0.35, 0.55);
  strip(2.75, 15, 2.75, 31, '#ff3b5c');
  strip(47.45, 15, 47.45, 31, '#ff3b5c');
  strip(6.55, 24, 6.55, 31, CYAN);
  strip(43.45, 24, 43.45, 31, CYAN);

  paintInserts(g, X, Y, S);

  // ---- lettering ----
  const text = makeLettering(g, X, Y, S);
  RANK_NAMES.forEach((n, i) => text(n, 26.6, RANK_Y(i), 0.8, '#eaf6ff', 0, 'left', 700, false));
  text('RANK', 23.4, RANK_Y(4), 0.85, CYAN, -Math.PI / 2, 'center', 700, false);
  text('SHOOT AGAIN', 25, 17.6, 0.9, ORANGE, 0, 'center', 700);
  text(TEXT.rampL, 15.6, 39.8, 1.05, RAMPS[0].color, 0.16);
  text(TEXT.rampR, 34.6, 40.4, 1.05, RAMPS[1].color, -0.15);
  text(TEXT.hole, BLACK_HOLE.x, BLACK_HOLE.y + 8.2, 0.75, ICE, 0, 'center', 700);
  text('REACTOR', SATELLITE.cx + 0.3, SATELLITE.cy + 7.4, 0.6, ICE, 0, 'center', 700, false);
  if (SCOOP) {
    text(SCOOP.name, SCOOP.x, SCOOP.y + 4.2, 0.62, '#ffc0f0', 0, 'center', 700, false);
    text('MYSTERY', SCOOP.x, SCOOP.y - 6.4, 0.5, CYAN, 0, 'center', 600, false);
  }
  MISSION_TARGETS.forEach((m) => text('FLIGHT', m.cx, m.cy - 3.8, 0.55, YELLOW, 0, 'center', 700, false));
  ['2X', '3X', '4X', '5X', '6X'].forEach((l, i) => text(l, 18.6, 27.0 + i * 2.6, 0.55, '#ffc48a', 0, 'right', 600, false));
  text('BONUS', 20.4, 41.0, 0.55, '#ffc48a', 0, 'center', 700, false);
  text('EXTRA BALL', 19.0, 50.0, 0.6, YELLOW, 0, 'center', 600, false);
  text('SUPER JACKPOT', 31.0, 50.6, 0.6, '#ff9ae8', 0, 'center', 600, false);
  text('KICKBACK', 2.6, 20.2, 0.6, YELLOW, 0, 'center', 600, false);
  text('SAVER', 2.6, 18.9, 0.45, YELLOW, 0, 'center', 600, false);
  text('OUTLANE', 47.45, 20.2, 0.55, '#ff7a8a', 0, 'center', 600, false);
  text(TEXT.orbit, 2.85, 33.4, 0.55, CYAN, 0, 'center', 700, false);
  text('THRUST', 37.0, 66, 0.7, ORANGE, Math.PI / 2 - 0.12, 'center');
  // A-B-C skill rollovers
  ['A', 'B', 'C'].forEach((l, i) => text(l, LANE_X[i], 96.4, 1.25, ORANGE, 0, 'center', 800));
  ['2X', '3X', '4X', '5X'].forEach((l, i) => text(l, 19.8 + i * 3.5, 87.4, 0.6, YELLOW, 0, 'center', 600, false));
  // W-A-R-P glows in the orbit lane beside its targets (W at the bottom);
  // F-U-E-L is also printed on the drop target faces themselves (see view.ts)
  const letters = currentTable.bankLetters;
  if (letters) {
    STANDUPS.forEach((st, i) => {
      const l = letters.standups[i];
      if (!l) return;
      const gl = g.createRadialGradient(X(2.85), Y(st.cy), 0, X(2.85), Y(st.cy), 2.2 * S);
      gl.addColorStop(0, hexToRgba(YELLOW, 0.35));
      gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = gl;
      g.fillRect(X(2.85) - 2.2 * S, Y(st.cy) - 2.2 * S, 4.4 * S, 4.4 * S);
      g.globalCompositeOperation = 'source-over';
      text(l, 2.85, st.cy, 2.0, YELLOW, 0, 'center', 900);
    });
    // F-U-E-L glows on the open floor just inside the drop bank (F at the top)
    DROPS.forEach((d, i) => {
      const l = letters.drops[i];
      if (!l) return;
      const gl = g.createRadialGradient(X(39.9), Y(d.cy), 0, X(39.9), Y(d.cy), 2 * S);
      gl.addColorStop(0, hexToRgba(ORANGE, 0.35));
      gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = gl;
      g.fillRect(X(39.9) - 2 * S, Y(d.cy) - 2 * S, 4 * S, 4 * S);
      g.globalCompositeOperation = 'source-over';
      text(l, 39.9, d.cy, 1.75, ORANGE, 0, 'center', 900);
    });
  }
  text(TEXT.standupBank, 10.9, (STANDUPS[0].cy + STANDUPS[STANDUPS.length - 1].cy) / 2, 0.55, YELLOW, -Math.PI / 2, 'center', 600, false);

  paintWallShadows(g, X, Y, S);
  return c;
}

/** Backglass scene for the Hyperdrive table; the shared title and ribbon are drawn on top by the caller. */
export function drawHyperBackglassScene(g: CanvasRenderingContext2D, W: number, H: number, theme: Theme) {
  const R = rand(4096);
  const bg = g.createRadialGradient(W * 0.5, H * 0.55, 10, W * 0.5, H * 0.5, W * 0.75);
  bg.addColorStop(0, mixHex(theme.ambient, '#123a6e', 0.4));
  bg.addColorStop(1, '#02050e');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // blueprint grid
  g.lineWidth = 1;
  for (let x = 0; x <= W; x += 32) {
    g.strokeStyle = x % 160 === 0 ? 'rgba(120,190,255,0.14)' : 'rgba(120,190,255,0.05)';
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
  }
  for (let y = 0; y <= H; y += 32) {
    g.strokeStyle = y % 160 === 0 ? 'rgba(120,190,255,0.14)' : 'rgba(120,190,255,0.05)';
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
  }
  // warp-speed star streaks rushing out from the vanishing point
  const vx = W * 0.5, vy = H * 0.56;
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 420; i++) {
    const a = R() * Math.PI * 2;
    const d0 = 20 + Math.pow(R(), 0.7) * W * 0.55;
    const len = d0 * (0.08 + R() * 0.25);
    const col = [CYAN, '#ffffff', PINK, ICE][i % 4];
    g.strokeStyle = hexToRgba(col, 0.15 + R() * 0.45);
    g.lineWidth = 0.6 + (d0 / W) * 2.4;
    g.beginPath();
    g.moveTo(vx + Math.cos(a) * d0, vy + Math.sin(a) * d0);
    g.lineTo(vx + Math.cos(a) * (d0 + len), vy + Math.sin(a) * (d0 + len));
    g.stroke();
  }
  // the hyper-core glowing at the centre of the tunnel
  {
    const gl = g.createRadialGradient(vx, vy, 0, vx, vy, 150);
    gl.addColorStop(0, 'rgba(220,255,255,0.95)');
    gl.addColorStop(0.15, 'rgba(90,230,255,0.6)');
    gl.addColorStop(0.5, 'rgba(60,90,255,0.18)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gl;
    g.fillRect(vx - 150, vy - 150, 300, 300);
    for (const [r, col] of [[46, CYAN], [70, ORANGE], [98, CYAN]] as const) {
      g.strokeStyle = hexToRgba(col, 0.55);
      g.lineWidth = 3;
      g.setLineDash([14, 10]);
      g.beginPath(); g.arc(vx, vy, r, 0, Math.PI * 2); g.stroke();
    }
    g.setLineDash([]);
  }
  g.globalCompositeOperation = 'source-over';
  // a starship seen from behind, flying into the core
  {
    const sx = W * 0.5, sy = H * 0.78;
    g.fillStyle = '#0b1830';
    g.strokeStyle = hexToRgba(CYAN, 0.9);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(sx, sy - 70);
    g.lineTo(sx + 36, sy - 8);
    g.lineTo(sx + 150, sy + 22);
    g.lineTo(sx + 150, sy + 36);
    g.lineTo(sx + 40, sy + 30);
    g.lineTo(sx, sy + 44);
    g.lineTo(sx - 40, sy + 30);
    g.lineTo(sx - 150, sy + 36);
    g.lineTo(sx - 150, sy + 22);
    g.lineTo(sx - 36, sy - 8);
    g.closePath();
    g.fill();
    g.stroke();
    g.globalCompositeOperation = 'lighter';
    for (const ex of [-22, 22]) {
      const gl = g.createRadialGradient(sx + ex, sy + 34, 0, sx + ex, sy + 34, 34);
      gl.addColorStop(0, 'rgba(255,220,160,1)');
      gl.addColorStop(0.3, hexToRgba(ORANGE, 0.8));
      gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gl;
      g.fillRect(sx + ex - 34, sy, 68, 68);
    }
    g.globalCompositeOperation = 'source-over';
  }
}
