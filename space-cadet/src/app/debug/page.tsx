'use client';

import { useEffect, useRef } from 'react';
import { buildTable, RAMPS, TABLE, PLUNGER } from '@/table/layout';
import { BALL_RADIUS } from '@/physics/world';

/** 2D physics view. Open /debug while `npm run dev` is running. */
export default function DebugPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const infoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const info = infoRef.current;
    if (!canvas || !info) return;
    const t = buildTable();
    const w = t.world;
    const S = 8;
    canvas.width = (TABLE.maxX - TABLE.minX) * S;
    canvas.height = (TABLE.maxY - TABLE.minY) * S;
    const g = canvas.getContext('2d');
    if (!g) return;
    const X = (x: number) => (x - TABLE.minX) * S;
    const Y = (y: number) => (TABLE.maxY - y) * S;
    const layerCol = ['#9ab', '#29e3ff', '#ff3df2'];
    w.createBall(PLUNGER.laneX, PLUNGER.restY + BALL_RADIUS);
    const params = new URLSearchParams(location.search);
    const keys: Record<string, boolean> = {};
    let charge = 0;
    const log: string[] = [];
    const onDown = (e: KeyboardEvent) => {
      keys[e.key] = true;
    };
    const onUp = (e: KeyboardEvent) => {
      keys[e.key] = false;
      if (e.key === ' ') {
        w.plunger!.vy = 80 + charge * 260;
        charge = 0;
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    w.listener.onSensor = (e) => {
      const s = e.sensor;
      if (s.id.endsWith('Enter')) {
        const ramp = RAMPS.find((r) => s.id.startsWith(r.id));
        if (ramp) e.ball.layer = e.dir > 0 ? ramp.layer : 0;
      }
      if (s.id.endsWith('Exit') && e.dir > 0) e.ball.layer = 0;
      if (s.id === 'drain' && e.dir > 0) w.removeBall(e.ball);
      log.push(`${w.time.toFixed(2)} ${s.id} ${e.dir}`);
      if (log.length > 12) log.shift();
    };
    const draw = () => {
      g.fillStyle = '#0a0d14';
      g.fillRect(0, 0, canvas.width, canvas.height);
      for (const col of w.colliders) {
        g.strokeStyle = col.enabled ? layerCol[col.layer] ?? '#9ab' : '#333';
        if (col.kind === 'seg') {
          g.lineWidth = Math.max(1, col.r * 2 * S);
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(X(col.ax), Y(col.ay));
          g.lineTo(X(col.bx), Y(col.by));
          g.stroke();
        } else {
          g.lineWidth = 2;
          g.beginPath();
          g.arc(X(col.x), Y(col.y), col.r * S, 0, Math.PI * 2);
          g.stroke();
        }
      }
      for (const s of w.sensors) {
        g.strokeStyle = '#ff0';
        g.lineWidth = 1;
        if (s.kind === 'line') {
          g.beginPath();
          g.moveTo(X(s.ax), Y(s.ay));
          g.lineTo(X(s.bx), Y(s.by));
          g.stroke();
        } else {
          g.beginPath();
          g.arc(X(s.x), Y(s.y), s.r * S, 0, Math.PI * 2);
          g.stroke();
        }
      }
      for (const f of w.flippers) {
        const tip = w.flipperTip(f);
        g.strokeStyle = '#f84';
        g.lineWidth = f.r0 * 2 * S;
        g.beginPath();
        g.moveTo(X(f.px), Y(f.py));
        g.lineTo(X(tip.x), Y(tip.y));
        g.stroke();
      }
      const pl = w.plunger!;
      g.fillStyle = '#888';
      g.fillRect(X(pl.x0), Y(pl.y), (pl.x1 - pl.x0) * S, 4);
      for (const b of w.balls) {
        g.fillStyle = b.layer === 0 ? '#fff' : layerCol[b.layer] ?? '#fff';
        g.beginPath();
        g.arc(X(b.x), Y(b.y), BALL_RADIUS * S, 0, Math.PI * 2);
        g.fill();
      }
      info.textContent = `t=${w.time.toFixed(2)} sub=${w.stats.substeps} tunnel=${w.stats.tunnelCatches} | ${log.join(' | ')}`;
    };
    let frame = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      acc += Math.min(0.1, (now - last) / 1000);
      last = now;
      t.flipL.pressed = !!(keys['z'] || keys['ArrowLeft']);
      t.flipR.pressed = !!(keys['/'] || keys['ArrowRight']);
      if (keys[' ']) {
        charge = Math.min(1, charge + 0.02);
        w.plunger!.y = PLUNGER.restY - PLUNGER.pull * charge;
      }
      while (acc >= 1 / 240) {
        w.step(1 / 240);
        acc -= 1 / 240;
      }
      draw();
      frame = requestAnimationFrame(tick);
    };
    if (params.has('static')) draw();
    else frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  return (
    <div style={{ margin: 0, background: '#111', color: '#ccc', font: '12px monospace', minHeight: '100vh' }}>
      <canvas ref={canvasRef} style={{ display: 'block', margin: 'auto' }} />
      <div ref={infoRef} style={{ padding: 8 }} />
      <p style={{ padding: '0 8px 16px' }}>
        Z / ← left flipper · / / → right flipper · hold Space to charge, release to launch. Add <code>?static</code> to draw once.
      </p>
    </div>
  );
}
