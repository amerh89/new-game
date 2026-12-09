# SPACE CADET — GALACTIC REMASTER

A modern 3D space pinball for the browser, inspired by the spirit of the classic Windows 98 space pinball: military space ranks, missions, a black hole, hyperspace ramps and multiball. Everything here is original: the table layout, art, sounds, music and code are new. All textures and audio are generated in code at runtime, so there are no image or audio files.

Built with **Three.js (WebGL)**, **TypeScript** and **Vite**, with a custom pinball physics engine.

## Run it

You need Node.js 20 or newer.

```bash
cd space-cadet
npm install
npm run dev        # http://localhost:5173
npm test           # physics + rules test suite (vitest)
npm run build      # production build in dist/
npm run preview    # serve the production build
```

The `dist/` folder is a static site. Host it anywhere (GitHub Pages, Netlify, any web server). After the first visit, the service worker caches every file, so the game also works offline.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Left flipper | `Z`, `←` or Left Shift | Hold the left half of the screen |
| Right flipper | `/`, `→` or Right Shift | Hold the right half of the screen |
| Launch ball | Hold `Space` to pull the plunger, release to fire | Drag the glowing launcher down and release (a tap fires a standard launch) |
| Nudge | `A` / `D` (`↑` bumps forward) | Flick a finger quickly upward |
| Pause | `Esc` or `P` | Pause button |

Touch input is tracked per finger, so both flippers work at the same time. Every way a touch can end (lift, cancel, the app losing focus, the tab being hidden) releases it, so flippers cannot stay stuck. Scrolling, pinch-zoom, double-tap zoom and long-press menus are blocked on the play surface.

## The table

- **Two ramps on separate physics layers.** *Hyperspace* (cyan) feeds the right inlane. *Wormhole* (magenta) runs through a glass tunnel and feeds the left inlane. A weak shot rolls back down.
- **Orbit** with a **spinner**, and one-way **gates** at the top of the orbit and the plunger lane.
- **Black Hole** saucer: accepts missions, locks balls, awards extra balls and super jackpots. A ball that is too fast can lip out.
- **Three pop bumpers**, **slingshots**, the **Asteroid Field** drop-target bank, the **Target Practice** standups and the **Satellite** target.
- **NAV lanes** (top): light all three to raise the playfield multiplier up to 5×. The flippers rotate the lit lanes. Plunge into the flashing lane for a **skill shot**.
- **Ball save** after each launch, a **kickback** in the left outlane (armed by clearing the Asteroid Field), and **extra balls**.
- **Multiball:** make both ramps to light lock, then lock two balls in the Black Hole. Ramps then score jackpots, and the Black Hole scores a super jackpot.
- **Tilt:** nudging fills a tilt meter. After two warnings the table tilts: flippers go dead and the end-of-ball bonus is lost.

## Ranks and missions

Shoot the Black Hole while it glows to accept the next mission. Finish it before the timer runs out to be promoted. Higher ranks give longer missions, bigger rewards, multiball battles and larger celebrations.

| Rank earned after | Mission | Objectives |
| --- | --- | --- |
| Cadet → Ensign | Launch Training | 2 ramp shots |
| → Lieutenant | Target Practice | Clear the Target Practice bank, then hit the Satellite |
| → Captain | Satellite Recovery | 2 orbits, then the Black Hole |
| → Lieutenant Commander | Alien Invasion | 25 bumpers and the Wormhole |
| → Commander | Asteroid Defense | Clear the Asteroid Field twice |
| → Commodore | Black Hole Exploration | 15 spinner spins, then 2 Black Hole dives |
| → Admiral | Hyperspace Travel | 3 Hyperspace ramps, then an orbit |
| → Fleet Admiral | Galactic Warfare | 2-ball multiball: 4 ramps, 20 bumpers, the Asteroid Field |
| (Fleet Admiral) | Secret Final Mission | 3-ball multiball: each ramp twice, an orbit, the Asteroid Field and the Black Hole |

After the final mission the missions repeat as harder "Elite" missions with bigger rewards. Reaching Lieutenant, Commander and Admiral lights an extra ball.

## Modes

- **Classic:** the original rules. 3 balls, and you start at Cadet in every game.
- **Campaign:** your rank and next mission are saved between games. Missions get harder on later loops.
- **Endless:** one ball, and gravity rises every 45 seconds. Each completed mission charges a shield that saves your next drain. Score also grows with survival time.
- **Daily Challenge:** a date-seeded modifier (for example Low Gravity, Fighter Swarm or Ramp Rally) plus a goal. Your best score for the day is recorded.

## Progress and extras

Saved automatically on your device in `localStorage`:

- settings
- detailed statistics
- 22 medals (achievements)
- the top-20 local leaderboard with callsigns
- campaign progress
- daily challenge results

Achievements unlock **7 ball skins** (Chrome, Gold Leaf, Obsidian, Plasma Core, Neon Glass, Nebula, Quantum) and **6 table lighting themes** (Nebula Blue, Solar Flare, Emerald Pulsar, Crimson Nova, Synthwave, Void Gold).

## Graphics

- PBR materials: mirror chrome ball, clear-coated playfield, chrome rails, acrylic ramps and plastics, rubber.
- A neon environment map lights all reflections. On High and Ultra, a real-time reflection probe follows the ball, so the chrome ball reflects the table around it.
- Dynamic shadows, HDR bloom, ambient occlusion (GTAO, Ultra only) and a vignette/colour-grade pass.
- Animated effects: chase lights on the ramps, a black hole shader, glowing inserts, particle sparks, shockwave rings, floating score popups, and slow motion on exceptional shots (can be turned off).
- **Cameras:** *Classic*, an angled top-down view, and *Perspective*, a lower, cinematic view. Both are fitted automatically so the whole table is always visible on any screen shape. The HUD sits beside the table in landscape and in a compact top bar in portrait.
- **Quality presets: Low, Medium, High and Ultra.** These control pixel ratio, shadow resolution, MSAA, bloom, AO, the reflection probe, particle budget and texture size. Phones and tablets default to Medium, desktops to High.
- **Dynamic resolution:** the render resolution drops automatically if the frame rate falls, and recovers when it improves.

## Physics

The engine is in `src/physics/world.ts`. It simulates the playfield as an inclined plane, with ramps as separate collision layers.

- **Fixed 240 Hz timestep**, separate from the display rate. Rendering interpolates between physics steps, so the game is smooth at 60–120 FPS.
- **Adaptive substeps.** Each step is split so the ball never moves more than 35% of its radius relative to any surface. Flipper tip speed and plunger speed are counted too.
- **Capsule colliders** for every wall, with continuous contact normals. A swept-segment safety net catches anything else. In testing it was never triggered.
- **Collision response:**
  - restitution that depends on velocity, so balls can come to rest and roll
  - friction coupled to ball spin, modelled as a solid sphere
  - rolling resistance and a speed cap
  - kinematic flippers that pass their surface velocity to the ball
- A **spring plunger with overshoot**, **one-way gates**, and ramp slopes that use real gravity.

## Audio

All audio is synthesised with Web Audio:

- mechanical sounds: flipper solenoids, bumper thumps, drop-target clacks, the spinner
- metallic rolling that changes with ball speed (different on the plastic ramps)
- fanfares for missions, promotions and jackpots
- a generative electronic soundtrack in four layers that builds up during missions and multiball

Commander voice announcements use the browser's speech synthesis. Music, sound effects and voice have separate volume controls.

## Project layout

```
src/physics/world.ts    pinball physics engine
src/table/layout.ts     table geometry (shared by physics and rendering)
src/game/game.ts        rules: scoring, missions, ranks, multiball, tilt, modes
src/game/missions.ts    mission definitions and rank names
src/game/profile.ts     saving, stats, achievements, unlocks, leaderboard, daily challenge
src/game/autopilot.ts   AI player (title-screen demo and automated tests)
src/render/             Three.js renderer, procedural textures, particles
src/audio/audio.ts      procedural sound effects, music and voice
src/input/input.ts      keyboard and multi-touch input
src/ui/                 HUD and menus
tests/                  vitest suite
scripts/                headless physics tools (e.g. npx tsx scripts/sim.ts shots)
debug.html              2D physics debug view (npm run dev, then open /debug.html)
```

## Quality assurance

`npm test` runs 26 tests. They check:

- **No tunnelling.** 60 random games with random flipper play, plus balls fired at top speed in 24 directions from 8 starting points. The ball never crosses a wall and never leaves the table.
- **Flippers.** A flipper swinging at full speed never lets a ball through. Flipper shots reach the upper playfield.
- **Ramps.** Both ramps can be completed and deliver the ball to an inlane. Weak ramp shots roll back down.
- **Missions and ranks.** Missions start, complete, fail on timeout and respect objective order. All 9 ranks can be earned and the Secret Final Mission completes the campaign.
- **Ball handling.** Multiball lock, start and end. Ball save, drains and game over, extra balls, tilt, and NAV lane multipliers.
- **Restarting** gives a clean game state.
- **Endless mode** gravity increases over time.
- **AI games.** The autopilot plays complete games without errors.
- **Daily challenges, leaderboard and achievements** behave correctly.

Browser checks (run with Playwright during development) covered:

- multi-touch flippers, touch-cancel and blur release, and the launcher drag
- no page scroll or zoom on mobile
- every menu at desktop and phone sizes
- switching theme, skin, quality and camera at runtime with no GPU memory leaks
- every sound effect and music layer
- offline reload of the production build
