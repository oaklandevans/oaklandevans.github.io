import { describe, it, expect } from 'vitest'
import { SkyWardenEngine, SPAWN_POINT, segmentSphere, splitIntoWaves } from './SkyWardenEngine'
import { mulberry32 } from './rng'
import { neutralInput } from './types'
import type { InputState } from './types'
import { v3 } from './vec3'
import { MISSION_INTRO_TIME, SHIP_MAX_HULL, START_LIVES } from './constants'
import type { City } from './city'

const emptyCity: City = { district: 'core', buildings: [], roadLinesX: [], roadLinesZ: [] }

function makeEngine(city?: City): SkyWardenEngine {
  return new SkyWardenEngine({ rng: mulberry32(42), city })
}

function step(engine: SkyWardenEngine, seconds: number, input: Partial<InputState> = {}): void {
  const frames = Math.round(seconds * 60)
  for (let i = 0; i < frames; i++) engine.update(1000 / 60, { ...neutralInput(), ...input })
}

describe('SkyWardenEngine', () => {
  it('starts in the ready phase and begins mission 1 with a briefing', () => {
    const engine = makeEngine()
    expect(engine.getState().phase).toBe('ready')
    engine.start()
    const s = engine.getState()
    expect(s.phase).toBe('briefing')
    expect(s.lives).toBe(START_LIVES)
    expect(s.mission.def.code).toBe('SW-01')
    expect(s.mission.remaining).toBe(4)
    expect(s.enemies.filter((e) => e.objective)).toHaveLength(4)
    expect(s.enemies.some((e) => e.kind === 'civilian')).toBe(true)
  })

  it('moves from briefing to playing after the intro time', () => {
    const engine = makeEngine()
    engine.start()
    step(engine, MISSION_INTRO_TIME + 0.1)
    expect(engine.getState().phase).toBe('playing')
  })

  it('flies forward along the nose and climbs with lift', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    step(engine, 1, { forward: 1, lift: 1 })
    const { pos } = engine.getState().ship
    expect(pos.z).toBeLessThan(SPAWN_POINT.z - 20) // yaw 0 faces -z
    expect(pos.y).toBeGreaterThan(SPAWN_POINT.y + 10)
  })

  it('turns left with positive yaw input', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    step(engine, 0.5, { yaw: 1 })
    expect(engine.getState().ship.yaw).toBeGreaterThan(0.5)
  })

  it('takes damage when ramming a building at speed and is pushed out of it', () => {
    const wall = { minX: -50, maxX: 50, minZ: SPAWN_POINT.z - 40, maxZ: SPAWN_POINT.z - 30, base: 0, height: 400, hue: 0, style: 'office' as const, roof: false }
    const engine = makeEngine({ district: 'core', buildings: [wall], roadLinesX: [], roadLinesZ: [] })
    engine.start()
    step(engine, 1.5, { forward: 1 })
    const ship = engine.getState().ship
    expect(ship.hull).toBeLessThan(SHIP_MAX_HULL)
    expect(ship.pos.z).toBeGreaterThan(wall.maxZ)
  })

  it('cannon fire destroys a hostile and scores', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    const s = engine.getState()
    const drone = s.enemies.find((e) => e.kind === 'drone')
    if (!drone) throw new Error('no drone')
    // Park the drone dead ahead and keep it there.
    const hold = (): void => {
      drone.pos = v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 80)
      drone.vel = v3()
    }
    for (let i = 0; i < 240 && drone.hp > 0; i++) {
      hold()
      engine.update(1000 / 60, { ...neutralInput(), fireCannon: true })
    }
    expect(drone.hp).toBeLessThanOrEqual(0)
    expect(s.score).toBeGreaterThan(0)
    expect(s.mission.remaining).toBe(3)
  })

  it('completes the mission when every objective enemy is gone, then loads the next', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    step(engine, MISSION_INTRO_TIME + 0.1)
    const s = engine.getState()
    s.enemies = s.enemies.filter((e) => !e.objective)
    s.mission.remaining = 0
    step(engine, 0.1)
    expect(s.phase).toBe('complete')
    step(engine, 4)
    expect(engine.getState().mission.def.code).toBe('SW-02')
    expect(engine.getState().phase).toBe('briefing')
  })

  it('fails a timed mission when the clock runs out and costs a life', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    const s = engine.getState()
    // jump to the timed mission
    s.mission.remaining = 0
    step(engine, MISSION_INTRO_TIME + 4.5)
    const m = engine.getState()
    expect(m.mission.def.timeLimit).toBeDefined()
    step(engine, MISSION_INTRO_TIME + 0.1)
    m.mission.timeLeft = 0.01
    step(engine, 0.1)
    expect(m.phase).toBe('failed')
    expect(m.lives).toBe(START_LIVES - 1)
  })

  it('loses a life and respawns when the hull hits zero', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    step(engine, MISSION_INTRO_TIME + 0.1)
    const s = engine.getState()
    s.ship.hull = 1
    s.projectiles.push({ id: 9999, kind: 'bolt', owner: 'enemy', pos: v3(s.ship.pos.x, s.ship.pos.y, s.ship.pos.z - 3), vel: v3(0, 0, 300), life: 1, targetId: null })
    step(engine, 0.1)
    expect(s.phase).toBe('respawn')
    expect(s.lives).toBe(START_LIVES - 1)
    step(engine, 3)
    expect(engine.getState().phase).toBe('playing')
    expect(engine.getState().ship.hull).toBe(SHIP_MAX_HULL)
  })

  it('ends the game when the last life is lost', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    step(engine, MISSION_INTRO_TIME + 0.1)
    const s = engine.getState()
    s.lives = 1
    s.ship.hull = 1
    s.projectiles.push({ id: 9999, kind: 'bolt', owner: 'enemy', pos: v3(s.ship.pos.x, s.ship.pos.y, s.ship.pos.z - 3), vel: v3(0, 0, 300), life: 1, targetId: null })
    step(engine, 3)
    expect(engine.getState().phase).toBe('gameOver')
  })

  it('penalises shooting civilians', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    const s = engine.getState()
    s.score = 1000
    const civ = s.enemies.find((e) => e.kind === 'civilian')
    if (!civ) throw new Error('no civilian')
    civ.road = null // freeze it
    civ.pos = v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 40)
    for (let i = 0; i < 120 && civ.hp > 0; i++) engine.update(1000 / 60, { ...neutralInput(), fireCannon: true })
    expect(civ.hp).toBeLessThanOrEqual(0)
    expect(s.score).toBe(500)
  })

  it('auto-acquires and locks a hostile in front of the nose', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    const s = engine.getState()
    s.enemies = s.enemies.filter((e) => e.kind === 'civilian')
    engine.update(16, neutralInput())
    const drone = { ...s.enemies[0], id: 777, kind: 'drone' as const, hostile: true, road: null, pos: v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 200) }
    s.enemies = [drone]
    engine.update(16, neutralInput())
    expect(s.ship.targetId).toBe(777)
    expect(s.ship.locked).toBe(true)
  })

  it('fires missiles only while stocked and homes them on the locked target', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
    const s = engine.getState()
    // Target off to the side but within the lock cone.
    const drone = { ...s.enemies.find((e) => e.kind === 'drone')!, id: 888, pos: v3(SPAWN_POINT.x + 60, SPAWN_POINT.y + 30, SPAWN_POINT.z - 250), vel: v3() }
    s.enemies = [drone]
    engine.update(16, { ...neutralInput(), fireMissile: true })
    const missile = s.projectiles.find((p) => p.kind === 'missile')
    expect(missile?.targetId).toBe(888)
    const before = s.ship.missiles
    s.ship.missiles = 0
    s.ship.missileCooldown = 0
    engine.update(16, { ...neutralInput(), fireMissile: true })
    expect(s.projectiles.filter((p) => p.kind === 'missile')).toHaveLength(1)
    expect(before).toBeGreaterThan(0)
  })

  it('rebuilds the city when a mission moves to another district', () => {
    const engine = new SkyWardenEngine({ rng: mulberry32(5) })
    engine.start()
    const core = engine.city
    expect(core.district).toBe('core')
    const s = engine.getState()
    // Skip ahead to mission 3, which is in the Foundry Dome.
    for (let m = 0; m < 2; m++) {
      s.mission.remaining = 0
      step(engine, MISSION_INTRO_TIME + 4.5)
    }
    expect(engine.getState().mission.def.code).toBe('SW-03')
    expect(engine.city.district).toBe('industrial')
    expect(engine.city).not.toBe(core)
    // Turrets sit on real rooftops of the new district.
    for (const t of engine.getState().enemies.filter((e) => e.kind === 'turret')) {
      expect(engine.city.buildings.some((b) => b.roof && Math.abs(b.height + 3 - t.pos.y) < 0.01)).toBe(true)
    }
  })

  it('collects pickups', () => {
    const engine = makeEngine(emptyCity)
    engine.start()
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
    const total = waves.flat().reduce((n, s) => n + s.count, 0)
    expect(total).toBe(9)
    expect(waves.length).toBe(3)
  })

  it('segmentSphere catches fast projectiles that would tunnel', () => {
    expect(segmentSphere(v3(0, 0, -10), v3(0, 0, 10), v3(0.5, 0, 0), 1)).toBe(true)
    expect(segmentSphere(v3(0, 0, -10), v3(0, 0, 10), v3(3, 0, 0), 1)).toBe(false)
  })
})
