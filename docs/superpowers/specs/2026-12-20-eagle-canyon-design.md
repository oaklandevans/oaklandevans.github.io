# Eagle Canyon: design

Status: draft, waiting for Oakland's approval
Date: 2026-12-20

"Eagle Canyon" is a working title (my call). It is used for the card, the route `/eagle-canyon` and the code folder `src/eagle/`. Changing it later is a rename.

The eagle is a **golden eagle** (my call). It's the eagle of western mountain canyons. A bald eagle would be the other natural choice.

## Intent

Add a fifth game to oaklandevans.com: a realistic-looking flight through mountain canyons as an eagle. The run gets harder as you go, and players come back to beat their saved high score. It should look as real as a browser can manage without lagging on a decent machine. It has to play on keyboard, gamepad and touch.

At the same time, every game on the site gets lazy loaded, so the home page doesn't download any game engine it isn't showing.

## Decided by Oakland

- The player is an eagle.
- It looks super realistic, not cartoony, and it doesn't lag in a decent browser.
- The terrain is mountain canyons, cliffs, forests, waterfalls and power lines.
- It's a nearly endless run that gets harder. A finish line comes at a time limit I recommend, and the high score is saved.
- It plays on keyboard, gamepad and phone or tablet.
- Every game is lazy loaded.
- Rendering uses Three.js's WebGPU renderer, which falls back to WebGL 2 automatically.
- It is not a Flappy Bird variant ("forget Flappy Bird").
- The eagle is built in code for now, and may be swapped for a bought model later.

## Goals

- A new home card and route for the game.
- Every route except Home is lazy loaded.
- A 5-minute run that gets harder each minute and ends at a finish line. Crashing ends the run early.
- A flight model where height and speed trade off, like a real eagle's.
- An eagle's-eye view by default, with a chase camera as a toggle.
- Visuals near the top of what a browser can do: photo-based terrain textures, realistic sky and sun light, long sun shadows, distant haze, forests, moving water.
- A steady frame rate, kept up by quality presets and automatic quality adjustment.
- The best score saved in the browser.

## Non-goals

- Real ray tracing or path tracing (browsers don't expose ray-tracing hardware, and software path tracers are far too slow for a game).
- Real-world map or elevation data. The terrain is generated.
- Online leaderboards, accounts or multiplayer.
- A campaign or levels like Sky Corp's.
- Combat or enemies.
- VR.
- Tilt-to-steer on phones. It could come later as an option, but it isn't in this version.

## Anti-goals: failure even if it works

- It looks cartoony or low-poly.
- It stutters, or the screen stays blank for a long time while it loads.
- Deaths feel unfair: cables you couldn't see, collisions with things that weren't visible, or a wall right after a blind bend in an early stage.
- The Three.js upgrade breaks Sky Corp.
- The camera makes people motion sick.

## Constraints

- **Hosting:** the site is static on GitHub Pages, deployed by GitHub Actions on every push to `main`. There's no server. The deploy runs `npm test`, so the tests must pass.
- **One Three.js version for the whole site:** Sky Corp uses `three` 0.170 with `WebGLRenderer` and `EffectComposer`. This game needs the current release (0.187 at the time of writing) for the WebGPU renderer and its effects, so both games move to it.
- **Browsers:** WebGPU runs on Chrome and Edge, Chrome on Android 12+, Safari 26+ (macOS and iOS), and Firefox on Windows and Apple-silicon Macs. Everywhere else, such as Firefox on Linux and Android or older Safari, the renderer falls back to WebGL 2. If neither works, the page shows a message, as Sky Corp does.
- **Asset licenses:** every asset must be licensed for redistribution in a public web game. In a web game, anyone can pull the files out of the browser. Prefer CC0. Anything that needs attribution gets credited on the About page, and every asset gets a line in `public/eagle/CREDITS.md` with its source and license.
- **Download size:** about 15 MB in total, compressed. The game starts after the first few MB, and sharper textures load in while you fly.
- **Repo:** assets are committed as normal git files, without Git LFS. The Pages workflow checks out without LFS, so LFS files wouldn't deploy.

## Approaches considered

**Graphics (Oakland picked 1):**
1. **Three.js WebGPU renderer, falling back to WebGL 2 automatically.** It does heavy work on the GPU (instanced forests, particle spray) and includes ambient occlusion, screen-space reflections, motion blur, temporal anti-aliasing and screen-space global illumination. The costs: Three.js has to be upgraded, which Sky Corp shares, and there are two rendering paths to test.
2. **Stay on Sky Corp's WebGL renderer and EffectComposer.** There's no risk to Sky Corp, but the ceiling is lower: big forests and spray cost more, and there are fewer built-in effects.
3. **Photo-scanned scenery (Gaussian splats).** It looks like real video, but each scan is one fixed real place and a large download, so it can't make an endless generated canyon. Ruled out.

**Camera (my proposal; Oakland asked for a suggestion):**
- Both a chase view and an eagle's-eye view.
- I first proposed the chase view as the default. In first person you can't see your wingspan, so gaps are harder to judge. The chase view also shows off the eagle and gives a sense of speed.
- Once the eagle was going to be built in code, I made the eagle's-eye view the default instead (see Camera). Showing faint wingtips at the screen edges makes up for the lost sense of width.

**Controls (my proposal; Oakland asked for a suggestion and didn't object):** a glide-and-energy model, described below, rather than tap-to-flap against gravity.

## The run

- **Length:** the finish comes at **5:00**, after five one-minute stages. Each run's canyon is generated from a new random seed.
- **The finish:** the canyon opens onto a lake with the eagle's nest on a rock pinnacle. The finish is placed ahead of the player as the clock nears 5:00, so it arrives on time whatever their speed. Reaching the nest finishes the run.
- **Time of day:** the sun moves from morning to golden hour over the 5 minutes.
- **Crashes:** a solid hit on rock, a tree, a cable, the ground or the water ends the run. If only the outer part of a wing touches something, the eagle is knocked off course instead: it rolls, slows down and wobbles for a moment.

| Minute | Stage | What appears | Canyon |
|---|---|---|---|
| 0–1 | Open valley | Start high above a valley, a river, scattered trees, the first cliffs | Wide, gentle bends |
| 1–2 | Forest | Dense pine forest on the floor and lower slopes; the treetop-skim bonus starts | Narrower |
| 2–3 | Power lines | Power-line spans across the canyon, first at one height, then at two | Narrower, deeper |
| 3–4 | Waterfalls | Waterfalls pouring off the walls, some with a gap behind them; overhangs and rock arches | Tight bends |
| 4–5 | The gorge | Everything mixed together, the narrowest and fastest stage; it opens onto the lake and nest | Narrowest |

**Score:**
- Distance counts along the canyon's centre line, so cutting corners gains nothing.
- Bonuses:
  - skimming the treetops (flying low over the canopy)
  - passing close to a power line
  - flying through a waterfall's gap
  - a close pass by a cliff face
- Finishing adds a bonus.
- Suggested weights: 1 point per metre, close-call bonuses of 50 to 250, and a finish bonus of 2,000. The builder tunes these.

**High score:**
- Stored in `localStorage` under `eagleCanyon.best.v1`, using the same defensive pattern as `src/skycorp/progress.ts`: tolerate missing or corrupt data, and tolerate storage being disabled.
- Settings are stored separately under `eagleCanyon.settings.v1`.

## Flight model

- The eagle always moves forward.
- **Steering:** stick left and right banks the eagle, and the turn rate follows the bank angle. Stick up and down pitches it. Up means climb by default, and an invert setting flips that. When you let go, the eagle levels itself out.
- **Height and speed trade off:** climbing costs speed, and diving gains it. Drag pulls toward a cruise speed. Below a stall speed the nose drops and the eagle loses height. A stall isn't a fail by itself.
- **Dive (hold):** the wings tuck in. There's less lift and less drag, the eagle speeds up, and its collision width shrinks, which lets it fit through narrow gaps.
- **Flap (tap):** a burst of lift and a little speed. It costs stamina, and stamina refills while gliding.
- **Updrafts:** wind rises along cliff faces and gives free height if you fly close.
- **Waterfalls:** flying through falling water pushes the eagle down and slows it.
- **Speeds:**
  - Gliding speed is about 60–80 km/h.
  - Dives reach about 200 km/h. Real golden eagles top 240 km/h.
  - The cruise speed rises with each stage, for example through a stage-based tailwind.
  - The builder tunes all of these.
- **No turning back:** the eagle's heading stays within about 70° of the canyon's direction. At that limit, a crosswind banks it back. The world behind the player is dropped, so a U-turn would fly into nothing.
- **Ceiling:** the canyon rim rises above the highest point the eagle can reach. Lift fades near that point, and a low cloud layer hides the canyon from anyone who climbs into it. The open valley in stage 1 is the one place where the eagle starts above the surrounding ridges. It glides down into the canyon as the stage goes on.

## Camera

The eagle's-eye view is the **default**, and the chase view is the toggle. That's my call, made because the eagle is built in code and won't hold up as well on screen the whole time. It also matches Oakland's first idea of seeing through the eagle's eyes. If a bought model replaces it later, the default can flip to the chase view.

- **Chase view:** behind and a little above the eagle, which sits in the lower third of the screen. The camera follows smoothly, and the field of view widens with speed. There's a slight shake in fast dives.
- **Eagle's-eye view:** the camera is at the head, with the edge of the beak visible at the bottom. Because this is the default view, the wingtips stay faintly visible at the edges of the screen while gliding, so players can judge how wide they are. During flaps the wingtips sweep fully into view. The horizon rolls only about half as far as the eagle banks, to limit motion sickness.
- **Toggle:** `V`, the gamepad's Y button, or a toolbar button. The starting view is a setting.
- **Reduce motion setting:** turns off camera shake and motion blur, and limits how much the field of view changes.

## Controls

| Action | Keyboard | Controller | Phone or tablet |
|---|---|---|---|
| Steer (bank and pitch) | `WASD` or arrows | Left stick | Floating thumbstick wherever the left thumb lands |
| Flap | `Space` | A or RT | FLAP button on the right |
| Dive | `Shift` (hold) | B or LT (hold) | DIVE button (hold), on the right |
| Switch view | `V` | Y | Button in the top toolbar |
| Pause | `P` / `Esc` | Start | Button in the top toolbar |
| Mute | `M` | — | Button in the top toolbar |
| Menus | Arrows, `Enter`, `Esc` | D-pad or stick, A, B | Tap |

The touch layout and behaviour reuse Sky Corp's: a floating stick with a dead zone, a round toolbar at the top left, the game filling the screen, and a portrait phone pausing and asking to be rotated. The game also pauses when the browser tab is hidden. Gamepads go through the browser Gamepad API, like `src/skycorp/input/gamepad.ts`. Sky Corp's touch and gamepad helpers can be copied, or moved into a shared module if that stays simple. That's the builder's call.

## World generation (engine, no rendering)

The engine is pure TypeScript and deterministic for a given seed. It knows nothing about Three.js. The engine and the renderer use the same functions, so what you see is what you hit.

- **Canyon path:** a spline extended ahead of the player from seeded random turns. The stage sets its curvature and width.
- **Terrain height:** ridged noise makes the mountains, and a canyon profile along the path carves into them, with a river at the bottom. The same function is used for collision and for building the meshes.
- **Obstacle placement:** each stage places its own obstacles along the path:
  - trees, following spacing rules
  - power-line spans: towers on the rims, two or three sagging cables, and orange marker balls
  - waterfalls on the walls, some with a passable gap behind them
  - overhangs and arches as separate pieces with simple collision shapes, since a height field can't express them
- **Fairness rules:**
  - Every obstacle leaves a way through at that stage's difficulty.
  - Power lines are visible at least about 3 seconds before you reach them at the current speed. Their marker balls catch the sun, and they hum as you approach.
  - In stages 1 to 3, nothing sits right after a blind bend.
- **Chunks:** the world is built in chunks, 1–2 km ahead of the player, and dropped behind.
- **Collision:**
  - The eagle is a body shape plus a wingspan width, and the wingspan narrows in a dive.
  - The terrain uses the height function.
  - Trees are cones or cylinders, cables are line segments, and arches use simple shapes.
  - A contact on the outer part of a wing only knocks the eagle off course.

## Rendering

- **Three.js upgrade:** in its own step, before any game code, upgrade `three` and `@types/three` to the current release, following the official migration guide. Sky Corp stays on `WebGLRenderer` and `EffectComposer`. Run its tests and play it in the browser before building on the upgrade.
- **Renderer:** `WebGPURenderer` from `three/webgpu`, with node materials and effects. The WebGL 2 fallback gets the same scene. Any effect that isn't supported there is left out, and Auto quality covers the rest.
- **Terrain:**
  - Chunked meshes with level of detail.
  - CC0 photo-based textures: rock, grass, forest floor, scree and snow.
  - Textures are projected from three directions, so steep walls don't stretch, and blended by slope and height.
  - Normal maps add surface relief, and detail textures sharpen surfaces up close.
- **Sky and light:**
  - A physical sky with a moving sun, which also lights the scene.
  - Haze builds with distance.
  - Sun shadows reach far, using cascaded shadow maps or the renderer's equivalent.
- **Trees:**
  - Conifers are generated in code with CC0 photo bark and needle textures (my call: my searches found no realistic free pine models).
  - Thousands of copies are drawn efficiently in batches, and they sway in the wind.
  - Far trees turn into flat pictures.
- **Water:** the river flows, with reflections on High. Waterfalls are flowing sheets of water with spray and mist particles on the GPU. There's a lake at the finish.
- **Power lines:** towers, cables and orange marker balls. Temporal anti-aliasing stops thin cables from shimmering.
- **Eagle (Oakland: build it in code for now):**
  - Built in code: a body, head with hooked beak, tail fan, and wings in three segments each. Each wing is covered in overlapping feather cards, flat textured shapes with drawn feather textures: dark brown with a golden nape, and long separated primary feathers at the wingtips.
  - The skeleton is animated in code for glide, flap, tuck, bank and the landing at the nest. The primaries flex and spread in the wind.
  - Everything sits behind one small interface, such as `EagleModel` with `update(pose, dt)`. A bought, animated glTF model can replace it later without touching the rest of the game.
- **Effects:**
  - Always on: tone mapping, ambient occlusion, bloom and sun glare, and temporal anti-aliasing.
  - Motion blur at high speed.
  - Screen-space reflections on High.
  - Screen-space global illumination on Ultra only, because it's expensive in large outdoor scenes.
- **Quality settings:** Low, Medium, High, Ultra and Auto (the default).
  - Auto lowers the render resolution first, then turns off effects, whenever frame time goes over budget.
  - Phones start at Low or Medium.
- **Performance targets:**
  - An Apple-silicon MacBook Air in Safari or Chrome holds 60 fps at High.
  - A Windows laptop with integrated Intel Iris Xe graphics holds 60 fps at Medium in Chrome.
  - A phone at the level of an iPhone 13 or Pixel 7 holds 60 fps at Low and never drops below 30 at its default.
- **Assets:** textures are KTX2 (Basis) compressed, and models are glTF compressed with meshopt or Draco. Low-resolution versions load first, and sharper ones stream in.
- **Loading:** a loading screen with a progress bar covers the first assets and the renderer's start-up.

## Sound

- Most sound is synthesized with Web Audio, like `src/skycorp/render/sound.ts`:
  - wind that gets louder and brighter with speed
  - the river
  - waterfall roar that grows as you get close
  - wing flaps
  - the power-line hum
  - the crash
- One recorded eagle cry, under CC0, plays at the start and the finish.
- Audio unlocks from the Play button. Mute is a toggle.

## Screens and HUD

- **Title:** Play, the best score, Settings.
- **Settings:** quality, invert up/down, starting view, reduce motion, sound.
- **HUD:** deliberately minimal, for realism: time left, score, a thin stamina arc, and short popups for close-call bonuses.
- **Pause:** Resume, Restart, Settings, Quit to home.
- **Run over:** "Crashed" or "Finished", the score, the best score with a badge if it's new, distance, time, Retry and Menu.
- **Menus:** work with keyboard and controller, like Sky Corp's.

## Site changes

- `src/App.tsx`: every page except Home becomes `React.lazy` inside `Suspense`, with a simple loading fallback. The page tests import pages directly, so they're unaffected.
  - The point: Three.js and each game's code end up in separate files that download only when that game is opened.
  - Check: confirm in the build output that the home page's own file no longer contains Three.js.
- `src/pages/Home.tsx`: a new card titled "Eagle Canyon". Suggested text: "Fly a golden eagle through mountain canyons, forests, waterfalls and power lines. A 5-minute run that gets harder every minute; keyboard, controller or touch."
- `src/pages/About.tsx`: asset credits.
- `README.md`: a game section in the same style as Sky Corp's, with features, controls, phones and tablets, and developer notes. Also update the project structure and the technologies list.

## Code layout (mirrors Sky Corp)

- `src/eagle/engine/`: flight model, world generation, collision, scoring, the difficulty schedule and the run state. Pure TypeScript, unit tested.
- `src/eagle/input/`: keyboard, gamepad and touch mapping. Unit tested.
- `src/eagle/render/`: WebGPU scene, terrain meshes, trees, water, eagle, effects, quality control, HUD overlay and sound.
- `src/eagle/highScore.ts` and `settings.ts`: stored data. Unit tested.
- `src/eagle/TouchControls.tsx`, `src/pages/EagleCanyon.tsx`, `src/styles/EagleCanyon.css`.
- `public/eagle/`: models, textures, sound and `CREDITS.md`.
- **Dev builds:** the engine is exposed as `window.eagleCanyon`, for example to jump to a stage or replay a seed.

## Testing

- **Engine tests (Vitest):**
  - The same seed gives the same world.
  - The terrain height matches what collision uses.
  - Every placed obstacle leaves a passable route.
  - The flight model trades height for speed, stalls and levels itself.
  - Dive narrows the collision width, and flap spends and refills stamina.
  - The stages switch at the right times, and the finish arrives at 5:00.
  - Scoring and bonuses add up correctly.
  - The high score and settings survive bad or missing storage.
- **Input tests:** like `src/skycorp/input/*.test.ts`.
- **Page test:** like `src/pages/SkyCorp.test.tsx`, with the renderer and sound mocked, because jsdom has neither WebGPU nor WebGL.
- **In the browser:** check a real WebGPU browser and the WebGL 2 fallback, at desktop and phone sizes, including portrait and landscape.
- **Sky Corp:** after the Three.js upgrade, its tests pass and it plays correctly in the browser.

## Left to the builder

- All tuning numbers: speeds, lift, drag, stamina, bonus values, the stage schedule's details and chunk sizes.
- Which CC0 textures and sounds to use, as long as they meet the licence and size rules.
- The exact effect settings in each quality preset.
- Whether to share Sky Corp's input helpers or copy them.
- How to build the trees, water and terrain level of detail.

## Settled questions

1. **Eagle model:** my searches found no free, realistic, animated eagle under CC0 or CC-BY. Realistic animated models are sold for about $5–$80. Oakland chose to build the eagle in code for now and may swap in a bought model later. Any bought model must have a licence that allows shipping its file in a public web game.
