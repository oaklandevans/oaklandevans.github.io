# Sky Corp Factory Island Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Sky Corp to Anvil Key, an automated island in daylight, with rescue missions and a four-tower finale, without changing how it flies.

**Architecture:** The pure TypeScript engine (`src/skycorp/engine/`) gains three rules, each unit tested: vehicles that break down, stranded crews, and towers that restart. The mission data and text then move to the new story. The Three.js scene (`src/skycorp/render/`) gets a sky, sea and sun, daytime materials and new models. The page and HUD come last.

**Tech Stack:** React 18, TypeScript (strict), Vite 7, Vitest 4 (jsdom), Three.js 0.187 (`WebGLRenderer`, `EffectComposer`).

**Spec:** `docs/superpowers/specs/2026-12-26-sky-corp-factory-island-design.md`

## Global Constraints

- Work on branch `sky-corp-factory-island`. Commit after each task. Never push, open a pull request or merge without Oakland's OK, because a push to `main` deploys the site.
- All content is original and made in code. No downloaded models, textures or sounds, and no new packages.
- Don't change the flight model, weapons, controls, lives or scoring constants, or anything in Key Type or Eagle Canyon.
- Keep the title "Sky Corp", the route `/sky-corp`, the save key `skyCorp.progress.v1`, the 30 mission codes and their order.
- Names: the island is **Anvil Key**, the scheduling system is **the Foreman**. Areas: Anvil Town, Smelter Row, The Terraces, The Cut, Deepwater Port.
- Nobody is hurt on screen. Machines explode. Cars and buses break down.
- Friends are white with orange stripes. Machines are dark grey with yellow hazard stripes and a red light.
- HUD and menu text has a contrast of at least 4.5:1 against a pure white sky.
- **Full check**, run at the end of every task. Everything must pass:

```bash
pids=(); for i in 1 2 3; do npx vitest run --shard=$i/3 --maxWorkers=1 & pids+=($!); done; (npx tsc --noEmit -p . && npm run build) & pids+=($!); for p in "${pids[@]}"; do wait $p || echo "FAILED $p"; done
```

- Rendering can't run in jsdom (no WebGL, no 2D canvas). Visual tasks are checked in the browser with the `vite-dev` server at 1280×720 and 844×390. In development, `skyCorp.startMission('campaign', n)` jumps to mission `n + 1`.

## Review Focus

1. **The last tower falls to a missile already in the air when your craft is lost.** Restart timers freeze once all four are dark, and you win after the respawn. Test: Task 4.
2. **Shooting or locking on to a tower that's already dark.** It can't be targeted, and hits add no score. Test: Task 4.
3. **A bus breaks down in front of the others.** The buses behind drive past and still count as arriving. Test: Task 2.
4. **Your craft is destroyed while loading a crew.** Loading stops, the bar drains, and that crew can still be picked up. Test: Task 3.
5. **A phone that can't make a large shadow map.** The size is capped to what the device supports. Test: Task 7.

## File map

| File | Responsibility after this plan |
| --- | --- |
| `engine/types.ts`, `engine/constants.ts` | New kinds, statuses, events and tuning numbers |
| `engine/city.ts` | Town and port layouts, `CONTROL_BLOCKS`, `heightBelow` |
| `engine/SkyCorpEngine.ts` | Breakdowns, rescues, towers |
| `engine/missions.ts` | Story, 30 missions, 6 training missions, HUD text |
| `render/sky.ts` (new) | Sky, clouds, sea, hills |
| `render/palette.ts` (new) | Paint colours for models, colours for the HUD |
| `render/world.ts`, `render/textures.ts` | Daytime buildings, ground, painted signs |
| `render/models.ts` | Repair craft, machines, vehicles, crews, tower, round shadows |
| `render/SceneRenderer.ts` | Sun and shadows, syncing new objects, waypoints |
| `render/HudOverlay.ts`, `styles/SkyCorp.css`, `pages/SkyCorp.tsx` | Readable HUD, menus, page text |

Paths are under `src/skycorp/` except `src/styles/` and `src/pages/`.

---

### Task 1: Branch, baseline and renames

**Files:**
- Modify: every file in `src/skycorp/`, `src/pages/SkyCorp.tsx`, and their tests
- Modify: this plan (the Baseline table at the end)

**Interfaces:**
- Produces: the new identifiers below. Later tasks use only these.

| Type | Old → new |
| --- | --- |
| `District` | `core`→`town`, `industrial`→`smelter`, `agri`→`farm`, `mining`→`quarry`, `orbit`→`port` |
| `EnemyKind` | `interceptor`→`courier`, `gunship`→`lifter`, `bomber`→`sprayer`, `turret`→`weldingArm`, `tank`→`crusher`, `runner`→`hauler`, `depot`→`charger`, `civilian`→`islander`, `convoy`→`bus`. `drone` stays. `carrier` stays until Task 4 |
| `ObjectiveType` | `patrol`→`survey`, `bomb`→`chargers`, `boss`→`shutdown` |
| `BuildingStyle` | `hangar`→`warehouse` |
| Other | `DOME_CEILING`→`FLIGHT_CEILING`, `RELAY_BLOCK`→`DEFEND_BLOCK`, `buildGunship`→`buildRepairCraft`, `GunshipModel`→`RepairCraftModel`, `MissionDef.civilians`→`islanders`, `SCORE_CIVILIAN_PENALTY`→`SCORE_ISLANDER_PENALTY`, event `civilianHit`→`islanderHit`, plus the matching private method and constant names |

The mission fields `convoy`, `convoyMinimum`, `convoyArrived` and `convoyLost` keep their names: a convoy is still a line of buses. `'industrial'` and `'tank'` are also building styles. Those stay.

- [ ] **Step 1: Branch and commit the design and plan**

```bash
git switch -c sky-corp-factory-island
git add docs/superpowers/specs/2026-12-26-sky-corp-factory-island-design.md docs/superpowers/plans/2026-12-26-sky-corp-factory-island.md
git commit -m "Add the Sky Corp factory island design and plan"
```

- [ ] **Step 2: Measure the current game**

The browser can cap the frame rate (here, at 30 a second), so timing `requestAnimationFrame` hides a slowdown. Measure the drawing cost instead. On `/about`, so the game's own loop isn't running, build a `SceneRenderer` on a new 1280×720 canvas. For mission indexes 0, 6, 12, 18 and 25, draw 220 frames with a slow turn, calling `gl.readPixels` on one pixel after each `render` so the graphics card has to finish. Skip the first 40 and write the median and the 95th percentile in the Baseline table.

- [ ] **Step 3: Rename**, one type at a time, running `npx tsc --noEmit -p .` after each. No behaviour or on-screen text changes.
- [ ] **Step 4: Run the full check.** Expected: the same number of tests as `main` (236), all passing.
- [ ] **Step 5: Commit** — `Rename Sky Corp's areas, machines and objectives`

---

### Task 2: Vehicles break down instead of exploding

**Files:**
- Modify: `engine/types.ts`, `engine/constants.ts`, `engine/SkyCorpEngine.ts`
- Test: `engine/SkyCorpEngine.test.ts`

**Interfaces:**
- Produces: on `Enemy`, `status: 'active' | 'brokenDown' | 'dark'` and `kerb: number` (0 in lane, 1 at the kerb). New event `{ type: 'breakdown'; pos: Vec3 }`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('vehicles break down', () => {
  it('an islander car pulls over instead of exploding, once, for the usual penalty', () => {
    const engine = playing('SC-02')
    const s = engine.getState()
    s.score = 2000
    const car = s.enemies.find((e) => e.kind === 'islander')!
    killAll(engine, (e) => e.id === car.id)
    expect(car.status).toBe('brokenDown')
    expect(s.enemies).toContain(car)
    expect(s.score).toBe(2000 - SCORE_ISLANDER_PENALTY)
    step(engine, 1.1)
    expect(car.kerb).toBe(1)
    const at = { ...car.pos }
    step(engine, 1)
    expect(car.pos).toEqual(at)
    expect(s.score).toBe(2000 - SCORE_ISLANDER_PENALTY)
  })

  it('sends a breakdown event and no explosion', () => {
    const engine = playing('SC-02')
    const s = engine.getState()
    const car = s.enemies.find((e) => e.kind === 'islander')!
    car.hp = 1
    s.projectiles.push({ id: 1, kind: 'cannon', owner: 'player', pos: v3(car.pos.x, car.pos.y, car.pos.z + 2), vel: v3(0, 0, -200), life: 1, targetId: null })
    engine.update(1000 / 60, neutralInput())
    const types = engine.getEvents().map((e) => e.type)
    expect(types).toContain('breakdown')
    expect(types).not.toContain('explosion')
  })

  it('buses behind a broken-down bus drive past it and arrive', () => {
    const engine = playing('SC-04')
    const s = engine.getState()
    s.enemies = s.enemies.filter((e) => !e.hostile)
    s.mission.pendingWaves = []
    const [lead] = s.enemies.filter((e) => e.kind === 'bus')
    lead.hp = 1
    s.projectiles.push({ id: 2, kind: 'bolt', owner: 'enemy', pos: v3(lead.pos.x, lead.pos.y, lead.pos.z - 2), vel: v3(0, 0, 200), life: 1, targetId: null })
    for (let t = 0; t < 120 && s.phase === 'playing'; t++) step(engine, 1)
    expect(s.phase).toBe('complete')
    expect(lead.status).toBe('brokenDown')
    expect(s.mission.convoyLost).toBe(1)
    expect(s.mission.convoyArrived).toBe(2)
  })
})
```

- [ ] **Step 2: Run** `npx vitest run src/skycorp/engine/SkyCorpEngine.test.ts`. Expected: FAIL, `status` is undefined.
- [ ] **Step 3: Implement.** `makeEnemy` sets `status: 'active'`, `kerb: 0`. `damageEnemy` sets `brokenDown` for `islander` and `bus`, and sends `breakdown` in place of `explosion`. The enemy filter becomes `e.hp > 0 || e.status !== 'active'`, so an arrived bus (0 health, still `active`) leaves the map as it does now. A broken-down vehicle doesn't advance along its road. `kerb` rises from 0 to 1 over 1 second, and `placeOnRoad` uses a lane offset of `6 + 5 * kerb`. Messages: `ISLANDER HIT  -500` and `BUS BROKEN DOWN`.
- [ ] **Step 4: Run the full check.** Expected: PASS.
- [ ] **Step 5: Commit** — `Make Sky Corp's cars and buses break down instead of exploding`

---

### Task 3: Rescue missions

**Files:**
- Modify: `engine/types.ts`, `engine/constants.ts`, `engine/city.ts`, `engine/SkyCorpEngine.ts`, `engine/missions.ts` (types and HUD text only)
- Test: `engine/SkyCorpEngine.test.ts`, `engine/city.test.ts`

**Interfaces:**
- Consumes: `Enemy.status` from Task 2.
- Produces:
  - `ObjectiveType` gains `'rescue'`. `MissionDef.crews?: number`.
  - `interface StrandedCrew { pos: Vec3; progress: number; aboard: boolean }`, where `pos.y` is the roof height and `progress` runs 0 to 1. `MissionState.crews: StrandedCrew[]`.
  - Event `{ type: 'crewAboard'; pos: Vec3 }`.
  - `pickRescueRoofs(city: City, rng: Rng, count: number, minHeight: number): Building[]` in `city.ts`.
  - `BuildingIndex.heightBelow(p: Vec3): number`: the top of the tallest building under `p` that isn't above it, or 0.
  - Constants `RESCUE_RADIUS = 16`, `RESCUE_MIN_CLEARANCE = 4`, `RESCUE_MAX_CLEARANCE = 20`, `RESCUE_MAX_SPEED = 12`, `RESCUE_TIME = 3`, `RESCUE_SEPARATION = 180`, `SCORE_CREW = 300`.

- [ ] **Step 1: Write the failing tests**

```ts
// city.test.ts
it('picks safe, well-spaced rescue roofs in every area', () => {
  for (const district of ['town', 'smelter', 'farm', 'quarry', 'port'] as const) {
    for (let seed = 1; seed <= 20; seed++) {
      const city = generateCity(mulberry32(seed), district)
      const roofs = pickRescueRoofs(city, mulberry32(seed), 6, 20)
      expect(roofs).toHaveLength(6)
      const mid = roofs.map((b) => [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2])
      roofs.forEach((b, i) => {
        expect(b.roof && b.style !== 'greenhouse' && b.style !== 'spire').toBe(true)
        expect(b.height).toBeLessThanOrEqual(FLIGHT_CEILING - 40)
        for (let j = 0; j < i; j++) expect(Math.hypot(mid[i][0] - mid[j][0], mid[i][1] - mid[j][1])).toBeGreaterThanOrEqual(180)
      })
    }
  }
})

it('heightBelow finds the roof under a point, and the ground beside it', () => {
  const index = new BuildingIndex([box])
  expect(index.heightBelow(v3(5, 50, 5))).toBe(20)
  expect(index.heightBelow(v3(5, 10, 5))).toBe(0)
  expect(index.heightBelow(v3(50, 50, 50))).toBe(0)
})
```

```ts
// SkyCorpEngine.test.ts. `rescuing()` starts training mission TR-6 in its real area, skips the briefing and returns the engine.
const hover = (engine: SkyCorpEngine, k: number, dy = 10): void => {
  const s = engine.getState()
  const c = s.mission.crews[k].pos
  s.ship.pos = v3(c.x, c.y + dy, c.z)
  s.ship.vel = v3()
}

describe('rescue', () => {
  it('hovering for 3 seconds brings a crew aboard, in any order, and all of them win', () => {
    const engine = rescuing()
    const s = engine.getState()
    expect(s.mission.crews).toHaveLength(3)
    for (const k of [2, 0, 1]) {
      hover(engine, k)
      step(engine, 2.8)
      expect(s.mission.crews[k].aboard).toBe(false)
      step(engine, 0.4)
      expect(s.mission.crews[k].aboard).toBe(true)
    }
    expect(s.phase).toBe('complete')
  })

  it('does not load from too high, too far or too fast', () => {
    const engine = rescuing()
    const s = engine.getState()
    hover(engine, 0, 25)
    step(engine, 1)
    expect(s.mission.crews[0].progress).toBe(0)
    hover(engine, 0)
    s.ship.pos.x += 17
    step(engine, 1)
    expect(s.mission.crews[0].progress).toBe(0)
    hover(engine, 0)
    s.ship.vel = v3(14, 0, 0)
    step(engine, 1 / 60)
    expect(s.mission.crews[0].progress).toBe(0)
  })

  it('drains the bar when you leave early, and does not reset it at once', () => {
    const engine = rescuing()
    const crew = engine.getState().mission.crews[0]
    hover(engine, 0)
    step(engine, 2)
    const before = crew.progress
    engine.getState().ship.pos.y += 60
    step(engine, 0.5)
    expect(crew.progress).toBeLessThan(before)
    expect(crew.progress).toBeGreaterThan(before - 0.2)
    step(engine, 5)
    expect(crew.progress).toBe(0)
  })

  it('a lost craft cannot load a crew', () => {
    const engine = rescuing()
    const s = engine.getState()
    hover(engine, 0)
    step(engine, 1)
    const before = s.mission.crews[0].progress
    s.ship.hull = 1
    shootShip(engine)
    step(engine, 0.5)
    expect(s.phase).toBe('respawn')
    expect(s.mission.crews[0].progress).toBeLessThan(before)
    expect(s.mission.crews[0].aboard).toBe(false)
  })

  it('scores 300 times the difficulty per crew and never shares a roof with a machine', () => {
    const engine = new SkyCorpEngine({ rng: mulberry32(5) })
    engine.startMission('campaign', indexOf('SC-11'))
    step(engine, MISSION_INTRO_TIME + 0.1)
    const s = engine.getState()
    for (const e of s.enemies.filter((x) => x.kind === 'weldingArm')) {
      for (const c of s.mission.crews) expect(Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z)).toBeGreaterThan(1)
    }
    s.enemies = []
    const score = s.score
    hover(engine, 0)
    step(engine, 3.1)
    expect(s.score - score).toBe(Math.round(300 * s.mission.difficulty))
  })
})
```

- [ ] **Step 2: Run both test files.** Expected: FAIL, `pickRescueRoofs` is not exported.
- [ ] **Step 3: Implement.** A usable roof has `roof: true`, both sides over 10, isn't `greenhouse` or `spire`, is at least `minHeight` high and at most `FLIGHT_CEILING - 40`. Shuffle them, take each one at least `RESCUE_SEPARATION` from those already taken, and if that yields too few, retry with the separation cut by a fifth. `loadMission` picks crews before it spawns machines, with a `minHeight` of `Math.max(20, MIN_ROOF[district])`, and adds their roofs to `usedRoofs`. Loading adds `dt / RESCUE_TIME`; draining removes `dt / (RESCUE_TIME * 2)`. Loading only counts in the `playing` phase with a live craft.
- [ ] **Step 4: Add the mission data these tests need.** SC-11: `rescue`, `crews: 5`, `spawns: []`, `support: [courier 4, weldingArm 3, drone 2]`, `timeLimit: 170`. TR-6 "Pickup Practice": `town`, `rescue`, `crews: 3`, `spawns: []`, `islanders: 8`, briefing "Hover beside each crew, low and slow, until the bar fills. Any order will do."
- [ ] **Step 5: HUD text.** `objectiveSummary` returns `CREWS 2/4`. `objectiveText` returns `Pick up all 4 stranded crews`, plus the time limit if there is one. Message on pickup: `CREW ABOARD 2/4`.
- [ ] **Step 6: Update the content tests** for six training missions and the `rescue` mission type.
- [ ] **Step 7: Run the full check.** Expected: PASS.
- [ ] **Step 8: Commit** — `Add rescue missions to Sky Corp`

---

### Task 4: The four control towers

**Files:**
- Modify: `engine/types.ts`, `engine/constants.ts`, `engine/city.ts`, `engine/SkyCorpEngine.ts`, `engine/missions.ts`
- Test: `engine/SkyCorpEngine.test.ts`, `engine/city.test.ts`

**Interfaces:**
- Consumes: `Enemy.status`, whose value `'dark'` this task starts using.
- Produces:
  - `EnemyKind`: `'carrier'` is replaced by `'tower'`. `Enemy.restartTimer: number`, the seconds until a dark tower restarts, otherwise 0.
  - `CONTROL_BLOCKS = [{i:3,j:3},{i:12,j:3},{i:3,j:12},{i:12,j:12}]` in `city.ts`. `BuildingStyle` gains `'tower'`.
  - Event `{ type: 'tower'; state: 'dark' | 'warning' | 'restarted'; pos: Vec3 }`.
  - Constants `TOWER_HEIGHT = 160`, `TOWER_CORE_Y = 148`, `TOWER_RESTART = 120`, `TOWER_WARNING = 15`, `TOWER_LAUNCH_INTERVAL = 11`, `TOWER_MAX_DRONES = 6`. The `CARRIER_*` constants go.

- [ ] **Step 1: Write the failing tests**

```ts
// city.test.ts
it('keeps the four control blocks for the towers alone', () => {
  const port = generateCity(mulberry32(2), 'port')
  for (const { i, j } of CONTROL_BLOCKS) {
    const inside = port.buildings.filter((b) => b.minX >= roadLine(i) && b.maxX <= roadLine(i + 1) && b.minZ >= roadLine(j) && b.maxZ <= roadLine(j + 1))
    expect(inside.length).toBeGreaterThan(0)
    expect(inside.every((b) => b.style === 'tower' && !b.roof)).toBe(true)
    expect(Math.max(...inside.map((b) => b.height))).toBe(TOWER_HEIGHT)
  }
})
```

```ts
// SkyCorpEngine.test.ts
const towers = (e: SkyCorpEngine): Enemy[] => e.getState().enemies.filter((x) => x.kind === 'tower')
const only = (id: number) => (e: Enemy): boolean => e.id === id

describe('shutdown', () => {
  it('a dark tower restarts after 120 seconds at half health', () => {
    const engine = playing('SC-30')
    const s = engine.getState()
    s.enemies = towers(engine)
    const t = towers(engine)[0]
    killAll(engine, only(t.id))
    expect(t.status).toBe('dark')
    expect(s.mission.remaining).toBe(3)
    expect(objectiveSummary(s)).toMatch(/^TOWERS DOWN 1\/4 · RESTART (2:00|1:59)$/)
    s.ship.alive = false // sit out the two minutes
    step(engine, 119)
    expect(t.status).toBe('dark')
    step(engine, 2)
    expect(t.status).toBe('active')
    expect(t.hp).toBeCloseTo(t.maxHp / 2)
    expect(s.mission.remaining).toBe(4)
  })

  it('wins only when all four are dark together, and drops the launched drones', () => {
    const engine = playing('SC-30')
    const s = engine.getState()
    towers(engine)[0].specialTimer = 0
    step(engine, 0.1)
    expect(s.enemies.some((e) => e.kind === 'drone')).toBe(true)
    for (const t of towers(engine).slice(0, 3)) killAll(engine, only(t.id))
    expect(s.phase).toBe('playing')
    killAll(engine, only(towers(engine)[3].id))
    expect(s.enemies.some((e) => e.kind === 'drone')).toBe(false)
    expect(s.phase).toBe('complete')
  })

  it('scores a tower once, and a dark tower cannot be targeted or hit again', () => {
    const engine = playing('SC-30')
    const s = engine.getState()
    s.enemies = towers(engine)
    const t = towers(engine)[0]
    killAll(engine, only(t.id))
    const score = s.score
    s.ship.targetId = t.id
    step(engine, 0.05)
    expect(s.ship.targetId).not.toBe(t.id)
    s.projectiles.push({ id: 5, kind: 'missile', owner: 'player', pos: v3(t.pos.x, t.pos.y, t.pos.z + 5), vel: v3(0, 0, -200), life: 1, targetId: null })
    step(engine, 0.05)
    expect(s.score).toBe(score)
    t.restartTimer = 0.01
    step(engine, 0.05)
    killAll(engine, only(t.id))
    expect(s.score).toBe(score)
  })

  it('still wins if the last tower falls while your craft is down', () => {
    const engine = playing('SC-30')
    const s = engine.getState()
    s.enemies = towers(engine)
    for (const t of towers(engine).slice(0, 3)) killAll(engine, only(t.id))
    towers(engine)[0].restartTimer = 1
    s.ship.alive = false
    s.phase = 'respawn'
    s.phaseTimer = 2.5
    killAll(engine, only(towers(engine)[3].id))
    step(engine, 2.6)
    expect(s.phase).toBe('complete')
  })

  it('shoots out of its own control room on the real map', () => {
    const engine = new SkyCorpEngine({ rng: mulberry32(6) })
    engine.startMission('campaign', 29)
    step(engine, MISSION_INTRO_TIME + 0.1)
    const s = engine.getState()
    s.enemies = towers(engine).slice(0, 1)
    const t = s.enemies[0]
    let shots = 0
    for (let i = 0; i < 180; i++) {
      s.ship.pos = v3(t.pos.x, t.pos.y + 100, t.pos.z + 60)
      s.ship.hull = SHIP_MAX_HULL
      t.specialTimer = 99 // no drones, so every bolt is the tower's
      step(engine, 1 / 60)
      shots += engine.getEvents().filter((e) => e.type === 'shot' && e.owner === 'enemy').length
    }
    expect(shots).toBeGreaterThan(0)
  })

  it('never has more than six launched drones, and a retry resets every tower', () => {
    const engine = playing('SC-30')
    const s = engine.getState()
    for (let i = 0; i < 6; i++) {
      for (const t of towers(engine)) t.specialTimer = 0
      step(engine, 0.05)
    }
    expect(s.enemies.filter((e) => e.kind === 'drone')).toHaveLength(6)
    killAll(engine, only(towers(engine)[0].id))
    engine.retry()
    expect(towers(engine).every((t) => t.status === 'active' && t.hp === t.maxHp)).toBe(true)
  })
})
```

Replace the old `boss:` test and update `ends in victory after the final mission` to darken every tower.

- [ ] **Step 2: Run both test files.** Expected: FAIL, `CONTROL_BLOCKS` is not exported.
- [ ] **Step 3: Port layout.** `generateCity` puts only the tower in each control block when the area is `port`: a shaft 16 wide from 0 to 134, and a control room 20 wide from 134 to 160, both centred.
- [ ] **Step 4: Tower rules.**
  - Stats: `{ hp: 320, score: 1500, speed: 0, fireInterval: 1.4, range: 420 }`. That range is just over half the 810 between towers, so you rarely face two at once. Four towers score what the old finale did.
  - `ENEMY_RADIUS.tower = 26`, centred on `TOWER_CORE_Y`. Shots are tested against walls before machines, so the hit area has to reach past the control room's corners by more than one frame of cannon travel (about 9).
  - A tower stands inside its own solid boxes, so its line-of-sight check starts `ENEMY_RADIUS.tower + 1` out from its centre toward the target, where its bolts already start. From the centre it would always be blocked. It fires three bolts at a time, as the old finale did.
  - A tower at 0 health goes `dark` with `restartTimer = TOWER_RESTART`, and `mission.remaining` drops by one. Restarting raises it again. Score and pickup drops happen only the first time.
  - Timers run in `playing` and `respawn`, and freeze when `remaining` is 0.
  - All running towers share the six-drone limit.
- [ ] **Step 5: Text.** SC-30's data: `shutdown`, `spawns: [tower 4]`, `support: [courier 4]`. `objectiveSummary` returns `TOWERS DOWN 2/4 · RESTART 1:12`, without the restart part when none are dark. `objectiveText` returns `Shut down all 4 control towers at the same time`. Messages: `TOWER DARK 2/4`, `TOWER RESTARTING`, `TOWER BACK ONLINE`.
- [ ] **Step 6: Run the full check.** Expected: PASS.
- [ ] **Step 7: Commit** — `Replace Sky Corp's final boss with four control towers`

---

### Task 5: Story, missions and page text

**Files:**
- Modify: `engine/missions.ts`, `src/pages/SkyCorp.tsx`, `src/pages/Home.tsx`, `README.md`
- Test: `engine/SkyCorpEngine.test.ts`, `src/pages/SkyCorp.test.tsx`, `src/skycorp/progress.test.ts`

**Interfaces:**
- Consumes: `rescue`, `shutdown` and `crews` from Tasks 3 and 4.

- [ ] **Step 1: Write the failing tests**

```ts
it('has 30 missions, 6 training missions and one rescue per act', () => {
  expect(CAMPAIGN).toHaveLength(30)
  expect(TRAINING).toHaveLength(6)
  expect(CAMPAIGN.filter((m) => m.objective === 'rescue').map((m) => [m.code, m.crews])).toEqual([['SC-03', 4], ['SC-11', 5], ['SC-18', 5], ['SC-24', 5], ['SC-28', 6]])
  expect(CAMPAIGN[29].objective).toBe('shutdown')
})

it('tells the new story in briefings that fit the card', () => {
  const old = /cinder|syndicate|\bdomes?\b|police|precinct|contraband|carrier|lantern basin|evidence|smuggl/i
  for (const m of [...CAMPAIGN, ...TRAINING]) {
    expect(`${m.name} ${m.briefing} ${m.defendName ?? ''}`).not.toMatch(old)
    expect(m.briefing.length).toBeGreaterThan(40)
    expect(m.briefing.length).toBeLessThanOrEqual(230)
  }
})
```

```ts
// SkyCorp.test.tsx
it('keeps a finished campaign from before the island', () => {
  const completed = Array.from({ length: 30 }, (_, i) => `SC-${String(i + 1).padStart(2, '0')}`)
  localStorage.setItem('skyCorp.progress.v1', JSON.stringify({ unlocked: 29, completed: [...completed, 'TR-1'], best: 91000 }))
  renderPage()
  expect(screen.getByText(/Best score 91000/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Mission Select' }))
  expect(screen.getByRole('button', { name: /SC-30/ })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  fireEvent.click(screen.getByRole('button', { name: 'Training' }))
  expect(screen.getByRole('button', { name: /TR-1/ })).toHaveClass('done')
  expect(screen.getByRole('button', { name: /TR-6/ })).not.toHaveClass('done')
})
```

- [ ] **Step 2: Run them.** Expected: FAIL on the rescue list and the old words.
- [ ] **Step 3: Mission data.** Names and types come from the design's mission table. The 24 unchanged missions keep every number. The others:

| Code | Crews | Support | Waves | Limit | Islanders |
| --- | --- | --- | --- | --- | --- |
| SC-03 | 4 | drone 4 | 1 | – | 20 |
| SC-18 | 5 | lifter 3, courier 3 | 2 | – | 8 |
| SC-24 | 5 | lifter 3, drone 6, sprayer 2 | 3 | – | 4 |
| SC-28 | 6 | lifter 4, courier 6 | 2 | – | 4 |

SC-11 and SC-30 are done. Defended structures: `RADIO MAST`, `SMELTER CONTROL`, `PUMP ROOM`, `HARBOUR CONTROL`.

- [ ] **Step 4: Names.** Areas as in Global Constraints. Acts: `Act I · Off Script`, `Act II · Overtime`, `Act III · Bad Harvest`, `Act IV · Dig Order`, `Act V · Last Shift`.
- [ ] **Step 5: Briefings.** One to three short sentences each, spoken to the pilot, giving the reason and the goal from the design's table. The Foreman is calm and literal, never evil. The first hint that it's copying itself is SC-08, and SC-25 confirms it.
- [ ] **Step 6: Exact page text.**
  - Title line: `Island repair and rescue crew · Anvil Key`
  - Victory: `The Foreman is offline. On Anvil Key, people push the buttons again.`
  - HUD: `GUNSHIPS`→`CRAFT`, `HOSTILES`→`MACHINES`. Messages: `CRAFT DOWN`, `CRAFT LOST`.
  - Home card: `3D flight action on a factory island where the machines have stopped taking orders — 30 missions, rooftop rescues, escorts and a four-tower finale; keyboard, Bluetooth controller or touch.`
  - README: rewrite the Sky Corp section, its features, its campaign table and the training line (TR-1 to TR-6) to match.
- [ ] **Step 7: Fix existing tests** that name old missions: `First Watch`→`First Round`, `Hot Cargo`→`Early Bus`. The clock test moves from SC-03 to SC-08, the homing-rocket test from SC-18 to SC-25, and `GUNSHIP LOST` becomes `CRAFT LOST`.
- [ ] **Step 8: Run the full check.** Expected: PASS.
- [ ] **Step 9: Commit** — `Tell Sky Corp's new story on Anvil Key`

---

### Task 6: Anvil Town's layout

**Files:**
- Modify: `engine/city.ts`, `engine/constants.ts`, `engine/SkyCorpEngine.ts` (`MIN_ROOF`, `CHECKPOINT_ALT`)
- Test: `engine/city.test.ts`

**Interfaces:**
- Produces: constants `TOWN_MIN_HEIGHT = 20`, `TOWN_MAX_HEIGHT = 90`, `TOWN_CENTRE_HEIGHT = 150`, in place of `BUILDING_MIN_HEIGHT` and `BUILDING_MAX_HEIGHT`.

- [ ] **Step 1: Write the failing tests** (they replace `builds stepped towers, spires and skybridges in the core`)

```ts
it('builds a low town with a few taller blocks in the middle', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const town = generateCity(mulberry32(seed), 'town')
    const tops = town.buildings.filter((b) => b.roof)
    const tall = tops.filter((b) => b.height > 90)
    expect(Math.max(...tops.map((b) => b.height))).toBeLessThanOrEqual(150)
    expect(tall.length).toBeGreaterThan(0)
    expect(tall.length / tops.length).toBeLessThan(0.1)
    for (const b of tall) expect(Math.hypot((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)).toBeLessThan(CITY_HALF * 0.4)
    expect(town.buildings.some((b) => b.style === 'spire')).toBe(false)
  }
})

it('gives the town workshops, and courtyards open in the middle', () => {
  const town = generateCity(mulberry32(1), 'town')
  const index = new BuildingIndex(town.buildings)
  expect(town.buildings.some((b) => b.style === 'industrial')).toBe(true)
  let courtyards = 0
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 16; j++) {
      const x = roadLine(i) + 45
      const z = roadLine(j) + 45
      const walls = [[-26, 0], [26, 0], [0, -26], [0, 26]].every(([dx, dz]) => index.pointBlocked(v3(x + dx, 5, z + dz)))
      if (walls && !index.pointBlocked(v3(x, 5, z))) courtyards++
    }
  }
  expect(courtyards).toBeGreaterThan(20)
})
```

- [ ] **Step 2: Run them.** Expected: FAIL on height.
- [ ] **Step 3: Implement `townBlock`** in place of `coreBlock`. Shares of blocks: 25% courtyard (four slabs 12 deep, 2 in from the block's edge, around an open middle), 35% housing lots, 20% workshops 12 to 24 high, 14% a single larger block, 6% open square. Blocks within `CITY_HALF * 0.35` of the centre have a one in four chance of being a single centred building from 90 to 150 high instead. There are no spires. Walkways replace skybridges: base at least 14, link chance 0.12.
- [ ] **Step 4: Retune.** `MIN_ROOF.town = 20`, `CHECKPOINT_ALT.town = [40, 110]`.
- [ ] **Step 5: Run the full check**, then fly SC-01, SC-04 and SC-05 in the browser. Expected: rings are reachable, buses finish their route, and welding arms sit on roofs.
- [ ] **Step 6: Commit** — `Rebuild Sky Corp's first area as a low workers' town`

---

### Task 7: Sky, sun, sea and shadows

**Files:**
- Create: `render/sky.ts`, `render/sky.test.ts`
- Modify: `render/world.ts` (`WorldTheme`, `THEMES`, ground), `render/SceneRenderer.ts`, `render/textures.ts`

**Interfaces:**
- Produces:
  - `type Side = 'north' | 'east' | 'south' | 'west'`, where north is −z.
  - `WorldTheme` gains `zenith: number`, `sun: { azimuth: number; elevation: number; color: number; intensity: number }` (degrees) and `sea: Side[]`. `fog` doubles as the horizon colour. It loses `dome`, `searchlights`, `laneAltitudes`, `laneEvery`, `carsPerLane` and `lamp`.
  - `class SkyAndSea { readonly group: THREE.Group; setTheme(t: WorldTheme): void; update(time: number, camera: THREE.Vector3): void; dispose(): void }`
  - `sunDirection(azimuth: number, elevation: number): THREE.Vector3`: a unit vector pointing at the sun. Azimuth 0 is north, 90 is east.
  - `shadowMapSize(maxTextureSize: number, touch: boolean): number`

- [ ] **Step 1: Write the failing tests**

```ts
it('points at the sun', () => {
  const up = sunDirection(0, 90)
  expect(up.y).toBeCloseTo(1)
  const east = sunDirection(90, 0)
  expect(east.x).toBeCloseTo(1)
  expect(sunDirection(0, 0).z).toBeCloseTo(-1)
})

it('caps the shadow map to what the device supports', () => {
  expect(shadowMapSize(16384, false)).toBe(4096)
  expect(shadowMapSize(16384, true)).toBe(2048)
  expect(shadowMapSize(1024, true)).toBe(1024)
})

it('is daytime everywhere, with sea on three sides of the port', () => {
  for (const t of Object.values(THEMES)) {
    expect(t.sun.elevation).toBeGreaterThan(5)
    expect(t.sea.length).toBeGreaterThan(0)
  }
  expect(THEMES.port.sea).toHaveLength(3)
})
```

- [ ] **Step 2: Run** `npx vitest run src/skycorp/render/sky.test.ts`. Expected: FAIL, no such module.
- [ ] **Step 3: Remove** the dome, stars, space backdrop, planet texture, searchlights, beam texture, flying-car `Traffic` class and street-lamp light pools. Keep the lamp posts.
- [ ] **Step 4: Build the sky and sea** from these starting values:

| Area | Zenith | Horizon and fog | Fog density | Sun azimuth, elevation | Sun colour, strength | Sea |
| --- | --- | --- | --- | --- | --- | --- |
| town | `3f83c8` | `cfe3ee` | 0.0007 | 110, 35 | `fff1d6`, 2.6 | south |
| smelter | `7d9bb0` | `e2cfae` | 0.0013 | 180, 65 | `fff0cf`, 2.2 | west |
| farm | `2f7fd0` | `d8ebf2` | 0.0005 | 230, 50 | `fff6e0`, 2.8 | south, west |
| quarry | `5b86b5` | `f2c48a` | 0.0009 | 265, 18 | `ffc37a`, 2.6 | north |
| port | `5a7fb8` | `ffc9a8` | 0.0007 | 85, 8 | `ffb27d`, 2.2 | north, east, south |

Land runs 200 past the grid, then meets sea at y = −4 on the sea sides and low hills (up to 120 high) on the others. The port's slab becomes a quay wall down to the sea, with no land beyond it on its sea sides. Soft clouds drift slowly. The sky follows the camera, so you never reach it.

- [ ] **Step 5: Sun and shadows.** One `DirectionalLight` replaces the moon. Its shadow camera covers the whole grid. Set `shadowMap.autoUpdate = false` and `needsUpdate = true` in `syncWorld` only. Buildings and ground cast and receive; moving objects do neither. Bloom starts at strength 0.25, radius 0.4, threshold 1.
- [ ] **Step 6: Run the full check, then view all five areas** at both sizes. Expected: shadows fall away from the sun, no gap between land, sea and sky, no shimmering on walls, no console errors.
- [ ] **Step 7: Commit** — `Give Sky Corp a daytime sky, sun, sea and shadows`

---

### Task 8: Daytime buildings and signs

**Files:**
- Modify: `render/textures.ts`, `render/world.ts`

**Interfaces:**
- Produces: `Facade` is `{ map: THREE.CanvasTexture }` with no `emissive`. `WorldTheme.signRate` is a single number, the chance of a board. `signUv(kind: 'board' | 'number', i: number)`.

- [ ] **Step 1: Walls.** Every facade maker drops its lit-window map. Town walls are painted plaster in cream, terracotta, sage and pale blue. Glass is blue-grey and slightly lighter toward the top. Smelter walls are faded panels, greenhouses are clear glass, warehouses are corrugated, ships keep a painted hull with a dark waterline.
- [ ] **Step 2: Ground.** Lighter asphalt, green and gold fields, sandy quarry floor, pale concrete quay with yellow markings.
- [ ] **Step 3: Signs.** Delete the vertical neon signs. The atlas holds the 12 shop boards, painted, and 12 wayfinding boards reading `1` to `12`. Signs use a lit material with no glow or flicker. The slogan `NOW IN EVERY DOME` becomes `FRESH EVERY MORNING`.
- [ ] **Step 4: Run the full check, then view all five areas** at both sizes. Expected: the areas are easy to tell apart in a small screenshot, no wall glows, and sign text fits.
- [ ] **Step 5: Commit** — `Repaint Sky Corp's buildings and signs for daylight`

---

### Task 9: Repair craft, machines and vehicles

**Files:**
- Create: `render/palette.ts`, `render/models.test.ts`
- Modify: `render/models.ts`, `render/SceneRenderer.ts`, `render/sound.ts`

**Interfaces:**
- Consumes: `Enemy.status`, `Enemy.kerb`, `BuildingIndex.heightBelow`, events `breakdown` and `tower`.
- Produces:
  - `PAINT = { white: 0xf4f1ea, orange: 0xf26a1b, amber: 0xffa31a, machine: 0x3a3f45, hazard: 0xf5c518, alert: 0xff2d2d }` in `palette.ts`.
  - `RepairCraftModel { group: THREE.Group; beacon: THREE.Object3D; thrusters: THREE.Mesh[]; fans: THREE.Object3D[] }`
  - `buildBlobShadow(radius: number): THREE.Mesh`

- [ ] **Step 1: Write the failing test**

```ts
const colours = (g: THREE.Object3D): Set<number> => {
  const out = new Set<number>()
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined
    if (m?.color) out.add(m.color.getHex())
  })
  return out
}
const MACHINES = ['drone', 'courier', 'lifter', 'sprayer', 'weldingArm', 'crusher', 'hauler', 'charger', 'tower'] as const

it('paints friends white and orange, and machines grey with hazard yellow and a red light', () => {
  for (const g of [buildRepairCraft().group, buildEnemy('bus', 0)]) {
    const c = colours(g)
    expect(c.has(PAINT.white) && c.has(PAINT.orange)).toBe(true)
    expect(c.has(PAINT.hazard) || c.has(PAINT.alert)).toBe(false)
  }
  for (const kind of MACHINES) {
    const c = colours(buildEnemy(kind, 0))
    expect(c.has(PAINT.machine) && c.has(PAINT.hazard) && c.has(PAINT.alert)).toBe(true)
    expect(c.has(PAINT.orange)).toBe(false)
  }
})
```

- [ ] **Step 2: Run it.** Expected: FAIL, no `palette` module.
- [ ] **Step 3: Repaint the craft.** Same hull and size. Remove the light bar, blue stripe, searchlight and beam. Add orange stripes and a turning amber beacon.
- [ ] **Step 4: Rebuild the machines** at their current sizes, so hit areas still match:
  - drone: camera ball in a rotor ring; courier: slim wedge with a parcel box
  - lifter: twin-rotor crane with a hook; sprayer: wing with a row of nozzles
  - welding arm: jointed arm on a bolted base, which keeps the `head` part that turns
  - crusher: bulldozer with a wide blade; hauler: cab-less truck with crates
  - charger: battery bank with a coil, which keeps the blinking `lamp` part
  - tower: shaft and lit control room matching the Task 4 boxes, with a dish
  - bus and islander's car: plain shapes with hazard lights hidden until needed
- [ ] **Step 5: Show the new states.** Broken-down vehicles smoke and blink their hazard lights. A dark tower's windows and red light go off and it smokes; they flicker during the 15-second warning. Skip anything at 0 health when choosing a waypoint. Labels: `CHARGER`, `HAULER`, `TOWER`, `BUS`, `MACHINE`.
- [ ] **Step 6: Round shadows** under the craft, fliers and vehicles, placed at `heightBelow`, fading out by 150 above the surface.
- [ ] **Step 7: Sounds.** Short synthesized tones for `breakdown`, `crewAboard` and the three `tower` states.
- [ ] **Step 8: Run the full check, then view** SC-05, SC-10, SC-14, SC-21 and SC-30 at both sizes. Expected: every machine is recognisable, friend and foe are obvious at 300 away, and shadows sit on roofs and ground.
- [ ] **Step 9: Commit** — `Rebuild Sky Corp's craft, machines and vehicles`

---

### Task 10: HUD, menus and rescue markers

**Files:**
- Modify: `render/palette.ts`, `render/HudOverlay.ts`, `render/models.ts`, `render/SceneRenderer.ts`, `src/styles/SkyCorp.css`, `src/pages/SkyCorp.tsx`
- Create: `render/palette.test.ts`

**Interfaces:**
- Consumes: `MissionState.crews`, `PAINT`.
- Produces: `HUD = { backing: '#0a121e', backingAlpha: 0.82, text: '#ffffff', good: '#7dffb0', warn: '#ffcf5a', danger: '#ff9aa6', accent: '#ffa14a', info: '#5ae8ff' }`, and the same values as `--sc-*` custom properties in the CSS. `buildCrewMarker(radius: number): { group: THREE.Group; ring: THREE.Mesh; figures: THREE.Object3D }`.

- [ ] **Step 1: Write the failing test**

```ts
const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lum = (c: number[]): number => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const { backing, backingAlpha, ...text } = HUD

it('keeps every HUD colour readable on its backing over a white sky', () => {
  const bg = lum(rgb(backing).map((v) => v * backingAlpha + 255 * (1 - backingAlpha)))
  for (const [name, hex] of Object.entries(text)) expect((lum(rgb(hex)) + 0.05) / (bg + 0.05), name).toBeGreaterThanOrEqual(4.5)
})

it('uses the same colours in the stylesheet', () => {
  const css = readFileSync('src/styles/SkyCorp.css', 'utf8')
  for (const [name, hex] of Object.entries(text)) expect(css).toContain(`--sc-${name}: ${hex};`)
})
```

- [ ] **Step 2: Run it.** Expected: FAIL, `HUD` is not exported.
- [ ] **Step 3: HUD.** Each HUD group and message sits on a rounded dark backing. Crosshair, brackets, waypoint and arrows are drawn twice: a dark line 4 wide, then the colour 2 wide. Radar fill uses the same backing. The layout doesn't move.
- [ ] **Step 4: Rescue on screen.** A flat orange ring and three waving figures on each roof. The ring disappears and the figures go once they're aboard. The waypoint reads `CREW` and points to the nearest one still waiting. Crews show as rings on the radar. A loading bar appears under the crosshair while `progress` is above 0. Dark towers are grey on the radar.
- [ ] **Step 5: Menus.** Solid white title lettering with an orange bar beneath it. Dark panels, orange for focus and selection. Remove every glow, including the one around the game window.
- [ ] **Step 6: Run the full check, then view** the title, mission select, briefing, SC-03 mid-pickup and SC-30 with two towers dark, at both sizes and with touch controls. Expected: nothing overlaps, `TOWERS DOWN 2/4 · RESTART 1:12` fits at 844×390, and the text is easy to read against the sky and the sun.
- [ ] **Step 7: Commit** — `Make Sky Corp's HUD and menus readable in daylight`

---

### Task 11: Play it through and check it

**Files:**
- Modify: `README.md`, this plan (Baseline table), and whatever the checks turn up

- [ ] **Step 1: Search for the old story.** Expected: only the one line in Task 5's test that lists the old words.

```bash
git grep -nIiwE 'cinder|syndicate|domes?|police|precinct|contraband|carrier|lantern basin' -- src/skycorp src/pages/SkyCorp.tsx src/pages/SkyCorp.test.tsx src/pages/Home.tsx src/styles/SkyCorp.css
sed -n '/^## 🚁 Sky Corp/,/^## 🦅/p' README.md | grep -niwE 'cinder|syndicate|domes?|police|precinct|contraband|carrier|lantern basin'
```

- [ ] **Step 2: Measure speed again** with Task 1's script and fill in the table. Expected: the 95th percentile is no more than 10% slower in any area. If it is, halve the shadow map first, then simplify the sea.
- [ ] **Step 3: Play** one mission of each type, every rescue, and SC-30 to its ending, with the keyboard. Play one rescue with touch controls. Note the time left on the first tower when the last one falls. If it's under 25 seconds with roughly half the shots landing, raise `TOWER_RESTART`.
- [ ] **Step 4: Check gamepad hovering** if a controller is available. If not, say so in the report.
- [ ] **Step 5: Check the other pages.** Home, Key Type, Eagle Canyon and About load with no console errors.
- [ ] **Step 6: Run the full check.** Expected: PASS.
- [ ] **Step 7: Commit** — `Finish Sky Corp's move to Anvil Key` — then show Oakland screenshots of all five areas and ask before pushing.

## Baseline

Drawing cost per frame in milliseconds at 1280×720. The old and new versions took turns on the same page, 360 frames each.

| Area | Median before | 95% before | Median after | 95% after |
| --- | --- | --- | --- | --- |
| Town | 17.8 | 22.4 | 16.7 | 20.9 |
| Smelter | 20.2 | 24.1 | 18.7 | 23.1 |
| Farm | 16.4 | 19.1 | 16.0 | 19.3 |
| Quarry | 21.4 | 24.4 | 20.9 | 24.5 |
| Port | 15.7 | 19.2 | 15.9 | 18.8 |
