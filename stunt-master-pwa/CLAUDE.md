# Stunt Master: Chinatown, notes for Claude

Vite + strict TypeScript + Three.js + Vitest. Static PWA for iPhone (landscape Safari, touch and DualSense).
This folder is self-contained: never edit other folders in the repository for this game.

## Commands

`npm run dev`, `npm run typecheck`, `npm test`, `npm run build`, `npm run preview`.
`node scripts/make-font.mjs` and `node scripts/make-icons.mjs` regenerate the font and the icons.

## Architecture

The simulation knows nothing about the browser. It runs at a fixed 60 Hz and emits events that the outer layers play.

```
Input ----> Engine ----> World.step(command) ----> events ----> Renderer / GameAudio / Hud
(keys,      (loop,        Player, ai, combat,       sfx, fx,
 touch,      camera,      physics (pure, seeded)    shake, popup,
 gamepad)    screens)                               levelClear, gameOver
```

| File | Role |
| --- | --- |
| `src/game/types.ts` | Every shared type. `TICK` is 1/60 s |
| `src/game/physics.ts` | Capsule against boxes and ramps, ledges, wall contact |
| `src/game/combat.ts` | Move data, combo tree, input buffer, charge, hit test, grade |
| `src/game/player.ts`, `ai.ts` | State machines for Jack and the goons |
| `src/game/world.ts` | Owns one run: encounters, items, props, pickups, checkpoints, lives |
| `src/game/levelData.ts` | Level 1 as plain data |
| `src/game/engine.ts` | Fixed step, camera rail, title flyover, screen changes |
| `src/game/renderer.ts`, `entities.ts`, `poses.ts`, `textures.ts` | All Three.js drawing |
| `src/game/modern/` | The modern look: `stage` builds the level, `light` stores baked light, `materials` holds the shaders, `dress` the scenery, `cast` loads characters, `post` the film pass |
| `src/game/input.ts`, `audio.ts`, `save.ts` | Devices and cheats, synthesised sound, localStorage |
| `src/game/voice.ts` | Shouts and grunts, synthesised from pitch, breath and vowels. `World.voice` says who shouts; `GameAudio.say` decides how often it is heard |
| `src/ui/hud.ts`, `style.css` | HUD, touch controls, menus |

Rules that keep it working:

- No `window`, `document` or Three.js in `world`, `player`, `ai`, `combat` or `physics`. Tests run them in plain Node.
- Randomness in the simulation goes through the world's seeded generator, never `Math.random`.
- Timing is counted in frames (60 per second). Buffer 11, charge 17, counter 13.
- Coordinates: +X right, -Z away from the default camera, Y up. Rigs face +Z; pose angles are degrees.
- `tests/bot.ts` finishes the level using controller input alone. If level geometry changes, `playthrough.test.ts` must
  still pass; if it cannot, the level may be impossible for people too.
- Collision uses capsules; poses reach further. `limbPush` slides the drawn figure back so limbs stop at walls.
- In-game CSS may animate only `transform` and `opacity`; filters and shadows that move make Safari stutter.
- Look at the game after visual changes. `?debug` exposes `window.__stunt`; `engine.autopilot` can take the bot's commands.

## The two looks

- `modern` (default) and `ps1` share the simulation, poses and camera. `Renderer.setMode` swaps them; the built modern stage is kept.
- Modern light is worked out on load by `LightField` (sky, one bounce, lamps with shadows) and stored on vertices. Moving
  things get a `ProbeLight` instead. The only real-time light is the sun.
- Characters are sculpted in `modern/people.ts`, which is not shipped. After changing it run `node scripts/make-people.mjs`
  to refresh `src/assets/people.bin`.
- Joint names and lengths must stay the same as the PS1 rig, or the poses break.
- Budget: about 1 million triangles a frame including shadow and mirror passes, and under 350 draw calls. `Governor`
  lowers the drawn share of the target first, then drops the mirror. Never resize render targets during play.
- `Renderer.warmUp` draws everything once behind the loading bar. New kinds of model must be added there, or they stutter
  the first time they appear. Shadows and the mirror update on alternate frames.
- Raise `LOOK` in `save.ts` only when old saves should move to a new default look.

## Railway constraints (static Website, no container)

- No `railway.json`, `railway.toml`, `start` script, `express` or `serve`.
- `base: '/'`. Leave `server.host` at its default and never set `server.allowedHosts: true`.
- Keep `public/_redirects` (`/* /index.html 200`, without `!`) and `public/_headers`.
- Vite must stay at or above the patched release (8.3.7 on 8.3, 7.3.8 on 7.3).
- Root Directory on Railway is `/stunt-master-pwa`.

## PS1 button mapping (Gamepad API "standard" indexes)

0 Cross jump, 1 Circle grab, 2 Square punch, 3 Triangle kick, 4 L1 counter, 5 R1 roll, 6 L2 status, 7 R2 strafe,
9 Options pause, 12 to 15 D-pad, axes 0/1 left stick with a 0.18 radial deadzone.

## iOS rules

- Position anything near an edge with `--sat`, `--sar`, `--sab`, `--sal` (the safe-area insets).
- Audio starts only inside a touch, click or key event. A gamepad press does not count in Safari.
- Web Audio is muted by the ring/silent switch unless `navigator.audioSession.type` is `playback`. `GameAudio.unlock()` sets it.
- Pause and suspend audio on `visibilitychange`; resume audio when the page returns.
- Touch controls use Pointer Events with one `pointerId` per finger. Targets are 44 px or larger.
- Centring the on-screen stick must not count as touch input, or controllers get kicked back to touch mode.
- The service worker must never cache failures, or HTML served in place of a missing `/assets/` file.

## Content rules

Original names, art and sound only. No ROM assets, logos or real-person likenesses. No downloads from other sites at run
time. The owner allowed CC0 surface scans from Poly Haven; list any new ones in `src/assets/materials/SOURCES.md`.

## Roadmap

Phase 2 Waterfront, Phase 3 Sewers and factory, Phase 4 Construction high-rise, Phase 5 Final showdown and polish.
Add each as a new `LevelData` plus any new textures and enemy kinds.
