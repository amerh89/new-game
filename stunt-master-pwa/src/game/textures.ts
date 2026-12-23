import * as THREE from 'three';
import type { TextureId } from './types';

/**
 * Every picture in the game is painted here on small canvases. NearestFilter and
 * no mipmaps keep the chunky PS1 texel look.
 */

export const FONT = '"Stunt Block", Impact, sans-serif';

type Ctx = CanvasRenderingContext2D;
type Painter = (g: Ctx, w: number, h: number, r: () => number) => void;

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return ((s >>> 8) & 0xffff) / 0x10000;
  };
}

const cache = new Map<string, THREE.CanvasTexture>();

export function paint(key: string, w: number, h: number, fn: Painter): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  let seed = 7;
  for (const ch of key) seed = Math.imul(seed, 31) + ch.charCodeAt(0);
  fn(g, w, h, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

const hsl = (h: number, s: number, l: number): string => `hsl(${h} ${s}% ${l}%)`;
const fill = (g: Ctx, c: string, x: number, y: number, w: number, h: number): void => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};
/** Random soft blotches that break up flat colour. */
function grime(g: Ctx, w: number, h: number, r: () => number, n: number, dark = 0.16, light = 0.1): void {
  for (let i = 0; i < n; i++) {
    const s = 1 + Math.floor(r() * 4);
    g.fillStyle = r() < 0.6 ? `rgba(20,8,24,${dark * r()})` : `rgba(255,230,180,${light * r()})`;
    g.fillRect(Math.floor(r() * w), Math.floor(r() * h), s, s);
  }
}

function bricks(hue: number, sat: number, light: number, mortar: string): Painter {
  return (g, w, h, r) => {
    fill(g, mortar, 0, 0, w, h);
    const rows = 10;
    const bh = h / rows;
    const bw = w / 4;
    for (let y = 0; y < rows; y++) {
      for (let x = -1; x < 5; x++) {
        const off = y % 2 ? bw / 2 : 0;
        const odd = r() < 0.12;
        const l = light + (r() - 0.5) * 10 + (odd ? -8 : 0);
        const x0 = Math.round(x * bw + off);
        const y0 = Math.round(y * bh);
        const wide = Math.round(bw) - 2;
        const tall = Math.round(bh) - 2;
        fill(g, hsl(hue + (r() - 0.5) * 8, sat, l), x0, y0, wide, tall);
        fill(g, hsl(hue + 8, sat, l + 9), x0, y0, wide, 1);
        fill(g, hsl(hue - 8, sat, l - 9), x0, y0 + tall - 1, wide, 1);
      }
    }
    // Wrap the seam so the staggered rows tile.
    grime(g, w, h, r, 420);
  };
}

const crateFace: Painter = (g, w, h, r) => {
  fill(g, '#7a4a22', 0, 0, w, h);
  const plank = h / 5;
  for (let i = 0; i < 5; i++) {
    const l = 38 + r() * 8;
    fill(g, hsl(30, 52, l), 0, i * plank, w, plank - 2);
    fill(g, hsl(33, 55, l + 9), 0, i * plank, w, 1);
    for (let k = 0; k < 5; k++) fill(g, hsl(28, 50, l - 8), r() * w, i * plank + 2 + r() * (plank - 6), 6 + r() * 16, 1);
  }
  // Cross brace
  g.lineCap = 'butt';
  for (const [a, b] of [[0, w], [w, 0]] as const) {
    g.strokeStyle = '#4e2c14';
    g.lineWidth = 15;
    g.beginPath();
    g.moveTo(a, 0);
    g.lineTo(b, h);
    g.stroke();
    g.strokeStyle = '#bd8240';
    g.lineWidth = 11;
    g.stroke();
  }
  // Frame
  const f = 11;
  for (const [x, y, ww, hh] of [[0, 0, w, f], [0, h - f, w, f], [0, 0, f, h], [w - f, 0, f, h]] as const) {
    fill(g, '#c98d48', x, y, ww, hh);
    g.strokeStyle = '#55300f';
    g.lineWidth = 2;
    g.strokeRect(x + 1, y + 1, ww - 2, hh - 2);
  }
  for (const x of [5, w - 7]) for (const y of [5, h - 7]) fill(g, '#3a2410', x, y, 3, 3);
  grime(g, w, h, r, 160);
};

const planks = (hue: number, light: number): Painter => (g, w, h, r) => {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const l = light + (r() - 0.5) * 9;
    const x = (i * w) / n;
    fill(g, hsl(hue, 44, l), x, 0, w / n, h);
    fill(g, hsl(hue, 44, l + 8), x, 0, 1, h);
    fill(g, hsl(hue, 40, l - 16), x + w / n - 2, 0, 2, h);
    for (let k = 0; k < 9; k++) fill(g, hsl(hue, 40, l - 6), x + 2 + r() * (w / n - 6), r() * h, 1, 8 + r() * 22);
    const cut = Math.floor(r() * h);
    fill(g, hsl(hue, 40, l - 18), x, cut, w / n, 2);
    fill(g, '#2c1a10', x + 5, cut + 5, 2, 2);
    fill(g, '#2c1a10', x + w / n - 9, cut + 5, 2, 2);
  }
  grime(g, w, h, r, 200);
};

const awning = (a: string, b: string, c: string): Painter => (g, w, h, r) => {
  fill(g, a, 0, 0, w, h);
  fill(g, b, w / 2, 0, w / 2, h);
  fill(g, c, 0, h - 8, w, 4);
  fill(g, 'rgba(0,0,0,.18)', 0, h - 4, w, 4);
  grime(g, w, h, r, 40);
};

const tiles = (n: number, base: (x: number, y: number, r: () => number) => string, grout: string): Painter => (g, w, h, r) => {
  fill(g, grout, 0, 0, w, h);
  const s = w / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      fill(g, base(x, y, r), x * s + 1, y * s + 1, s - 2, s - 2);
      fill(g, 'rgba(255,255,255,.18)', x * s + 1, y * s + 1, s - 2, 2);
      fill(g, 'rgba(0,0,0,.14)', x * s + 1, y * s + s - 3, s - 2, 2);
    }
  }
  grime(g, w, h, r, 120, 0.1, 0.08);
};

const PAINTERS: Record<TextureId, { w: number; h: number; fn: Painter }> = {
  brick: { w: 128, h: 128, fn: bricks(12, 52, 42, '#54332f') },
  brickDark: { w: 128, h: 128, fn: bricks(350, 30, 36, '#3f2a34') },
  brickTan: { w: 128, h: 128, fn: bricks(24, 44, 51, '#6b4a3a') },
  graffiti: {
    w: 128, h: 128,
    fn: (g, w, h, r) => {
      bricks(18, 40, 46, '#59382f')(g, w, h, r);
      g.lineJoin = 'round';
      const blob = (c: string, edge: string, pts: number[][]): void => {
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x!, y!) : g.moveTo(x!, y!)));
        g.closePath();
        g.fillStyle = c;
        g.fill();
        g.strokeStyle = edge;
        g.lineWidth = 4;
        g.stroke();
      };
      blob('#ffd23c', '#3a1430', [[8, 60], [30, 40], [48, 56], [66, 36], [88, 52], [112, 34], [120, 62], [92, 84], [70, 72], [46, 90], [26, 78]]);
      blob('#ff5a4a', '#3a1430', [[22, 62], [34, 52], [48, 66], [66, 48], [86, 62], [106, 48], [108, 60], [90, 74], [70, 62], [46, 78]]);
      fill(g, '#fff6d8', 36, 58, 7, 4);
      fill(g, '#fff6d8', 72, 54, 7, 4);
      g.strokeStyle = '#46c2b2';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(12, 104);
      g.bezierCurveTo(40, 90, 60, 120, 112, 100);
      g.stroke();
      grime(g, w, h, r, 160);
    },
  },
  asphalt: {
    w: 128, h: 128,
    fn: (g, w, h, r) => {
      fill(g, '#5c4f5a', 0, 0, w, h);
      for (let i = 0; i < 1300; i++) fill(g, hsl(300 + r() * 40, 8, 28 + r() * 18), r() * w, r() * h, 2, 2);
      g.strokeStyle = '#3c3140';
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        let x = r() * w;
        let y = r() * h;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 6; k++) g.lineTo((x += (r() - 0.5) * 34), (y += (r() - 0.3) * 20));
        g.stroke();
      }
      for (let i = 0; i < 3; i++) fill(g, 'rgba(255,190,120,.09)', r() * 90, r() * 100, 30 + r() * 20, 8 + r() * 10);
    },
  },
  pavement: {
    w: 128, h: 128,
    fn: tiles(4, (_x, _y, r) => hsl(24, 13, 47 + r() * 8), '#5a4848'),
  },
  planks: { w: 128, h: 128, fn: planks(28, 43) },
  crate: { w: 96, h: 96, fn: crateFace },
  barricade: {
    w: 128, h: 64,
    fn: (g, w, h, r) => {
      fill(g, '#ff8a1e', 0, 0, w, h);
      g.fillStyle = '#fff3dc';
      for (let x = -40; x < w + 40; x += 42) {
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x + 21, h);
        g.lineTo(x + 53, 0);
        g.lineTo(x + 32, 0);
        g.fill();
      }
      fill(g, '#b9500c', 0, 0, w, 4);
      fill(g, '#b9500c', 0, h - 4, w, 4);
      grime(g, w, h, r, 120);
    },
  },
  tileWall: {
    w: 128, h: 256,
    fn: (g, w, h, r) => {
      // Jade tiles above dark wainscot, with a gold fret band between.
      const s = 16;
      fill(g, '#0f4a3b', 0, 0, w, h);
      for (let y = 0; y < h; y += s)
        for (let x = 0; x < w; x += s) {
          const l = 34 + r() * 7;
          fill(g, hsl(160, 48, l), x + 1, y + 1, s - 2, s - 2);
          fill(g, hsl(156, 50, l + 13), x + 1, y + 1, s - 2, 2);
        }
      const band = (y: number): void => {
        fill(g, '#8a1420', 0, y, w, 20);
        g.strokeStyle = '#f2bd4b';
        g.lineWidth = 2;
        for (let x = 0; x < w; x += 32) {
          g.beginPath();
          g.moveTo(x + 3, y + 16);
          g.lineTo(x + 3, y + 4);
          g.lineTo(x + 27, y + 4);
          g.lineTo(x + 27, y + 13);
          g.lineTo(x + 12, y + 13);
          g.lineTo(x + 12, y + 9);
          g.lineTo(x + 20, y + 9);
          g.stroke();
        }
      };
      band(h - 98);
      fill(g, '#5e2018', 0, h - 78, w, 78);
      for (let x = 0; x < w; x += 32) {
        fill(g, '#7d2d1e', x + 3, h - 70, 26, 56);
        fill(g, '#9c4128', x + 3, h - 70, 26, 2);
        fill(g, '#451410', x + 3, h - 16, 26, 2);
      }
      grime(g, w, h, r, 260, 0.12, 0.07);
    },
  },
  tileFloor: {
    w: 128, h: 128,
    fn: tiles(4, (x, y, r) => ((x + y) % 2 ? hsl(6, 55, 38 + r() * 5) : hsl(38, 58, 72 + r() * 6)), '#5a2a22'),
  },
  kitchenWall: {
    w: 128, h: 128,
    fn: tiles(8, (_x, y, r) => (y === 3 ? hsl(354, 58, 46) : hsl(44, 30, 76 + r() * 8)), '#a08f7c'),
  },
  metal: {
    w: 64, h: 64,
    fn: (g, w, h, r) => {
      fill(g, '#8d94a0', 0, 0, w, h);
      for (let y = 0; y < h; y++) fill(g, `rgba(255,255,255,${r() * 0.14})`, 0, y, w, 1);
      fill(g, '#c3cad3', 0, 0, w, 2);
      fill(g, '#c3cad3', 0, 0, 2, h);
      fill(g, '#565c6a', 0, h - 2, w, 2);
      fill(g, '#565c6a', w - 2, 0, 2, h);
      for (const x of [5, w - 8]) for (const y of [5, h - 8]) fill(g, '#5b6270', x, y, 3, 3);
      grime(g, w, h, r, 50);
    },
  },
  roof: {
    w: 128, h: 128,
    fn: (g, w, h, r) => {
      fill(g, '#6d5561', 0, 0, w, h);
      for (let i = 0; i < 900; i++) fill(g, hsl(330 + r() * 40, 12, 33 + r() * 16), r() * w, r() * h, 2, 2);
      for (let y = 0; y < h; y += 32) {
        fill(g, '#4b3946', 0, y, w, 2);
        fill(g, '#8b6c74', 0, y + 2, w, 1);
      }
      fill(g, '#4b3946', 40, 0, 2, 32);
      fill(g, '#4b3946', 96, 32, 2, 32);
      fill(g, '#4b3946', 20, 64, 2, 32);
      fill(g, '#4b3946', 74, 96, 2, 32);
    },
  },
  concrete: {
    w: 128, h: 128,
    fn: (g, w, h, r) => {
      fill(g, '#9a8780', 0, 0, w, h);
      for (let i = 0; i < 700; i++) fill(g, hsl(18, 9, 48 + r() * 16), r() * w, r() * h, 2, 2);
      fill(g, '#74645f', 0, 0, w, 2);
      fill(g, '#74645f', 0, 0, 2, h);
      for (let i = 0; i < 6; i++) fill(g, 'rgba(60,34,40,.18)', r() * w, 0, 3 + r() * 5, 30 + r() * 80);
    },
  },
  awning: { w: 64, h: 64, fn: awning('#d92d33', '#fff0d2', '#f0b43c') },
  awningGreen: { w: 64, h: 64, fn: awning('#1f8060', '#fff0d2', '#f0b43c') },
  water: {
    w: 128, h: 128,
    fn: (g, w, h, r) => {
      fill(g, '#1f6d74', 0, 0, w, h);
      for (let i = 0; i < 90; i++) fill(g, r() < 0.5 ? '#2f8c8c' : '#175a66', r() * w, r() * h, 10 + r() * 26, 2);
      for (let i = 0; i < 26; i++) fill(g, r() < 0.6 ? '#ffb867' : '#ffe2a8', r() * w, r() * h, 6 + r() * 14, 2);
    },
  },
  panel: {
    w: 128, h: 80,
    fn: (g, w, h, r) => {
      fill(g, '#6b3d1c', 0, 0, w, h);
      for (let i = 0; i < 5; i++) {
        fill(g, hsl(26, 55, 36 + r() * 8), (i * w) / 5, 0, w / 5 - 2, h);
        fill(g, hsl(26, 55, 22), (i * w) / 5 + w / 5 - 2, 0, 2, h);
      }
      fill(g, '#a8662c', 0, 8, w, 9);
      fill(g, '#a8662c', 0, h - 17, w, 9);
      // A chalk X marks the spot.
      g.strokeStyle = '#ffe9b8';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(44, 22);
      g.lineTo(84, 58);
      g.moveTo(84, 22);
      g.lineTo(44, 58);
      g.stroke();
      grime(g, w, h, r, 140);
    },
  },
  dumpster: {
    w: 128, h: 96,
    fn: (g, w, h, r) => {
      fill(g, '#2f7050', 0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        fill(g, '#3d8a64', x, 14, 3, h);
        fill(g, '#1f4f3a', x + 12, 14, 3, h);
      }
      fill(g, '#24563f', 0, 0, w, 14);
      fill(g, '#5fae86', 0, 12, w, 2);
      for (let i = 0; i < 16; i++) fill(g, 'rgba(150,72,30,.5)', r() * w, h - 20 + r() * 20, 5 + r() * 8, 3 + r() * 5);
      grime(g, w, h, r, 150);
    },
  },
  redLacquer: {
    w: 64, h: 64,
    fn: (g, w, h, r) => {
      fill(g, '#b81f26', 0, 0, w, h);
      fill(g, '#dc4338', 0, 0, 8, h);
      fill(g, '#7e1220', w - 8, 0, 8, h);
      fill(g, '#efb545', 0, 2, w, 4);
      fill(g, '#efb545', 0, h - 6, w, 4);
      for (let y = 18; y < h - 8; y += 14) for (let x = 14; x < w - 8; x += 16) fill(g, '#efb545', x, y, 4, 4);
      grime(g, w, h, r, 30);
    },
  },
  shutter: {
    w: 64, h: 64,
    fn: (g, w, h) => {
      for (let y = 0; y < h; y += 8) {
        fill(g, '#a7afb8', 0, y, w, 8);
        fill(g, '#d3d9df', 0, y, w, 2);
        fill(g, '#6a7280', 0, y + 6, w, 2);
      }
      g.fillStyle = '#e8a52c';
      for (let x = 0; x < w; x += 16) g.fillRect(x, h - 12, 8, 6);
    },
  },
  bakeryFront: { w: 64, h: 64, fn: planks(20, 34) },
  wallpaper: {
    w: 128, h: 128,
    fn: (g, w, h, r) => {
      fill(g, '#9a3b34', 0, 0, w, h);
      for (let x = 0; x < w; x += 32) {
        fill(g, '#ab4a3c', x, 0, 16, h);
        fill(g, '#e0a748', x + 15, 0, 2, h);
      }
      for (let y = 8; y < h; y += 32) for (let x = 5; x < w; x += 32) fill(g, '#e0a748', x, y, 6, 6);
      grime(g, w, h, r, 200);
    },
  },
};

export const texture = (id: TextureId): THREE.CanvasTexture => {
  const p = PAINTERS[id];
  return paint(id, p.w, p.h, p.fn);
};
export const textureAspect = (id: TextureId): number => PAINTERS[id].w / PAINTERS[id].h;

// ---------------------------------------------------------------- brush glyphs
/** Simple characters as strokes on a 10 x 10 grid, so signs never depend on device fonts. */
export const STROKES: Record<string, number[][]> = {
  大: [[1, 3.6, 9, 3.6], [5, 0.8, 5, 3.6, 3.8, 6.4, 1, 9.2], [5, 3.6, 6.4, 6.6, 9.2, 9.2]],
  中: [[1.6, 2.8, 1.6, 6.6], [1.6, 2.8, 8.4, 2.8, 8.4, 6.6], [1.6, 6.4, 8.4, 6.4], [5, 0.5, 5, 9.6]],
  王: [[1.4, 1.5, 8.6, 1.5], [2, 5, 8, 5], [0.8, 8.8, 9.2, 8.8], [5, 1.5, 5, 8.8]],
  金: [[5, 0.5, 0.8, 4.2], [5, 0.5, 9.2, 4.2], [3, 4, 7, 4], [2, 6, 8, 6], [5, 4, 5, 9.2], [2.9, 7, 3.6, 8.4], [7.1, 7, 6.4, 8.4], [0.8, 9.3, 9.2, 9.3]],
  火: [[2, 3, 2.8, 5.2], [8, 2.8, 6.8, 5], [5, 0.6, 5, 4.4, 3.6, 7, 1, 9.4], [5, 4.4, 6.4, 7, 9.2, 9.4]],
  山: [[5, 0.8, 5, 8.8], [1.4, 4, 1.4, 8.8, 8.6, 8.8], [8.6, 4, 8.6, 9.2]],
};
function brush(g: Ctx, ch: string, x: number, y: number, s: number, ink: string): void {
  g.strokeStyle = ink;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = s * 0.115;
  for (const st of STROKES[ch] ?? []) {
    g.beginPath();
    for (let i = 0; i < st.length; i += 2) {
      const px = x + (st[i]! / 10) * s;
      const py = y + (st[i + 1]! / 10) * s;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.stroke();
  }
}

export function signTexture(o: { text: string; glyphs?: string; color: string; ink: string; w: number; h: number; vertical?: boolean }): THREE.CanvasTexture {
  const W = Math.round((o.w / Math.max(o.w, o.h)) * 256);
  const H = Math.round((o.h / Math.max(o.w, o.h)) * 256);
  return paint(`sign:${o.text}${o.glyphs ?? ''}${o.color}${W}x${H}`, W, H, (g, w, h) => {
    fill(g, o.color, 0, 0, w, h);
    const b = Math.max(3, Math.round(Math.min(w, h) * 0.06));
    fill(g, 'rgba(0,0,0,.22)', 0, h * 0.55, w, h);
    g.strokeStyle = o.ink;
    g.lineWidth = b;
    g.strokeRect(b * 1.5, b * 1.5, w - b * 3, h - b * 3);
    if (o.text) {
      let size = h * 0.62;
      g.font = `${size}px ${FONT}`;
      const max = w - b * 9;
      const tw = g.measureText(o.text).width;
      if (tw > max) size *= max / tw;
      g.font = `${size}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillStyle = 'rgba(40,0,10,.75)';
      g.fillText(o.text, w / 2 + size * 0.06, h / 2 + size * 0.41);
      g.fillStyle = o.ink;
      g.fillText(o.text, w / 2, h / 2 + size * 0.35);
    }
    const gl = [...(o.glyphs ?? '')];
    if (gl.length) {
      const across = o.vertical ? 1 : gl.length;
      const down = o.vertical ? gl.length : 1;
      const cw = (w - b * 6) / across;
      const chh = (h - b * 6) / down;
      const s = Math.min(cw, chh) * 0.82;
      gl.forEach((c, i) => {
        const cx = b * 3 + (o.vertical ? cw / 2 : (i + 0.5) * cw) - s / 2;
        const cy = b * 3 + (o.vertical ? (i + 0.5) * chh : chh / 2) - s / 2;
        brush(g, c, cx + s * 0.04, cy + s * 0.05, s, 'rgba(40,0,10,.7)');
        brush(g, c, cx, cy, s, o.ink);
      });
    }
  });
}

export const windowTexture = (lit: boolean): THREE.CanvasTexture =>
  paint(`window${lit ? 1 : 0}`, 64, 76, (g, w, h, r) => {
    fill(g, '#5a2a24', 0, 0, w, h);
    fill(g, lit ? '#ffc65e' : '#3b4a6e', 6, 6, w - 12, h - 16);
    if (lit) {
      fill(g, '#ffe6a2', 10, 24, w - 20, 26);
      fill(g, '#e8893c', 6, 6, w - 12, 9);
      if (r() > -1) fill(g, '#9c4a2a', 12, 40, 9, 20);
    } else {
      fill(g, '#5a6d95', 10, 10, 8, 30);
      fill(g, '#7288ae', 40, 14, 5, 22);
    }
    fill(g, '#7c3a2c', w / 2 - 2, 4, 4, h - 12);
    fill(g, '#7c3a2c', 4, h / 2 - 5, w - 8, 4);
    fill(g, '#c9a08a', 0, h - 10, w, 6);
    fill(g, '#8a665a', 0, h - 4, w, 4);
  });

export const doorTexture = (): THREE.CanvasTexture =>
  paint('door', 56, 96, (g, w, h, r) => {
    fill(g, '#3c1c1c', 0, 0, w, h);
    fill(g, '#1f6d66', 5, 5, w - 10, h - 5);
    fill(g, '#2c8a80', 5, 5, w - 10, 2);
    for (const y of [13, 52]) {
      fill(g, '#134a48', 11, y, w - 22, 33);
      fill(g, '#24786f', 13, y + 2, w - 26, 29);
    }
    fill(g, '#f0c04a', w - 14, 48, 4, 5);
    grime(g, w, h, r, 60);
  });

export const grateTexture = (): THREE.CanvasTexture =>
  paint('grate', 64, 64, (g, w, h) => {
    fill(g, '#3a323c', 0, 0, w, h);
    fill(g, '#7d7484', 3, 3, w - 6, h - 6);
    for (let y = 9; y < h - 8; y += 9) for (const x of [8, 35]) fill(g, '#241c28', x, y, 21, 5);
  });

export const posterTexture = (v: number): THREE.CanvasTexture =>
  paint(`poster${v}`, 64, 88, (g, w, h, r) => {
    const [bg, a, ink] = [['#ffd75a', '#d8362c', '#40161e'], ['#e9f0dc', '#1f7f73', '#23323c'], ['#d43c34', '#ffd05a', '#fff2d0']][v % 3]!;
    fill(g, bg!, 0, 0, w, h);
    g.fillStyle = a!;
    g.beginPath();
    g.arc(32, 34, 21, 0, 7);
    g.fill();
    brush(g, ['火', '山', '大'][v % 3]!, 18, 20, 28, bg!);
    g.fillStyle = ink!;
    g.font = `13px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(['KUNG FU', 'TEA', 'NOODLE'][v % 3]!, 32, 70);
    g.font = `9px ${FONT}`;
    g.fillText(['TONIGHT', 'FRESH', '24 HRS'][v % 3]!, 32, 81);
    fill(g, '#7a4a3c', 0, h - 6, 10, 6);
    grime(g, w, h, r, 60);
  });

export const arrowTexture = (): THREE.CanvasTexture => {
  const t = paint('arrow', 64, 64, (g) => {
    const shape = (o: number): void => {
      g.beginPath();
      g.moveTo(6 - o, 22 - o);
      g.lineTo(32 - o * 0.4, 22 - o);
      g.lineTo(32 - o * 0.4, 7 - o * 2);
      g.lineTo(59 + o * 1.4, 32);
      g.lineTo(32 - o * 0.4, 57 + o * 2);
      g.lineTo(32 - o * 0.4, 42 + o);
      g.lineTo(6 - o, 42 + o);
      g.closePath();
    };
    shape(3);
    g.fillStyle = '#7a3a08';
    g.fill();
    shape(0);
    g.fillStyle = '#ffd21e';
    g.fill();
    fill(g, '#fff0a0', 8, 24, 24, 4);
  });
  return t;
};

export const laundryTexture = (): THREE.CanvasTexture =>
  paint('laundry', 128, 48, (g) => {
    const shirt = (x: number, c: string): void => {
      g.fillStyle = c;
      g.beginPath();
      for (const [px, py] of [[8, 0], [22, 0], [30, 9], [25, 15], [22, 12], [22, 38], [8, 38], [8, 12], [5, 15], [0, 9]] as const) g.lineTo(x + px, py);
      g.fill();
    };
    shirt(2, '#f6ead0');
    fill(g, '#4b8fb8', 40, 0, 20, 42);
    fill(g, '#fff', 40, 30, 20, 3);
    shirt(66, '#e2574a');
    fill(g, '#f0c25a', 102, 0, 22, 30);
  });

/** Dusk sky with layered rooftops, used as the far backdrop. */
export const skylineTexture = (): THREE.CanvasTexture => {
  const t = paint('skyline', 1024, 384, (g, w, h, r) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#3f3a7a');
    sky.addColorStop(0.34, '#a14f86');
    sky.addColorStop(0.58, '#f07f57');
    sky.addColorStop(0.78, '#ffc070');
    sky.addColorStop(1, '#ffd48e');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffeaae';
    g.beginPath();
    g.arc(700, 232, 34, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(255,220,150,.28)';
    g.beginPath();
    g.arc(700, 232, 58, 0, 7);
    g.fill();
    for (let i = 0; i < 16; i++) fill(g, `rgba(255,190,150,${0.12 + r() * 0.16})`, r() * w - 60, 90 + r() * 120, 90 + r() * 170, 3 + r() * 6);
    const layer = (base: number, c: string, min: number, max: number, win: string, p: number): void => {
      for (let x = -10; x < w; ) {
        const bw = 26 + r() * 44;
        const bh = min + r() * (max - min);
        const y = base - bh;
        fill(g, c, x, y, bw, h);
        const k = r();
        if (k < 0.28) {
          // Pagoda roof
          for (let j = 0; j < 3; j++) {
            g.fillStyle = c;
            g.beginPath();
            const cy = y - j * 13;
            const half = bw * (0.72 - j * 0.17);
            g.moveTo(x + bw / 2 - half, cy);
            g.lineTo(x + bw / 2 - half * 0.45, cy - 9);
            g.lineTo(x + bw / 2 + half * 0.45, cy - 9);
            g.lineTo(x + bw / 2 + half, cy);
            g.fill();
            fill(g, c, x + bw / 2 - half * 0.4, cy - 13, half * 0.8, 6);
          }
        } else if (k < 0.5) {
          fill(g, c, x + bw * 0.3, y - 12, bw * 0.3, 12);
        } else if (k < 0.62) fill(g, c, x + bw / 2, y - 26, 2, 26);
        for (let wy = y + 7; wy < h; wy += 10)
          for (let wx = x + 5; wx < x + bw - 6; wx += 8) if (r() < p) fill(g, win, wx, wy, 3, 4);
        x += bw + (r() < 0.25 ? r() * 14 : 0);
      }
    };
    layer(300, '#b9627a', 40, 110, '#ffd48e', 0.12);
    layer(330, '#7c4470', 40, 120, '#ffcf72', 0.24);
    layer(h, '#4a2f58', 40, 100, '#ffc45c', 0.3);
  });
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.wrapS = THREE.MirroredRepeatWrapping;
  return t;
};

// ---------------------------------------------------------------- faces
export interface FaceSpec {
  skin: string;
  shades?: boolean;
  stubble?: boolean;
  moustache?: boolean;
  angry?: boolean;
  scar?: boolean;
}
export const faceTexture = (key: string, f: FaceSpec): THREE.CanvasTexture => {
  const t = paint(`face:${key}`, 64, 64, (g) => {
    fill(g, f.skin, 0, 0, 64, 64);
    fill(g, 'rgba(255,220,170,.35)', 14, 8, 36, 10);
    fill(g, 'rgba(150,60,40,.28)', 8, 44, 48, 20);
    if (f.stubble) fill(g, 'rgba(50,30,40,.42)', 10, 45, 44, 19);
    if (f.shades) {
      fill(g, '#181420', 6, 22, 52, 5);
      fill(g, '#181420', 8, 22, 21, 14);
      fill(g, '#181420', 35, 22, 21, 14);
      fill(g, '#ff9a5c', 11, 25, 8, 3);
      fill(g, '#ff9a5c', 38, 25, 8, 3);
    } else {
      for (const x of [12, 37]) {
        fill(g, '#fffaf0', x, 26, 15, 9);
        fill(g, '#2a1712', x + 5, 26, 6, 9);
        fill(g, '#ffffff', x + 6, 27, 2, 2);
        fill(g, '#4a2a22', x, 25, 15, 2);
      }
      g.fillStyle = '#24130f';
      const d = f.angry ? 5 : 1;
      g.beginPath();
      g.moveTo(9, 19 - (f.angry ? 1 : 0));
      g.lineTo(28, 19 + d);
      g.lineTo(28, 23 + d);
      g.lineTo(9, 23);
      g.fill();
      g.beginPath();
      g.moveTo(55, 19 - (f.angry ? 1 : 0));
      g.lineTo(36, 19 + d);
      g.lineTo(36, 23 + d);
      g.lineTo(55, 23);
      g.fill();
    }
    fill(g, 'rgba(120,50,30,.55)', 28, 40, 8, 3);
    fill(g, 'rgba(255,230,190,.4)', 30, 30, 4, 9);
    if (f.moustache) {
      fill(g, '#2c1a18', 16, 45, 32, 6);
      fill(g, '#2c1a18', 13, 48, 6, 12);
      fill(g, '#2c1a18', 45, 48, 6, 12);
    }
    fill(g, '#6e2420', f.angry ? 22 : 24, 51, f.angry ? 20 : 17, 3);
    if (!f.angry && !f.moustache) fill(g, '#6e2420', 41, 49, 3, 3);
    if (f.scar) fill(g, '#b0504a', 47, 32, 2, 13);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
};
