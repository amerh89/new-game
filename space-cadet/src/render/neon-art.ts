/**
 * Original artwork for the third table, "Neon Skyline": a city at night lit by
 * glowing neon tubes and LED strips. Everything is drawn procedurally (no image
 * assets). The names, signs and buildings are made up for this game.
 */
import {
  RANK_NAMES, RANK_Y, BLACK_HOLE, LANE_X, DROPS, STANDUPS, SATELLITE, MISSION_TARGETS, BUMPERS, RAMPS, TEXT, currentTable,
} from '../table/layout';
import type { Theme } from '../game/profile';
import { PF, PF_W, PF_H, rand, hexToRgba, mixHex, paintInserts, paintWallShadows, makeLettering } from './textures';

const CYAN = '#18f0ff';
const PINK = '#ff2bd6';
const PURPLE = '#9b4dff';
const YELLOW = '#ffe14d';
const GREEN = '#39ff88';
const ORANGE = '#ff8a1f';

type Pt = [number, number];

/**
 * A neon tube: a wide, faint halo, a medium glow and a thin near-white core,
 * all added on top of each other so the colour blooms like real neon.
 */
function neonStroke(g: CanvasRenderingContext2D, path: () => void, color: string, width: number, strength = 1) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const passes: [number, number, string][] = [
    [width * 6, 0.07 * strength, color],
    [width * 3, 0.16 * strength, color],
    [width * 1.6, 0.45 * strength, color],
    [width * 0.7, 0.9 * strength, mixHex(color, '#ffffff', 0.55)],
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

/** Glowing text drawn like a neon sign. */
function neonText(
  g: CanvasRenderingContext2D, t: string, x: number, y: number, size: number, color: string,
  rot = 0, align: CanvasTextAlign = 'center',
) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.font = `800 ${size}px Orbitron, 'Segoe UI', sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighter';
  for (const [w, a] of [[size * 0.5, 0.08], [size * 0.25, 0.2], [size * 0.1, 0.6]] as const) {
    g.strokeStyle = hexToRgba(color, a);
    g.lineWidth = w;
    g.strokeText(t, 0, 0);
  }
  g.fillStyle = mixHex(color, '#ffffff', 0.6);
  g.fillText(t, 0, 0);
  g.restore();
}

export function drawNeonPlayfield(theme: Theme, res: number): HTMLCanvasElement {
  const W = res;
  const H = Math.round((res * PF_H) / PF_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const S = W / PF_W;
  const X = (x: number) => (x - PF.x0) * S;
  const Y = (y: number) => (PF.y1 - y) * S;
  const R = rand(7777);

  // night asphalt: deep violet at the top, almost black at the bottom
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, mixHex(theme.ambient, '#1a0a3a', 0.5));
  base.addColorStop(0.5, mixHex(theme.ambient, '#0c0820', 0.6));
  base.addColorStop(1, '#040208');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  // asphalt grain
  for (let i = 0; i < 2600; i++) {
    const v = 40 + R() * 60;
    g.fillStyle = `rgba(${v},${v},${v + 20},${0.05 + R() * 0.08})`;
    g.fillRect(R() * W, R() * H, S * 0.12, S * 0.12);
  }

  // city blocks seen from above: dark rooftops between glowing streets
  const blockCols = [-1, 7, 15, 23, 31, 39, 47, 55];
  const blockRows = [-3, 10, 22, 34, 46, 58, 70, 82, 94, 106, 114];
  for (let i = 0; i < blockCols.length - 1; i++) {
    for (let j = 0; j < blockRows.length - 1; j++) {
      const x0 = blockCols[i] + 0.9, x1 = blockCols[i + 1] - 0.9;
      const y0 = blockRows[j] + 0.9, y1 = blockRows[j + 1] - 0.9;
      g.fillStyle = `rgba(${18 + R() * 14},${10 + R() * 10},${36 + R() * 20},0.55)`;
      g.fillRect(X(x0), Y(y1), (x1 - x0) * S, (y1 - y0) * S);
      // rooftop details: some roofs carry a lit LED billboard (a dot grid),
      // the rest show a few glowing windows
      if (R() < 0.45) {
        const col = [CYAN, PINK, YELLOW, PURPLE, GREEN][Math.floor(R() * 5)];
        const pad = 0.8;
        for (let dx = x0 + pad; dx < x1 - pad; dx += 0.9) {
          for (let dy = y0 + pad; dy < y1 - pad; dy += 0.9) {
            if (R() < 0.35) continue;
            g.fillStyle = hexToRgba(col, 0.25 + R() * 0.4);
            g.beginPath();
            g.arc(X(dx), Y(dy), 0.22 * S, 0, Math.PI * 2);
            g.fill();
          }
        }
      } else {
        for (let k = 0; k < 4; k++) {
          const wx = x0 + R() * (x1 - x0 - 1.4), wy = y0 + R() * (y1 - y0 - 1.0);
          g.fillStyle = hexToRgba([CYAN, PINK, YELLOW, PURPLE][Math.floor(R() * 4)], 0.25 + R() * 0.25);
          g.fillRect(X(wx), Y(wy + 0.8), 1.4 * S, 0.8 * S);
        }
      }
    }
  }
  // street light: soft glow along every street, like light spilling on wet roads
  g.globalCompositeOperation = 'lighter';
  for (const x of blockCols) {
    const gr = g.createLinearGradient(X(x - 1.6), 0, X(x + 1.6), 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.5, hexToRgba(PURPLE, 0.32));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(X(x - 1.6), 0, 3.2 * S, H);
  }
  for (const y of blockRows) {
    const gr = g.createLinearGradient(0, Y(y + 1.6), 0, Y(y - 1.6));
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(0.5, hexToRgba(CYAN, 0.24));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, Y(y + 1.6), W, 3.2 * S);
  }
  // a thin bright line down the middle of every street
  g.lineWidth = 0.14 * S;
  for (const x of blockCols) {
    g.strokeStyle = hexToRgba(PURPLE, 0.55);
    g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke();
  }
  for (const y of blockRows) {
    g.strokeStyle = hexToRgba(CYAN, 0.45);
    g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); g.stroke();
  }
  // big coloured haze, like signs reflecting off the clouds
  const haze = [PINK, CYAN, PURPLE, theme.accent, theme.primary];
  for (let i = 0; i < 22; i++) {
    const x = R() * W, y = R() * H, r = (0.1 + R() * 0.25) * W;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, hexToRgba(haze[i % haze.length], 0.08 + R() * 0.08));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalCompositeOperation = 'source-over';

  // ---- neon tubes painted on the playfield ----
  const line = (pts: Pt[]) => () => pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  const circle = (x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2) => () => g.arc(X(x), Y(y), r * S, a0, a1);
  const tube = S * 0.28;

  // the vault: a glowing safe door with two neon rings and spokes
  {
    const cx = X(BLACK_HOLE.x), cy = Y(BLACK_HOLE.y);
    const bg = g.createRadialGradient(cx, cy, BLACK_HOLE.r * S, cx, cy, (BLACK_HOLE.ringR + 2) * S);
    bg.addColorStop(0, 'rgba(0,0,0,1)');
    bg.addColorStop(0.4, hexToRgba('#2a0a40', 0.85));
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bg;
    g.beginPath();
    g.arc(cx, cy, (BLACK_HOLE.ringR + 2) * S, 0, Math.PI * 2);
    g.fill();
    neonStroke(g, circle(BLACK_HOLE.x, BLACK_HOLE.y, BLACK_HOLE.ringR), PINK, tube);
    neonStroke(g, circle(BLACK_HOLE.x, BLACK_HOLE.y, BLACK_HOLE.ringR - 1.6), CYAN, tube * 0.7, 0.8);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const r0 = BLACK_HOLE.r + 0.9, r1 = BLACK_HOLE.ringR - 2.3;
      neonStroke(g, line([
        [BLACK_HOLE.x + Math.cos(a) * r0, BLACK_HOLE.y + Math.sin(a) * r0],
        [BLACK_HOLE.x + Math.cos(a) * r1, BLACK_HOLE.y + Math.sin(a) * r1],
      ]), PURPLE, tube * 0.5, 0.7);
    }
  }

  // power nodes: a neon ring and lightning bolt under each bumper
  for (const [i, b] of BUMPERS.entries()) {
    const col = i < 3 ? [CYAN, PINK, YELLOW][i] : GREEN;
    neonStroke(g, circle(b.x, b.y, b.r + 1.3), col, tube * 0.8);
    const gl = g.createRadialGradient(X(b.x), Y(b.y), 0, X(b.x), Y(b.y), (b.r + 3.5) * S);
    gl.addColorStop(0, hexToRgba(col, 0.25));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gl;
    g.fillRect(X(b.x) - (b.r + 3.5) * S, Y(b.y) - (b.r + 3.5) * S, (b.r + 3.5) * 2 * S, (b.r + 3.5) * 2 * S);
    g.globalCompositeOperation = 'source-over';
  }
  // power lines joining the three top nodes
  {
    const [a, b, d] = BUMPERS;
    neonStroke(g, line([[a.x, a.y], [b.x, b.y], [d.x, d.y], [a.x, a.y]]), PURPLE, tube * 0.35, 0.45);
  }

  // LED dot strips along the inlanes and outlanes
  const leds = (x0: number, y0: number, x1: number, y1: number, color: string, n: number) => {
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const px = X(x0 + (x1 - x0) * t), py = Y(y0 + (y1 - y0) * t);
      const gr = g.createRadialGradient(px, py, 0, px, py, S * 0.7);
      gr.addColorStop(0, hexToRgba(mixHex(color, '#ffffff', 0.5), 0.95));
      gr.addColorStop(0.3, hexToRgba(color, 0.5));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(px - S * 0.7, py - S * 0.7, S * 1.4, S * 1.4);
    }
    g.globalCompositeOperation = 'source-over';
  };
  leds(2.75, 15, 2.75, 31, '#ff3355', 10);
  leds(47.45, 15, 47.45, 31, '#ff3355', 10);
  leds(6.55, 24, 6.55, 31, CYAN, 5);
  leds(43.45, 24, 43.45, 31, CYAN, 5);
  // the belt of lights beside the right-hand nodes
  const belt = currentTable.belt;
  leds(belt.from[0], belt.from[1], belt.to[0], belt.to[1], YELLOW, 10);

  // neon arrows pointing up each ramp entry
  const chevron = (x: number, y: number, rot: number, color: string) => {
    const pts: Pt[] = [[-1.4, -0.7], [0, 0.7], [1.4, -0.7]];
    const rp = pts.map(([px, py]): Pt => [x + px * Math.cos(rot) - py * Math.sin(rot), y + px * Math.sin(rot) + py * Math.cos(rot)]);
    neonStroke(g, line(rp), color, tube * 0.6, 0.9);
  };
  for (let k = 0; k < 3; k++) {
    chevron(15.6 - k * 0.25, 43 + k * 2.2, 0.16, RAMPS[0].color);
    chevron(34.6 + k * 0.25, 43.5 + k * 2.2, -0.15, RAMPS[1].color);
  }

  // antenna mast painted under the antenna target
  {
    const ax = SATELLITE.cx - 2.2, ay = SATELLITE.cy;
    neonStroke(g, line([[ax, ay - 3], [ax, ay + 3]]), YELLOW, tube * 0.5, 0.7);
    for (let k = 1; k <= 2; k++) neonStroke(g, circle(ax, ay + 3, k * 1.2, Math.PI + 0.6, -0.6 + Math.PI * 2), YELLOW, tube * 0.35, 0.5);
  }

  // a big neon skyline outline across the lower playfield, behind the flippers
  {
    const sky: Pt[] = [[-1, 9]];
    let x = -1;
    const SR = rand(99);
    while (x < 55) {
      const w = 2 + SR() * 3.2, h = 9 + SR() * 7;
      sky.push([x, h], [x + w, h]);
      if (SR() < 0.35) sky.push([x + w * 0.5, h + 1.8], [x + w, h]);
      x += w;
    }
    sky.push([55, 9]);
    g.fillStyle = 'rgba(8,4,18,0.65)';
    g.beginPath();
    line(sky)();
    g.lineTo(X(55), Y(-3));
    g.lineTo(X(-1), Y(-3));
    g.closePath();
    g.fill();
    // lit windows in the skyline
    for (let i = 0; i < 160; i++) {
      const wx = -1 + R() * 56, wy = -2 + R() * 11;
      g.fillStyle = hexToRgba([YELLOW, CYAN, PINK][Math.floor(R() * 3)], 0.15 + R() * 0.3);
      g.fillRect(X(wx), Y(wy), 0.35 * S, 0.5 * S);
    }
    neonStroke(g, line(sky), PURPLE, tube * 0.6, 0.6);
  }

  // small neon shop signs dotted around the open spaces
  const sign = (t: string, x: number, y: number, size: number, color: string, rot = 0) => {
    neonText(g, t, X(x), Y(y), size * S, color, rot);
  };
  sign('OPEN 24H', 10.2, 46, 0.85, GREEN, -Math.PI / 2);
  sign('NOODLES', 39.2, 88.5, 0.8, ORANGE, 0);
  sign('ARCADE', 25, 105, 0.9, CYAN, 0);

  paintInserts(g, X, Y, S);

  // ---- lettering ----
  const text = makeLettering(g, X, Y, S);
  RANK_NAMES.forEach((n, i) => text(n, 26.6, RANK_Y(i), 0.85, '#f2f0ff', 0, 'left', 700, false));
  text('RANK', 23.4, RANK_Y(4), 0.85, CYAN, -Math.PI / 2, 'center', 700, false);
  text('SHOOT AGAIN', 25, 17.6, 0.9, '#ff7ad9', 0, 'center', 700);
  text(TEXT.rampL, 15.6, 39.8, 1.15, RAMPS[0].color, 0.16);
  text(TEXT.rampR, 34.6, 40.4, 1.15, RAMPS[1].color, -0.15);
  text(TEXT.hole, BLACK_HOLE.x, BLACK_HOLE.y + 7.4, 0.75, '#ff9de9', 0, 'center', 700);
  MISSION_TARGETS.forEach((m) => text('JOB', m.cx, m.cy - 3.8, 0.62, YELLOW, 0, 'center', 700, false));
  ['2X', '3X', '4X', '5X', '6X'].forEach((l, i) => text(l, 18.6, 27.0 + i * 2.6, 0.55, '#ffc48a', 0, 'right', 600, false));
  text('BONUS', 20.4, 41.0, 0.55, '#ffc48a', 0, 'center', 700, false);
  text('EXTRA BALL', 19.0, 50.0, 0.62, YELLOW, 0, 'center', 600, false);
  text('SUPER JACKPOT', 31.0, 50.0, 0.62, '#ff8fe6', 0, 'center', 600, false);
  text('KICKBACK', 2.6, 20.2, 0.62, YELLOW, 0, 'center', 600, false);
  text(TEXT.orbit, 2.85, 33.4, 0.55, GREEN, 0, 'center', 700, false);
  text(TEXT.dropBank, 41.9, (DROPS[0].cy + DROPS[DROPS.length - 1].cy) / 2, 0.8, '#ff8fe6', Math.PI / 2 - 0.15, 'center');
  text(TEXT.standupBank, 10.0, (STANDUPS[0].cy + STANDUPS[STANDUPS.length - 1].cy) / 2, 0.9, GREEN, -Math.PI / 2, 'center');
  text(TEXT.satellite, 45.4, SATELLITE.cy, 0.8, YELLOW, Math.PI / 2, 'center');
  text('SURGE', 36.9, 70, 0.75, YELLOW, Math.PI / 2 - 0.06, 'center');
  ['Z', 'A', 'P'].forEach((l, i) => text(l, LANE_X[i], 96.4, 1.2, CYAN, 0, 'center', 800));
  ['2X', '3X', '4X', '5X'].forEach((l, i) => text(l, 19.8 + i * 3.5, 87.4, 0.6, YELLOW, 0, 'center', 600, false));
  DROPS.forEach((d, i) => text(['I', 'II', 'III'][i], d.cx - 4.1, d.cy, 0.55, '#ff9de9', 0, 'center', 600, false));

  paintWallShadows(g, X, Y, S);
  return c;
}

/** Backglass scene for the neon city table; the shared title and ribbon are drawn on top by the caller. */
export function drawNeonBackglassScene(g: CanvasRenderingContext2D, W: number, H: number, theme: Theme) {
  const R = rand(2077);
  // night sky with a purple glow over the city
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#05020f');
  bg.addColorStop(0.55, mixHex(theme.ambient, '#2a0c4a', 0.6));
  bg.addColorStop(1, mixHex(theme.accent, '#1a0420', 0.75));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // stars
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(255,255,255,${R() * R() * 0.7})`;
    g.fillRect(R() * W, R() * H * 0.5, 1, 1);
  }
  // big moon, half hidden in haze
  {
    const mx = W * 0.78, my = H * 0.24;
    const gl = g.createRadialGradient(mx, my, 20, mx, my, 160);
    gl.addColorStop(0, 'rgba(255,200,255,0.35)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gl;
    g.fillRect(mx - 160, my - 160, 320, 320);
    g.beginPath();
    g.arc(mx, my, 52, 0, Math.PI * 2);
    g.fillStyle = '#ffd9f4';
    g.fill();
  }

  // three layers of buildings, far to near
  const layers: [number, number, string, number][] = [
    [H * 0.42, 0.55, '#1b0d33', 0.08],
    [H * 0.52, 0.75, '#120824', 0.14],
    [H * 0.66, 1, '#08040f', 0.22],
  ];
  for (const [top, scale, col, winA] of layers) {
    let x = -20;
    while (x < W + 20) {
      const w = (40 + R() * 70) * scale;
      const h = (H - top) * (0.5 + R() * 0.6);
      const y = H - h;
      g.fillStyle = col;
      g.fillRect(x, y, w, h);
      // windows
      for (let wy = y + 8; wy < H - 6; wy += 9 * scale + 4) {
        for (let wx = x + 5; wx < x + w - 5; wx += 8 * scale + 3) {
          if (R() < 0.45) {
            g.fillStyle = hexToRgba([YELLOW, CYAN, PINK, '#ffffff'][Math.floor(R() * 4)], winA + R() * winA);
            g.fillRect(wx, wy, 3 * scale + 1, 4 * scale + 1);
          }
        }
      }
      // rooftop antenna with a blinking red light
      if (R() < 0.3) {
        g.fillStyle = col;
        g.fillRect(x + w / 2 - 1, y - 26 * scale, 2, 26 * scale);
        g.fillStyle = 'rgba(255,60,80,0.9)';
        g.beginPath();
        g.arc(x + w / 2, y - 26 * scale, 2.5, 0, Math.PI * 2);
        g.fill();
      }
      x += w + 2 + R() * 6;
    }
  }

  // an elevated train track crossing the scene, with a glowing train
  {
    const ty = H * 0.62;
    g.fillStyle = '#05030a';
    g.fillRect(0, ty, W, 10);
    for (let x = 30; x < W; x += 120) g.fillRect(x, ty, 8, H - ty);
    neonStroke(g, () => { g.moveTo(0, ty); g.lineTo(W, ty); }, PURPLE, 2, 0.7);
    // train cars
    for (let k = 0; k < 4; k++) {
      const x0 = 360 + k * 96;
      g.fillStyle = '#140a24';
      g.beginPath();
      g.roundRect(x0, ty - 34, 90, 30, 10);
      g.fill();
      for (let wx = x0 + 8; wx < x0 + 82; wx += 16) {
        g.fillStyle = 'rgba(160,250,255,0.85)';
        g.fillRect(wx, ty - 28, 10, 10);
      }
    }
    neonStroke(g, () => g.roundRect(360, ty - 34, 90 * 4 + 18, 30, 10), CYAN, 2, 0.8);
  }

  // neon signs on the near buildings (made-up shops)
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = '#0a0414';
    g.beginPath();
    g.roundRect(x, y, w, h, 8);
    g.fill();
    neonStroke(g, () => g.roundRect(x, y, w, h, 8), color, 3);
  };
  box(40, 440, 150, 64, PINK);
  neonText(g, 'HOTEL', 115, 472, 30, PINK);
  box(W - 200, 450, 160, 60, CYAN);
  neonText(g, 'ARCADE', W - 120, 480, 26, CYAN);
  box(282, 420, 40, 132, ORANGE);
  neonText(g, 'NOODLES', 302, 486, 22, ORANGE, -Math.PI / 2);
  box(W - 370, 540, 160, 44, GREEN);
  neonText(g, 'OPEN 24H', W - 290, 562, 22, GREEN);

  // wet street at the bottom reflecting the colours
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const x = R() * W, w = 2 + R() * 6;
    const col = [PINK, CYAN, PURPLE, YELLOW][i % 4];
    const gr = g.createLinearGradient(0, H - 70, 0, H);
    gr.addColorStop(0, hexToRgba(col, 0.25));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x, H - 70, w, 70);
  }
  g.globalCompositeOperation = 'source-over';
}


/**
 * Texture laid along the 3D neon tubes: mostly steady light with a few brighter
 * bands, scrolled along the tube so the light seems to run around the table.
 */
export function drawNeonChase(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 4;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 128, 0);
  gr.addColorStop(0, 'rgb(150,150,150)');
  gr.addColorStop(0.42, 'rgb(150,150,150)');
  gr.addColorStop(0.5, 'rgb(255,255,255)');
  gr.addColorStop(0.58, 'rgb(150,150,150)');
  gr.addColorStop(1, 'rgb(150,150,150)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 4);
  return c;
}

/** One LED: a bright dot with a soft halo, tiled along an LED strip. */
export function drawLedDot(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgb(255,255,255)');
  gr.addColorStop(0.25, 'rgb(230,230,230)');
  gr.addColorStop(0.5, 'rgb(70,70,70)');
  gr.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return c;
}

/** A glowing street line on the floor: dim light with one bright pulse that runs along it. */
export function drawStreetPulse(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 16;
  const g = c.getContext('2d')!;
  const across = g.createLinearGradient(0, 0, 0, 16);
  across.addColorStop(0, 'rgb(0,0,0)');
  across.addColorStop(0.5, 'rgb(255,255,255)');
  across.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, 256, 16);
  // dim the whole line, then leave one bright pulse
  g.globalCompositeOperation = 'multiply';
  const along = g.createLinearGradient(0, 0, 256, 0);
  along.addColorStop(0, 'rgb(70,70,70)');
  along.addColorStop(0.7, 'rgb(70,70,70)');
  along.addColorStop(0.88, 'rgb(255,255,255)');
  along.addColorStop(0.92, 'rgb(255,255,255)');
  along.addColorStop(1, 'rgb(70,70,70)');
  g.fillStyle = along;
  g.fillRect(0, 0, 256, 16);
  return c;
}

/**
 * Soft round glow, bright in the middle and fading smoothly to nothing:
 * laid on the floor under bumpers, the vault, slingshots and flippers so the
 * neon looks like it lights the table around it.
 */
export function drawSoftGlow(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // roughly a gaussian falloff
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const v = Math.round(255 * Math.exp(-t * t * 4.2) * (1 - t));
    gr.addColorStop(t, `rgb(${v},${v},${v})`);
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return c;
}

/**
 * Light spilling across the floor beside a neon tube: brightest under the tube
 * (the middle of the strip) and fading out on both sides.
 */
export function drawSpill(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 64);
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const d = Math.abs(t - 0.5) * 2;
    const v = Math.round(255 * Math.exp(-d * d * 3.5) * (1 - d));
    gr.addColorStop(t, `rgb(${v},${v},${v})`);
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 64);
  return c;
}

/**
 * An LED panel tile: a grid of small round LEDs. Laid on the floor's dark
 * corners and tinted, it reads as a lit dot-matrix sign.
 */
export function drawLedGrid(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(10,10,10)';
  g.fillRect(0, 0, 32, 32);
  for (const [x, y] of [[8, 8], [24, 8], [8, 24], [24, 24]]) {
    const gr = g.createRadialGradient(x, y, 0, x, y, 7);
    gr.addColorStop(0, 'rgb(255,255,255)');
    gr.addColorStop(0.45, 'rgb(200,200,200)');
    gr.addColorStop(1, 'rgb(10,10,10)');
    g.fillStyle = gr;
    g.fillRect(x - 8, y - 8, 16, 16);
  }
  return c;
}

/**
 * A wave that sweeps across an LED panel: a soft bright band on a dim ground,
 * used as a second, scrolling layer so the panel's lights ripple.
 */
export function drawLedWave(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 4;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 128, 0);
  gr.addColorStop(0, 'rgb(60,60,60)');
  gr.addColorStop(0.35, 'rgb(90,90,90)');
  gr.addColorStop(0.5, 'rgb(255,255,255)');
  gr.addColorStop(0.65, 'rgb(90,90,90)');
  gr.addColorStop(1, 'rgb(60,60,60)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 4);
  return c;
}
