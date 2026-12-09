'use client';

import { Component, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { targetPixelRatio } from '@/render/view';
import { GameRuntime } from '@/game/runtime';
import { GameCanvas } from './game-canvas';
import { Hud, type HudHandle } from './hud';
import { Screens } from './screens';

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

class CanvasErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    if (this.state.message) {
      return (
        <div className="loading">
          <div className="logo">SPACE CADET</div>
          <div className="load-msg">Failed to start: {this.state.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function SpaceCadet() {
  const [runtime] = useState(() => new GameRuntime());
  const snap = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getServerSnapshot);
  const touchRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HudHandle>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [deviceRatio, setDeviceRatio] = useState(() => window.devicePixelRatio || 1);
  const [hideLoader, setHideLoader] = useState(false);
  const [webgl] = useState(hasWebGL);

  useEffect(() => {
    let live = true;
    const fonts = Promise.all([
      document.fonts.load('500 40px Orbitron'),
      document.fonts.load('700 40px Orbitron'),
      document.fonts.load('800 40px Orbitron'),
      document.fonts.load('900 40px Orbitron'),
      document.fonts.load('40px "Share Tech Mono"'),
    ]);
    const timeout = new Promise((resolve) => setTimeout(resolve, 2500));
    Promise.race([fonts, timeout])
      .catch(() => undefined)
      .then(() => {
        if (live) setFontsReady(true);
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const update = () => setDeviceRatio(window.devicePixelRatio || 1);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    if (!snap.ready) return;
    const timer = window.setTimeout(() => setHideLoader(true), 600);
    return () => window.clearTimeout(timer);
  }, [snap.ready]);

  useLayoutEffect(() => {
    if (!fontsReady || !webgl) return;
    const touch = touchRef.current;
    if (!touch) return;
    runtime.begin(touch, hudRef.current);
    return () => runtime.shutdown();
  }, [fontsReady, webgl, runtime]);

  const dpr = targetPixelRatio(snap.profile.settings.quality, snap.dynamicScale, deviceRatio);
  const message = !webgl
    ? 'WebGL is not available on this device/browser.'
    : fontsReady
      ? 'Assembling the table…'
      : 'Loading typefaces…';

  return (
    <>
      {webgl && fontsReady ? (
        <CanvasErrorBoundary>
          <GameCanvas runtime={runtime} dpr={dpr} shadows={snap.profile.settings.quality !== 'low'} />
        </CanvasErrorBoundary>
      ) : null}
      <div id="touch" ref={touchRef} aria-hidden="true" />
      <Hud ref={hudRef} onPause={runtime.togglePause} />
      <Screens screen={snap.screen} profile={snap.profile} gameOver={snap.gameOver} runtime={runtime} />
      {hideLoader ? null : (
        <div className={`loading${snap.ready ? ' done' : ''}`}>
          <div className="logo">SPACE CADET</div>
          <div className="logo-sub">GALACTIC REMASTER</div>
          <div className="bar">
            <div style={{ width: snap.ready ? '100%' : fontsReady ? '55%' : '20%' }} />
          </div>
          <div className="load-msg">{message}</div>
        </div>
      )}
    </>
  );
}
