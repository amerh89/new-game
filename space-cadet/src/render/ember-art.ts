/**
 * Artwork for "Ember Throne: The Dragon's Hoard", drawn from the painted layout
 * Amer picked: black volcanic rock split by glowing lava cracks, a spill of gold
 * around the dragon, a nest of embers under the dragon eggs, a stone courtyard
 * under the castle tower, and gold lettering.
 *
 * The rock, gold, stone and backglass pictures were painted with Amer's Grok
 * connection and live in /textures. They load in the background; until they
 * arrive (or if they never do) everything here is drawn procedurally.
 */
import {
  RANK_NAMES, RANK_Y, BLACK_HOLE, LANE_X, DROPS, STANDUPS, MISSION_TARGETS, BUMPERS, RAMPS, TEXT,
  PLUNGER, PORTAL, BASH_TOY, SPINNER, currentTable,
} from '../table/layout';
import type { Theme } from '../game/profile';
import { PF, PF_W, PF_H, rand, hexToRgba, mixHex, paintInserts, paintWallShadows } from './textures';

const GOLD = '#f2c25a';
const GOLD_DARK = '#8a5a1c';
const EMBER = '#ff7a2e';
const LAVA = '#ff5a14';
const FLAME = '#ffb347';
const BONE = '#f7e6c4';

type Pt = [number, number];

// ---- the painted pictures ---------------------------------------------------
export interface EmberImages {
  basalt?: HTMLImageElement;
  gold?: HTMLImageElement;
  stone?: HTMLImageElement;
  backglass?: HTMLImageElement;
}
export const emberImages: EmberImages = {};
let loading: Promise<boolean> | null = null;

/** load the painted pictures once; resolves true when they are all in */
export function loadEmberArt(): Promise<boolean> {
  if (typeof Image === 'undefined') return Promise.resolve(false);
  loading ??= Promise.all(
    (['basalt', 'gold', 'stone', 'backglass'] as const).map(
      (k) =>
        new Promise<boolean>((res) => {
          const im = new Image();
          im.decoding = 'async';
          im.onload = () => {
            emberImages[k] = im;
            res(true);
          };
          im.onerror = () => res(false);
          im.src = `/textures/ember_${k}.jpg`;
        }),
    ),
  ).then((r) => r.every(Boolean));
  return loading;
}
export const emberArtReady = () => !!(emberImages.basalt && emberImages.gold && emberImages.stone);

/** a soft glowing line */
function glowStroke(g: CanvasRenderingContext2D, path: () => void, color: string, width: number, strength = 1) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const passes: [number, number, string][] = [
    [width * 4, 0.08 * strength, color],
    [width * 2, 0.2 * strength, color],
    [width * 1.1, 0.6 * strength, color],
    [width * 0.45, 0.9 * strength, mixHex(color, '#fff3c0', 0.6)],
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

/** paint an image inside a soft-edged circle or polygon (the edge fades out over `feather` px) */
function softPatch(
  g: CanvasRenderingContext2D, img: CanvasImageSource, tile: number, shape: (h: CanvasRenderingContext2D) => void,
  bounds: [number, number, number, number], feather: number, alpha: number, tint?: string,
) {
  const [x0, y0, x1, y1] = bounds;
  const w = Math.max(1, Math.ceil(x1 - x0)), h = Math.max(1, Math.ceil(y1 - y0));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = c.getContext('2d')!;
  t.translate(-x0, -y0);
  const pat = t.createPattern(img, 'repeat')!;
  const iw = (img as HTMLImageElement).width || 1024;
  pat.setTransform(new DOMMatrix().scale(tile / iw));
  t.fillStyle = pat;
  t.fillRect(x0, y0, w, h);
  if (tint) {
    t.globalCompositeOperation = 'multiply';
    t.fillStyle = tint;
    t.fillRect(x0, y0, w, h);
  }
  // mask: the shape, blurred so its edge is soft
  t.globalCompositeOperation = 'destination-in';
  t.filter = `blur(${feather}px)`;
  t.fillStyle = '#000';
  t.beginPath();
  shape(t);
  t.fill();
  t.filter = 'none';
  g.save();
  g.globalAlpha = alpha;
  g.drawImage(c, x0, y0);
  g.restore();
}

export function drawEmberPlayfield(theme: Theme, res: number): HTMLCanvasElement {
  void theme;
  const W = res;
  const H = Math.round((res * PF_H) / PF_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const S = W / PF_W;
  const X = (x: number) => (x - PF.x0) * S;
  const Y = (y: number) => (PF.y1 - y) * S;
  const R = rand(7717);
  const line = (pts: Pt[]) => () => pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
  const circle = (x: number, y: number, r: number) => () => g.arc(X(x), Y(y), r * S, 0, Math.PI * 2);
  const glowAt = (x: number, y: number, r: number, color: string, a: number) => {
    const gr = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), r * S);
    gr.addColorStop(0, hexToRgba(color, a));
    gr.addColorStop(0.45, hexToRgba(color, a * 0.45));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gr;
    g.fillRect(X(x) - r * S, Y(y) - r * S, r * 2 * S, r * 2 * S);
    g.restore();
  };
  const w = S * 0.22;

  // ---- volcanic rock -----------------------------------------------------------
  g.fillStyle = '#140907';
  g.fillRect(0, 0, W, H);
  const img = emberImages;
  if (img.basalt) {
    const pat = g.createPattern(img.basalt, 'repeat')!;
    // one picture covers about 24 table units, so the cracks read at phone size
    pat.setTransform(new DOMMatrix().scale((24 * S) / img.basalt.width));
    g.fillStyle = pat;
    g.fillRect(0, 0, W, H);
    // warm the black rock a little, as if lit by the lava all around
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(70,26,10,0.32)';
    g.fillRect(0, 0, W, H);
    g.restore();
  } else {
    // procedural stand-in: dark stone with branching lava cracks
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${R() > 0.5 ? '60,50,46' : '0,0,0'},${0.05 + R() * 0.08})`;
      g.fillRect(R() * W, R() * H, S * (0.3 + R()), S * (0.3 + R()));
    }
    for (let k = 0; k < 70; k++) {
      let x = PF.x0 + R() * PF_W, y = PF.y0 + R() * PF_H, a = R() * Math.PI * 2;
      const pts: Pt[] = [[x, y]];
      for (let s = 0; s < 6; s++) {
        a += (R() - 0.5) * 1.4;
        x += Math.cos(a) * (1.5 + R() * 2.5);
        y += Math.sin(a) * (1.5 + R() * 2.5);
        pts.push([x, y]);
      }
      glowStroke(g, line(pts), LAVA, w * (0.25 + R() * 0.25), 0.7);
    }
  }

  // a big crack of lava down the middle of the lower playfield, with branches
  {
    const main: Pt[] = [[26.6, 47], [25.4, 42], [26.8, 37], [24.6, 31], [26.2, 25], [24.8, 18], [25.8, 11], [25.0, 4]];
    glowStroke(g, line(main), LAVA, w * 0.9, 0.85);
    for (let k = 0; k < main.length - 1; k++) {
      const [x, y] = main[k];
      const sgn = k % 2 ? 1 : -1;
      const br: Pt[] = [[x, y], [x + sgn * (2 + R() * 2), y - 1.5 - R() * 2], [x + sgn * (4 + R() * 3), y - 2 - R() * 3]];
      glowStroke(g, line(br), LAVA, w * 0.45, 0.6);
    }
    glowAt(25.6, 14, 12, LAVA, 0.12);
  }
  // warm light seeping up from below everywhere, strongest near the flippers
  {
    const gr = g.createLinearGradient(0, Y(0), 0, Y(60));
    gr.addColorStop(0, 'rgba(255,90,20,0.16)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gr;
    g.fillRect(0, Y(60), W, Y(0) - Y(60));
    g.restore();
  }

  // ---- gold rails along both sides, like the gilded edge of the painting ----
  const goldStrip = (x0: number, x1: number) => {
    const gg = g.createLinearGradient(X(x0), 0, X(x1), 0);
    gg.addColorStop(0, '#3a1a0c');
    gg.addColorStop(0.5, '#5c2c12');
    gg.addColorStop(1, '#2a1208');
    g.fillStyle = gg;
    g.fillRect(X(x0), 0, X(x1) - X(x0), H);
    g.fillStyle = GOLD;
    g.fillRect(X(x1) - S * 0.2, 0, S * 0.2, H);
  };
  goldStrip(PF.x0, 1.1);
  goldStrip(48.7, 49.5);

  // ---- the castle courtyard under the tower ----
  if (PORTAL) {
    const { x, y } = PORTAL;
    const poly: Pt[] = [[36.6, 88.4], [44.8, 86.6], [48.6, 92], [47.0, 100.5], [40.2, 101.5], [36.0, 95.5]];
    const xs = poly.map((p) => X(p[0])), ys = poly.map((p) => Y(p[1]));
    if (img.stone) {
      softPatch(g, img.stone, 7 * S, (h) => poly.forEach(([px, py], i) => (i ? h.lineTo(X(px), Y(py)) : h.moveTo(X(px), Y(py)))),
        [Math.min(...xs) - 8, Math.min(...ys) - 8, Math.max(...xs) + 8, Math.max(...ys) + 8], S * 0.6, 0.85, '#c9a88a');
    } else {
      g.fillStyle = 'rgba(90,80,72,0.6)';
      g.beginPath();
      line(poly)();
      g.fill();
    }
    glowAt(x, y, 6, FLAME, 0.4);
    glowStroke(g, circle(x, y, PORTAL.r + 1.9), GOLD, w * 0.35, 0.7);
  }

  // ---- the dragon's gold: coins spilling out around the hoard ----
  if (BASH_TOY) {
    const { x, y } = BASH_TOY;
    const rr = 9.4;
    glowAt(x, y, 14, '#ffae3a', 0.32);
    if (img.gold) {
      // an uneven pile, wider at the bottom where coins have tumbled toward the flippers
      const blob = (h: CanvasRenderingContext2D) => {
        for (let k = 0; k <= 48; k++) {
          const a = (k / 48) * Math.PI * 2;
          const r = rr * (0.86 + 0.12 * Math.sin(a * 5 + 1.3) + 0.08 * Math.sin(a * 9)) * (Math.sin(a) < 0 ? 1.06 : 0.92);
          const px = X(x + Math.cos(a) * r), py = Y(y + Math.sin(a) * r);
          if (k) h.lineTo(px, py);
          else h.moveTo(px, py);
        }
        h.closePath();
      };
      softPatch(g, img.gold, 5 * S, blob, [X(x - rr - 2), Y(y + rr + 2), X(x + rr + 2), Y(y - rr - 2)], S * 1.1, 0.95);
      // stray coins further out
      for (let k = 0; k < 26; k++) {
        const a = R() * Math.PI * 2, r = rr + 0.5 + R() * 3.5;
        const cx = x + Math.cos(a) * r, cy = y + Math.sin(a) * r * 1.05;
        if (Math.hypot(cx - BLACK_HOLE.x, cy - BLACK_HOLE.y) < 3) continue;
        const cg = g.createRadialGradient(X(cx) - S * 0.12, Y(cy) - S * 0.12, 0, X(cx), Y(cy), S * 0.42);
        cg.addColorStop(0, '#fff0b0');
        cg.addColorStop(0.5, GOLD);
        cg.addColorStop(1, GOLD_DARK);
        g.fillStyle = cg;
        g.beginPath();
        g.ellipse(X(cx), Y(cy), S * 0.42, S * 0.34, R() * 3, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      const dg = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), rr * S);
      dg.addColorStop(0, 'rgba(255,200,90,0.75)');
      dg.addColorStop(0.7, 'rgba(200,130,40,0.5)');
      dg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = dg;
      g.beginPath(); g.arc(X(x), Y(y), rr * S, 0, Math.PI * 2); g.fill();
    }
  }

  // ---- the dragon's mouth: a fiery ring around the scoop ----
  {
    const { x, y } = BLACK_HOLE;
    glowAt(x, y, 5, LAVA, 0.5);
    glowStroke(g, circle(x, y, 2.7), FLAME, w * 0.4, 0.85);
  }

  // ---- the ember nest under the dragon eggs ----
  if (BUMPERS.length) {
    const cx = BUMPERS.reduce((s, b) => s + b.x, 0) / BUMPERS.length;
    const cy = BUMPERS.reduce((s, b) => s + b.y, 0) / BUMPERS.length;
    const dark = g.createRadialGradient(X(cx), Y(cy), 0, X(cx), Y(cy), 10 * S);
    dark.addColorStop(0, 'rgba(0,0,0,0.55)');
    dark.addColorStop(0.75, 'rgba(0,0,0,0.25)');
    dark.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = dark;
    g.fillRect(X(cx) - 10 * S, Y(cy) - 10 * S, 20 * S, 20 * S);
    glowAt(cx, cy, 10, LAVA, 0.22);
    for (const b of BUMPERS) {
      glowAt(b.x, b.y, b.r + 3.4, EMBER, 0.45);
      glowStroke(g, circle(b.x, b.y, b.r + 1.5), LAVA, w * 0.4, 0.75);
    }
    // embers scattered through the nest
    for (let k = 0; k < 60; k++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 9.5;
      const ex = cx + Math.cos(a) * r, ey = cy + Math.sin(a) * r;
      g.fillStyle = hexToRgba(R() > 0.5 ? FLAME : LAVA, 0.35 + R() * 0.5);
      g.beginPath(); g.arc(X(ex), Y(ey), S * (0.08 + R() * 0.16), 0, Math.PI * 2); g.fill();
    }
  }

  // ---- the shield wall: a dark iron plate behind the F-I-R-E shields ----
  if (DROPS.length) {
    const a = DROPS[0], b = DROPS[DROPS.length - 1];
    g.save();
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineCap = 'round';
    g.lineWidth = 3.2 * S;
    g.beginPath(); g.moveTo(X(a.cx), Y(a.cy - 1.6)); g.lineTo(X(b.cx), Y(b.cy + 1.6)); g.stroke();
    g.restore();
    glowStroke(g, line([[a.cx - 2.6, a.cy - 2.2], [b.cx - 2.6, b.cy + 2.2]]), GOLD, w * 0.3, 0.5);
  }

  // ---- shot arrows: flames leading into the two ramps ----
  const flame = (x: number, y: number, ang: number, color: string, len: number) => {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const nx = -dy, ny = dx;
    const pts: Pt[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const wv = Math.sin(t * Math.PI) * 0.9 * (1 - t * 0.4);
      pts.push([x + dx * len * t + nx * wv, y + dy * len * t + ny * wv]);
    }
    for (let i = 12; i >= 0; i--) {
      const t = i / 12;
      const wv = Math.sin(t * Math.PI) * 0.9 * (1 - t * 0.4);
      pts.push([x + dx * len * t - nx * wv, y + dy * len * t - ny * wv]);
    }
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = hexToRgba(color, 0.35);
    g.beginPath(); line(pts)(); g.closePath(); g.fill();
    g.restore();
    glowStroke(g, line(pts), color, w * 0.22, 0.8);
  };
  for (const [r, col] of [[RAMPS[0], EMBER], [RAMPS[1], GOLD]] as const) {
    const p0 = r.pts[0], p1 = r.pts[4];
    const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    flame(p0.x - Math.cos(ang) * 8.4, p0.y - Math.sin(ang) * 8.4, ang, col, 5.2);
  }

  // glowing strips along the inlanes and outlanes
  const strip = (x0: number, y0: number, x1: number, y1: number, color: string) =>
    glowStroke(g, line([[x0, y0], [x1, y1]]), color, w * 0.35, 0.6);
  strip(2.75, 15, 2.75, 31, '#ff3b2f');
  strip(47.45, 15, 47.45, 31, '#ff3b2f');
  strip(6.55, 24, 6.55, 31, FLAME);
  strip(43.45, 24, 43.45, 31, FLAME);
  // the plunger lane: a channel of lava
  glowStroke(g, line([[PLUNGER.laneX, 14], [PLUNGER.laneX, 76]]), LAVA, w * 0.5, 0.55);

  paintInserts(g, X, Y, S);

  // ---- lettering: gold serif capitals ----
  const text = (t: string, x: number, y: number, size: number, color: string, rot = 0, align: CanvasTextAlign = 'center', weight = 700, glow = true) => {
    g.save();
    g.translate(X(x), Y(y));
    g.rotate(rot);
    g.font = `${weight} ${size * S}px Georgia, 'Times New Roman', serif`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    if (glow) {
      g.shadowColor = hexToRgba(color, 0.85);
      g.shadowBlur = size * S * 0.6;
    }
    g.lineWidth = size * S * 0.16;
    g.strokeStyle = 'rgba(20,6,2,0.85)';
    g.strokeText(t, 0, 0);
    g.fillStyle = color;
    g.fillText(t, 0, 0);
    g.restore();
  };
  RANK_NAMES.forEach((n, i) => text(n, 26.6, RANK_Y(i), 0.74, BONE, 0, 'left', 700, false));
  text('RANK', 23.4, RANK_Y(4), 0.85, GOLD, -Math.PI / 2, 'center', 700, false);
  text('SHOOT AGAIN', 25, 17.6, 0.9, FLAME, 0, 'center', 700);
  text(TEXT.rampL, RAMPS[0].pts[0].x - 0.2, RAMPS[0].pts[0].y - 9.8, 0.78, EMBER, 0.05);
  text(TEXT.rampR, RAMPS[1].pts[0].x - 0.3, RAMPS[1].pts[0].y - 10.2, 0.78, GOLD, -0.02);
  text(TEXT.hole, BLACK_HOLE.x, BLACK_HOLE.y - 3.9, 0.66, '#ffd9a0', 0, 'center', 700);
  text('STARTS QUESTS', BLACK_HOLE.x, BLACK_HOLE.y - 5.0, 0.44, '#ffd9a0', 0, 'center', 600, false);
  if (PORTAL) {
    text(PORTAL.name, PORTAL.x - 1.2, PORTAL.y - 4.1, 0.58, GOLD, 0, 'center', 700, false);
    text('LOCK · MULTIBALL', PORTAL.x - 1.2, PORTAL.y - 5.1, 0.4, GOLD, 0, 'center', 600, false);
  }
  text('SPINNER', 2.9, SPINNER.ay - 5.6, 0.42, GOLD, Math.PI / 2, 'center', 600, false);
  MISSION_TARGETS.forEach((m, i) => text('QUEST', m.cx + (i ? 2.4 : -2.4), m.cy + 2.6, 0.42, FLAME, 0, 'center', 700, false));
  ['2X', '3X', '4X', '5X', '6X'].forEach((l, i) => text(l, 18.6, 27.0 + i * 2.6, 0.55, '#ffd29a', 0, 'right', 600, false));
  text('BONUS', 20.4, 41.0, 0.55, '#ffd29a', 0, 'center', 700, false);
  const eb = currentTable.insertAt?.extraBall ?? [19, 52];
  const jp = currentTable.insertAt?.jackpot ?? [31, 52];
  text('EXTRA BALL', eb[0], eb[1] - 1.6, 0.46, FLAME, 0, 'center', 600, false);
  text('SUPER JACKPOT', jp[0], jp[1] - 1.7, 0.44, '#ffc070', 0, 'center', 600, false);
  text('DRAGON', 2.6, 20.2, 0.46, FLAME, 0, 'center', 600, false);
  text('KICKBACK', 2.6, 19.1, 0.42, FLAME, 0, 'center', 600, false);
  text('DANGER', 47.45, 20.2, 0.48, '#ff8a6a', 0, 'center', 600, false);
  text(TEXT.orbit, 2.85, 33.4, 0.46, GOLD, 0, 'center', 700, false);
  // A-S-H skill-shot letters above the lanes, on dark discs ringed in gold
  const lt = currentTable.lanes?.letters ?? '';
  LANE_X.forEach((x, i) => {
    const l = lt[i];
    if (!l) return;
    glowAt(x, 99.6, 2.2, FLAME, 0.5);
    g.fillStyle = '#1e0a04';
    g.beginPath(); g.arc(X(x), Y(99.6), 1.35 * S, 0, Math.PI * 2); g.fill();
    g.strokeStyle = GOLD;
    g.lineWidth = 0.28 * S;
    g.stroke();
    text(l, x, 99.5, 1.35, FLAME, 0, 'center', 900);
  });
  text('SKILL SHOT', (LANE_X[0] + LANE_X[LANE_X.length - 1]) / 2, 101.9, 0.5, BONE, 0, 'center', 600, false);
  ['2X', '3X', '4X', '5X'].forEach((l, i) => {
    const at = currentTable.insertAt?.[`mult${i}`] ?? [19.8 + i * 3.5, 89.2];
    text(l, at[0], at[1] - 1.8, 0.5, FLAME, 0, 'center', 600, false);
  });
  const letters = currentTable.bankLetters;
  if (letters) {
    DROPS.forEach((d, i) => {
      const l = letters.drops[i];
      if (l) text(l, d.cx - 4.6, d.cy - 0.1, 1.05, FLAME, 0, 'center', 900);
    });
    STANDUPS.forEach((st, i) => {
      const l = letters.standups[i];
      if (!l || st.faceAngle === undefined) return;
      text(l, st.cx + Math.cos(st.faceAngle) * 2.3, st.cy + Math.sin(st.faceAngle) * 2.3 - 0.02, 0.85, '#2a1206', 0, 'center', 900, false);
    });
  }
  if (BASH_TOY) text(TEXT.standupBank, BASH_TOY.x, BASH_TOY.y + 10.9, 0.55, GOLD, 0, 'center', 700, false);
  text(TEXT.dropBank, DROPS[0].cx - 2.0, (DROPS[0].cy + DROPS[DROPS.length - 1].cy) / 2, 0.46, GOLD, -Math.PI / 2, 'center', 700, false);

  paintWallShadows(g, X, Y, S);
  return c;
}

/** the backglass picture: the painted dragon on its hoard, or a drawn stand-in */
export function drawEmberBackglassScene(g: CanvasRenderingContext2D, W: number, H: number, theme: Theme) {
  void theme;
  const im = emberImages.backglass;
  if (im) {
    // cover the frame, keeping the dragon's head in view
    const s = Math.max(W / im.width, H / im.height);
    const dw = im.width * s, dh = im.height * s;
    g.drawImage(im, (W - dw) * 0.45, (H - dh) * 0.5, dw, dh);
    const v = g.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, 'rgba(0,0,0,0.25)');
    v.addColorStop(0.5, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    return;
  }
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a0604');
  bg.addColorStop(0.6, '#3a0e06');
  bg.addColorStop(1, '#6a2a08');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W * 0.5, H * 0.75, 10, W * 0.5, H * 0.75, W * 0.6);
  glow.addColorStop(0, 'rgba(255,190,80,0.55)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
}

/** a heraldic shield face for a drop target: red field, gold rim and a gold letter */
export function drawShieldFace(letter: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1a0a06';
  g.fillRect(0, 0, 128, 160);
  const shield = (inset: number) => {
    g.beginPath();
    g.moveTo(10 + inset, 12 + inset);
    g.quadraticCurveTo(64, 2 + inset, 118 - inset, 12 + inset);
    g.lineTo(118 - inset, 70);
    g.quadraticCurveTo(116 - inset, 124 - inset * 0.6, 64, 154 - inset * 1.4);
    g.quadraticCurveTo(12 + inset, 124 - inset * 0.6, 10 + inset, 70);
    g.closePath();
  };
  const rim = g.createLinearGradient(0, 0, 128, 160);
  rim.addColorStop(0, '#fff0b0');
  rim.addColorStop(0.4, GOLD);
  rim.addColorStop(1, GOLD_DARK);
  shield(0);
  g.fillStyle = rim;
  g.fill();
  const field = g.createLinearGradient(0, 0, 0, 160);
  field.addColorStop(0, '#c4161a');
  field.addColorStop(1, '#6a0a0c');
  shield(9);
  g.fillStyle = field;
  g.fill();
  g.font = "900 78px Georgia, 'Times New Roman', serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = '#4a1a06';
  g.strokeText(letter, 64, 78);
  const lg = g.createLinearGradient(0, 40, 0, 110);
  lg.addColorStop(0, '#fff4c0');
  lg.addColorStop(1, GOLD);
  g.fillStyle = lg;
  g.fillText(letter, 64, 78);
  return c;
}
