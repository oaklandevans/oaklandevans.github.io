import { describe, it, expect } from 'vitest'
import { SkyCorpEngine, SPAWN_POINT, segmentSphere, splitIntoWaves } from './SkyCorpEngine'
import { mulberry32 } from './rng'
import { neutralInput } from './types'
import type { Enemy, InputState } from './types'
import { v3 } from './vec3'
import { CHECKPOINT_RADIUS, MISSION_INTRO_TIME, SCORE_ISLANDER_PENALTY, SHIP_MAX_HULL, START_LIVES } from './constants'
import type { City } from './city'
import { CAMPAIGN, TRAINING, objectiveSummary } from './missions'

const emptyCity: City = { district: 'town', buildings: [], fields: [], roadLinesX: [], roadLinesZ: [] }

function makeEngine(city?: City): SkyCorpEngine {
  return new SkyCorpEngine({ rng: mulberry32(42), city })
}

function step(engine: SkyCorpEngine, seconds: number, input: Partial<InputState> = {}): void {
  const frames = Math.round(seconds * 60)
  for (let i = 0; i < frames; i++) engine.update(1000 / 60, { ...neutralInput(), ...input })
}

const indexOf = (code: string): number => CAMPAIGN.findIndex((m) => m.code === code)

/** Start a campaign mission on an empty map and skip its briefing. */
function playing(code: string): SkyCorpEngine {
  const engine = makeEngine(emptyCity)
  engine.startMission('campaign', indexOf(code))
  step(engine, MISSION_INTRO_TIME + 0.1)
  return engine
}

function killAll(engine: SkyCorpEngine, filter: (e: Enemy) => boolean): void {
  const s = engine.getState()
  for (const e of s.enemies.filter(filter)) {
    e.hp = 1
    s.projectiles.push({ id: 10000 + e.id, kind: 'missile', owner: 'player', pos: v3(e.pos.x, e.pos.y, e.pos.z + 2), vel: v3(0, 0, -200), life: 1, targetId: null })
  }
  step(engine, 0.05)
}

function shootShip(engine: SkyCorpEngine): void {
  const s = engine.getState()
  s.projectiles.push({ id: 9999, kind: 'bolt', owner: 'enemy', pos: v3(s.ship.pos.x, s.ship.pos.y, s.ship.pos.z - 3), vel: v3(0, 0, 300), life: 1, targetId: null })
}

describe('campaign content', () => {
  it('spreads the campaign over five acts and five areas, with unique codes', () => {
    expect(CAMPAIGN).toHaveLength(30)
    expect(new Set(CAMPAIGN.map((m) => m.act))).toEqual(new Set([1, 2, 3, 4, 5]))
    expect(new Set(CAMPAIGN.map((m) => m.district))).toEqual(new Set(['town', 'smelter', 'farm', 'quarry', 'port']))
    expect(new Set(CAMPAIGN.map((m) => m.code)).size).toBe(30)
  })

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

  it('uses every mission type and ends on the shutdown', () => {
    expect(new Set(CAMPAIGN.map((m) => m.objective))).toEqual(new Set(['destroy', 'intercept', 'defend', 'escort', 'chargers', 'survey', 'rescue', 'shutdown']))
    expect(CAMPAIGN[29].objective).toBe('shutdown')
  })

  it('gives each mission type what it needs', () => {
    for (const m of [...CAMPAIGN, ...TRAINING]) {
      if (m.objective === 'escort') expect(m.convoy).toBeGreaterThan(0)
      if (m.objective === 'survey') expect(m.checkpoints).toBeGreaterThan(0)
      if (m.objective === 'defend') expect(m.defendName).toBeTruthy()
      if (m.objective === 'rescue') expect(m.crews).toBeGreaterThan(0)
      if (m.objective === 'chargers') expect(m.spawns.every((s) => s.kind === 'charger')).toBe(true)
      if (['destroy', 'intercept', 'shutdown'].includes(m.objective)) expect(m.spawns.length).toBeGreaterThan(0)
    }
  })

  it('loads and runs every mission in its real district without errors', () => {
    const engine = new SkyCorpEngine({ rng: mulberry32(7) })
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
    expect(s.mission.def.code).toBe('SC-01')
    step(engine, MISSION_INTRO_TIME + 0.1)
    expect(s.phase).toBe('playing')
  })

  it('moves on to the next mission after a win, carrying the score', () => {
    const engine = playing('SC-02')
    killAll(engine, (e) => e.objective)
    const s = engine.getState()
    expect(s.phase).toBe('complete')
    const score = s.score
    step(engine, 4)
    expect(engine.getState().mission.def.code).toBe('SC-03')
    expect(engine.getState().score).toBe(score)
    expect(engine.getState().lives).toBe(START_LIVES)
  })

  it('ends in victory after the final mission', () => {
    const engine = playing('SC-30')
    killAll(engine, (e) => e.kind === 'tower')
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

  it('respawns after losing a craft, and fails the mission when the last one goes', () => {
    const engine = playing('SC-02')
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
    expect(t.mission.failReason).toBe('CRAFT LOST')
    step(engine, 4)
    expect(t.phase).toBe('gameOver')
  })

  it('retry restarts the same mission with the score it began with', () => {
    const engine = playing('SC-02')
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
    expect(r.mission.def.code).toBe('SC-02')
    expect(r.score).toBe(1200)
    expect(r.lives).toBe(START_LIVES)
    expect(r.phase).toBe('briefing')
  })

  it('fails a timed mission when the clock runs out', () => {
    const engine = playing('SC-08')
    const s = engine.getState()
    s.mission.timeLeft = 0.01
    step(engine, 0.1)
    expect(s.phase).toBe('failed')
    expect(s.mission.failReason).toBe('OUT OF TIME')
  })

  it('rebuilds the city when a mission is in another district', () => {
    const engine = new SkyCorpEngine({ rng: mulberry32(5) })
    engine.start()
    const core = engine.city
    expect(core.district).toBe('town')
    engine.startMission('campaign', indexOf('SC-19'))
    expect(engine.city.district).toBe('quarry')
    expect(engine.city).not.toBe(core)
    for (const t of engine.getState().enemies.filter((e) => e.kind === 'weldingArm')) {
      expect(engine.city.buildings.some((b) => b.roof && Math.abs(b.height + 3 - t.pos.y) < 0.01)).toBe(true)
    }
  })
})

describe('objectives', () => {
  it('survey: the rings must be flown in order before the mission completes', () => {
    const engine = playing('SC-01')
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

  it('survey rings sit over intersections, clear of buildings', () => {
    const engine = new SkyCorpEngine({ rng: mulberry32(9) })
    engine.startMission('training', 4) // canyon run
    for (const cp of engine.getState().mission.checkpoints) {
      expect(engine.index.pointBlocked(cp)).toBe(false)
      expect(cp.y).toBeGreaterThan(20)
    }
  })

  it('escort: the convoy follows its route and enough arrivals win the mission', () => {
    const engine = playing('SC-04')
    const s = engine.getState()
    const convoy = s.enemies.filter((e) => e.kind === 'bus')
    expect(convoy).toHaveLength(3)
    expect(s.mission.remaining).toBe(0)
    // Fast-forward each truck to the last stretch of its route.
    for (const c of convoy) {
      const route = c.route!
      c.routeIndex = route.length - 1
      c.road = { fromI: route[route.length - 2][0], fromJ: route[route.length - 2][1], toI: route[route.length - 1][0], toJ: route[route.length - 1][1], t: 0.99 }
    }
    s.enemies = s.enemies.filter((e) => !e.hostile || e.kind === 'bus')
    step(engine, 1)
    expect(s.mission.convoyArrived).toBe(3)
    expect(s.phase).toBe('complete')
  })

  it('escort: losing too many vehicles fails the mission', () => {
    const engine = playing('SC-04')
    const s = engine.getState()
    const convoy = s.enemies.filter((e) => e.kind === 'bus')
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
    const engine = playing('SC-04')
    const s = engine.getState()
    const truck = s.enemies.find((e) => e.kind === 'bus')!
    const hp = truck.hp
    s.projectiles.push({ id: 30000, kind: 'missile', owner: 'player', pos: v3(truck.pos.x, truck.pos.y, truck.pos.z + 2), vel: v3(0, 0, -200), life: 1, targetId: null })
    step(engine, 0.05)
    expect(truck.hp).toBe(hp)
  })

  it('chargers: they sit on rooftops and destroying them all wins', () => {
    const engine = new SkyCorpEngine({ rng: mulberry32(3) })
    engine.startMission('campaign', indexOf('SC-09'))
    step(engine, MISSION_INTRO_TIME + 0.1)
    const s = engine.getState()
    const chargers = s.enemies.filter((e) => e.kind === 'charger')
    expect(chargers).toHaveLength(5)
    for (const d of chargers) expect(engine.city.buildings.some((b) => b.roof && Math.abs(b.height + 4 - d.pos.y) < 0.01)).toBe(true)
    killAll(engine, (e) => e.kind === 'charger')
    expect(s.phase).toBe('complete')
  })

  it('defend: the mission waits for every wave and fails if the structure falls', () => {
    const engine = playing('SC-06')
    const s = engine.getState()
    expect(s.beacon?.name).toBe('RADIO MAST')
    expect(s.mission.pendingWaves.length).toBeGreaterThan(0)
    killAll(engine, (e) => e.objective)
    expect(s.phase).toBe('playing') // later waves arrive once the field clears
    s.beacon!.hp = 0
    step(engine, 0.05)
    expect(s.phase).toBe('failed')
    expect(s.mission.failReason).toBe('RADIO MAST DESTROYED')
  })

  it('lifters fire homing rockets that bend toward the player', () => {
    const engine = playing('SC-25')
    const s = engine.getState()
    const g: Enemy = {
      id: 555,
      kind: 'lifter',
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
      status: 'active',
      kerb: 0,
      restartTimer: 0,
      scored: false,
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

/** Start the rescue training mission on its real map and skip its briefing. */
function rescuing(): SkyCorpEngine {
  const engine = makeEngine()
  engine.startMission('training', TRAINING.findIndex((m) => m.code === 'TR-6'))
  step(engine, MISSION_INTRO_TIME + 0.1)
  return engine
}

/** Park the craft beside crew k, `dy` above the roof. */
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

const towers = (e: SkyCorpEngine): Enemy[] => e.getState().enemies.filter((x) => x.kind === 'tower')
const only = (id: number) => (e: Enemy): boolean => e.id === id

describe('shutdown', () => {
  it('a dark tower restarts after 150 seconds at half health', () => {
    const engine = playing('SC-30')
    const s = engine.getState()
    s.enemies = towers(engine)
    const t = towers(engine)[0]
    killAll(engine, only(t.id))
    expect(t.status).toBe('dark')
    expect(s.mission.remaining).toBe(3)
    expect(objectiveSummary(s)).toMatch(/^TOWERS DOWN 1\/4 · RESTART (2:30|2:29)$/)
    s.ship.alive = false // sit it out
    step(engine, 149)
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

  /** The finale on the real port map, with one tower left and nothing shooting. */
  const finale = (): { engine: SkyCorpEngine; tower: Enemy } => {
    const engine = new SkyCorpEngine({ rng: mulberry32(6) })
    engine.startMission('campaign', 29)
    step(engine, MISSION_INTRO_TIME + 0.1)
    const tower = towers(engine)[0]
    engine.getState().enemies = [tower]
    return { engine, tower }
  }

  it('can be locked on to and shot from above, level and below, on the real map', () => {
    for (const height of [100, 148, 230]) {
      const { engine, tower } = finale()
      const s = engine.getState()
      for (let i = 0; i < 90; i++) {
        tower.fireCooldown = tower.specialTimer = 9
        Object.assign(s.ship, { pos: v3(tower.pos.x, height, tower.pos.z + 60), vel: v3(), yaw: 0 })
        step(engine, 1 / 60, { fireCannon: true })
      }
      expect(s.ship.locked, `locked at ${height}`).toBe(true)
      expect(tower.hp, `hit at ${height}`).toBeLessThan(tower.maxHp)
    }
  })

  /** Hold the craft still beside the tower for a while, at the given frame rate. */
  const beside = (away: number, fps: number, seconds: number, yaw: number, input: Partial<InputState>): { engine: SkyCorpEngine; tower: Enemy } => {
    const { engine, tower } = finale()
    const { ship } = engine.getState()
    for (let i = 0; i < seconds * fps; i++) {
      tower.specialTimer = 99
      Object.assign(ship, { pos: v3(tower.pos.x, tower.pos.y, tower.pos.z + away), vel: v3(), yaw })
      engine.update(1000 / fps, { ...neutralInput(), ...input })
    }
    return { engine, tower }
  }

  it('takes damage from close up, even with the craft against its wall', () => {
    for (const fps of [60, 30]) {
      for (const away of [16, 22, 30]) {
        for (const input of [{ fireCannon: true }, { fireMissile: true }]) {
          const { tower } = beside(away, fps, 1.5, 0, input)
          expect(tower.hp, `${Object.keys(input)[0]} from ${away} at ${fps} fps`).toBeLessThan(tower.maxHp - 50)
        }
      }
    }
  })

  it('is not hit by shots fired away from it', () => {
    const { tower } = beside(20, 60, 1, Math.PI, { fireCannon: true })
    expect(tower.hp).toBe(tower.maxHp)
  })

  it('can hit a craft that hugs its wall', () => {
    const { engine } = beside(16, 60, 6, 0, {})
    expect(engine.getState().ship.hull).toBeLessThan(SHIP_MAX_HULL)
  })

  it('drops its supplies where a craft can pick them up', () => {
    let drops = 0
    for (let seed = 1; seed <= 12; seed++) {
      const engine = new SkyCorpEngine({ rng: mulberry32(seed) })
      engine.startMission('campaign', 29)
      step(engine, MISSION_INTRO_TIME + 0.1)
      const s = engine.getState()
      s.enemies = towers(engine).slice(0, 2)
      killAll(engine, only(s.enemies[0].id))
      if (!s.pickups.length) continue
      drops++
      s.enemies[1].fireCooldown = s.enemies[1].specialTimer = 99
      Object.assign(s.ship, { pos: { ...s.pickups[0].pos }, vel: v3() })
      step(engine, 0.5) // walls push the craft out
      expect(s.pickups, `seed ${seed}`).toHaveLength(0)
    }
    expect(drops).toBeGreaterThan(0)
  })

  it('cannot be locked on to through a building', () => {
    const { engine, tower } = finale()
    const s = engine.getState()
    const [b] = engine.index.near(tower.pos.x, tower.pos.z, 5)
    const near = engine.index.near.bind(engine.index)
    engine.index.near = (x, z, r) => [...near(x, z, r), { ...b, minX: tower.pos.x - 40, maxX: tower.pos.x + 40, minZ: tower.pos.z + 40, maxZ: tower.pos.z + 45, base: 0, height: 300 }]
    Object.assign(s.ship, { pos: v3(tower.pos.x, tower.pos.y, tower.pos.z + 70), vel: v3(), yaw: 0 })
    step(engine, 1 / 60)
    expect(s.ship.targetId).toBe(tower.id)
    expect(s.ship.locked).toBe(false)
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

describe('flight and combat', () => {
  it('flies forward along the nose and climbs with lift', () => {
    const engine = playing('SC-02')
    step(engine, 1, { forward: 1, lift: 1 })
    const { pos } = engine.getState().ship
    expect(pos.z).toBeLessThan(SPAWN_POINT.z - 20)
    expect(pos.y).toBeGreaterThan(SPAWN_POINT.y + 10)
  })

  it('takes damage when ramming a building at speed and is pushed out of it', () => {
    const wall = { minX: -50, maxX: 50, minZ: SPAWN_POINT.z - 40, maxZ: SPAWN_POINT.z - 30, base: 0, height: 400, hue: 0, style: 'office' as const, roof: false }
    const engine = makeEngine({ district: 'town', buildings: [wall], fields: [], roadLinesX: [], roadLinesZ: [] })
    engine.startMission('campaign', indexOf('SC-02'))
    step(engine, MISSION_INTRO_TIME + 0.1)
    step(engine, 1.5, { forward: 1 })
    const ship = engine.getState().ship
    expect(ship.hull).toBeLessThan(SHIP_MAX_HULL)
    expect(ship.pos.z).toBeGreaterThan(wall.maxZ)
  })

  it('cannon fire destroys a hostile and scores', () => {
    const engine = playing('SC-02')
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

  it('penalises shooting islanders', () => {
    const engine = playing('SC-02')
    const s = engine.getState()
    s.score = 1000
    const civ = s.enemies.find((e) => e.kind === 'islander')!
    civ.road = null
    civ.pos = v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 40)
    for (const e of s.enemies) if (e !== civ) e.pos = v3(-600, 300, -600)
    s.enemies = s.enemies.filter((e) => e === civ || e.objective)
    for (let i = 0; i < 120 && civ.hp > 0; i++) engine.update(1000 / 60, { ...neutralInput(), fireCannon: true })
    expect(civ.hp).toBeLessThanOrEqual(0)
    expect(s.score).toBe(500)
  })

  it('auto-acquires and locks a hostile in front of the nose', () => {
    const engine = playing('SC-02')
    const s = engine.getState()
    const drone = s.enemies.find((e) => e.kind === 'drone')!
    s.enemies = [{ ...drone, id: 777, pos: v3(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z - 200), vel: v3() }]
    engine.update(16, neutralInput())
    expect(s.ship.targetId).toBe(777)
    expect(s.ship.locked).toBe(true)
  })

  it('homes missiles on the locked target and stops when out of stock', () => {
    const engine = playing('SC-02')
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
    const engine = playing('SC-02')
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
        { kind: 'weldingArm', count: 2 }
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
