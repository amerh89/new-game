'use client';

import { useLayoutEffect, useRef } from 'react';
import { Canvas, useFrame, useThree, type CanvasProps } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { BALL_SKINS, THEMES } from '@/game/profile';
import type { GameRuntime } from '@/game/runtime';
import { TableView } from '@/render/view';

const GL: NonNullable<CanvasProps['gl']> = {
  antialias: true,
  alpha: false,
  stencil: false,
  powerPreference: 'high-performance',
};

const CAMERA = { fov: 32, near: 1, far: 1200, position: [0, 80, 90] as [number, number, number] };

function onCreated({ gl }: { gl: THREE.WebGLRenderer }) {
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.05;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.domElement.setAttribute('aria-label', 'Pinball table');
  gl.domElement.classList.add('game-canvas');
}

/**
 * Hosts the playfield on a react-three-fiber canvas.
 * The table scene graph is the existing TableView (materials, reflection probe,
 * bloom and the black-hole shader). Fiber owns the WebGL context and the clock;
 * a priority-1 frame callback steps the pinball sim and draws the composer.
 */
function TableBridge({ runtime, dpr }: { runtime: GameRuntime; dpr: number }) {
  const { gl, scene, camera, size } = useThree();
  const viewRef = useRef<TableView | null>(null);

  useLayoutEffect(() => {
    const view = new TableView();
    const settings = runtime.profile.settings;
    const theme = THEMES.find((t) => t.id === settings.theme) ?? THEMES[0];
    const skin = BALL_SKINS.find((b) => b.id === settings.ballSkin) ?? BALL_SKINS[0];
    view.cameraMode = settings.camera;
    view.mount(gl, scene, camera as THREE.PerspectiveCamera);
    view.build(theme, settings.quality, skin);
    viewRef.current = view;
    runtime.setView(view);
    return () => {
      runtime.setView(null);
      viewRef.current = null;
      view.dispose();
    };
  }, [gl, scene, camera, runtime]);

  useLayoutEffect(() => {
    runtime.layout(size.width, size.height, window.devicePixelRatio || 1);
  }, [runtime, size.width, size.height, dpr]);

  useFrame(() => {
    runtime.frame();
    viewRef.current?.render();
  }, 1);

  return (
    <PerformanceMonitor
      ms={250}
      iterations={8}
      threshold={0.75}
      factor={1}
      step={0.1}
      flipflops={Infinity}
      bounds={() => [48, 75]}
      onDecline={() => runtime.nudgeResolution(-0.1)}
      onIncline={() => runtime.nudgeResolution(0.05)}
    />
  );
}

export function GameCanvas({
  runtime,
  dpr,
  shadows,
}: {
  runtime: GameRuntime;
  dpr: number;
  shadows: boolean;
}) {
  return (
    <Canvas
      className="game-canvas"
      dpr={dpr}
      gl={GL}
      camera={CAMERA}
      shadows={shadows}
      frameloop="always"
      onCreated={onCreated}
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh' }}
    >
      <TableBridge runtime={runtime} dpr={dpr} />
    </Canvas>
  );
}
