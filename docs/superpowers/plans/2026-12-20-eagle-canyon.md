# Eagle Canyon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Eagle Canyon, a realistic 5-minute eagle flight through generated mountain canyons with a saved high score, and lazy-load every game page.

**Architecture:** This mirrors Sky Corp.
- A pure, seeded TypeScript engine in `src/eagle/engine/` (world generation, flight, collision, scoring, run state) has unit tests and knows nothing about Three.js.
- A Three.js `WebGPURenderer` scene in `src/eagle/render/` draws exactly what the engine's functions describe.
- A React page in `src/pages/EagleCanyon.tsx` runs the loop, input, screens and HUD.
- Generic helpers that Sky Corp already has (rng, vectors, stick and gamepad math) move to `src/shared/`, and Sky Corp re-exports them.

**Tech Stack:** React 18, React Router 6, Vite 7, TypeScript (strict), Vitest + Testing Library (jsdom), Three.js 0.187 (`three/webgpu`, `three/tsl`, `three/addons`), Web Audio, KTX2/Basis textures.

**Spec:** `docs/superpowers/specs/2026-12-20-eagle-canyon-design.md`

## Global Constraints

- Work on branch `eagle-canyon`. Never push or merge without Oakland's OK, because a push to `main` deploys the site.
- Ask Oakland before any download or install. That covers textures, the eagle-cry recording and Homebrew `basis_universal`. State each file, its source and its size.
- Card title "Eagle Canyon", route `/eagle-canyon`, code in `src/eagle/`.
- Card text: "Fly a golden eagle through mountain canyons, forests, waterfalls and power lines. A 5-minute run that gets harder every minute; keyboard, controller or touch."
- `three` and `@types/three` are pinned at the current release (0.187.0 at writing). Sky Corp stays on `WebGLRenderer` and `EffectComposer` and must keep working.
- Rendering uses `WebGPURenderer`, which falls back to WebGL 2 automatically. If neither works, show a message.
- The finish comes at **5:00**, after five **one-minute** stages. Each run uses a new random seed.
- **Score:** 1 point per metre, close-call bonuses of 50–250, and a finish bonus of 2,000.
- **Speeds:** glide 60–80 km/h, rising by stage. Dives reach about 200 km/h.
- **Steering:** the heading stays within about 70° of the canyon direction.
- **Power lines:** visible at least about 3 s before you reach them, with orange marker balls and a hum.
- **Eagle's-eye view:** the default. The horizon rolls half the bank angle, and the wingtips stay faintly visible.
- **Storage:** the high score lives in `localStorage` under `eagleCanyon.best.v1`, and settings under `eagleCanyon.settings.v1`.
- **Defaults:** quality Auto, view eagle's eye, invert off, reduce motion off, sound on.
- **Download:** about 15 MB in total, compressed. Low-resolution textures load first.
- **Assets:** must be licensed for redistribution, preferably CC0. Every file gets a line in `public/eagle/CREDITS.md`, and anything needing attribution is credited on the About page. No Git LFS.
- **Checks:** `npm test` and `npx tsc --noEmit -p tsconfig.json` pass after every task. The deploy runs `npm test`.
- **Coordinates:** use the shared vector convention. Heading 0 faces −z, positive heading turns left, `rightFromYaw(h)` points right. Bank is positive when the right wing is down. Units are metres, seconds and radians.

## Review Focus

1. **Tab hidden or app backgrounded mid-run:** the game comes back paused, and nothing jumps ahead. Tests: Task 9 (`step` clamps dt) and Task 19 (`visibilitychange` pauses).
2. **Slow or uneven frame rate:** physics behaves the same at 30 fps and at 144 fps. Test: Task 9 (frame-rate independence).
3. **The renderer can't start** (no WebGPU or WebGL 2, or `init()` rejects): a friendly message appears instead of a blank screen. Test: Task 19.
4. **Phone rotated to portrait while FLAP or DIVE is held:** the game pauses, and when it resumes nothing is stuck on. Test: Task 19 (`TouchControls` resets on unmount).
5. **High-density screens (DPR 3):** the render resolution is capped at a pixel ratio of 2 times the render scale. Test: Task 13 (`pixelRatio`).

---

### Task 1: Branch, commit docs, lazy-load every page

**Files:**
- Modify: `src/App.tsx`
- Create: `src/App.test.tsx`

**Interfaces:**
- Produces: the lazy route pattern that Task 13 uses to add `/eagle-canyon`, and the fallback element `<p className="route-loading">Loading…</p>`.

- [ ] **Step 1: Create the branch and commit the docs**

```bash
git switch -c eagle-canyon
git add docs/superpowers
git commit -m "Add Eagle Canyon design and implementation plan"
```

- [ ] **Step 2: Write the failing test** `src/App.test.tsx`

```tsx
it('shows the loading fallback first, then the lazily loaded page', async () => {
  render(<MemoryRouter initialEntries={['/about']}><App /></MemoryRouter>)
  expect(screen.getByText('Loading…')).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'About Oakland Evans' })).toBeInTheDocument()
})
it('renders Home without a loading step', () => {
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
  expect(screen.getByRole('heading', { name: 'Oakland Evans' })).toBeInTheDocument()
})
```

- [ ] **Step 3: Run it and check it fails**

Run: `npx vitest run src/App.test.tsx`
Expected: FAIL. `Loading…` is not found.

- [ ] **Step 4: Make every page except Home a lazy route in `src/App.tsx`**

Use `React.lazy(() => import('./pages/X'))` for KeyType, MarioOnline, Asteroids, SkyCorp and About. Wrap `<Routes>` in `<Suspense fallback={<p className="route-loading">Loading…</p>}>`. Home stays a static import.

- [ ] **Step 5: Run the tests and the build check**

Run: `npm test`
Expected: all PASS.

Run: `npm run build && grep -l "WebGLRenderer" dist/assets/*.js`
Expected: the list does not include the entry chunk, `dist/assets/index-*.js`.

- [ ] **Step 6: Commit**

```bash
git add src/App.tsx src/App.test.tsx
git commit -m "Lazy-load every page except Home"
```

---

### Task 2: Upgrade Three.js, keep Sky Corp working

**Files:**
- Modify: `package.json`, `package-lock.json`, plus whatever in `src/skycorp/**` the upgrade breaks

**Interfaces:**
- Produces: `three` 0.187.x, so later tasks can import `three/webgpu`, `three/tsl` and `three/addons/...`.

- [ ] **Step 1: Take a baseline screenshot.** Start the preview (`preview_start` with name `vite-dev`) and open `/sky-corp`. In the console run `skyCorp.startMission('training', 0)`, wait 3 s, and take a screenshot.
- [ ] **Step 2: Upgrade.** Run `npm view three version` to confirm the current release, then:

```bash
npm install three@0.187.0
npm install -D @types/three@0.187.0
```

- [ ] **Step 3: Type-check.** Run `npx tsc --noEmit -p tsconfig.json`. Fix any errors in `src/skycorp/**` using the official migration guide entries for r170→r187. Expected: no errors.
- [ ] **Step 4: Test.** Run `npm test`. Expected: all PASS.
- [ ] **Step 5: Check Sky Corp in the browser.** Repeat Step 1. Expected: no console errors, and lighting, bloom and colours match the baseline screenshot.
- [ ] **Step 6: Record the effect files.** Run `ls node_modules/three/examples/jsm/tsl/display node_modules/three/examples/jsm/csm node_modules/three/examples/jsm/objects | grep -i -E "traa|ao|ambient|bloom|motion|ssr|ssgi|csm|sky"`. Note the exact file names, because Tasks 13 and 17 import from them.
- [ ] **Step 7: Commit.**

```bash
git add package.json package-lock.json src/skycorp
git commit -m "Upgrade Three.js to 0.187"
```

---

### Task 3: Move generic helpers to `src/shared/`

**Files:**
- Create: `src/shared/rng.ts`, `src/shared/vec3.ts`, `src/shared/input/stick.ts`, `src/shared/input/pad.ts`
- Modify: `src/skycorp/engine/rng.ts`, `src/skycorp/engine/vec3.ts`, `src/skycorp/input/touch.ts`, `src/skycorp/input/gamepad.ts`

**Interfaces:**
- Produces:
  - `src/shared/rng.ts`: `Rng`, `defaultRng`, `mulberry32`, `randRange`, `randChance`, moved unchanged.
  - `src/shared/vec3.ts`: everything in today's `skycorp/engine/vec3.ts`, unchanged.
  - `src/shared/input/stick.ts`: `STICK_RADIUS`, `STICK_DEADZONE`, `StickVector`, `stickVector`, `knobOffset`.
  - `src/shared/input/pad.ts`: `BUTTON`, `DEADZONE`, `applyDeadzone`, `PadLike`, `firstGamepad`, plus new exported `buttonPressed(pad: PadLike, i: number): boolean` and `buttonValue(pad: PadLike, i: number): number`.

- [ ] **Step 1: Run the tests for a baseline.** `npm test`. Expected: all PASS.
- [ ] **Step 2: Move the code and re-export.** Move the code into the shared files. The Sky Corp files keep their Sky-Corp-specific code and re-export the moved names, for example `export * from '../../shared/rng'`. None of the 33 Sky Corp import sites change.
- [ ] **Step 3: Check.** Run `npm test && npx tsc --noEmit -p tsconfig.json`. Expected: all PASS and no type errors, with Sky Corp's existing tests unchanged.
- [ ] **Step 4: Commit.**

```bash
git add src/shared src/skycorp
git commit -m "Move generic rng, vector, stick and gamepad helpers to src/shared"
```

---

### Task 4: Stages, arrival estimate and canyon path

**Files:**
- Create: `src/eagle/engine/constants.ts`, `src/eagle/engine/stages.ts`, `src/eagle/engine/path.ts`
- Test: `src/eagle/engine/stages.test.ts`, `src/eagle/engine/path.test.ts`

**Interfaces:**
- Produces (`constants.ts`):
  - Run: `RUN_SECONDS = 300`, `STAGE_SECONDS = 60`.
  - Path: `SEGMENT_M = 10`, `LOOKAHEAD_M = 1200`, `TRIM_BEHIND_M = 300`.
  - Speeds: `CRUISE_MS = [17, 18, 19.5, 21, 22] as const` (61→79 km/h), `DIVE_MAX_MS = 56`, `STALL_MS = 9`.
  - Limits: `HEADING_LIMIT = 70°` (in radians), `CEILING = { soft: 150, hard: 180 }`, `STAGE1_CEILING_START = { soft: 270, hard: 300 }`.
- Produces (`stages.ts`):
  - `type StageN = 1 | 2 | 3 | 4 | 5`
  - `interface StageDef { n: StageN; name: string; halfWidth: [number, number]; maxTurnDegPer100m: number; treeDensity: number; spansPerKm: number; spanLevels: 1 | 2; waterfallsPerKm: number; archesPerKm: number; minHazardSpacingM: number }`
  - `STAGES: readonly StageDef[]`, filled from the table below.
  - `stageAtTime(t: number): StageDef`, clamped to stage 5 at and after 240 s.
  - `ceilingAt(t: number): { soft: number; hard: number }`. During stage 1 it lerps from `STAGE1_CEILING_START` to `CEILING`; after that it's `CEILING`.
  - `arrivalEstimate(s: number, sNow: number, tNow: number, tStart = 0): number`. It returns `tNow + (s − sNow) / v`. The speed `v` is `CRUISE_MS[0]` when `tNow − tStart < 5`; otherwise it's `clamp(sNow / (tNow − tStart), CRUISE_MS[0], DIVE_MAX_MS)`.
- Produces (`path.ts`):
  - `interface PathSample { s: number; x: number; z: number; heading: number; halfWidth: number; stage: StageN }`
  - `class CanyonPath { constructor(seed: number, arrival: (s: number) => number); extendTo(sMax: number): void; trimBefore(sMin: number): void; sample(s: number): PathSample; nearest(x: number, z: number, sHint: number): { s: number; lateral: number }; headingChange(s0: number, s1: number): number; readonly finishS: number | null; readonly startS: number; readonly endS: number }`
  - The path starts at the origin with heading 0. `lateral` is positive to the right. `sample` throws `RangeError` outside `[startS, endS]`.

| n | name | halfWidth (m) | turn °/100 m | trees | spans/km | levels | falls/km | arches/km | spacing (m) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Open valley | 260–400 | 6 | 0.15 | 0 | 1 | 0 | 0 | 250 |
| 2 | Forest | 120–200 | 10 | 1.0 | 0 | 1 | 0 | 0 | 250 |
| 3 | Power lines | 80–130 | 12 | 0.6 | 1.5 | 1 then 2 after 150 s | 0 | 0 | 250 |
| 4 | Waterfalls | 60–100 | 20 | 0.4 | 0.8 | 2 | 2 | 1 | 250 |
| 5 | The gorge | 35–60 | 22 | 0.4 | 1 | 2 | 1.5 | 1.5 | 150 |

Generation algorithm (this is the part the signatures don't settle):
- The path is built one segment at a time. Each segment's stage is `stageAtTime(arrival(s))`.
- The turn rate is a seeded random walk. Clamp it so the heading never changes by more than that stage's `maxTurnDegPer100m` over any 100 m.
- `halfWidth` follows smooth seeded noise inside the stage's range.
- The first segment where `arrival(s) ≥ RUN_SECONDS` sets `finishS`. After it, the path runs straight for 600 m while `halfWidth` widens to 400 m: that's the lake.

- [ ] **Step 1: Write the failing tests.**

```ts
// stages.test.ts
expect(stageAtTime(59.9).n).toBe(1); expect(stageAtTime(60).n).toBe(2); expect(stageAtTime(400).n).toBe(5)
expect(ceilingAt(0)).toEqual({ soft: 270, hard: 300 }); expect(ceilingAt(60)).toEqual({ soft: 150, hard: 180 })
expect(arrivalEstimate(1000, 0, 0)).toBeCloseTo(1000 / 17)
expect(arrivalEstimate(2000, 1000, 50)).toBeCloseTo(50 + 1000 / 20)
expect(arrivalEstimate(2000, 1000, 50, 48)).toBeCloseTo(50 + 1000 / 56) // 1000 m in 2 s → clamped to DIVE_MAX_MS
// path.test.ts, with arrival = (s) => s / 20
'same seed gives identical samples every 50 m to 3000 m; a different seed differs'
'no 100 m window turns more than its stage allows' // |headingChange(s, s + 100)| ≤ limit + 1e-6
'halfWidth stays in the stage range'
'stage follows arrival time' // sample(1300).stage === 2, sample(5000).stage === 5
'finish is placed where arrival reaches 300 s' // after extendTo(7000): 6000 ≤ finishS ≤ 6010
'nearest recovers s and signed lateral' // a point 30 m right of sample(2000) → s within 1, lateral ≈ 30 ± 0.5
'trimmed range throws' // trimBefore(1000); sample(500) throws RangeError; sample(1500) is fine
```

- [ ] **Step 2: Run them and check they fail.** `npx vitest run src/eagle/engine`. Expected: FAIL with module not found.
- [ ] **Step 3: Implement `constants.ts`, `stages.ts` and `path.ts`** to the interfaces above. For `nearest`, use a uniform grid of 100 m cells that indexes segment ids, so lookups stay fast during mesh building.
- [ ] **Step 4: Run them and check they pass.** `npx vitest run src/eagle/engine`. Expected: PASS.
- [ ] **Step 5: Commit.** `git add src/eagle && git commit -m "Add Eagle Canyon stages and canyon path"`

---

### Task 5: Noise, terrain height and tiles

**Files:**
- Create: `src/eagle/engine/noise.ts`, `src/eagle/engine/terrain.ts`, `src/eagle/engine/tiles.ts`
- Test: `src/eagle/engine/terrain.test.ts`, `src/eagle/engine/tiles.test.ts`

**Interfaces:**
- Consumes: `CanyonPath`, `STAGES`, `CEILING` (Task 4).
- Produces:
  - `createNoise2D(seed: number): (x: number, z: number) => number` gives seeded simplex noise in [−1, 1].
  - `ridged(noise, x: number, z: number, octaves = 5): number` returns a value in [0, 1].
  - `class Terrain { constructor(seed: number, path: CanyonPath); heightAt(x: number, z: number, sHint?: number): number; normalAt(x: number, z: number, sHint?: number): Vec3; slopeAt(x: number, z: number, sHint?: number): number /* 0 flat … 1 vertical */; readonly waterLevel: 0.5 }`
  - `TILE_M = 256`, `type TileKey = string /* "ix,iz" */`, `tilesNeeded(path: CanyonPath, sNow: number): TileKey[]`. The result covers tiles within `halfWidth + 700 m` of the path from `sNow − 100` to `sNow + LOOKAHEAD_M`.

Height profile: take `{ s, lateral } = path.nearest(x, z, sHint)`, `w = sample(s).halfWidth` and `d = |lateral|`.

```ts
const floor = 2 + 1.5 * n(x * 0.02, z * 0.02)
const riverHalf = 0.12 * w
const river = d < riverHalf ? -2.5 * (1 - (d / riverHalf) ** 2) : 0            // channel dips below waterLevel
const rim = stage === 1 ? 120 + 60 * n2 : 240 + 80 * n2                          // n2: low-frequency noise in [0, 1]
const u = clamp((d - 0.35 * w) / (0.65 * w), 0, 1)
const wall = rim * smootherstep(u) ** 0.6 + 15 * n3 * u                          // n3: craggy face noise
const beyond = Math.max(0, d - w)
const mountains = rim + 350 * ridged(noise, x * 0.0012, z * 0.0012) * clamp(beyond / 400, 0, 1)
height = d <= w ? floor + river + wall : mountains
// past finishS: the floor sits under a lake surface at waterLevel inside |lateral| < 0.8 * halfWidth
```

- [ ] **Step 1: Write the failing tests.**

```ts
'same seed gives the same heights'
'centre line is low' // heightAt(centre) < 3 for s = 0…3000 step 100
'river sits below the water' // heightAt(centre) < waterLevel somewhere in every 500 m
'corridor is open' // heightAt at lateral ±0.3·halfWidth < 6
'rim stands above the ceiling after stage 1' // lateral ±1.05·halfWidth, stage ≥ 2 → height > CEILING.hard + 30
'floor normal points up' // |normalAt| ≈ 1 and normal.y > 0.9 at the centre
'tiles cover the eagle and 1 km ahead, not 2 km sideways, at most 120'
```

- [ ] **Step 2: Run them and check they fail.** `npx vitest run src/eagle/engine/terrain.test.ts src/eagle/engine/tiles.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `noise.ts`, `terrain.ts` and `tiles.ts`** using the profile above.
- [ ] **Step 4: Run them and check they pass.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon terrain height and tiles"`

---

### Task 6: Obstacle placement with fairness rules

**Files:**
- Create: `src/eagle/engine/obstacles.ts`
- Test: `src/eagle/engine/obstacles.test.ts`

**Interfaces:**
- Consumes: `CanyonPath`, `Terrain`, `STAGES`, `ceilingAt` (Tasks 4–5).
- Produces:
  - `interface Obb { center: Vec3; half: Vec3; yaw: number }`
  - `interface Tree { id: number; x: number; z: number; y: number; height: number; radius: number; variant: 0 | 1 | 2 }`
  - `interface PowerSpan { id: number; s: number; towers: [Vec3, Vec3]; cables: Vec3[][]; markers: Vec3[] }`. Each cable is a 9-point polyline that sags 8 m.
  - `interface Waterfall { id: number; s: number; side: -1 | 1; top: Vec3; bottom: Vec3; width: number; water: Obb; gap: Obb | null }`
  - `interface Rock { id: number; s: number; kind: 'arch' | 'overhang'; boxes: Obb[] }`
  - `class Obstacles { constructor(seed: number, path: CanyonPath, terrain: Terrain); generate(s0: number, s1: number): void; trimBefore(s: number): void; inRange(s0: number, s1: number): { trees: Tree[]; spans: PowerSpan[]; waterfalls: Waterfall[]; rocks: Rock[] }; treesNear(x: number, z: number, r: number): Tree[]; cablesNear(p: Vec3, r: number): Vec3[][]; rocksNear(p: Vec3, r: number): Obb[]; waterfallsNear(p: Vec3, r: number): Waterfall[]; readonly version: number }`
  - `version` goes up on every `generate` or `trimBefore`.

Placement:
- **Trees:** a jittered 8 m grid, kept with probability `treeDensity × 0.35`. Only where slope < 0.5, height < 60 m, and outside the river channel. Height 14–28 m, crown radius 2.5–4.5 m.
- **Power spans:**
  - Towers stand at lateral ±0.8·halfWidth.
  - Each level is 3 conductors spaced 3 m apart along the path, at height H.
  - One level: H in [45, 110]. Two levels: heights at least 25 m apart.
  - Orange marker balls (radius 0.6) every 30 m on the top conductor.
- **Waterfalls:** they start at lateral ±0.55·halfWidth, with the top at 120–170 m and the bottom on the floor, 8–20 m wide. Half of them have a gap 6–10 m deep between the water and the wall.
- **Rocks:**
  - An arch is a 15 m (along the path) × 12 m (tall) bridge across the canyon. Its underside sits at 50–100 m.
  - An overhang is a box that sticks out from one wall at 30–90 m height and covers at most half the width.
- **Fairness, which every placement must pass or be skipped:**
  - Any cross-section leaves a free square of at least 10 × 10 m below `ceilingAt(arrival).hard` and above the terrain and treetops.
  - In stages 1–3, no span, waterfall or rock within 200 m after a bend of more than 35° in the preceding 150 m.
  - In every stage, the 200 m before a span changes heading by less than 20°. That gives at least 3 s of sight at 56 m/s.
  - Hazards are at least the stage's `minHazardSpacingM` apart.

- [ ] **Step 1: Write the failing tests.** Generate to 7000 m with arrival = s/20, for seeds 1–5.

```ts
'deterministic for a seed'
'stage 1 and 2 have no spans, waterfalls or rocks; stage 5 has all three'
'every 5 m cross-section has a free 10 m square' // test helper: scan lateral and height in 1 m steps against terrain, tree cones, cables (r 1 m), rock Obbs
'no hazard within 200 m after a >35° bend in stages 1–3'
'every span has a straight 200 m approach (<20°)'
'hazards respect minimum spacing'
'trimBefore drops old obstacles and bumps version'
```

- [ ] **Step 2: Run them and check they fail.** Expected: FAIL.
- [ ] **Step 3: Implement `obstacles.ts`.**
- [ ] **Step 4: Run them and check they pass.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon obstacles with fairness rules"`

---

### Task 7: Flight model

**Files:**
- Create: `src/eagle/engine/types.ts`, `src/eagle/engine/flight.ts`
- Modify: `src/eagle/engine/constants.ts` (flight tuning)
- Test: `src/eagle/engine/flight.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `interface FlightInput { bank: number /* −1…1, + right */; pitch: number /* −1…1, + climb, invert already applied */; flap: boolean /* held */; dive: boolean /* held */ }`
  - `neutralFlight(): FlightInput`
  - `interface EagleState { pos: Vec3; heading: number; pitch: number; bank: number; speed: number; liftVy: number; stamina: number; wingFold: number; flapTimer: number; stalled: boolean; flapHeld: boolean }`
- Produces (`flight.ts`):
  - `interface FlightEnv { cruise: number; ceiling: { soft: number; hard: number }; pathHeading: number; updraft: number; inWaterfall: boolean }`
  - `initialEagle(): EagleState` starts at pos (0, 260, 0), heading 0, speed `CRUISE_MS[0]`, stamina 1, and `flapTimer` 99.
  - `stepFlight(e: EagleState, input: FlightInput, env: FlightEnv, dt: number): EagleState` is pure and only called with dt ≤ 1/60.
  - `halfSpan(e: EagleState): number` returns `lerp(1.05, 0.45, wingFold)`.
  - `BODY_R = 0.35`

Tuning constants (`constants.ts`):
- Limits and rates: `MAX_BANK 60°`, `MAX_CLIMB 30°`, `MAX_DIVE 45°` (75° with dive held), `BANK_RATE 2.5`, `PITCH_RATE 1.5`, `LEVEL_RATE 1.2` rad/s.
- Drag and sink: `DRAG_GLIDE 0.25`, `DRAG_TUCK 0.02` (1/s), `GLIDE_SINK 0.8` m/s plus `6·wingFold`.
- Flapping: `FLAP_VY 3.5`, `FLAP_SPEED 1.5`, `FLAP_COST 0.18`, `STAMINA_REFILL 0.08`/s after 1 s without a flap. `FOLD_RATE 4`/s.
- Stall: pitch target −20°.
- Waterfall: `WATERFALL_VY −8` m/s², `WATERFALL_SLOW 0.6`/s.

The model:

```ts
// speed along the nose, with a target that moves from cruise toward DIVE_MAX as the wings fold
dv = (-G * Math.sin(pitch) - lerp(DRAG_GLIDE, DRAG_TUCK, fold) * (speed - lerp(cruise, DIVE_MAX_MS, fold))) * dt
heading += (-G * Math.tan(bank) / Math.max(speed, 8)) * dt          // bank right → heading decreases
// above ceiling.soft, climb (pitch max and positive liftVy) scales by (hard − y)/(hard − soft), clamped to [0, 1]
// if |wrapAngle(heading − pathHeading)| > HEADING_LIMIT, the bank target is forced back toward the path at 0.6·MAX_BANK
// flap fires only on the press edge (flap && !flapHeld), and only when stamina ≥ FLAP_COST
```

- [ ] **Step 1: Write the failing tests.**

```ts
'level glide settles to cruise' // start 30 m/s, neutral input, 20 s → |speed − cruise| < 1
'climbing costs speed and gains height' // pitch +1 for 3 s
'diving gains speed and loses height' // dive held 4 s → speed > 40
'speed never exceeds DIVE_MAX_MS'
'stall drops the nose' // speed 8, pitch +1 held, 1 s → pitch < 0 and stalled
'auto-level' // bank 50°, neutral input, 2 s → |bank| < 3°
'flap fires once per press and costs stamina' // hold 2 s → stamina 1 − 0.18; liftVy rose by 3.5
'no flap without stamina; stamina refills after 1 s idle at 0.08/s'
'dive narrows the wings' // halfSpan 1.05 → ≤ 0.5 after 1 s of dive
'never climbs above ceiling.hard' // climb held 30 s from y 170 at 40 m/s
'cannot turn back' // bank +1 held 30 s with pathHeading 0 → heading ≥ −(70° + 5°)
'waterfall pushes down and slows' // 1 s inWaterfall vs. a control run: speed ≥ 30 % lower, y lower
'bank right turns right' // heading decreases
```

- [ ] **Step 2: Run them and check they fail.** Expected: FAIL.
- [ ] **Step 3: Implement `types.ts` and `flight.ts`.**
- [ ] **Step 4: Run them and check they pass.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon flight model"`

---

### Task 8: Collision

**Files:**
- Create: `src/eagle/engine/collision.ts`
- Test: `src/eagle/engine/collision.test.ts`

**Interfaces:**
- Consumes: `EagleState`, `halfSpan`, `BODY_R` (Task 7); `Tree`, `Obb` (Task 6).
- Produces:
  - `interface CollisionWorld { heightAt(x: number, z: number): number; waterLevel: number; treesNear(x: number, z: number, r: number): Tree[]; cablesNear(p: Vec3, r: number): Vec3[][]; rocksNear(p: Vec3, r: number): Obb[] }`
  - `type Contact = { kind: 'solid' | 'glance'; what: 'terrain' | 'water' | 'tree' | 'cable' | 'rock'; side?: -1 | 1 }`
  - `checkContact(e: EagleState, world: CollisionWorld): Contact | null`
  - `CABLE_R = 0.25`

Rules:
- The body is a sphere of radius `BODY_R`.
- Wing points sit at 0.35, 0.7 and 1.0 × `halfSpan` on each side, along `rightFromYaw(heading)·cos(bank) − up·sin(bank)`.
- A hit by the body or the 0.35 point is `solid`. A hit by only the 0.7 or 1.0 points is a `glance`, with that side.
- **Tree shape:** a trunk of radius 0.4, and a crown cone from 0.25·height (radius = `radius`) to the top (radius 0).
- **Water:** the body is below `waterLevel` where the terrain is below `waterLevel`. It's always solid.

- [ ] **Step 1: Write the failing tests** against a hand-built fake `CollisionWorld`.

```ts
'clear air → null'
'body below ground → solid terrain'
'body in the river → solid water'
'only the left wingtip inside a tree crown → glance, side −1'
'body through a cable → solid cable'
'tucked wings pass a 1.6 m gap between two cables that glide wings glance'
'inside a rock box → solid rock'
```

- [ ] **Step 2: Run them and check they fail.** Expected: FAIL.
- [ ] **Step 3: Implement `collision.ts`.**
- [ ] **Step 4: Run them and check they pass.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon collision"`

---

### Task 9: World, scoring and the run

**Files:**
- Create: `src/eagle/engine/world.ts`, `src/eagle/engine/scoring.ts`, `src/eagle/engine/run.ts`
- Test: `src/eagle/engine/scoring.test.ts`, `src/eagle/engine/run.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 4–8.
- Produces (`world.ts`):
  - `class World implements CollisionWorld { constructor(seed: number, arrival: (s: number) => number); readonly path: CanyonPath; readonly terrain: Terrain; readonly obstacles: Obstacles; update(sNow: number): void; updraftAt(p: Vec3): number; inWaterfall(p: Vec3): boolean; inWaterfallGap(p: Vec3): Waterfall | null; nearestWaterfallDist(p: Vec3): number; nearestCableDist(p: Vec3): number; tilesNeeded(sNow: number): TileKey[]; readonly nest: Vec3 | null }`
  - `update` extends the path to `sNow + LOOKAHEAD_M`, generates obstacles for the new range, and trims before `sNow − TRIM_BEHIND_M`.
  - **Updraft:** `UPDRAFT_MS = 2.5` × (1 − d/12) when a face with slope > 0.7 is within d < 12 m laterally and the eagle is below the rim.
  - **Nest:** at `finishS + 300`, lateral 0, on a pinnacle 40 m high.
- Produces (`scoring.ts`):
  - `type BonusKind = 'treetop' | 'cable' | 'waterfall' | 'cliff' | 'finish'`
  - `interface ScoreState { total: number; maxS: number; skimTime: number; wallTime: number; wallCooldown: number; scoredSpans: Set<number>; scoredFalls: Set<number> }`
  - `newScore(): ScoreState`
  - `stepScore(sc: ScoreState, e: EagleState, world: World, s: number, dt: number): { score: ScoreState; bonuses: { kind: BonusKind; points: number }[] }`
  - **Distance:** 1 point per metre of `maxS` gained.
  - **Treetop:** +50 for each full second spent 0–4 m above the highest tree top within 6 m horizontally.
  - **Cable:** +150 when `s` passes a span's `s` within 6 m of any cable, once per span.
  - **Waterfall:** +250 for passing through a waterfall's `gap`, once per waterfall.
  - **Cliff:** +100 after 1 s within 6 m of a face with slope > 0.7, then a 3 s cooldown.
  - **Finish:** +2000.
- Produces (`run.ts`):
  - `type RunPhase = 'flying' | 'crashed' | 'landing' | 'finished'`
  - `interface RunState { phase: RunPhase; t: number; timeLeft: number; stage: StageDef; eagle: EagleState; score: number; s: number; finishS: number | null; landing: number; glanceTimer: number }`
  - `type RunEvent = { type: 'flap' } | { type: 'glance'; side: -1 | 1 } | { type: 'crash'; what: Contact['what'] } | { type: 'bonus'; kind: BonusKind; points: number } | { type: 'stage'; n: StageN } | { type: 'finishLine' } | { type: 'landed' }`
  - `class EagleRun { constructor(opts: { seed: number; startTime?: number; collisions?: boolean }); readonly seed: number; readonly world: World; step(input: FlightInput, dt: number): RunEvent[]; getState(): Readonly<RunState> }`
  - `step` clamps dt to 0.05 s and integrates in fixed substeps of 1/120 s, carrying any remainder to the next call.
  - **Glance:** bank kick ±25°, speed × 0.85, and no further glance for 0.5 s.
  - **Crash:** phase `crashed`, one crash event, and later steps do nothing.
  - **Finish:** crossing `finishS` emits `finishLine` and starts phase `landing`. An autopilot then glides to `world.nest` over at most 6 s with collisions off. Then it emits `landed`, adds the finish bonus, and sets phase `finished`.
  - `timeLeft = max(0, RUN_SECONDS − t)`. The run keeps going past 0 until the finish line.

- [ ] **Step 1: Write the failing tests.** The test helper `followPath(run)` returns a `FlightInput` that banks toward the centre line and holds 60 m. It's used with `collisions: false` unless noted.

```ts
'stage events fire at 60, 120, 180 and 240 s'
'finish line is crossed between 295 and 305 s at cruise; landing ends in finished with +2000'
'flying into the ground crashes once and freezes the run' // collisions on
'a wingtip glance kicks bank ≥ 20°, slows to 0.85×, and is immune for 0.5 s'
'frame-rate independent' // 10 s of followPath at dt 1/30 vs 1/144 → positions within 1 m
'huge dt is clamped' // step(neutral, 5) advances t by ≤ 0.05
'startTime jumps stages' // { startTime: 180 } → stage 4, timeLeft 120
'deterministic for seed + inputs'
// scoring.test.ts
'distance counts only forward progress'; 'treetop bonus per full second'; 'cable bonus once per span';
'waterfall gap bonus once'; 'cliff bonus respects 3 s cooldown'
```

- [ ] **Step 2: Run them and check they fail.** Expected: FAIL.
- [ ] **Step 3: Implement `world.ts`, `scoring.ts` and `run.ts`.**
  - The run passes `(s) => arrivalEstimate(s, state.s, state.t, startTime)` as the arrival function.
  - Each substep builds `FlightEnv` as `cruise: CRUISE_MS[stageAtTime(t).n − 1]`, `ceiling: ceilingAt(t)`, `pathHeading: path.sample(s).heading`, `updraft: world.updraftAt(pos)` and `inWaterfall: world.inWaterfall(pos)`.
  - `s` comes from `path.nearest(pos.x, pos.z, s).s`.
- [ ] **Step 4: Run them and check they pass.** `npx vitest run src/eagle/engine`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon world, scoring and run"`

---

### Task 10: High score and settings storage

**Files:**
- Create: `src/eagle/storage.ts`
- Test: `src/eagle/storage.test.ts`

**Interfaces:**
- Produces:
  - `BEST_KEY = 'eagleCanyon.best.v1'`, `SETTINGS_KEY = 'eagleCanyon.settings.v1'`
  - `type QualityLevel = 'low' | 'medium' | 'high' | 'ultra'`, `type QualityChoice = QualityLevel | 'auto'`
  - `interface Settings { quality: QualityChoice; invertY: boolean; startView: 'eye' | 'chase'; reduceMotion: boolean; muted: boolean }`
  - `defaultSettings(): Settings` returns auto, false, `'eye'`, false, false.
  - `loadBest(store?): number`, `recordScore(score: number, store?): { best: number; isNew: boolean }`
  - `loadSettings(store?): Settings`, `saveSettings(s: Settings, store?): void`
  - The pattern matches `src/skycorp/progress.ts`: an injectable `Storage | null`, and every error is swallowed.

- [ ] **Step 1: Write the failing tests.**

```ts
'missing or corrupt JSON → defaults'; 'storage that throws → defaults and no throw'
'an invalid field falls back alone' // { quality: 'potato', invertY: true } → quality 'auto', invertY true
'recordScore saves a new best and reports isNew; a lower score keeps the best'
```

- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement `storage.ts`.**
- [ ] **Step 4: Run them and check they pass.**
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon high score and settings storage"`

---

### Task 11: Input mapping

**Files:**
- Create: `src/eagle/input/keymap.ts`, `src/eagle/input/gamepad.ts`, `src/eagle/input/touch.ts`
- Test: `src/eagle/input/input.test.ts`

**Interfaces:**
- Consumes: `FlightInput`, `neutralFlight` (Task 7); `src/shared/input/pad.ts`, `src/shared/input/stick.ts` (Task 3).
- Produces:
  - `type EagleKey = 'up' | 'down' | 'left' | 'right' | 'flap' | 'dive'`, `keyForCode(code: string): EagleKey | null`
  - Key mapping: KeyW and ArrowUp → up, KeyS and ArrowDown → down, KeyA and ArrowLeft → left, KeyD and ArrowRight → right, Space → flap, ShiftLeft and ShiftRight → dive.
  - `UI_CODES = { view: ['KeyV'], pause: ['KeyP', 'Escape'], mute: ['KeyM'] } as const`
  - `keyboardFlight(held: ReadonlySet<EagleKey>, invertY: boolean): FlightInput`
  - `gamepadFlight(pad: PadLike | null, invertY: boolean): FlightInput`:
    - bank = deadzoned axis 0
    - pitch = −deadzoned axis 1
    - flap = A, or RT > 0.3
    - dive = B, or LT > 0.3
  - `padButtons(pad: PadLike | null): { view: boolean; pause: boolean; confirm: boolean; back: boolean; up: boolean; down: boolean }`:
    - view is Y and pause is Start
    - confirm is A and back is B
    - up and down come from the D-pad, or stick y beyond 0.6
  - `interface EagleTouch { stick: StickVector; flap: boolean; dive: boolean }`, `neutralEagleTouch(): EagleTouch`
  - `touchFlight(t: EagleTouch, invertY: boolean): FlightInput` maps bank = stick.x and pitch = −stick.y.
  - `mergeFlight(...inputs: FlightInput[]): FlightInput`: on each axis, the input pushed furthest wins, and the buttons are ORed.
  - Invert flips pitch only, on every device.

- [ ] **Step 1: Write the failing tests.**

```ts
'W/ArrowUp climbs, S/ArrowDown dives, A/D bank, Space flaps, Shift dives'
'invertY flips pitch only (keyboard, pad, touch)'
'null or disconnected pad → neutralFlight()'
'pad stick inside deadzone → 0; RT 0.5 flaps; LT 0.5 dives'
'merge takes the larger axis and ORs buttons'
```

- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement the three files.**
- [ ] **Step 4: Run them and check they pass.**
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon keyboard, gamepad and touch input"`

---

### Task 12: Textures, transcoder, credits and size budget

**Files:**
- Create: `scripts/eagle-textures.sh`, `public/eagle/textures/*.ktx2`, `public/eagle/basis/basis_transcoder.js`, `public/eagle/basis/basis_transcoder.wasm`, `public/eagle/CREDITS.md`
- Create (optional): `public/eagle/sound/eagle-cry.mp3`
- Test: `src/eagle/assets.test.ts`

**Interfaces:**
- Produces:
  - Texture files named `{material}_{map}_{res}.ktx2`, where material is rock, grass, forestfloor, scree, snow or bark; map is color, normal or arm (R = AO, G = roughness); and res is 1k or 2k.
  - The transcoder path is `/eagle/basis/`.

- [ ] **Step 1: Ask Oakland.** List the Poly Haven (CC0) texture sets you picked for each material: colour, OpenGL normal, AO and roughness, at 2K JPG. Give the total download size, the eagle-cry source if one is used, and the Homebrew install of `basis_universal`. Wait for a yes.
- [ ] **Step 2: Download and convert.** Download into a new empty folder under the scratchpad. Write `scripts/eagle-textures.sh`, which takes that folder as an argument:
  - It resizes with `sips -Z 1024` for the 1k set.
  - It packs AO and roughness into one `arm` image.
  - It encodes colour and arm as ETC1S and normals as UASTC with zstd, using `basisu -ktx2 -mipmap`. Confirm the exact flags with `basisu -h`.
  - It writes into `public/eagle/textures/`.
- [ ] **Step 3: Copy the transcoder.** Copy `node_modules/three/examples/jsm/libs/basis/basis_transcoder.{js,wasm}` into `public/eagle/basis/`.
- [ ] **Step 4: Write `CREDITS.md`.** One line per file: path — source URL — author — licence. The transcoder is credited as three.js, MIT.
- [ ] **Step 5: Write the test** `src/eagle/assets.test.ts`, with `// @vitest-environment node` at the top.

```ts
'public/eagle totals ≤ 13.5 MiB'
'every file in public/eagle (except CREDITS.md) is listed in CREDITS.md'
'basis transcoder files are byte-identical to node_modules/three/examples/jsm/libs/basis'
'all 36 texture files exist' // 6 materials × 3 maps × 2 resolutions
```

- [ ] **Step 6: Run it and check it passes.** `npx vitest run src/eagle/assets.test.ts`. Expected: PASS.
- [ ] **Step 7: Commit.** `git add scripts public/eagle src/eagle/assets.test.ts && git commit -m "Add Eagle Canyon textures, transcoder and credits"`

---

### Task 13: Renderer, quality, camera, sky and terrain on a minimal page

**Files:**
- Create: `src/eagle/render/createRenderer.ts`, `quality.ts`, `camera.ts`, `sky.ts`, `clouds.ts`, `assets.ts`, `terrainMesh.ts`, `EagleScene.ts`
- Create: `src/pages/EagleCanyon.tsx` (minimal), `src/styles/EagleCanyon.css`
- Modify: `src/App.tsx`, adding the lazy route `/eagle-canyon`
- Test: `src/eagle/render/quality.test.ts`, `camera.test.ts`, `sky.test.ts`

**Interfaces:**
- Consumes: `EagleRun`, `World`, `RunState`, `EagleState` (Task 9); `Settings`, `QualityLevel` (Task 10); `keyboardFlight` (Task 11); texture files (Task 12).
- Produces (`createRenderer.ts`):
  - `type Backend = 'webgpu' | 'webgl2'`
  - `canRender(): boolean` is true when `navigator.gpu` exists or a canvas returns a `webgl2` context.
  - `createRenderer(canvas: HTMLCanvasElement, opts: { forceWebGL: boolean }): Promise<{ renderer: WebGPURenderer; backend: Backend }>` creates `new WebGPURenderer({ canvas, antialias: false, forceWebGL })` and calls `await renderer.init()`. The backend comes from `renderer.backend.isWebGPUBackend`; confirm that in Step 8.
- Produces (`quality.ts`):
  - `interface QualitySettings { level: QualityLevel; renderScale: number; shadowCascades: 2 | 3 | 4; shadowMapSize: 1024 | 2048 | 4096; ao: boolean; ssr: boolean; ssgi: boolean; motionBlur: boolean; treeDrawM: number; textureRes: '1k' | '2k' }`
  - `PRESETS: Record<QualityLevel, QualitySettings>`, filled from the table below.
  - `initialLevel(o: { touch: boolean; backend: Backend }): QualityLevel` picks `'low'` on touch, `'medium'` on webgl2, and `'high'` otherwise.
  - `pixelRatio(deviceRatio: number, renderScale: number): number` returns `Math.min(deviceRatio, 2) * renderScale`.
  - `applyReduceMotion(q: QualitySettings, reduce: boolean): QualitySettings` turns motionBlur off when reduce is true.
  - `class AutoQuality { constructor(start: QualityLevel); frame(ms: number): QualitySettings | null; readonly current: QualitySettings }`, described below.
- Produces (`camera.ts`):
  - `interface CamPose { position: Vec3; target: Vec3; roll: number; fov: number }`
  - `eyeCamera(e: EagleState, reduceMotion: boolean): CamPose`
  - `chaseCamera(e: EagleState, prev: CamPose | null, dt: number, reduceMotion: boolean): CamPose`
  - `shakeOffset(t: number, speed: number, reduceMotion: boolean): Vec3`
- Produces (`sky.ts`):
  - `sunAt(t: number): { elevationDeg: number; azimuthDeg: number }`
  - `class SkyLight { constructor(scene: Scene, renderer: WebGPURenderer); update(t: number, cameraPos: Vec3): void }` brings together `SkyMesh` from `three/addons/objects/SkyMesh.js`, the sun `DirectionalLight` with cascaded shadows from the CSM file recorded in Task 2, an environment re-baked from the sky every 2 s, and `FogExp2` coloured from the horizon.
- Produces (`clouds.ts`): `class CloudDeck { constructor(scene: Scene); update(ceilingHard: number, cameraPos: Vec3, t: number): void }`. It's a fbm-alpha cloud plane at `ceilingHard − 15` that follows the camera, with thick fog when the camera is above it.
- Produces (`assets.ts`):
  - `type Material = 'rock' | 'grass' | 'forestfloor' | 'scree' | 'snow' | 'bark'`
  - `type TerrainTextures = Record<Material, { color: Texture; normal: Texture; arm: Texture }>`
  - `loadTerrainTextures(renderer, res: '1k' | '2k', onProgress: (f: number) => void): Promise<TerrainTextures>` uses `KTX2Loader` with `setTranscoderPath('/eagle/basis/')` and `detectSupport(renderer)`.
- Produces (`terrainMesh.ts`):
  - `buildTileGeometry(world: World, key: TileKey, segments: 128 | 64 | 32): BufferGeometry`
  - `createTerrainMaterial(t: TerrainTextures): MeshStandardNodeMaterial`
- Produces (`EagleScene.ts`): `class EagleScene { static create(canvas: HTMLCanvasElement, run: EagleRun, settings: Settings, opts: { forceWebGL: boolean; touch: boolean; onProgress: (f: number) => void }): Promise<EagleScene>; readonly backend: Backend; setRun(run: EagleRun): void; resize(w: number, h: number, dpr: number): void; render(state: RunState, dt: number): void; setView(v: 'eye' | 'chase'): void; setSettings(s: Settings): void; stats(): { frameMs: number; level: QualityLevel; renderScale: number }; dispose(): void }`

| level | renderScale | cascades @ size | ao | ssr | ssgi | motionBlur | treeDrawM | tex |
|---|---|---|---|---|---|---|---|---|
| low | 0.75 | 2 @ 1024 | no | no | no | no | 500 | 1k |
| medium | 0.85 | 3 @ 2048 | yes | no | no | yes | 900 | 2k |
| high | 1.0 | 4 @ 2048 | yes | yes | no | yes | 1200 | 2k |
| ultra | 1.0 | 4 @ 4096 | yes | yes | yes | yes | 1200 | 2k |

Values and rules:
- **AutoQuality:**
  - It keeps a rolling mean of the last 60 frames.
  - When the mean is above 18 ms, it first lowers `renderScale` by 0.1, down to 0.6. At 0.6 it drops one level and resets the scale to that level's preset. It never goes below low at 0.6.
  - When the mean stays below 12 ms for 5 s, it does the reverse, but never goes above the starting level.
  - After any change it ignores samples for 2 s.
- **Camera:**
  - **Eye view:** the camera sits at `pos + forward·0.45 + up·0.12` and rolls `0.5·bank`.
  - **Chase view:** the desired position is `pos − forward·6 + up·2`, smoothed at rate 6/s. It aims at `pos + forward·4` and rolls `0.3·bank`.
  - **Field of view:** `72 + 14·k`, where `k = clamp((speed − 17)/(56 − 17), 0, 1)`. With reduce motion, it's capped at +5.
  - **Shake:** 0 below 40 m/s, rising to 0.04 m at 56 m/s. It's 0 with reduce motion.
- **Sun:** elevation goes from 28° to 6° and azimuth from 110° to 250° over 0–300 s, linear and clamped.
- **Terrain material:**
  - Rock uses triplanar mapping with sharpness 4. Its weight is smoothstep 0.45–0.65 on slope.
  - Snow is smoothstep 360–420 m on height, times (1 − rock).
  - Scree goes where height is 5–25 m and slope is 0.3–0.5.
  - Forest floor goes on the floor where the stage's tree density is above 0.3. Grass goes everywhere else.
  - A detail sample at 4× scale fades in within 60 m.
- **Tile level of detail:** 128 segments within 600 m, 64 within 1200 m, and 32 beyond.
- **Textures:** the 1k set loads first, and the 2k set replaces it in the background when `textureRes` is `'2k'`.
- **The minimal page:**
  - It shows a fullscreen canvas and loading progress text, flies with the keyboard, and logs crashes.
  - `?renderer=webgl` sets `forceWebGL`.
  - In development builds, `window.eagleCanyon = { run, scene, startRun(seed?: number, startTime?: number) }`.
  - In this task the eagle is a placeholder cone, and `renderer.render` is called directly, with no effects.

- [ ] **Step 1: Write the failing tests.**

```ts
// quality.test.ts
'presets match the table'; 'initialLevel: touch → low, webgl2 → medium, else high'
'pixelRatio caps the device ratio at 2' // pixelRatio(3, 1) === 2; pixelRatio(3, 0.75) === 1.5
'auto lowers scale first, then level; never below low@0.6'
'auto recovers after 5 s under 12 ms but not above the start level'; 'auto ignores 2 s after a change'
'reduce motion disables motion blur'
// camera.test.ts
'eye roll is exactly half the bank'; 'fov grows with speed'; 'reduce motion caps fov at +5 and zeroes shake'
'chase converges to 6 m behind and 2 m above'
// sky.test.ts
'sun is 28° at 0 s, 6° at 300 s, and clamps after'
```

- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement `quality.ts`, `camera.ts` and `sunAt`.** Then run the tests. Expected: PASS.
- [ ] **Step 4: Implement the GPU parts:** `createRenderer.ts`, the rest of `sky.ts`, `clouds.ts`, `assets.ts`, `terrainMesh.ts` and `EagleScene.ts`. Tiles are added and removed by diffing `world.tilesNeeded(s)` against the live tile meshes.
- [ ] **Step 5: Build the minimal page and route.** Write the minimal `EagleCanyon.tsx` and CSS, and add the lazy `/eagle-canyon` route to `App.tsx`.
- [ ] **Step 6: Run the checks.** `npm test && npx tsc --noEmit -p tsconfig.json`. Expected: PASS.
- [ ] **Step 7: Check in the browser.** Open `/eagle-canyon` in the preview. Expected: a carved canyon, sky, sun shadows and haze, flight with the keys, and no console errors. `eagleCanyon.scene.backend` is `'webgpu'`. Take a screenshot.
- [ ] **Step 8: Check the fallback.** Open `/eagle-canyon?renderer=webgl`. Expected: backend `'webgl2'`, the same scene, and no errors. Take a screenshot. If `isWebGPUBackend` turns out not to be the right property, fix `createRenderer` now.
- [ ] **Step 9: Commit.** `git commit -m "Add Eagle Canyon renderer, sky and terrain"`

---

### Task 14: The code-built golden eagle

**Files:**
- Create: `src/eagle/render/eaglePose.ts`, `src/eagle/render/eagleModel.ts`, `src/eagle/render/featherTextures.ts`
- Modify: `src/eagle/render/EagleScene.ts` (replace the cone)
- Test: `src/eagle/render/eaglePose.test.ts`

**Interfaces:**
- Consumes: `EagleState`, `RunPhase` (Tasks 7, 9).
- Produces:
  - `interface EaglePose { bank: number; pitch: number; wingFold: number; flapPhase: number | null; landing: number; time: number }`
  - `FLAP_STROKE_S = 0.45`
  - `poseFromState(e: EagleState, phase: RunPhase, landing: number, time: number): EaglePose`. `flapPhase` is `flapTimer / 0.45` during the stroke, and null after it.
  - `interface EagleModel { readonly object: Object3D; update(pose: EaglePose): void; setFirstPerson(on: boolean): void; dispose(): void }`. This is the swap point for a bought glTF later.
  - `createCodeEagle(): EagleModel`

The look:
- **Body:** about 0.85 m long, with a dark brown body, a golden nape, and a yellow hooked beak and feet.
- **Tail:** a fan of 12 feather cards.
- **Wings:**
  - Three bones each, about 2.1 m tip to tip.
  - Covert rows, secondaries, and 10 primaries splayed as "fingers".
  - Feather cards are alpha-tested, with canvas-drawn textures: shaft, mottling, lighter tips.
- **Animation:**
  - Glide: 6° dihedral, and the primaries flex with speed.
  - Flap: downstroke over the first 55%, then an upstroke that folds the hand.
  - Tuck (`wingFold` 1): the wings sweep back alongside the body.
  - Landing: the wings flare and the talons extend.
- **First person:** the body, head and tail are hidden. The beak tip stays 0.25 m below and ahead of the camera. The primaries render at 0.55 opacity at the edges of the screen.

- [ ] **Step 1: Write the failing test.**

```ts
'flapPhase runs 0→1 over 0.45 s after a flap, then null'; 'wingFold and landing pass through'
```

- [ ] **Step 2: Run it and check it fails.** Then implement `eaglePose.ts`, run it again, and check it passes.
- [ ] **Step 3: Build the model.** Implement `featherTextures.ts` and `eagleModel.ts`, and wire them into `EagleScene`. In development builds, add `eagleCanyon.posePreview(p: 'glide' | 'flap' | 'tuck' | 'landing')`.
- [ ] **Step 4: Check in the browser.** Take chase-view screenshots of all four poses and an eye-view screenshot. Expected: it reads as a golden eagle, the beak shows at the bottom of the eye view, and faint wingtips show at the screen edges.
- [ ] **Step 5: Commit.** `git commit -m "Add code-built golden eagle"`

---

### Task 15: Forests

**Files:**
- Create: `src/eagle/render/trees.ts`, `src/eagle/render/treeGeometry.ts`
- Modify: `EagleScene.ts`
- Test: `src/eagle/render/trees.test.ts`

**Interfaces:**
- Consumes: `Tree`, `Obstacles.inRange` (Task 6); `QualitySettings.treeDrawM` (Task 13); the bark textures (Task 12).
- Produces:
  - `partitionTrees(trees: readonly Tree[], cam: Vec3, nearM: number, farM: number): { near: Tree[]; far: Tree[] }`, with `nearM` = 350.
  - `buildConifer(variant: 0 | 1 | 2): BufferGeometry` builds a trunk and 9–14 whorls of needle-card skirts.
  - `class TreeLayer { constructor(scene: Scene, renderer: WebGPURenderer, tex: TerrainTextures); sync(trees: readonly Tree[], cam: Vec3, q: QualitySettings): void; dispose(): void }` uses one `InstancedMesh` per variant (capacity 6000) for near trees, and instanced camera-facing impostor quads for far trees. The impostors are rendered once per variant into a 512×1024 target at start-up.
  - **Wind:** a TSL position offset of `(h/height)² · 0.25 m · sin(1.3·time + phase)`.

- [ ] **Step 1: Write the failing test.** `'partition splits at nearM and drops beyond farM'`
- [ ] **Step 2: Run it and check it fails.** Then implement `partitionTrees`, run it again, and check it passes.
- [ ] **Step 3: Implement the geometry.** Implement `buildConifer` and `TreeLayer`, and wire them into `EagleScene`.
- [ ] **Step 4: Check in the browser.** Run `eagleCanyon.startRun(1, 70)` for the stage 2 forest. Expected: dense, swaying pines, a smooth change to impostors in the distance, and `stats().frameMs` reported. Take a screenshot.
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon forests"`

---

### Task 16: River, waterfalls, power lines, rocks and the nest

**Files:**
- Create: `src/eagle/render/water.ts`, `src/eagle/render/powerLines.ts`, `src/eagle/render/rocks.ts`, `src/eagle/render/nest.ts`
- Modify: `EagleScene.ts`

**Interfaces:**
- Consumes: `World`, `PowerSpan`, `Waterfall`, `Rock`, `Obb`, `world.nest` (Tasks 6, 9).
- Produces: `class WaterLayer`, `class PowerLineLayer`, `class RockLayer` and `class NestLayer`. Each has `constructor(scene: Scene, …textures)`, `sync(world: World, sNow: number): void`, `update(t: number): void` and `dispose(): void`. They diff by obstacle id whenever `obstacles.version` changes.

What each one draws:
- **River:** a ribbon along the path at `waterLevel`, inside the channel. It uses `MeshStandardNodeMaterial` with roughness 0.08 and two canvas-generated normal maps scrolling with the flow. Reflections come from SSR on High and from the environment otherwise.
- **Lake:** a plane past `finishS`.
- **Waterfalls:**
  - A curved sheet from `top` to `bottom`, with a scrolling streak alpha texture.
  - Spray: instanced quads at the base and the sides, animated in the vertex shader from a per-instance seed and the time. No compute shaders, so it works on both backends.
  - Large soft mist sprites at low opacity.
- **Power lines:**
  - Lattice towers made from merged thin boxes.
  - Cables as tubes of radius 0.03 m. The collision radius stays at 0.25 m.
  - Marker spheres of radius 0.6, coloured `#ff6a00`, slightly emissive.
- **Rocks:** subdivided boxes displaced by noise. They use the rock triplanar material and stay within ±0.6 m of each collision `Obb`.
- **Nest:** a tapered, displaced pinnacle 40 m high, with a stick-ring nest on top.

- [ ] **Step 1: Implement the four layers** and wire them into `EagleScene`.
- [ ] **Step 2: Run the checks.** `npm test && npx tsc --noEmit -p tsconfig.json`. Expected: PASS.
- [ ] **Step 3: Check in the browser.** Run `startRun(1, 125)` for power lines, `startRun(1, 185)` for waterfalls and arches, and `startRun(1, 290)` for the finish, the lake and the nest. Expected: the marker balls are visible well before each span, no shapes are missing, and there are no console errors. Take screenshots.
- [ ] **Step 4: Commit.** `git commit -m "Add Eagle Canyon water, power lines, rocks and nest"`

---

### Task 17: Effects pipeline and Auto quality

**Files:**
- Create: `src/eagle/render/effects.ts`
- Modify: `EagleScene.ts`

**Interfaces:**
- Consumes: `QualitySettings`, `AutoQuality`, `applyReduceMotion` (Task 13); the effect file names recorded in Task 2.
- Produces: `buildPipeline(renderer: WebGPURenderer, scene: Scene, camera: Camera, q: QualitySettings): { pipeline: RenderPipeline; dispose(): void }`

The chain:
1. `pass(scene, camera)` with `mrt({ output, normal: <packed normalView>, velocity })`.
2. Ambient occlusion multiplied in, when `q.ao`.
3. SSGI added, when `q.ssgi`.
4. SSR blended, when `q.ssr`.
5. Bloom added, at strength 0.25 and threshold 0.9.
6. Motion blur from velocity, when `q.motionBlur`.
7. `traa` last.

Other rules:
- Set `renderer.toneMapping = AgXToneMapping` with exposure 1.0. Tone mapping is applied at the end of the chain automatically.
- If an effect throws during build, for example on the WebGL 2 backend, disable that effect, log once, and rebuild.
- `EagleScene` calls `autoQuality.frame(ms)` every frame when `settings.quality === 'auto'`. When it returns settings, the pipeline is rebuilt, debounced to at most once a second.

- [ ] **Step 1: Implement `effects.ts`** and switch `EagleScene` from `renderer.render` to `pipeline.render()`.
- [ ] **Step 2: Run the checks.** `npm test && npx tsc --noEmit -p tsconfig.json`. Expected: PASS.
- [ ] **Step 3: Check in the browser.** Take screenshots at Low, High and Ultra, and with `?renderer=webgl`. Expected: no shimmer on the cables, soft shadows in crevices, blur only at dive speed, and no errors. Record `stats()` after 10 s at High.
- [ ] **Step 4: Commit.** `git commit -m "Add Eagle Canyon effects and auto quality"`

---

### Task 18: Sound

**Files:**
- Create: `src/eagle/render/soundMix.ts`, `src/eagle/render/sound.ts`
- Test: `src/eagle/render/soundMix.test.ts`

**Interfaces:**
- Consumes: `RunState`, `RunEvent`, `World.nearestWaterfallDist` and `World.nearestCableDist` (Task 9).
- Produces:
  - `mixLevels(m: { speed: number; altitude: number; waterfallDist: number; cableDist: number }): { wind: { gain: number; freq: number }; river: number; waterfall: number; hum: number }`
    - With `k` as in the camera rule, wind freq is `300 + 1700k` and wind gain is `0.05 + 0.35k`.
    - River is 0.15 below 30 m, falling to 0 at 120 m.
    - Waterfall is `0.5·(1 − d/250)`, clamped.
    - Hum is `0.06·(1 − d/60)`, clamped.
  - `class EagleSound { muted: boolean; unlock(): void; update(state: RunState, world: World): void; play(events: readonly RunEvent[]): void; dispose(): void }`
    - **Continuous sounds:** looped noise through filters for the wind, the river and the waterfall, and 60 Hz + 120 Hz sines for the hum.
    - **Flap:** a 0.25 s whoosh.
    - **Glance:** a thud.
    - **Crash:** a thump plus a noise burst.
    - **Eagle cry:** at the start and the finish. It uses `public/eagle/sound/eagle-cry.mp3` if that file exists; otherwise it's a synthesized thin whistled yelp.

- [ ] **Step 1: Write the failing tests.**

```ts
'wind rises with speed'; 'river fades out by 120 m'; 'waterfall and hum are 0 beyond range and rise when near'
```

- [ ] **Step 2: Run them and check they fail.** Then implement `soundMix.ts`, run them again, and check they pass.
- [ ] **Step 3: Implement `sound.ts`** and wire it into the minimal page. Then listen in the browser.
- [ ] **Step 4: Commit.** `git commit -m "Add Eagle Canyon sound"`

---

### Task 19: Full page: screens, HUD, menus, touch and pause rules

**Files:**
- Modify: `src/pages/EagleCanyon.tsx` (full version), `src/styles/EagleCanyon.css`
- Create: `src/eagle/TouchControls.tsx`, `src/eagle/Hud.tsx`
- Test: `src/pages/EagleCanyon.test.tsx`, `src/eagle/TouchControls.test.tsx`

**Interfaces:**
- Consumes: everything above.
- Produces: the finished page.

Flow and copy:
- **Screens:**
  - Loading: a progress bar.
  - Title: **Play**, `Best: 1,234`, **Settings**.
  - Settings:
    - Quality: Auto, Low, Medium, High, Ultra.
    - Invert up/down.
    - Starting view: Eagle's eye or Chase.
    - Reduce motion.
    - Sound.
    - Every change saves straight away.
  - Pause: **Resume**, **Restart**, **Settings**, **Quit to home**. Quit navigates to `/`.
  - Run over:
    - The heading is **Crashed** or **Finished**.
    - Then the score and the best score, with a **New best!** badge when it's new.
    - Distance in km to one decimal, and time as m:ss.
    - Buttons: **Retry** and **Menu**.
- **No renderer:** "Your browser can't run Eagle Canyon. Try a recent Chrome, Edge, Safari or Firefox." plus a link home. This shows when `canRender()` is false or `EagleScene.create` rejects.
- **HUD:** time left as m:ss, the score, a stamina arc (an SVG circle), and bonus popups such as "+150 Cable" that fade over 1.2 s. React state updates every 100 ms.
- **Game loop:**
  - It runs on `requestAnimationFrame` and clamps dt to 50 ms.
  - Each frame: merge the keyboard, gamepad and touch input, `run.step`, `sound.update`/`play`, then `scene.render`.
  - Each run gets the seed `Math.floor(Math.random() * 2 ** 31)`.
- **Controls:**
  - **Menus:** ArrowUp and ArrowDown move focus, Enter confirms, Esc goes back. On a pad, the D-pad or stick moves and A/B confirm and go back, edge-detected.
  - **Shortcuts:** V, the pad's Y, or the toolbar toggles the view. P, Esc, Start or the toolbar pauses. M or the toolbar mutes.
- **Pausing:**
  - It pauses on `visibilitychange` to hidden.
  - On a touch device in portrait it pauses and shows "Rotate your phone to landscape".
- **Touch:**
  - Touch is detected with `(hover: none) and (pointer: coarse)`, like Sky Corp.
  - Pressing Play goes fullscreen.
  - The left half is a floating stick zone, with **FLAP** and **DIVE** hold buttons on the right.
  - A round toolbar at the top left holds pause, mute and view.
  - `TouchControls` resets its ref to `neutralEagleTouch()` on mount and on unmount.
- **Development builds:** `window.eagleCanyon` keeps `startRun`, `posePreview`, `stats`, `run` and `scene`.

- [ ] **Step 1: Write the failing tests.** Mock `EagleScene`, `EagleSound` and `../eagle/engine/run` the way `SkyCorp.test.tsx` does. The fake `EagleRun` returns scripted events.

```tsx
'title shows the saved best' // localStorage best 1234 → "Best: 1,234"
'Play creates the scene and the HUD shows 5:00'
'P pauses and Resume continues'
'hiding the tab pauses' // visibilitychange with document.hidden = true
'a settings change is saved under eagleCanyon.settings.v1'
'a crash event shows Crashed, New best! and Retry restarts'
'no renderer → the browser message' // canRender mocked false
'scene creation failure → the browser message' // EagleScene.create rejects
'portrait on touch pauses and asks to rotate'
// TouchControls.test.tsx
'unmount while FLAP is held resets to neutral'
```

- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement the page, `Hud.tsx`, `TouchControls.tsx` and the CSS.**
- [ ] **Step 4: Run the checks.** `npm test && npx tsc --noEmit -p tsconfig.json`. Expected: PASS.
- [ ] **Step 5: Check in the browser.**
  - Desktop: play, pause, crash, retry, and reload to confirm the best score survives.
  - Use `resize_window` at 812×375 (landscape phone) and at 375×812. Expected: touch controls in landscape, and the rotate prompt plus pause in portrait.
  - Take screenshots.
- [ ] **Step 6: Commit.** `git commit -m "Add Eagle Canyon screens, HUD and touch controls"`

---

### Task 20: Home card, About credits, README

**Files:**
- Modify: `src/pages/Home.tsx`, `src/pages/About.tsx`, `README.md`
- Create: `src/pages/Home.test.tsx`

- [ ] **Step 1: Write the failing test.** `'Home links to /eagle-canyon with the Eagle Canyon title and card text'`, with the exact card text from Global Constraints.
- [ ] **Step 2: Run it and check it fails.**
- [ ] **Step 3: Update the pages and the README.**
  - Add the card after Sky Corp.
  - Add an "Eagle Canyon asset credits" section to About that lists the CREDITS.md entries.
  - Add a README section in Sky Corp's style: features, a controls table, phones and tablets, and developer notes covering both storage keys, `window.eagleCanyon` and `?renderer=webgl`.
  - Update the README's project structure (`src/eagle/`, `src/shared/`) and technologies (WebGPU).
- [ ] **Step 4: Run it and check it passes.**
- [ ] **Step 5: Commit.** `git commit -m "Add Eagle Canyon card, credits and README section"`

---

### Task 21: Final check

- [ ] **Step 1: Run everything.** `npm test && npx tsc --noEmit -p tsconfig.json && npm run build`. Expected: all pass.
- [ ] **Step 2: Check the bundles.**
  - `grep -l "WebGPURenderer\|WebGLRenderer" dist/assets/*.js` doesn't list `index-*.js`.
  - The Eagle Canyon JS chunks plus `du -sh public/eagle` come to about 15 MB or less.
- [ ] **Step 3: Check in the browser.**
  - WebGPU, and the `?renderer=webgl` fallback.
  - A full run from `startRun(seed, 285)` through the finish line, landing and Finished.
  - A crash, then Retry.
  - Settings and the best score surviving a reload.
  - Phone and tablet sizes.
  - Sky Corp TR-1 still plays with no console errors.
- [ ] **Step 4: Check performance.** Run 10 s at High on this Mac and record `stats().frameMs`. Report that the other target devices (Iris Xe laptop, iPhone 13 class) weren't tested.
- [ ] **Step 5: Report to Oakland.** Say what passed and what wasn't verified. Don't push or merge without their OK.
