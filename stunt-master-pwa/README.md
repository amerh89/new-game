# Stunt Master: Chinatown

A PS1-style 3D martial-arts brawler and platformer that runs in the browser and installs to an iPhone Home Screen.
This is **Phase 1**: one complete level, from the alley to the rooftop boss.

Characters, scenery, signs, sounds, music and font are original and made in code. Brick, stone, wood and metal surfaces are
free CC0 scans from [Poly Haven](https://polyhaven.com), stored in `src/assets/materials`. Nothing comes from another site
at run time and there is no server or database.

## The level

1. **Street and dockside alley**: smash crates, climb the cargo to the awning, find the bakery's secret room.
2. **Tagged yard and scaffold**: wall-jump the shaft, climb the ladder, ride the swinging crate over the canal.
3. **The Golden Wok**: a three-wave restaurant brawl with tables, chairs, woks and pans to throw.
4. **Rooftop**: beat Chef Wok-Hammer and leave through the dragon gate.

There are ten Red Dragons, a Gold Dragon for finding all ten, three lives ("takes") and a grade from D to A+.

## Controls

| Move | DualSense | Touch | Keyboard |
| --- | --- | --- | --- |
| Run | Left stick or D-pad | Left thumb, anywhere on the left | WASD or arrows |
| Punch (hold to stun) | Square | PUNCH | J |
| Kick (hold to launch) | Triangle | KICK | K |
| Jump, wall-jump | Cross | JUMP | Space |
| Dive roll | R1 | ROLL | Shift |
| Counter | L1 | COUNTER | C |
| Grab, pick up, throw | Circle | GRAB (lights up when usable) | E |
| Strafe | R2 | not on touch | Q |
| Status panel | L2 | Tap the JACK bar | Tab |
| Pause | Options | Pause icon | Esc |

**Combos:** Punch x3, Punch Punch Kick Kick (butt-bump), Punch Kick Punch (backfist). After two punches, wait a beat and
then press Punch (rising elbow) or Kick (sweep). Run into a wall and kick for a wall-run flip kick. Hold a
direction while throwing to choose where the goon goes.

**Codes, on the title screen with a controller:**

- Level Select: L2, Square, Triangle, Circle, Cross, R2, R2
- All Dragons: L1, R2, L2, Square, Cross, Cross
- On touch, tap the logo seven times quickly to unlock both.

**Picture:** Pause or Options switches between *Modern* and *Classic PS1* (568x320, wobbling vertices, dithering).

## Run it on a computer

Needs Node 22.12 or newer.

```bash
cd stunt-master-pwa
npm install
npm run dev        # http://localhost:5173
npm test           # rules, physics and full bot playthroughs
npm run build      # type check, then write dist/
npm run preview    # serve dist/ at http://localhost:4173
```

## Try it on an iPhone over Wi-Fi

The dev server only listens on the computer itself by default. To open it to your own network for one session:

```bash
npm run dev -- --host
```

Open the "Network" address it prints on the phone (same Wi-Fi). Over plain `http` the game plays, but Home Screen
offline mode and some browsers' controller support need `https`, so use the Railway address for a full test.

**Install:** open the site in Safari, tap Share, then **Add to Home Screen**. Start it from the icon and turn the phone
sideways.

**DualSense:** hold Create + PS until the light flashes, then pick it in Settings > Bluetooth. Open the game and press any
button. The touch buttons disappear and come back when you touch the screen. The pause menu shows a live controller
readout. If there is no sound, tap the screen once, because Safari only starts audio after a touch.

## Put it online with Railway

The game is a static site, so it uses Railway's free **Website** service (no container).

1. Merge this branch into `main`.
2. In a Railway project choose **Create > Website** and pick this GitHub repository.
3. In the service's **Settings**, set **Root Directory** to `/stunt-master-pwa` and the branch to `main`.
4. Deploy. Railway detects Vite, runs `npm run build` and serves `dist/`.
5. Generate a domain in the service's networking settings and open it on the phone.

Do not add a start command, `railway.json` or `railway.toml`: any of them can turn the site into a paid running server.
`public/_redirects` and `public/_headers` ship with the build for routing and caching. If deep links ever return 404, set
**Fallback file** to `index.html` in Settings.

## Roadmap

- **Phase 2: Waterfront.** Docks, moving cargo, a forklift chase.
- **Phase 3: Sewers and factory.** Water hazards, conveyor belts, timed machines.
- **Phase 4: Construction high-rise.** Girders, lifts, a rooftop chase.
- **Phase 5: Final showdown and polish.** Last boss, bonus stunt stages, outfits, time trials.
