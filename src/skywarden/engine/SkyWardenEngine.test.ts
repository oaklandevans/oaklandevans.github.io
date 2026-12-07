import { describe, it, expect } from 'vitest'
import { SkyWardenEngine, SPAWN_POINT, segmentSphere, splitIntoWaves } from './SkyWardenEngine'
import { mulberry32 } from './rng'
import { neutralInput } from './types'
import type { Enemy, InputState } from './types'
import { v3 } from './vec3'
import { CHECKPOINT_RADIUS, MISSION_INTRO_TIME, SHIP_MAX_HULL, START_LIVES } from './constants'
import type { City } from './city'
import { CAMPAIGN, TRAINING, objectiveSummary } from './missions'

const emptyCity: City = { district: 'core', buildings: [], fields: [], roadLinesX: [], roadLinesZ: [] }

function makeEngine(city?: City): SkyWardenEngine {
  return new SkyWardenEngine({ rng: mulberry32(42), city })
}

function step(engine: SkyWardenEngine, seconds: number, input: Partial<InputState> = {}): void {
  const frames = Math.round(seconds * 60)
  for (let i = 0; i < frames; i++) engine.update(1000 / 60, { ...neutralInput(), ...input })
}

const indexOf = (code: string): number => CAMPAIGN.findIndex((m) => m.code === code)

/** Start a campaign mission on an empty map and skip its briefing. */
function playing(code: string): SkyWardenEngine {
  const engine = makeEngine(emptyCity)
  engine.startMission('campaign', indexOf(code))
  step(engine, MISSION_INTRO_TIME + 0.1)
  return engine
}

function killAll(engine: SkyWardenEngine, filter: (e: Enemy) => boolean): void {
  const s = engine.getState()
  for (const e of s.enemies.filter(filter)) {
    e.hp = 1
    s.projectiles.push({ id: 10000 + e.id, kind: 'missile', owner: 'player', pos: v3(e.pos.x, e.pos.y, e.pos.z + 2), vel: v3(0, 0, -200), life: 1, targetId: null })
  }
  step(engine, 0.05)
}

function shootShip(engine: SkyWardenEngine): void {
  const s = engine.getState()
  s.projectiles.push({ id: 9999, kind: 'bolt', owner: 'enemy', pos: v3(s.ship.pos.x, s.ship.pos.y, s.ship.pos.z - 3), vel: v3(0, 0, 300), life: 1, targetId: null })
}

describe('campaign content', () => {
  it('has 30 campaign missions across five acts and five districts, plus 5 training missions', () => {
    expect(CAMPAIGN).toHaveLength(30)
    expect(TRAINING).toHaveLength(5)
    expect(new Set(CAMPAIGN.map((m) => m.act))).toEqual(new Set([1, 2, 3, 4, 5]))
    expect(new Set(CAMPAIGN.map((m) => m.district))).toEqual(new Set(['core', 'industrial', 'agri', 'mining', 'orbit']))
    expect(new Set(CAMPAIGN.map((m) => m.code)).size).toBe(30)
  })

  it('uses every mission type and ends on the carrier boss', () => {
    expect(new Set(CAMPAIGN.map((m) => m.objective))).toEqual(new Set(['destroy', 'intercept', 'defend', 'escort', 'bomb', 'patrol', 'boss']))
    expect(CAMPAIGN[29].objective).toBe('boss')
  })

  it('gives each mission type what it needs', () => {
    for (const m of [...CAMPAIGN, ...TRAINING]) {
      if (m.objective === 'escort') expect(m.convoy).toBeGreaterThan(0)
      if (m.objective === 'patrol') expect(m.checkpoints).toBeGreaterThan(0)
      if (m.objective === 'defend') expect(m.defendName).toBeTruthy()
      if (m.objective === 'bomb') expect(m.spawns.every((s) => s.kind === 'depot')).toBe(true)
      if (['destroy', 'intercept', 'boss'].includes(m.objective)) expect(m.spawns.length).toBeGreaterThan(0)
    }
  })

  it('loads and runs every mission in its real district without errors', () => {
    const engine = new SkyWardenEngine({ rng: mulberry32(7) })
    for (const [set, list] of [
      ['campaign', CAMPAIGN],
      ['training', TRAINING]
    ] as const) {
      list.forEach((def, i) => {
        engine.startMission(set, i)
        expect(engine.city.district).toBe(def.district)
        step(engine, MISSION_INTRO_TIME + 2)
        expect(['playing', 'respawn', 'failed', 'complete']).toContain(engine.getState().phase)
        expect(objectiveSummary(engine.getState()).length).toBeGreaterThan(0)
      })
    }
  })
})

describe('mission flow', () => {
  it('starts mission 1 with a briefing and three lives', () => {
    const engine = makeEngine()
    expect(engine.getState().phase).toBe('ready')
    engine.start()
    const s = engine.getState()
    expect(s.phase).toBe('briefing')
    expect(s.lives).toBe(START_LIVES)
    expect(s.mission.def.code).toBe('SW-01')
    step(engine, MISSION_INTRO_TIME + 0.1)
    expect(s.phase).toBe('playing')
  })

  it('moves on to the next mission after a win, carrying the score', () => {
    const engine = playing('SW-02')
    killAll(engine, (e) => e.objective)
    const s = engine.getState()
    expect(s.phase).toBe('complete')
    const score = s.score
    step(engine, 4)
    expect(engine.getState().mission.def.code).toBe('SW-03')
    expect(engine.getState().score).toBe(score)
    expect(engine.getState().lives).toBe(START_LIVES)
  })

  it('ends in victory after the final mission', () => {
    const engine = playing('SW-30')
    killAll(engine, (e) => e.kind === 'carrier')
    step(engine, 4)
    expect(engine.getState().phase).toBe('victory')
  })

  it('training missions end in victory instead of chaining on', () => {
    const engine = makeEngine(emptyCity)
    engine.startMission('training', 2)
    step(engine, MISSION_INTRO_TIME + 0.1)
    killAll(engine, (e) => e.objective)
    step(engine, 4)
    expect(engine.getState().phase).toBe('victory')
  })

  it('respawns after losing a gunship, and fails the mission when the last one goes', () => {
    const engine = playing('SW-02')
    const s = engine.getState()
    s.ship.hull = 1
    shootShip(engine)
    step(engine, 0.1)
    expect(s.phase).toBe('respawn')
    expect(s.lives).toBe(START_LIVES - 1)
    step(engine, 3)
    expect(engine.getState().phase).toBe('playing')
    expect(engine.getState().ship.hull).toBe(SHIP_MAX_HULL)

    const t = engine.getState()
    t.lives = 1
    t.ship.hull = 1
    shootShip(engine)
    step(engine, 0.1)
    expect(t.phase).toBe('failed')
    expect(t.mission.failReason).toBe('GUNSHIP LOST')
    step(engine, 4)
    expect(t.phase).toBe('gameOver')
  })

  it('retry restarts the same mission with the score it began with', () => {
    const engine = playing('SW-02')
    const s = engine.getState()
    s.score = 5000
    s.scoreAtStart = 1200
    s.lives = 1
    s.ship.hull = 1
    shootShip(engine)
    step(engine, 4)
    expect(engine.getState().phase).toBe('gameOver')
    engine.retry()
    const r = engine.getState()
    expect(r.mission.def.code).toBe('SW-02')
    expect(r.score).toBe(1200)
    expect(r.lives).toBe(START_LIVES)
    expect(r.phase).toBe('briefing')
  })

  it('fails a timed mission when the clock runs out', () => {
    const engine = playing('SW-03')
    const s = engine.getState()
    s.mission.timeLeft = 0.01
    step(engine, 0.1)
    expect(s.phase).toBe('failed')
    expect(s.mission.failReason).toBe('OUT OF TIME')
  })

  it('rebuilds the city when a mission is in another district', () => {
    const engine = new SkyWardenEngine({ rng: mulberry32(5) })
    engine.start()
    const core = engine.city
    expect(core.district).toBe('core')
    engine.startMission('campaign', indexOf('SW-19'))
    expect(engine.city.district).toBe('mining')
    expect(engine.city).not.toBe(core)
    for (const t of engine.getState().enemies.filter((e) => e.kind === 'turret')) {
      expect(engine.city.buildings.some((b) => b.roof && Math.abs(b.height + 3 - t.pos.y) < 0.01)).toBe(true)
    }
  })
})

describe('objectives', () => {
  it('patrol: the rings must be flown in order before the mission completes', () => {
    const engine = playing('SW-01')
    const s = engine.getState()
    killAll(engine, (e) => e.objective)
    expect(s.phase).toBe('playing') // ambush cleared, route not flown
    for (let k = 0; k < s.mission.checkpoints.length; k++) {
      const cp = s.mission.checkpoints[k]
      s.ship.pos = v3(cp.x, cp.y, cp.z + CHECKPOINT_RADIUS * 0.5)
      s.ship.vel = v3()
      step(engine, 0.05)
      expect(s.mission.checkpointIndex).toBe(k + 1)
    }
    expect(s.phase).toBe('complete')
  })

  it('patrol rings sit over intersections and inside the dome', () => {
    const engine = new SkyWardenEngine({ rng: mulberry32(9) })
    engine.startMission('training', 4) // canyon run
    for (const cp of engine.getState().mission.checkpoints) {
      expect(engine.index.pointBlocked(cp)).toBe(false)
      expect(cp.y).toBeGreaterThan(20)
    }
  })

  it('escort: the convoy follows its route and enough arrivals win the mission', () => {
    const engine = playing('SW-04')
    const s = engine.getState()
    const convoy = s.enemies.filter((e) => e.kind === 'convoy')
    expect(convoy).toHaveLength(3)
    expect(s.mission.remaining).toBe(0)
    // Fast-forward each truck to the last stretch of its route.
    for (const c of convoy) {
      const route = c.route!
      c.routeIndex = route.length - 1
      c.road = { fromI: route[route.length - 2][0], fromJ: route[route.length - 2][1], toI: route[route.length - 1][0], toJ: route[route.length - 1][1], t: 0.99 }
    }
    s.enemies = s.enemies.filter((e) => !e.hostile || e.kind === 'convoy')
    step(engine, 1)
    expect(s.mission.convoyArrived).toBe(3)
    expect(s.phase).toBe('complete')
  })

  it('escort: losing too many vehicles fails the mission', () => {
    const engine = playing('SW-04')
    const s = engine.getState()
    const convoy = s.enemies.filter((e) => e.kind === 'convoy')
    for (const c of convoy.slice(0, 2)) {
      c.hp = 1
      s.projectiles.push({ id: 20000 + c.id, kind: 'bolt', owner: 'enemy', pos: v3(c.pos.x, c.pos.y, c.pos.z - 2), vel: v3(0, 0, 200), life: 1, targetId: null })
    }
    step(engine, 0.1)
    expect(s.mission.convoyLost).toBe(2)
    expect(s.phase).toBe('failed')
    expect(s.mission.failReason).toBe('CONVOY LOST')
  })

  it("escort: the player's own fire passes through the convoy", () => {
    const engine = playing('SW-04')
    const s = engine.getState()
    const truck = s.enemies.find((e) => e.kind === 'convoy')!
    const hp = truck.hp
    s.projectiles.push({ id: 30000, kind: 'missile', owner: 'player', pos: v3(truck.pos.x, truck.pos.y, truck.pos.z + 2), vel: v3(0, 0, -200), life: 1, targetId: null })
    step(engine, 0.05)
    expect(truck.hp).toBe(hp)
  })

  it('bomb: depots sit on rooftops and destroying them all wins', () => {
    const engine = new SkyWardenEngine({ rng: mulberry32(3) })
    engine.startMission('campaign', indexOf('SW-09'))
    step(engine, MISSION_INTRO_TIME + 0.1)
    const s = engine.getState()
    const depots = s.enemies.filter((e) => e.kind === 'depot')
    expect(depots).toHaveLength(5)
    for (const d of depots) expect(engine.city.buildings.some((b) => b.roof && Math.abs(b.height + 4 - d.pos.y) < 0.01)).toBe(true)
    killAll(engine, (e) => e.kind === 'depot')
    expect(s.phase).toBe('complete')
  })

  it('defend: the mission waits for every wave and fails if the structure falls', () => {
    const engine = playing('SW-06')
    const s = engine.getState()
    expect(s.beacon?.name).toBe('RELAY')
    expect(s.mission.pendingWaves.length).toBeGreaterThan(0)
    killAll(engine, (e) => e.objective)
    expect(s.phase).toBe('playing') // later waves arrive once the field clears
    s.beacon!.hp = 0
    step(engine, 0.05)
    expect(s.phase).toBe('failed')
    expect(s.mission.failReason).toBe('RELAY DESTROYED')
  })

  it('boss: the carrier launches drones and they fall with it', () => {
    const engine = playing('SW-30')
    const s = engine.getState()
    const carrier = s.enemies.find((e) => e.kind === 'carrier')!
    expect(carrier.objective).toBe(true)
    carrier.specialTimer = 0
    step(engine, 0.1)
    expect(s.enemies.filter((e) => e.kind === 'drone' && !e.objective).length).toBeGreaterThan(0)
    killAll(engine, (e) => e.kind === 'carrier')
    expect(s.enemies.some((e) => e.kind === 'drone' && !e.objective)).toBe(false)
    expect(s.phase).toBe('complete')
  })

  it('gunships fire homing rockets that bend toward the player', () => {
    const engine = playing('SW-18')
    const s = engine.getState()
    const g: Enemy = {
      id: 555,
      kind: 'gunship',
      pos: v3(SPAWN_POINT.x + 200, SPAWN_POINT.y, SPAWN_POINT.z - 200),
      vel: v3(),
      yaw: 0,
      hp: 500,
      maxHp: 500,
      fireCooldown: 99,
      specialTimer: 0,
      hostile: true,
      objective: false,
      road: null,
      route: null,
      routeIndex: 0,
      orbitSign: 1,
      hue: 0
    }
    s.enemies = [g]
    step(engine, 0.05)
    const rocket = s.projectiles.find((p) => p.kind === 'rocket')
    expect(rocket).toBeDefined()
    const heading = { ...rocket!.vel }
    s.ship.pos = v3(SPAWN_POINT.x + 150, SPAWN_POINT.y, SPAWN_POINT.z) // sidestep
    step(engine, 0.5)
    expect(rocket!.vel.x).not.toBeCloseTo(heading.x, 1)
  })
})

describe('flight and combat', () => {
  it('flies forward along the nose and climbs with lift', () => {
    const engine = playing('SW-02')
    step(engine, 1, { forward: 1, lift: 1 })
    const { pos } = engine.getState().ship
    expect(pos.z).toBeLessThan(SPAWN_POINT.z - 20)
    expect(pos.y).toBeGreaterThan(SPAWN_POINT.y + 10)
  })

  it('takes damage when ramming a building at speed and is pushed out of it', () => {
    const wall = { minX: -50, maxX: 50, minZ: SPAWN_POINT.z - 40, maxZ: SPAWN_POINT.z - 30, base: 0, height: 400, hue: 0, style: 'office' as const, roof: false }
    const engine = makeEngine({ district: 'core', buildings: [wall], fields: [], roadLinesX: [], roadLinesZ: [] })
    engine.startMission('campaign', indexOf('SW-02'))
    step(engine, MISSION_INTRO_TIME + 0.1)
    step(engine, 1.5, { forward: 1 })
    const ship = engine.getState().ship
    expect(ship.hull).toBeLessThan(SHIP_MAX_HULL)
    expect(ship.pos.z).toBeGreaterThan(wall.maxZ)
  })

  it('cannon fire destroys a hostile and scores', () => {
    const engine = playing('SW-02')
    const s = engine.getState()
    const drone = s.enemies.find((e) => e.kind === 'drone')!
    s.enemies = [drone] // keep the others out of the line of fire
    for (let i = 0; i < 240 && drone.hp > 0; i++) {
      drone.pos = v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 80)
      drone.vel = v3()
      engine.update(1000 / 60, { ...neutralInput(), fireCannon: true })
    }
    expect(drone.hp).toBeLessThanOrEqual(0)
    expect(s.score).toBeGreaterThan(0)
    expect(s.mission.remaining).toBe(5)
  })

  it('penalises shooting civilians', () => {
    const engine = playing('SW-02')
    const s = engine.getState()
    s.score = 1000
    const civ = s.enemies.find((e) => e.kind === 'civilian')!
    civ.road = null
    civ.pos = v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 40)
    for (const e of s.enemies) if (e !== civ) e.pos = v3(-600, 300, -600)
    s.enemies = s.enemies.filter((e) => e === civ || e.objective)
    for (let i = 0; i < 120 && civ.hp > 0; i++) engine.update(1000 / 60, { ...neutralInput(), fireCannon: true })
    expect(civ.hp).toBeLessThanOrEqual(0)
    expect(s.score).toBe(500)
  })

  it('auto-acquires and locks a hostile in front of the nose', () => {
    const engine = playing('SW-02')
    const s = engine.getState()
    const drone = s.enemies.find((e) => e.kind === 'drone')!
    s.enemies = [{ ...drone, id: 777, pos: v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 200), vel: v3() }]
    engine.update(16, neutralInput())
    expect(s.ship.targetId).toBe(777)
    expect(s.ship.locked).toBe(true)
  })

  it('homes missiles on the locked target and stops when out of stock', () => {
    const engine = playing('SW-02')
    const s = engine.getState()
    const drone = { ...s.enemies.find((e) => e.kind === 'drone')!, id: 888, pos: v3(SPAWN_POINT.x + 60, SPAWN_POINT.y + 30, SPAWN_POINT.z - 250), vel: v3() }
    s.enemies = [drone]
    engine.update(16, { ...neutralInput(), fireMissile: true })
    expect(s.projectiles.find((p) => p.kind === 'missile')?.targetId).toBe(888)
    s.ship.missiles = 0
    s.ship.missileCooldown = 0
    engine.update(16, { ...neutralInput(), fireMissile: true })
    expect(s.projectiles.filter((p) => p.kind === 'missile')).toHaveLength(1)
  })

  it('collects pickups', () => {
    const engine = playing('SW-02')
    const s = engine.getState()
    s.ship.hull = 50
    s.pickups.push({ id: 1, kind: 'hull', pos: { ...s.ship.pos }, life: 10 })
    engine.update(16, neutralInput())
    expect(s.ship.hull).toBe(80)
    expect(s.pickups).toHaveLength(0)
  })
})

describe('helpers', () => {
  it('splitIntoWaves keeps every enemy', () => {
    const waves = splitIntoWaves(
      [
        { kind: 'drone', count: 7 },
        { kind: 'turret', count: 2 }
      ],
      3
    )
    expect(waves.flat().reduce((n, s) => n + s.count, 0)).toBe(9)
    expect(waves.length).toBe(3)
  })

  it('segmentSphere catches fast projectiles that would tunnel', () => {
    expect(segmentSphere(v3(0, 0, -10), v3(0, 0, 10), v3(0.5, 0, 0), 1)).toBe(true)
    expect(segmentSphere(v3(0, 0, -10), v3(0, 0, 10), v3(3, 0, 0), 1)).toBe(false)
  })
})
