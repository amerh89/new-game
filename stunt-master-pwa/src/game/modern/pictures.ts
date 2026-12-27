import * as THREE from 'three';
import { STROKES } from '../textures';
import { dice } from './geo';

/** Painted pictures for the modern look: smooth, filtered and larger than the PS1 set. */
type G = CanvasRenderingContext2D;
const cache = new Map<string, THREE.CanvasTexture>();
function picture(key: string, w: number, h: number, fn: (g: G, w: number, h: number) => void, srgb = true): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}
export function glyph(g: G, ch: string, x: number, y: number, s: number, width = 0.1): void {
  g.lineCap = g.lineJoin = 'round';
  for (const st of STROKES[ch] ?? []) {
    // A brush starts heavy and lifts off
    for (let i = 2; i < st.length; i += 2) {
      g.lineWidth = s * width * (1.15 - 0.35 * (i / st.length));
      g.beginPath();
      g.moveTo(x + (st[i - 2]! / 10) * s, y + (st[i - 1]! / 10) * s);
      g.lineTo(x + (st[i]! / 10) * s, y + (st[i + 1]! / 10) * s);
      g.stroke();
    }
  }
}

/** Warm room seen through a window: lamp glow, curtains, a plant or someone passing. */
export const litPane = (): THREE.CanvasTexture =>
  picture('litPane', 1024, 320, (g, w, h) => {
    const r = dice(3);
    const n = 4;
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      g.save();
      g.beginPath();
      g.rect(i * cw, 0, cw, h);
      g.clip();
      g.translate(i * cw, 0);
      const wall = g.createLinearGradient(0, 0, 0, h);
      wall.addColorStop(0, ['#f2a14a', '#e8b060', '#d98a48', '#efc27a'][i]!);
      wall.addColorStop(1, '#7a3a1c');
      g.fillStyle = wall;
      g.fillRect(0, 0, cw, h);
      const lx = cw * (0.3 + r() * 0.4);
      const glow = g.createRadialGradient(lx, h * 0.24, 4, lx, h * 0.24, cw * 0.8);
      glow.addColorStop(0, 'rgba(255,246,214,1)');
      glow.addColorStop(0.2, 'rgba(255,220,150,.8)');
      glow.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, cw, h);
      g.filter = 'blur(3px)';
      g.fillStyle = 'rgba(70,28,16,.75)';
      if (i % 2) {
        g.beginPath();
        g.ellipse(cw * 0.66, h * 0.6, cw * 0.085, h * 0.085, 0, 0, 7);
        g.fill();
        g.beginPath();
        g.ellipse(cw * 0.66, h * 0.95, cw * 0.19, h * 0.28, 0, 0, 7);
        g.fill();
      } else {
        g.fillRect(cw * 0.1, h * 0.62, cw * 0.36, h * 0.4);
        for (let k = 0; k < 9; k++) {
          g.beginPath();
          g.ellipse(cw * (0.7 + r() * 0.16), h * (0.62 + r() * 0.2), 5, 24, (r() - 0.5) * 2.2, 0, 7);
          g.fill();
        }
      }
      for (const s of [0, 1]) {
        for (let k = 0; k < 7; k++) {
          g.fillStyle = `rgba(${200 - k * 9},${90 + i * 12},${52},${0.55 - k * 0.05})`;
          const x = s ? cw - (k + 1) * cw * 0.034 : k * cw * 0.034;
          g.fillRect(x, 0, cw * 0.036, h);
        }
      }
      g.restore();
    }
  });

export const posterPicture = (v: number): THREE.CanvasTexture =>
  picture(`poster${v}`, 256, 352, (g, w, h) => {
    const [bg, a, ink] = [['#d9b45c', '#a3261f', '#2c1014'], ['#d8dccb', '#1f665c', '#1c2830'], ['#a02a24', '#e0b04a', '#f4e4c0']][v % 3]!;
    g.fillStyle = bg!;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = ink!;
    g.lineWidth = 3;
    g.strokeRect(12, 12, w - 24, h - 24);
    for (let i = 0; i < 24; i++) {
      g.save();
      g.translate(w / 2, 136);
      g.rotate((i / 24) * Math.PI * 2);
      g.globalAlpha = 0.28;
      g.fillStyle = a!;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-16, -190);
      g.lineTo(16, -190);
      g.fill();
      g.restore();
    }
    g.fillStyle = a!;
    g.beginPath();
    g.arc(w / 2, 136, 80, 0, 7);
    g.fill();
    g.strokeStyle = bg!;
    glyph(g, ['火', '山', '大'][v % 3]!, w / 2 - 52, 84, 104, 0.12);
    g.fillStyle = ink!;
    g.font = '46px "Stunt Block", Impact, sans-serif';
    g.textAlign = 'center';
    g.fillText(['KUNG FU', 'TEA', 'NOODLE'][v % 3]!, w / 2, 278);
    g.font = '25px "Stunt Block", Impact, sans-serif';
    g.fillText(['TONIGHT', 'FRESH', '24 HRS'][v % 3]!, w / 2, 316);
    // Weather and creases
    const r = dice(v + 5);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = r() < 0.6 ? `rgba(40,24,20,${r() * 0.12})` : `rgba(255,244,220,${r() * 0.14})`;
      g.beginPath();
      g.arc(r() * w, r() * h, 1 + r() * 7, 0, 7);
      g.fill();
    }
    for (const y of [h * 0.33, h * 0.66]) {
      g.fillStyle = 'rgba(255,250,235,.2)';
      g.fillRect(0, y, w, 1.5);
      g.fillStyle = 'rgba(30,10,10,.2)';
      g.fillRect(0, y + 1.5, w, 2);
    }
  });

/** Spray paint laid over the brick photo of the wall-jump shaft. */
export const graffitiOver = (base: THREE.Texture): THREE.CanvasTexture =>
  picture('graffiti', 1024, 1024, (g, w, h) => {
    g.drawImage(base.image as CanvasImageSource, 0, 0, w, h);
    g.globalCompositeOperation = 'hard-light';
    const spray = (pts: number[][], c: string, lw: number, blur: number): void => {
      g.filter = blur ? `blur(${blur}px)` : 'none';
      g.strokeStyle = c;
      g.lineWidth = lw;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      for (const ox of [0, -w, w]) {
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x! + ox, y!) : g.moveTo(x! + ox, y!)));
        g.stroke();
      }
    };
    const zig = [[60, 640], [170, 330], [270, 560], [380, 300], [490, 640]];
    const bolt = [[620, 330], [760, 480], [690, 520], [860, 720]];
    spray(zig, 'rgba(20,12,30,.95)', 118, 3);
    spray(zig, '#f0a020', 88, 1);
    spray(zig, '#e23a30', 40, 1);
    spray(bolt, 'rgba(20,12,30,.95)', 104, 3);
    spray(bolt, '#1fa890', 74, 1);
    spray(bolt, '#d8f0c0', 24, 1);
    spray([[40, 860], [220, 820], [420, 880], [640, 830], [820, 880], [1000, 850]], 'rgba(60,190,190,.85)', 26, 4);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-over';
    const r = dice(4);
    for (let i = 0; i < 46; i++) {
      const x = 60 + r() * 820;
      const y = 560 + r() * 120;
      g.fillStyle = `rgba(240,150,40,${0.2 + r() * 0.3})`;
      g.fillRect(x, y, 3, 30 + r() * 90);
    }
  });

/** Layered far-away city with lit windows. Alpha is the cut-out above the roofs. */
export const cityBand = (): THREE.CanvasTexture =>
  picture('cityBand', 2048, 512, (g, w, h) => {
    const r = dice(17);
    const layer = (min: number, max: number, c0: string, c1: string, p: number, scale: number): void => {
      for (let x = -20; x < w; ) {
        const bw = (26 + r() * 54) * scale;
        const bh = min + r() * (max - min);
        const y = h - bh;
        const gr = g.createLinearGradient(0, y, 0, h);
        gr.addColorStop(0, c0);
        gr.addColorStop(1, c1);
        g.fillStyle = gr;
        const k = r();
        g.fillRect(x, y, bw, bh);
        if (k < 0.2) {
          for (let j = 0; j < 4; j++) {
            const half = bw * (0.74 - j * 0.15);
            const cy = y - j * 17 * scale;
            g.beginPath();
            g.moveTo(x + bw / 2 - half, cy - 4);
            g.quadraticCurveTo(x + bw / 2 - half * 0.5, cy - 3, x + bw / 2 - half * 0.4, cy - 14 * scale);
            g.lineTo(x + bw / 2 + half * 0.4, cy - 14 * scale);
            g.quadraticCurveTo(x + bw / 2 + half * 0.5, cy - 3, x + bw / 2 + half, cy - 4);
            g.lineTo(x + bw / 2 + half * 0.8, cy + 3);
            g.lineTo(x + bw / 2 - half * 0.8, cy + 3);
            g.fill();
          }
        } else if (k < 0.45) g.fillRect(x + bw * 0.25, y - 14 * scale, bw * 0.5, 15 * scale);
        else if (k < 0.6) g.fillRect(x + bw * 0.5, y - 40 * scale, 2.4, 42 * scale);
        for (let wy = y + 9; wy < h; wy += 8.5 * scale + 2)
          for (let wx = x + 5; wx < x + bw - 6; wx += 7 * scale + 2)
            if (r() < p) {
              g.fillStyle = r() < 0.8 ? `rgba(255,${180 + r() * 50},${90 + r() * 60},${0.55 + r() * 0.45})` : 'rgba(170,200,255,.8)';
              g.fillRect(wx, wy, 3 * scale, 3.8 * scale);
            }
        x += bw + (r() < 0.3 ? r() * 20 : 0);
      }
    };
    layer(130, 330, '#b06a7c', '#d98a72', 0.06, 1);
    layer(90, 250, '#7a4a70', '#a8627a', 0.16, 1.25);
    layer(40, 150, '#40264e', '#5a3560', 0.26, 1.6);
  });
