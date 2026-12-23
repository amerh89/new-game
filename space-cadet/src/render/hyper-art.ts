/**
 * Original artwork for the fourth table, "Hyperdrive": a sci-fi space odyssey.
 * Deep space with nebula clouds and a hyperspace jump: light streaks and warp
 * rings rush out of the reactor at the centre, over a dark starship deck with
 * hazard trim at the bottom.
 * Everything is drawn procedurally (no image assets); the names are made up.
 */
import {
  RANK_NAMES, RANK_Y, BLACK_HOLE, LANE_X, DROPS, STANDUPS, SATELLITE, BUMPERS, RAMPS, TEXT,
  SCOOP, PLUNGER, currentTable,
} from '../table/layout';
import type { Theme } from '../game/profile';
import { PF, PF_W, PF_H, rand, hexToRgba, mixHex, paintInserts, paintWallShadows, makeLettering } from './textures';

const CYAN = '#29e3ff';
const PINK = '#ff4fd8';
const ORANGE = '#ff9a2e';
const YELLOW = '#ffd166';
const ICE = '#bff6ff';
const VIOLET = '#8a5cff';
const TEAL = '#2ef2d0';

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

/** The three looks offered for Hyperdrive. Pick one with setHyperStyle() before building the view. */
export type HyperStyle = 1 | 2 | 3;
export const HYPER_STYLES: Record<HyperStyle, {
  name: string;
  /** main glow, second glow, warm accent, letter colour */
  c1: string; c2: string; c3: string; letter: string;
  palette: { primary: string; secondary: string; accent: string; ambient: string };
  /** ramp colours: left (Warp Ramp) and right (Hyperlane) */
  ramps: [string, string];
}> = {
  1: {
    name: 'Warp Jump', c1: CYAN, c2: VIOLET, c3: ORANGE, letter: YELLOW,
    palette: { primary: '#29e3ff', secondary: '#8a5cff', accent: '#ff4fd8', ambient: '#0b1236' },
    ramps: ['#ff4fd8', '#29e3ff'],
  },
  2: {
    name: 'Red Giant', c1: '#ffb02e', c2: '#ff4b2b', c3: '#fff1c2', letter: '#ffd36b',
    palette: { primary: '#ffb02e', secondary: '#ff4b2b', accent: '#ffd36b', ambient: '#2a0a04' },
    ramps: ['#ffb02e', '#ff5a2a'],
  },
  3: {
    name: 'Starship Hull', c1: '#3de8ff', c2: '#7cff6b', c3: '#ffb000', letter: '#ffb000',
    palette: { primary: '#3de8ff', secondary: '#6a7c94', accent: '#ffb000', ambient: '#10161f' },
    ramps: ['#3de8ff', '#7cff6b'],
  },
};
export let hyperStyle: HyperStyle = 1;
export function setHyperStyle(n: HyperStyle) {
  hyperStyle = n;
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
  const R = rand(1357);
  const ST = HYPER_STYLES[hyperStyle];
  // the vanishing point of the warp tunnel sits on the reactor
  const VX = SATELLITE.cx, VY = SATELLITE.cy + 2.3;

  const cloud = (x: number, y: number, r: number, col: string, a: number) => {
    const gr = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * S);
    gr.addColorStop(0, hexToRgba(col, a));
    gr.addColorStop(0.5, hexToRgba(col, a * 0.35));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(X(x) - r * S, Y(y) - r * S, r * 2 * S, r * 2 * S);
  };
  if (hyperStyle === 2) {
  // ---- a red giant star burning over the top of the table ----
    {
      const base = g.createLinearGradient(0, 0, 0, H);
      base.addColorStop(0, '#2a0703');
      base.addColorStop(0.45, '#14040a');
      base.addColorStop(1, '#050205');
      g.fillStyle = base;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 1100; i++) {
        const m = R();
        g.fillStyle = `rgba(255,230,200,${0.2 + R() * 0.5})`;
        g.beginPath();
        g.arc(R() * W, R() * H, (m > 0.97 ? 1.4 : 0.55) * (S / 16), 0, Math.PI * 2);
        g.fill();
      }
      const sx = 27, sy = 112, sr = 34;
      g.globalCompositeOperation = 'lighter';
      cloud(sx, sy, sr * 1.9, '#ff3a10', 0.4);
      cloud(sx, sy, sr * 1.3, '#ff7a1a', 0.45);
      g.globalCompositeOperation = 'source-over';
      // the star's disc, with a hot core and a darker red rim
      const disc = g.createRadialGradient(X(sx), Y(sy), 0, X(sx), Y(sy), sr * S);
      disc.addColorStop(0, '#fff3c4');
      disc.addColorStop(0.35, '#ffb02e');
      disc.addColorStop(0.75, '#ff5a1a');
      disc.addColorStop(1, '#a8160a');
      g.fillStyle = disc;
      g.beginPath(); g.arc(X(sx), Y(sy), sr * S, 0, Math.PI * 2); g.fill();
      // boiling surface: dark and bright granules
      for (let i = 0; i < 900; i++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R()) * sr * 0.97;
        const x = sx + Math.cos(a) * d, y = sy + Math.sin(a) * d;
        const r = (0.4 + R() * 1.4) * S;
        g.fillStyle = R() < 0.5 ? `rgba(120,20,0,${0.1 + R() * 0.15})` : `rgba(255,240,180,${0.08 + R() * 0.15})`;
        g.beginPath(); g.arc(X(x), Y(y), r, 0, Math.PI * 2); g.fill();
      }
      // solar flares looping off the rim
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 9; k++) {
        const a = Math.PI + 0.25 + (k / 8) * (Math.PI - 0.5);
        const bx = sx + Math.cos(a) * sr, by = sy + Math.sin(a) * sr;
        const h = 3 + R() * 7, spread = 0.12 + R() * 0.12;
        const ex = sx + Math.cos(a + spread) * sr, ey = sy + Math.sin(a + spread) * sr;
        const mx = (bx + ex) / 2 + Math.cos(a) * h, my = (by + ey) / 2 + Math.sin(a) * h;
        for (const [lw, al] of [[1.1, 0.12], [0.5, 0.35], [0.2, 0.8]] as const) {
          g.strokeStyle = `rgba(255,${150 + Math.round(R() * 60)},60,${al})`;
          g.lineWidth = lw * S;
          g.beginPath();
          g.moveTo(X(bx), Y(by));
          g.quadraticCurveTo(X(mx), Y(my), X(ex), Y(ey));
          g.stroke();
        }
      }
      // embers drifting down the table
      for (let i = 0; i < 260; i++) {
        const x = R() * 54, y = 20 + R() * 60;
        const col = R() < 0.6 ? '#ff8a2a' : '#ffd36b';
        cloud(x, y, 0.35 + R() * 0.6, col, 0.5 + R() * 0.4);
      }
      // heat rings rippling out from the reactor
      for (let k = 0; k < 4; k++) {
        const r = 6 + k * 4.2;
        g.strokeStyle = `rgba(255,${120 + k * 25},40,${0.3 - k * 0.06})`;
        g.lineWidth = S * (0.45 - k * 0.07);
        g.beginPath(); g.arc(X(VX), Y(VY), r * S, 0, Math.PI * 2); g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
      // scorched rock at the bottom, cracked with lava
      const rock = g.createLinearGradient(0, Y(30), 0, Y(-3));
      rock.addColorStop(0, 'rgba(20,8,6,0)');
      rock.addColorStop(0.35, 'rgba(26,10,8,0.95)');
      rock.addColorStop(1, 'rgba(12,5,4,1)');
      g.fillStyle = rock;
      g.fillRect(0, Y(30), W, H - Y(30));
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 16; k++) {
        let x = R() * 54, y = 2 + R() * 20;
        const pts: Pt[] = [[x, y]];
        for (let n = 0; n < 6; n++) {
          x += (R() - 0.5) * 5; y += (R() - 0.5) * 3;
          pts.push([x, y]);
        }
        glowStroke(g, () => pts.forEach(([px, py], n) => (n ? g.lineTo(X(px), Y(py)) : g.moveTo(X(px), Y(py)))), '#ff5a1a', S * 0.12, 0.8);
      }
      g.globalCompositeOperation = 'source-over';
    }
  } else if (hyperStyle === 3) {
  // ---- the deck of a starship: metal hull plates, glowing conduits, portholes ----
    {
      const base = g.createLinearGradient(0, 0, W, H);
      base.addColorStop(0, '#76849a');
      base.addColorStop(0.5, '#5a6679');
      base.addColorStop(1, '#3a4453');
      g.fillStyle = base;
      g.fillRect(0, 0, W, H);
      // brushed metal grain
      for (let i = 0; i < 3000; i++) {
        const v = 150 + R() * 80;
        g.fillStyle = `rgba(${v},${v + 10},${v + 25},${0.025 + R() * 0.04})`;
        g.fillRect(R() * W, R() * H, S * (0.5 + R() * 2), S * 0.05);
      }
      // hull plates: bevelled edges and rivets
      const cols = [-1, 8, 17, 26, 35, 44, 55];
      const rows = [-3, 9, 21, 33, 45, 57, 69, 81, 93, 105, 114];
      for (let i = 0; i < cols.length - 1; i++) {
        for (let j = 0; j < rows.length - 1; j++) {
          const x0 = cols[i] + (j % 2 ? 4.5 : 0), x1 = cols[i + 1] + (j % 2 ? 4.5 : 0);
          const y0 = rows[j], y1 = rows[j + 1];
          const shade = R() * 0.12;
          g.fillStyle = `rgba(0,0,0,${shade})`;
          g.fillRect(X(x0), Y(y1), (x1 - x0) * S, (y1 - y0) * S);
          g.lineWidth = S * 0.12;
          g.strokeStyle = 'rgba(235,242,255,0.45)';
          g.beginPath(); g.moveTo(X(x0), Y(y0)); g.lineTo(X(x0), Y(y1)); g.lineTo(X(x1), Y(y1)); g.stroke();
          g.strokeStyle = 'rgba(0,0,0,0.5)';
          g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x1), Y(y0)); g.lineTo(X(x0), Y(y0)); g.stroke();
          for (const [rx, ry] of [[x0 + 0.8, y0 + 0.8], [x1 - 0.8, y0 + 0.8], [x0 + 0.8, y1 - 0.8], [x1 - 0.8, y1 - 0.8]]) {
            g.fillStyle = 'rgba(220,232,250,0.45)';
            g.beginPath(); g.arc(X(rx), Y(ry), S * 0.22, 0, Math.PI * 2); g.fill();
            g.fillStyle = 'rgba(0,0,0,0.5)';
            g.beginPath(); g.arc(X(rx + 0.07), Y(ry - 0.07), S * 0.12, 0, Math.PI * 2); g.fill();
          }
        }
      }
      // portholes looking out at the stars
      const porthole = (x: number, y: number, r: number) => {
        g.save();
        g.beginPath(); g.arc(X(x), Y(y), r * S, 0, Math.PI * 2); g.clip();
        const sp = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * S);
        sp.addColorStop(0, '#16284f');
        sp.addColorStop(1, '#03050c');
        g.fillStyle = sp;
        g.fillRect(X(x) - r * S, Y(y) - r * S, r * 2 * S, r * 2 * S);
        for (let i = 0; i < 40; i++) {
          g.fillStyle = `rgba(230,240,255,${0.3 + R() * 0.6})`;
          g.fillRect(X(x - r + R() * r * 2), Y(y - r + R() * r * 2), S * 0.1, S * 0.1);
        }
        cloud(x - r * 0.3, y + r * 0.3, r * 0.9, VIOLET, 0.35);
        g.restore();
        g.lineWidth = S * 0.5;
        g.strokeStyle = '#9aa8bb';
        g.beginPath(); g.arc(X(x), Y(y), r * S, 0, Math.PI * 2); g.stroke();
        g.lineWidth = S * 0.15;
        g.strokeStyle = 'rgba(255,255,255,0.5)';
        g.beginPath(); g.arc(X(x), Y(y), (r - 0.15) * S, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
      };
      porthole(9.5, 103, 2.6);
      porthole(44.5, 103, 2.6);
      porthole(25, 106.5, 1.8);
      // glowing energy conduits running across the deck
      g.globalCompositeOperation = 'lighter';
      const conduit = (pts: Pt[], col: string) =>
        glowStroke(g, () => pts.forEach(([px, py], n) => (n ? g.lineTo(X(px), Y(py)) : g.moveTo(X(px), Y(py)))), col, S * 0.3, 0.75);
      conduit([[VX, VY - 4.6], [VX, 49], [33, 46]], '#3de8ff');
      conduit([[VX + 4.6, VY], [36, VY], [36, 72], [29, 77]], '#3de8ff');
      conduit([[VX - 4.6, VY], [24, VY], [24, 62], [BLACK_HOLE.x, 62.5]], '#7cff6b');
      conduit([[19, 50], [16.5, 46], [16.5, 36]], '#7cff6b');
      g.globalCompositeOperation = 'source-over';
      // yellow and black hazard stripes on the lower deck
      const hazard = (x0: number, y0: number, x1: number, y1: number) => {
        g.save();
        g.beginPath();
        g.rect(X(x0), Y(y1), (x1 - x0) * S, (y1 - y0) * S);
        g.clip();
        g.fillStyle = 'rgba(255,190,0,0.85)';
        g.fillRect(X(x0), Y(y1), (x1 - x0) * S, (y1 - y0) * S);
        g.fillStyle = 'rgba(12,12,16,0.9)';
        for (let t = -20; t < 60; t += 1.8) {
          g.beginPath();
          g.moveTo(X(x0 + t), Y(y0));
          g.lineTo(X(x0 + t + 0.9), Y(y0));
          g.lineTo(X(x0 + t + 0.9 + (y1 - y0)), Y(y1));
          g.lineTo(X(x0 + t + (y1 - y0)), Y(y1));
          g.closePath();
          g.fill();
        }
        g.restore();
      };
      hazard(0.9, 9.5, 4.1, 12.2);
      hazard(45.9, 9.5, 49.1, 12.2);
      hazard(13, 3.6, 37, 5.2);
      // stencilled deck markings
      g.save();
      g.font = `800 ${1.2 * S}px Orbitron, 'Segoe UI', sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = 'rgba(230,236,245,0.22)';
      g.fillText('DECK 07', X(10.5), Y(44));
      g.fillText('BAY 3', X(39.5), Y(83));
      g.restore();
    }
  } else {
  // ---- deep space ----
    const base = g.createRadialGradient(X(VX), Y(VY), 0, X(VX), Y(VY), 75 * S);
    base.addColorStop(0, '#12204a');
    base.addColorStop(0.35, mixHex(theme.ambient, '#0b1236', 0.6));
    base.addColorStop(1, '#03040c');
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
  
    g.globalCompositeOperation = 'lighter';
    // nebula clouds: big soft blooms of violet, magenta and teal
    cloud(8, 98, 26, VIOLET, 0.6);
    cloud(44, 100, 22, PINK, 0.45);
    cloud(46, 70, 20, TEAL, 0.4);
    cloud(6, 64, 18, PINK, 0.35);
    cloud(26, 84, 16, VIOLET, 0.4);
    cloud(VX, VY, 24, CYAN, 0.45);
    cloud(10, 36, 20, VIOLET, 0.35);
    cloud(44, 38, 18, PINK, 0.3);
    for (let i = 0; i < 26; i++) {
      cloud(R() * 54, 30 + R() * 84, 4 + R() * 9, [VIOLET, PINK, TEAL, CYAN][i % 4], 0.06 + R() * 0.1);
    }
    // stars, with a few bright ones that have a cross flare
    for (let i = 0; i < 1600; i++) {
      const x = R() * W, y = R() * H, m = R();
      g.fillStyle = `rgba(230,240,255,${0.25 + R() * 0.6})`;
      g.beginPath();
      g.arc(x, y, (m > 0.985 ? 1.7 : m > 0.9 ? 1 : 0.5) * (S / 16), 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 24; i++) {
      const x = R() * 54, y = 34 + R() * 78, s = 0.9 + R() * 1.4;
      const col = [ICE, CYAN, '#ffd9f6'][i % 3];
      g.strokeStyle = hexToRgba(col, 0.75);
      g.lineWidth = S * 0.07;
      g.beginPath();
      g.moveTo(X(x - s), Y(y)); g.lineTo(X(x + s), Y(y));
      g.moveTo(X(x), Y(y - s)); g.lineTo(X(x), Y(y + s));
      g.stroke();
      cloud(x, y, 0.8, col, 0.6);
    }
  
    // ---- hyperspace streaks rushing out of the reactor ----
    for (let i = 0; i < 260; i++) {
      const a = R() * Math.PI * 2;
      const d0 = 5 + Math.pow(R(), 0.8) * 60;
      const len = d0 * (0.12 + R() * 0.35);
      const x0 = VX + Math.cos(a) * d0, y0 = VY + Math.sin(a) * d0;
      const x1 = VX + Math.cos(a) * (d0 + len), y1 = VY + Math.sin(a) * (d0 + len);
      if (y1 < 24 && y0 < 24) continue;
      const col = [ICE, CYAN, VIOLET, PINK][i % 4];
      const gr = g.createLinearGradient(X(x0), Y(y0), X(x1), Y(y1));
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, hexToRgba(col, 0.25 + R() * 0.45));
      g.strokeStyle = gr;
      g.lineWidth = S * (0.06 + (d0 / 60) * 0.22);
      g.beginPath();
      g.moveTo(X(x0), Y(y0));
      g.lineTo(X(x1), Y(y1));
      g.stroke();
    }
    // warp rings: glowing ellipses opening out from the reactor
    for (let k = 0; k < 5; k++) {
      const r = 6 + k * k * 2.6;
      g.strokeStyle = hexToRgba(k % 2 ? VIOLET : CYAN, 0.28 - k * 0.04);
      g.lineWidth = S * (0.5 - k * 0.06);
      g.beginPath();
      g.ellipse(X(VX), Y(VY), r * S, r * 0.8 * S, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  
    // ---- starship deck below the play area: dark hull plates with hazard trim ----
    {
      const deckTop = 23;
      const plate = g.createLinearGradient(0, Y(deckTop + 6), 0, Y(-3));
      plate.addColorStop(0, 'rgba(14,18,30,0)');
      plate.addColorStop(0.3, 'rgba(18,24,40,0.92)');
      plate.addColorStop(1, 'rgba(10,12,22,1)');
      g.fillStyle = plate;
      g.fillRect(0, Y(deckTop + 6), W, H - Y(deckTop + 6));
      // panel seams and rivets
      g.strokeStyle = 'rgba(120,150,200,0.18)';
      g.lineWidth = S * 0.08;
      for (let x = 1; x < 55; x += 6.5) {
        g.beginPath(); g.moveTo(X(x), Y(deckTop + 2)); g.lineTo(X(x), Y(-3)); g.stroke();
      }
      for (const y of [deckTop + 2, 15, 7]) {
        g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); g.stroke();
        for (let x = 1.6; x < 55; x += 3.25) {
          g.fillStyle = 'rgba(160,185,230,0.25)';
          g.beginPath(); g.arc(X(x), Y(y - 0.6), S * 0.16, 0, Math.PI * 2); g.fill();
        }
      }
      // hazard stripes along the outlanes
      const hazard = (x0: number, y0: number, x1: number, y1: number) => {
        g.save();
        g.beginPath();
        g.rect(X(x0), Y(y1), (x1 - x0) * S, (y1 - y0) * S);
        g.clip();
        g.fillStyle = 'rgba(255,170,40,0.55)';
        g.fillRect(X(x0), Y(y1), (x1 - x0) * S, (y1 - y0) * S);
        g.fillStyle = 'rgba(10,10,16,0.85)';
        for (let t = -20; t < 40; t += 1.6) {
          g.beginPath();
          g.moveTo(X(x0 + t), Y(y0));
          g.lineTo(X(x0 + t + 0.8), Y(y0));
          g.lineTo(X(x0 + t + 0.8 + (y1 - y0)), Y(y1));
          g.lineTo(X(x0 + t + (y1 - y0)), Y(y1));
          g.closePath();
          g.fill();
        }
        g.restore();
      };
      hazard(0.9, 9.5, 4.1, 12.2);
      hazard(45.9, 9.5, 49.1, 12.2);
    }
  }

  const line = (pts: Pt[]) => () => pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  const circle = (x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2) => () => g.arc(X(x), Y(y), r * S, a0, a1);
  const w = S * 0.22;

  // ---- the core lock: an energy portal ----
  {
    const H0 = BLACK_HOLE;
    const bg = g.createRadialGradient(X(H0.x), Y(H0.y), H0.r * S, X(H0.x), Y(H0.y), (H0.ringR + 2.5) * S);
    bg.addColorStop(0, 'rgba(0,0,0,1)');
    bg.addColorStop(0.5, 'rgba(8,20,60,0.85)');
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bg;
    g.beginPath(); g.arc(X(H0.x), Y(H0.y), (H0.ringR + 2.5) * S, 0, Math.PI * 2); g.fill();
    glowStroke(g, circle(H0.x, H0.y, H0.ringR + 0.9), ST.c1, w * 0.8, 0.9);
    // orange energy segments around the portal
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * Math.PI * 2 + 0.15, a1 = a0 + 0.65;
      glowStroke(g, circle(H0.x, H0.y, H0.ringR - 1.6, a0, a1), ST.c3, w * 0.7, 0.85);
    }
  }

  // ---- the reactor: a bright core with rings of light ----
  {
    g.globalCompositeOperation = 'lighter';
    cloud(VX, VY, 6.5, ST.c1, 0.45);
    cloud(VX, VY, 3, ICE, 0.6);
    g.globalCompositeOperation = 'source-over';
    glowStroke(g, circle(VX, VY, 3.3), ST.c1, w * 0.6, 0.9);
    glowStroke(g, circle(VX, VY, 4.5, 0.25, Math.PI - 0.25), ST.c3, w * 0.5, 0.8);
    glowStroke(g, circle(VX, VY, 4.5, Math.PI + 0.25, Math.PI * 2 - 0.25), ST.c3, w * 0.5, 0.8);
  }

  // ---- black hole scoop: a dark swirl with a glowing event horizon ----
  if (SCOOP) {
    const sx = SCOOP.x, sy = SCOOP.y;
    const dark = g.createRadialGradient(X(sx), Y(sy), 0, X(sx), Y(sy), (SCOOP.r + 3.4) * S);
    dark.addColorStop(0, 'rgba(0,0,0,1)');
    dark.addColorStop(0.55, 'rgba(20,0,40,0.7)');
    dark.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dark;
    g.fillRect(X(sx) - (SCOOP.r + 3.4) * S, Y(sy) - (SCOOP.r + 3.4) * S, (SCOOP.r + 3.4) * 2 * S, (SCOOP.r + 3.4) * 2 * S);
    for (let k = 0; k < 3; k++) {
      const pts: Pt[] = [];
      for (let t = 0; t <= 1; t += 0.04) {
        const a = k * ((Math.PI * 2) / 3) + t * Math.PI * 1.8;
        const r = SCOOP.r + 0.5 + (1 - t) * 2.6;
        pts.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r]);
      }
      glowStroke(g, line(pts), k === 1 ? ST.c3 : ST.c2, w * 0.45, 0.75);
    }
  }

  // ---- bumpers: a glowing thruster ring under each ----
  for (const [i, b] of BUMPERS.entries()) {
    const col = i < 3 ? [ST.c1, ST.c2, ST.c1][i] : ST.c3;
    glowStroke(g, circle(b.x, b.y, b.r + 1.3), col, w * 0.55, 0.85);
    g.globalCompositeOperation = 'lighter';
    cloud(b.x, b.y, b.r + 3.6, col, 0.3);
    g.globalCompositeOperation = 'source-over';
  }

  // ---- light strips along the inlanes and outlanes ----
  const strip = (x0: number, y0: number, x1: number, y1: number, color: string) =>
    glowStroke(g, line([[x0, y0], [x1, y1]]), color, w * 0.35, 0.6);
  strip(2.75, 15, 2.75, 31, '#ff3b5c');
  strip(47.45, 15, 47.45, 31, '#ff3b5c');
  strip(6.55, 24, 6.55, 31, ST.c1);
  strip(43.45, 24, 43.45, 31, ST.c1);
  // engine glow up the plunger lane
  {
    const gr = g.createLinearGradient(0, Y(10), 0, Y(70));
    gr.addColorStop(0, hexToRgba(ST.c3 === '#fff1c2' ? ST.c1 : ST.c3, 0.5));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.globalCompositeOperation = 'lighter';
    g.fillRect(X(PLUNGER.laneX - 1.2), Y(70), 2.4 * S, 60 * S);
    g.globalCompositeOperation = 'source-over';
  }

  paintInserts(g, X, Y, S);

  // ---- lettering: fewer, bigger, cleaner ----
  const text = makeLettering(g, X, Y, S);
  RANK_NAMES.forEach((n, i) => text(n, 26.6, RANK_Y(i), 0.8, '#eef6ff', 0, 'left', 700, false));
  text('SHOOT AGAIN', 25, 17.6, 0.9, ORANGE, 0, 'center', 700);
  text(TEXT.rampL, 15.6, 39.8, 1.05, RAMPS[0].color, 0.16);
  text(TEXT.rampR, 34.6, 40.4, 1.05, RAMPS[1].color, -0.15);
  text(TEXT.hole, BLACK_HOLE.x, BLACK_HOLE.y + 8.3, 0.8, ICE, 0, 'center', 800);
  text('REACTOR', VX + 0.3, VY + 5.4, 0.62, ICE, 0, 'center', 700, false);
  if (SCOOP) text(SCOOP.name, SCOOP.x, SCOOP.y - 4.4, 0.58, '#ffc0f0', 0, 'center', 700, false);
  ['2X', '3X', '4X', '5X', '6X'].forEach((l, i) => text(l, 18.6, 27.0 + i * 2.6, 0.55, '#ffc48a', 0, 'right', 600, false));
  text('EXTRA BALL', 19.0, 50.0, 0.6, YELLOW, 0, 'center', 600, false);
  text('KICKBACK', 2.6, 20.2, 0.6, YELLOW, 0, 'center', 600, false);
  ['A', 'B', 'C'].forEach((l, i) => text(l, LANE_X[i], 96.4, 1.25, ST.letter, 0, 'center', 800));
  ['2X', '3X', '4X', '5X'].forEach((l, i) => text(l, 19.8 + i * 3.5, 87.4, 0.6, YELLOW, 0, 'center', 600, false));
  // W-A-R-P glows in the orbit lane beside its targets (W at the bottom),
  // F-U-E-L just inside the drop bank (F at the top)
  const letters = currentTable.bankLetters;
  if (letters) {
    g.globalCompositeOperation = 'lighter';
    STANDUPS.forEach((st) => cloud(2.85, st.cy, 2.2, ST.letter, 0.35));
    DROPS.forEach((d) => cloud(39.9, d.cy, 2, ST.c3 === '#fff1c2' ? ST.c1 : ST.c3, 0.35));
    g.globalCompositeOperation = 'source-over';
    STANDUPS.forEach((st, i) => letters.standups[i] && text(letters.standups[i], 2.85, st.cy, 2.0, ST.letter, 0, 'center', 900));
    DROPS.forEach((d, i) => letters.drops[i] && text(letters.drops[i], 39.9, d.cy, 1.75, ST.letter, 0, 'center', 900));
  }

  paintWallShadows(g, X, Y, S);
  return c;
}

/** Backglass scene for the Hyperdrive table; the shared title and ribbon are drawn on top by the caller. */
export function drawHyperBackglassScene(g: CanvasRenderingContext2D, W: number, H: number, theme: Theme) {
  const R = rand(4096);
  const ST = HYPER_STYLES[hyperStyle];
  const bg = g.createRadialGradient(W * 0.5, H * 0.55, 10, W * 0.5, H * 0.5, W * 0.75);
  bg.addColorStop(0, mixHex(theme.ambient, hyperStyle === 2 ? '#6e1a08' : hyperStyle === 3 ? '#3a4656' : '#123a6e', 0.4));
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
    const col = [ST.c1, '#ffffff', ST.c2, ST.c3][i % 4];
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
    gl.addColorStop(0.15, hexToRgba(ST.c1, 0.6));
    gl.addColorStop(0.5, 'rgba(60,90,255,0.18)');
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gl;
    g.fillRect(vx - 150, vy - 150, 300, 300);
    for (const [r, col] of [[46, ST.c1], [70, ST.c3], [98, ST.c1]] as const) {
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
    g.strokeStyle = hexToRgba(ST.c1, 0.9);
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
      gl.addColorStop(0.3, hexToRgba(ST.c3 === '#fff1c2' ? ST.c2 : ST.c3, 0.8));
      gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gl;
      g.fillRect(sx + ex - 34, sy, 68, 68);
    }
    g.globalCompositeOperation = 'source-over';
  }
}
