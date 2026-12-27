# SPACE CADET — GALACTIC REMASTER

A modern 3D space pinball for the browser, inspired by the spirit of the classic Windows 98 space pinball: military space ranks, missions, a black hole, hyperspace ramps and multiball. Everything here is original: the table layout, art, sounds, music and code are new. The playfield art and all audio are generated in code at runtime. The only files are a few CC0 photographic textures (see [Credits](#credits)).

Built with **Next.js**, **TypeScript** and **react-three-fiber** (with **@react-three/drei**). The playfield is still the original pinball physics engine: a fixed 240 Hz timestep with its own collision response. A general rigid-body library would not improve on that, so the rules, shots and tests are unchanged.

The app is self-contained in this folder. Point a Vercel project at it with **Root Directory** set to `space-cadet`.

## Run it

You need Node.js 20 or newer.

```bash
cd space-cadet
npm install
npm run dev        # http://localhost:3000
npm test           # physics + rules test suite (vitest)
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
npm run build      # production build
npm start          # serve the production build
```

A 2D physics debug view is at [http://localhost:3000/debug](http://localhost:3000/debug) while the dev server is running. `Z` / `←` and `/` / `→` move the flippers. Hold Space to charge the plunger and release to launch. Add `?static` to draw the table once and stop.

These query flags still work on the game itself: `?q=low|medium|high|ultra`, `?cam=classic|modern`, `?play=classic|campaign|endless|daily`, `?table=galactic|abyss|neon|ember` (and the hidden `clockwork`).

## Deploy

The production build is a Next.js app. On Vercel:

1. Import the repository.
2. Set **Root Directory** to `space-cadet`.
3. Framework preset: **Next.js**. The build command is `npm run build` (already in `package.json`).
4. Leave the output directory empty. Next.js serves the app; there is no static `dist/` folder.

After the first visit, the service worker precaches the app, so a later load works offline. Navigations try the network first (so an update can arrive) and fall back to the cached copy.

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
- **Multiball:** make both ramps to light lock, then lock two balls in the Black Hole for a 3-ball multiball. Ramps score jackpots, and the Black Hole then scores a super jackpot. The first super jackpot of each multiball also **adds a ball** (up to 4 on the table).
- **Meteor Storm** (Feeding Frenzy on Midnight Trench): clear the drop-target bank twice for a 2-ball multiball. Bumpers and slingshots score 5×, and every hit grows a pot that you collect by shooting the Black Hole (the Trench).
- When any multiball ends, the screen shows how many points it made.
- **Lit ramps:** one ramp is always lit, with its lights chasing and pulsing. Shooting the lit ramp scores 100,000, then 200,000 and so on up to 1,000,000, and lights the other ramp. Every third lit-ramp shot lights both ramps for 15 seconds. The value goes back to 100,000 on each new ball. The ramp lights also flash as the ball climbs.
- **Combo meter:** a ramp, orbit or black hole shot opens a 4-second combo window. Each shot made inside it adds to the combo and scores 25,000 times the combo number. A panel on the apron below the flippers shows the combo number, a bar that drains as the window runs out (red near the end) and what the next combo shot is worth. It works on all four tables.
- **Tilt:** nudging fills a tilt meter. After two warnings the table tilts: flippers go dead and the end-of-ball bonus is lost.

## Second table: Midnight Trench

Pick the table on the title screen. **Midnight Trench** is a deep-sea dive with its own original artwork, layout, names, colours, ranks and mission wording:

- **Riptide** and **Coral Tunnel** ramps, the **Trench** whirlpool (missions, locks, jackpots), **jellyfish** pop bumpers on the left and two **sea urchins** on the right.
- The **Reef Wall** drop targets, the **Sonar Bank** standups, the **Pearl** target and the **SEA** lanes at the top.
- Ranks run from **Deckhand** to **Trench Master**, and the nine missions become dives (Dive Check, Sonar Ping, Reef Breaker and so on).
- The rules are the same as the first table, so everything below applies to both. Both tables share the cabinet (flippers, slings, plunger, orbits, ramp routes), which keeps the physics tests valid for both.
- With the standard lighting theme, the table uses its own ocean colours. Any unlocked lighting theme still applies.
- Scores, stats, medals and campaign progress are shared between the tables for now.

Tables are defined in `src/table/tables.ts`; `selectTable()` in `src/table/layout.ts` switches the live layout. The artwork is in `src/render/abyss-art.ts`. Run the autopilot on it with `TABLE=abyss npx tsx scripts/autoplay.ts 8`.

## Third table: Neon Skyline

**Neon Skyline** is a city at night, outlined in glowing neon tubes and LED strips. Its names, signs and buildings are made up for this game:

- **Skyway** and **Maglev** ramps, **The Vault** (missions, locks, jackpots), three **power node** bumpers over the vault and two more on the right.
- The **Billboards** drop targets, the **Signal Bank** standups, the **Antenna** target and the **ZAP** lanes at the top.
- Every wall on the playfield (cabinet, rails, lane dividers, slingshot rubbers) carries a 3D neon tube with light running along it.
- The inside glows too: neon street lines cross the floor with pulses of light running along them, LED strips run up the lanes, neon rings circle the vault, the bumpers and every target, and each bumper has a neon tube around its foot.
- The flippers are neon: a glowing cyan edge and pink stripe that flare brighter each time you flip.
- Real glow: on medium quality and up, a strong bloom gives every tube, LED, ramp rail and flipper a soft halo of light.
- The neon lights the floor: a coloured band of light spills beside every tube, and soft pools of light sit under the bumpers, the vault, the slingshots and the flippers. The bumper and slingshot pools flare when hit.
- The ramps are outlined in glowing neon tube instead of steel rails, pulsing on the lit ramp and flashing on a shot.
- The floor art has lit streets and LED billboard rooftops, so no part of the table is plain black.
- All of it runs faster and brighter in multiball and flickers on a tilt.
- Ranks run from **Rookie** to **Neon Legend**, and the nine missions become jobs (Power Up, Signal Check, Billboard Blitz, Vault Heist, Midnight Run and so on).
- The rules, lit ramps, multiball and hit effects are the same as on the other tables.

The artwork is in `src/render/neon-art.ts`. Run the autopilot on it with `TABLE=neon npx tsx scripts/autoplay.ts 8`.

## Fourth table: Ember Throne

**Ember Throne: The Dragon's Hoard** is the fourth table in the picker. It is built from the painted layout Amer picked: black volcanic rock split by glowing lava, a red dragon coiled on a mountain of gold, a stone ramp shaped like its tail, a gold wire ramp up to a castle tower, dragon-egg bumpers and a wall of shields.

- **Dragon's Mouth:** the scoop under the dragon's head starts quests (missions). The dragon itself is a bash toy: every hit counts, and its four corners carry the G-O-L-D targets.
- **Castle Tower:** the Tower Rail (right ramp) drops the ball into the tower, which locks balls and gives the super jackpot.
- **Dragon Tail:** the stone ramp on the left curls round and comes back down to the left inlane.
- **Dragon eggs:** three pop bumpers in a nest of embers at the top left.
- **F-I-R-E shields:** four drop targets against the right wall, with a roof above them so balls coming down the right side roll off.
- **A-S-H lanes:** three skill-shot lanes across the top.

Its rock, gold, scale, egg, stone, castle and backglass pictures were painted with Amer's Grok connection and live in `public/textures/ember_*.jpg`; the art code is `src/render/ember-art.ts` (playfield) and `src/render/ember-parts.ts` (the dragon, tower and eggs). New table options: `stoneRamps`, and `wireRamps` can now name just one ramp. Run the autopilot with `TABLE=ember`.

Clockwork Chronicles (below) is still in the code and opens with `?table=clockwork`, but it is no longer offered in the picker.

## Clockwork Chronicles (hidden)

**Clockwork Chronicles: The Chrono Engine** replaces Hyperdrive as the fourth table. It is built from Amer's own steampunk layout drawing: a deep blue blueprint with brass, copper and dark wood, gears in the corners and dashed shot-flow arrows.

- **H-O-U-R lanes** at the top (four lanes; the flashing one is the skill shot).
- **Time Portal** (top right): the lock. Light the lock, then shoot the portal twice for a 3-ball multiball; during multiball it gives the super jackpot.
- **Steam Valve** (top left): the mystery scoop. The mystery is ready on every other visit. It kicks the ball onto the **upper mini-flipper**, which works with the left flipper button and aims at the portal and the lanes.
- **Chrono Crossover** and **Gear-Train Flyover**: two copper wire ramps that cross over the middle. The crossover (right flipper) drops the ball into the Time Portal; the flyover (left flipper) drops it into the Steam Valve.
- **Three gear pop bumpers**, **T-I-M-E drop targets** on the left, and the **Alchemist** scoop below them, which starts modes (missions).
- **Chrono Engine**: a big clock in the middle that counts as a hit on every bash, with four **GEAR CHARGE** targets on its corners and two mode-select targets on its sides.
- **Time Crystal**: a captive ball on the right; every third hit lights the lock.
- The Chrono Orbit with its gear spinner, the steam kickback, the slingshots and the plunger lane are the shared cabinet.

To make room for all of it on a phone screen, a few parts sit a little away from the drawing: the Time Crystal is a little higher and further right so the left flipper can reach it, the bumpers are spaced so a ball can never be trapped between them, and the ramps are entered from below (like a real machine) while still crossing in the middle.

New table options in `tables.ts` make this possible without touching the other three tables: `lanes`, `spinnerY`, `miniFlipper`, `rampRoutes`, `rampFeeds`, `wireRamps`, `portal`, `ringAt`, `standupsAt`, `missionTargetsAt`, `dropsFaceRight`, `bashToy`, `captive`, `pocketFlare`, `pocketRoof`, `caps` and `insertAt`. The artwork is in `src/render/clock-art.ts`. Run the autopilot on it with `TABLE=clockwork npx tsx scripts/autoplay.ts 8`.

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

- Styled as a real machine: walnut cabinet with brushed-steel side rails and lockdown bar, clear-coated playfield under glass, steel wire guides, white rubbers, clear acrylic ramps, translucent plastics and a lit backbox.
- PBR materials lit by a photographed studio (HDRI), so the chrome ball, rails and glass show real reflections. Until the HDRI has loaded, a procedural room stands in. On High and Ultra, a real-time reflection probe follows the ball, so it also reflects the table around it.
- Warm general-illumination lights along the cabinet sides; the playfield lights only glow strongly when they are lit by the game.
- Dynamic shadows, HDR bloom, ambient occlusion (GTAO, Ultra only) and a vignette/colour-grade pass.
- Animated effects: chase lights on the ramps, a black hole shader, glowing inserts, particle sparks, shockwave rings, floating score popups, and slow motion on exceptional shots (can be turned off).
- **Hit effects:** every bumper, slingshot, drop target, ramp shot, jackpot and drain throws a burst of sparks sized to be seen on a phone, and shakes the picture: a light tap for bumpers and slings, a big jolt for jackpots and rank-ups. Screen shake can be turned off in Settings.
- **Cameras:** *Perspective* (the default), the player's view of the whole machine, and *Classic*, an angled top-down view. Both are fitted automatically so the whole table is always visible on any screen shape. The HUD sits beside the table in landscape and in a compact top bar in portrait.
- **Quality presets: Low, Medium, High and Ultra.** These control pixel ratio, shadow resolution, MSAA, bloom, AO, the reflection probe, particle budget and texture size. Phones and tablets default to Medium, desktops to High.
- **Dynamic resolution:** `@react-three/drei`'s `PerformanceMonitor` watches the frame rate. If it stays under 48 fps the render scale steps down by 0.1 (never below 0.6). Above 75 fps it steps back up by 0.05. Samples cover about two seconds, which is the same window the previous scaler used.

- **HUD:** an orange dot-matrix score display, smoked-glass panels and a slim plunger control on touch screens.

## Credits

Photographic assets from [Poly Haven](https://polyhaven.com), released under CC0:

- `public/textures/room_1k.hdr`: *Neon Photostudio* HDRI
- `public/textures/cabinet_wood_*_1k.jpg`: *Dark Wood* texture (colour, normal and roughness maps)

## Physics

The engine is in `src/physics/world.ts`. It simulates the playfield as an inclined plane, with ramps as separate collision layers. It is intentionally not `@react-three/rapier`: pinball needs kinematic flippers, one-way gates, ramp layers and a swept collision step that a general rigid-body world would have to be retuned to match. The existing tests lock that behaviour in.

- **Fixed 240 Hz timestep**, separate from the display rate. Rendering interpolates between physics steps, so the game is smooth at 60–120 FPS.
- **Adaptive substeps.** Each step is split so the ball never moves more than 35% of its radius relative to any surface. Flipper tip speed and plunger speed are counted too.
- **Capsule colliders** for every wall, with continuous contact normals. A swept-segment safety net catches anything else.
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
src/app/                Next.js routes, PWA manifest and service worker
src/components/         react-three-fiber canvas, HUD and menus
src/game/runtime.ts     play session: loop, audio, input, saving
src/physics/world.ts    pinball physics engine
src/table/tables.ts     the tables: layout, names, colours, ranks per table
src/table/layout.ts     table geometry (shared by physics and rendering), selectTable()
src/game/game.ts        rules: scoring, missions, ranks, multiball, tilt, modes
src/game/missions.ts    mission definitions and rank names
src/game/profile.ts     saving, stats, achievements, unlocks, leaderboard, daily challenge
src/game/autopilot.ts   AI player (title-screen demo and automated tests)
src/render/             table scene graph, procedural textures, particles
src/audio/audio.ts      procedural sound effects, music and voice
src/input/input.ts      keyboard and multi-touch input
tests/                  vitest suite
scripts/                headless physics tools (e.g. npx tsx scripts/sim.ts shots)
```

## Quality assurance

`npm test` runs 132 tests. The physics and rules tests run once on each table. They check:

- **No tunnelling.** 60 random games with random flipper play, plus balls fired at top speed in 24 directions from 8 starting points. The ball never crosses a wall and never leaves the table.
- **Flippers.** A flipper swinging at full speed never lets a ball through. Flipper shots reach the upper playfield.
- **Ramps.** Both ramps can be completed and deliver the ball to an inlane. Weak ramp shots roll back down.
- **Missions and ranks.** Missions start, complete, fail on timeout and respect objective order. All 9 ranks can be earned and the Secret Final Mission completes the campaign.
- **Ball handling.** Multiball lock, start and end. Ball save, drains and game over, extra balls, tilt, and NAV lane multipliers.
- **Restarting** gives a clean game state.
- **Endless mode** gravity increases over time.
- **AI games.** The autopilot plays complete games without errors.
- **Daily challenges, leaderboard and achievements** behave correctly.
