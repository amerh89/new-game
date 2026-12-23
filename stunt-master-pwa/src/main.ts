import './ui/style.css';
import { GameAudio } from './game/audio';
import { Engine } from './game/engine';
import { Input } from './game/input';
import { loadPeople } from './game/modern/cast';
import { loadPhotos } from './game/modern/materials';
import { Renderer } from './game/renderer';
import { SaveFile } from './game/save';
import { FONT } from './game/textures';
import { Hud } from './ui/hud';

async function boot(): Promise<void> {
  // Shop signs are painted with the game font, so it has to be ready first.
  await Promise.race([document.fonts.load(`32px ${FONT}`), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});

  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const hudRoot = document.querySelector<HTMLElement>('#hud')!;
  const loading = document.querySelector<HTMLElement>('#loading')!;
  const bar = loading.querySelector<HTMLElement>('i')!;
  const input = new Input(window);
  const audio = new GameAudio();
  const save = SaveFile.browser();
  const hud = new Hud(hudRoot, {
    button: (b, down) => input.touchButton(b, down),
    move: (x, y) => input.touchMove(x, y),
  });

  // Without the photo materials the PS1 picture still works, so a failed download is not fatal.
  const photos = await Promise.all([loadPeople(), loadPhotos((k) => (bar.style.transform = `scaleX(${k * 0.85})`))]).then(() => true, () => false);
  if (!photos) save.data.settings.render = 'ps1';
  audio.prepareVoices();
  bar.style.transform = 'scaleX(1)';
  await new Promise((r) => setTimeout(r, 60));

  let renderer: Renderer;
  try {
    renderer = new Renderer(canvas);
  } catch {
    hudRoot.innerHTML = '<div class="screen on"><div class="panel"><h2>No 3D graphics</h2><p class="note">This browser could not start WebGL. Update iOS, or close other tabs and reload.</p></div></div>';
    return;
  }
  const engine = new Engine(renderer, input, audio, save, hud);

  // --- Audio may only start inside a gesture on iOS.
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const) {
    window.addEventListener(t, () => audio.unlock(), { capture: true, passive: true });
  }
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') input.noteTouch();
  }, { capture: true, passive: true });

  // --- Stop Safari zooming, scrolling and long-press menus.
  for (const t of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick', 'selectstart']) {
    document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  }
  document.addEventListener('touchmove', (e) => {
    if (!(e.target as Element).closest?.('.panel')) e.preventDefault();
  }, { passive: false });

  // --- Backgrounding
  const wake = (): void => audio.resume();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      engine.pause();
      input.releaseAll();
      audio.suspend();
    } else wake();
  });
  window.addEventListener('pageshow', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('gamepaddisconnected', () => engine.pause());

  const resize = (): void => renderer.resize();
  window.addEventListener('resize', resize);
  // iOS reports the old size for a moment after rotating.
  window.addEventListener('orientationchange', () => [60, 300, 700].forEach((ms) => setTimeout(resize, ms)));
  window.visualViewport?.addEventListener('resize', resize);

  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    engine.pause();
  });
  canvas.addEventListener('webglcontextrestored', () => (lost = false));

  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    if (!lost) engine.frame(now);
  };
  requestAnimationFrame(loop);
  loading.classList.add('gone');

  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as { __stunt: unknown }).__stunt = { engine, renderer, input, audio, hud, save };
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Hand over what this page already loaded, so the next launch works offline.
        const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => new URL(u).origin === location.origin);
        reg.active?.postMessage({ type: 'precache', urls });
      })
      .catch(() => {});
  }
}

void boot();
