import type { Rng } from './rng'
import { defaultRng, randChance, randRange } from './rng'
import type { Vec3 } from './vec3'
import { add, clamp, clone, distance, dot, forwardFromYaw, length, normalize, rightFromYaw, rotateToward, scale, sub, v3 } from './vec3'
import type { Building, City, District } from './city'
import { BuildingIndex, RELAY_BLOCK, generateCity, resolveSphereBuilding, roadLine } from './city'
import { ENEMY_STATS, missionFor, missionList } from './missions'
import type {
  Enemy,
  EnemyKind,
  GameEvent,
  GameState,
  HostileKind,
  InputState,
  MissionSet,
  MissionSpawn,
  MissionState,
  MissionWave,
  Pickup,
  Projectile,
  RoadPath,
  Ship
} from './types'
import {
  BLOCK_SIZE,
  CANNON_COOLDOWN,
  CANNON_DAMAGE,
  CANNON_LIFE,
  CANNON_SPEED,
  CARRIER_LAUNCH_INTERVAL,
  CARRIER_MAX_DRONES,
  CAR_HEIGHT,
  CHECKPOINT_RADIUS,
  CITY_HALF,
  COLLISION_DAMAGE_PER_SPEED,
  COLLISION_MIN_SPEED,
  DOME_CEILING,
  ENEMY_BOLT_DAMAGE,
  ENEMY_BOLT_LIFE,
  ENEMY_BOLT_SPEED,
  GRID_BLOCKS,
  LOCK_CONE,
  LOCK_RANGE,
  MIN_ALTITUDE,
  MISSILE_COOLDOWN,
  MISSILE_DAMAGE,
  MISSILE_LIFE,
  MISSILE_SPEED,
  MISSILE_TURN_RATE,
  MISSION_COMPLETE_TIME,
  MISSION_INTRO_TIME,
  PICKUP_DROP_CHANCE,
  PICKUP_HULL_AMOUNT,
  PICKUP_LIFE,
  PICKUP_MISSILE_AMOUNT,
  PICKUP_RADIUS,
  RESPAWN_TIME,
  ROCKET_DAMAGE,
  ROCKET_LIFE,
  ROCKET_SPEED,
  ROCKET_TURN_RATE,
  SCORE_CIVILIAN_PENALTY,
  SCORE_MISSION_BONUS,
  SHIP_ACCEL,
  SHIP_DRAG,
  SHIP_LIFT_ACCEL,
  SHIP_MAX_HULL,
  SHIP_MAX_MISSILES,
  SHIP_RADIUS,
  SHIP_START_MISSILES,
  SHIP_STRAFE_ACCEL,
  SHIP_YAW_RATE,
  START_LIVES,
  WAVE_INTERVAL
} from './constants'

export const SPAWN_POINT: Vec3 = v3(roadLine(8), 140, roadLine(13))
export const BEACON_POS: Vec3 = v3(roadLine(RELAY_BLOCK.i) + BLOCK_SIZE / 2, 0, roadLine(RELAY_BLOCK.j) + BLOCK_SIZE / 2)
export const BEACON_HEIGHT = 70
const BEACON_RADIUS = 10
const BOUNDS = CITY_HALF + 60
/** The carrier circles the shipyard at this height and radius. */
const CARRIER_ALTITUDE = 230
const CARRIER_ORBIT = 380

export const ENEMY_RADIUS: Record<EnemyKind, number> = {
  drone: 6,
  interceptor: 6,
  gunship: 8,
  bomber: 9,
  carrier: 32,
  turret: 7,
  depot: 8,
  runner: 5,
  tank: 6,
  civilian: 4,
  convoy: 5
}

const FLIERS = new Set<EnemyKind>(['drone', 'interceptor', 'gunship', 'bomber'])

/** Lowest roof a turret or depot may sit on, per district. */
const MIN_ROOF: Record<District, number> = { core: 70, industrial: 25, agri: 6, mining: 60, orbit: 25 }
/** Patrol rings fly at these heights. */
const CHECKPOINT_ALT: Record<District, [number, number]> = {
  core: [60, 150],
  industrial: [40, 110],
  agri: [25, 70],
  mining: [30, 90],
  orbit: [50, 140]
}

export interface EngineOptions {
  rng?: Rng
  city?: City
}

function freshShip(): Ship {
  return {
    pos: clone(SPAWN_POINT),
    vel: v3(),
    yaw: 0,
    bank: 0,
    pitch: 0,
    hull: SHIP_MAX_HULL,
    missiles: SHIP_START_MISSILES,
    cannonCooldown: 0,
    missileCooldown: 0,
    targetId: null,
    locked: false,
    alive: true,
    hitFlash: 0
  }
}

/**
 * The whole simulation, independent of React and Three.js: feed it InputState and elapsed time,
 * read GameState and the per-frame events back out.
 */
export class SkyWardenEngine {
  /** Replaced when a mission moves to another district; the renderer watches for that. */
  city: City
  index: BuildingIndex
  private fixedCity: boolean
  private rng: Rng
  private state: GameState
  private events: GameEvent[] = []
  private nextId = 1
  private prevCycle = false
  private usedRoofs = new Set<Building>()

  constructor(options: EngineOptions = {}) {
    this.rng = options.rng ?? defaultRng
    this.fixedCity = !!options.city
    this.city = options.city ?? generateCity(this.rng, 'core')
    this.index = new BuildingIndex(this.city.buildings)
    this.state = this.initialState()
  }

  private initialState(): GameState {
    const { def, difficulty } = missionFor('campaign', 0)
    return {
      phase: 'ready',
      phaseTimer: 0,
      ship: freshShip(),
      enemies: [],
      projectiles: [],
      pickups: [],
      beacon: null,
      mission: {
        set: 'campaign',
        index: 0,
        def,
        timeLeft: null,
        remaining: 0,
        pendingWaves: [],
        waveTimer: 0,
        difficulty,
        checkpoints: [],
        checkpointIndex: 0,
        convoyArrived: 0,
        convoyLost: 0,
        failReason: null
      },
      score: 0,
      scoreAtStart: 0,
      lives: START_LIVES,
      time: 0,
      message: null,
      messageTimer: 0
    }
  }

  getState(): GameState {
    return this.state
  }

  /** Events produced by the most recent update(). */
  getEvents(): readonly GameEvent[] {
    return this.events
  }

  /** Back to the attract screen, with civilian traffic driving around. */
  reset(): void {
    this.state = this.initialState()
    this.events = []
    this.useDistrict('core')
    this.spawnCivilians(14)
  }

  /** New campaign from mission 1. */
  start(): void {
    this.startMission('campaign', 0)
  }

  /** Begin a fresh run at any mission (from the mission select or training menu). */
  startMission(set: MissionSet, index: number): void {
    this.state = this.initialState()
    this.loadMission(set, index)
  }

  /** Try the current mission again with the score it started with. */
  retry(): void {
    const s = this.state
    s.score = s.scoreAtStart
    this.loadMission(s.mission.set, s.mission.index)
  }

  /** Advance the simulation by dtMs milliseconds. */
  update(dtMs: number, input: InputState): void {
    const dt = dtMs / 1000
    const s = this.state
    this.events = []
    s.time += dt
    if (s.messageTimer > 0) {
      s.messageTimer -= dt
      if (s.messageTimer <= 0) s.message = null
    }

    if (s.phase === 'gameOver' || s.phase === 'ready' || s.phase === 'victory') {
      this.updateEnemies(dt, false)
      return
    }

    const cycle = input.cycleTarget && !this.prevCycle
    this.prevCycle = input.cycleTarget

    if (s.ship.alive) this.updateShip(dt, input, cycle)
    this.updateEnemies(dt, s.phase === 'playing')
    this.updateProjectiles(dt)
    this.updatePickups(dt)
    this.updateCheckpoints()
    this.updatePhase(dt)
  }

  // ---------------------------------------------------------------- missions

  private loadMission(set: MissionSet, index: number): void {
    const s = this.state
    const { def, difficulty } = missionFor(set, index)
    this.useDistrict(def.district)
    s.enemies = []
    s.projectiles = []
    s.pickups = []
    s.lives = START_LIVES
    s.scoreAtStart = s.score
    s.message = null
    this.usedRoofs.clear()
    s.ship = freshShip()
    s.beacon = def.objective === 'defend' ? { pos: clone(BEACON_POS), hp: 300, maxHp: 300, name: def.defendName ?? 'RELAY' } : null

    const support = def.support ?? []
    const waveCount = def.waves ?? (def.objective === 'defend' || def.objective === 'escort' ? 3 : 1)
    const objectiveWaves = splitIntoWaves(def.spawns, waveCount)
    const supportWaves = splitIntoWaves(support, waveCount)
    const waves: MissionWave[] = Array.from({ length: waveCount }, (_, i) => ({ objective: objectiveWaves[i] ?? [], support: supportWaves[i] ?? [] })).filter(
      (w) => w.objective.length + w.support.length > 0
    )

    const mission: MissionState = {
      set,
      index,
      def,
      timeLeft: def.timeLimit ?? null,
      remaining: def.spawns.reduce((n, sp) => n + sp.count, 0),
      pendingWaves: waves,
      waveTimer: WAVE_INTERVAL,
      difficulty,
      checkpoints: def.checkpoints ? this.checkpointRoute(def.checkpoints) : [],
      checkpointIndex: 0,
      convoyArrived: 0,
      convoyLost: 0,
      failReason: null
    }
    s.mission = mission

    this.spawnCivilians(def.civilians)
    if (def.convoy) this.spawnConvoy(def.convoy)
    this.spawnWave(mission.pendingWaves.shift())
    s.phase = 'briefing'
    s.phaseTimer = MISSION_INTRO_TIME
  }

  /** Build the district's dome unless we're already in it (or a test pinned the city). */
  private useDistrict(district: District): void {
    if (this.fixedCity || this.city.district === district) return
    this.city = generateCity(this.rng, district)
    this.index = new BuildingIndex(this.city.buildings)
    this.usedRoofs.clear()
  }

  private spawnWave(wave: MissionWave | undefined): void {
    if (!wave) return
    for (const sp of wave.objective) for (let i = 0; i < sp.count; i++) this.spawnEnemy(sp.kind, true)
    for (const sp of wave.support) for (let i = 0; i < sp.count; i++) this.spawnEnemy(sp.kind, false)
  }

  /** A route of rings over road intersections (always clear of buildings at any height). */
  private checkpointRoute(count: number): Vec3[] {
    const [lo, hi] = CHECKPOINT_ALT[this.city.district]
    const out: Vec3[] = []
    let i = 8
    let j = 11
    let prev: [number, number] = [0, -1]
    for (let k = 0; k < count; k++) {
      const dirs: [number, number][] = (
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ] as [number, number][]
      ).filter(([dx, dz]) => !(dx === -prev[0] && dz === -prev[1]))
      for (let tries = 0; tries < 12; tries++) {
        const [dx, dz] = dirs[Math.floor(this.rng() * dirs.length)]
        const step = 2 + Math.floor(this.rng() * 2)
        const ni = i + dx * step
        const nj = j + dz * step
        if (ni < 1 || nj < 1 || ni > GRID_BLOCKS - 1 || nj > GRID_BLOCKS - 1) continue
        i = ni
        j = nj
        prev = [dx, dz]
        break
      }
      out.push(v3(roadLine(i), randRange(this.rng, lo, hi), roadLine(j)))
    }
    return out
  }

  private updateCheckpoints(): void {
    const s = this.state
    const m = s.mission
    if (s.phase !== 'playing' || !s.ship.alive || m.checkpointIndex >= m.checkpoints.length) return
    if (distance(s.ship.pos, m.checkpoints[m.checkpointIndex]) < CHECKPOINT_RADIUS) {
      m.checkpointIndex += 1
      s.score += Math.round(100 * m.difficulty)
      this.events.push({ type: 'checkpoint' })
      this.flash(m.checkpointIndex === m.checkpoints.length ? 'ROUTE COMPLETE' : `CHECKPOINT ${m.checkpointIndex}/${m.checkpoints.length}`, 1.5)
    }
  }

  private objectiveComplete(): boolean {
    const m = this.state.mission
    const def = m.def
    if (m.remaining > 0 || m.pendingWaves.some((w) => w.objective.length > 0)) return false
    if (m.checkpointIndex < m.checkpoints.length) return false
    if (def.convoy) {
      const minimum = def.convoyMinimum ?? def.convoy
      if (m.convoyArrived + m.convoyLost < def.convoy || m.convoyArrived < minimum) return false
    }
    if (def.objective === 'defend' && m.pendingWaves.length > 0) return false
    return true
  }

  private updatePhase(dt: number): void {
    const s = this.state
    const m = s.mission
    s.phaseTimer -= dt

    switch (s.phase) {
      case 'briefing':
        if (s.phaseTimer <= 0) s.phase = 'playing'
        break
      case 'playing': {
        if (m.pendingWaves.length > 0) {
          m.waveTimer -= dt
          // Defend and escort waves keep coming on a timer; others follow as soon as the field clears.
          const fieldClear = !s.enemies.some((e) => e.hostile && e.kind !== 'turret' && e.kind !== 'depot')
          if (m.waveTimer <= 0 || fieldClear) {
            this.spawnWave(m.pendingWaves.shift())
            m.waveTimer = WAVE_INTERVAL
          }
        }
        if (m.timeLeft !== null) {
          m.timeLeft = Math.max(0, m.timeLeft - dt)
          if (m.timeLeft === 0 && !this.objectiveComplete()) return this.failMission('OUT OF TIME')
        }
        if (s.beacon && s.beacon.hp <= 0) return this.failMission(`${s.beacon.name} DESTROYED`)
        const def = m.def
        if (def.convoy && m.convoyLost > def.convoy - (def.convoyMinimum ?? def.convoy)) return this.failMission('CONVOY LOST')
        if (this.objectiveComplete()) {
          const timeBonus = m.timeLeft !== null ? Math.floor(m.timeLeft) * 10 : 0
          s.score += Math.round((SCORE_MISSION_BONUS + timeBonus) * m.difficulty)
          s.phase = 'complete'
          s.phaseTimer = MISSION_COMPLETE_TIME
          s.projectiles = s.projectiles.filter((p) => p.owner === 'player')
        }
        break
      }
      case 'complete':
        if (s.phaseTimer <= 0) {
          const last = m.index >= missionList(m.set).length - 1
          if (last || m.set === 'training') s.phase = 'victory'
          else this.loadMission(m.set, m.index + 1)
        }
        break
      case 'failed':
        if (s.phaseTimer <= 0) s.phase = 'gameOver'
        break
      case 'respawn':
        if (s.phaseTimer <= 0) {
          s.ship = { ...freshShip(), missiles: Math.max(SHIP_START_MISSILES / 2, s.ship.missiles) }
          s.phase = 'playing'
        }
        break
    }
  }

  private failMission(reason: string): void {
    const s = this.state
    s.phase = 'failed'
    s.phaseTimer = MISSION_COMPLETE_TIME
    s.mission.failReason = reason
    this.flash(reason, MISSION_COMPLETE_TIME)
  }

  private flash(message: string, seconds = 2): void {
    this.state.message = message
    this.state.messageTimer = seconds
  }

  // ---------------------------------------------------------------- ship

  private updateShip(dt: number, input: InputState, cycle: boolean): void {
    const ship = this.state.ship
    ship.yaw += clamp(input.yaw, -1, 1) * SHIP_YAW_RATE * dt
    const fwd = forwardFromYaw(ship.yaw)
    const right = rightFromYaw(ship.yaw)
    const accel = add(
      add(scale(fwd, clamp(input.forward, -1, 1) * SHIP_ACCEL), scale(right, clamp(input.strafe, -1, 1) * SHIP_STRAFE_ACCEL)),
      v3(0, clamp(input.lift, -1, 1) * SHIP_LIFT_ACCEL, 0)
    )
    ship.vel = scale(add(ship.vel, scale(accel, dt)), Math.exp(-SHIP_DRAG * dt))
    ship.pos = add(ship.pos, scale(ship.vel, dt))

    // Visual attitude eases toward what the stick is asking for.
    const ease = 1 - Math.exp(-6 * dt)
    ship.bank += (-input.strafe * 0.45 - input.yaw * 0.3 - ship.bank) * ease
    ship.pitch += (-input.forward * 0.22 - ship.pitch) * ease

    this.collideShip()
    ship.cannonCooldown = Math.max(0, ship.cannonCooldown - dt)
    ship.missileCooldown = Math.max(0, ship.missileCooldown - dt)
    ship.hitFlash = Math.max(0, ship.hitFlash - dt)

    this.updateTargeting(cycle)
    if (input.fireCannon && ship.cannonCooldown === 0) this.fireCannon()
    if (input.fireMissile && ship.missileCooldown === 0 && ship.missiles > 0) this.fireMissile()
  }

  private collideShip(): void {
    const ship = this.state.ship
    const clampAxis = (axis: 'x' | 'z'): void => {
      if (Math.abs(ship.pos[axis]) > BOUNDS) {
        ship.pos[axis] = Math.sign(ship.pos[axis]) * BOUNDS
        ship.vel[axis] = 0
      }
    }
    clampAxis('x')
    clampAxis('z')
    if (ship.pos.y > DOME_CEILING) {
      ship.pos.y = DOME_CEILING
      ship.vel.y = Math.min(0, ship.vel.y)
    }
    if (ship.pos.y < MIN_ALTITUDE) {
      this.impact(-ship.vel.y)
      ship.pos.y = MIN_ALTITUDE
      ship.vel.y = Math.abs(ship.vel.y) * 0.3
    }
    for (const b of this.index.near(ship.pos.x, ship.pos.z, SHIP_RADIUS + 2)) {
      const hit = resolveSphereBuilding(ship.pos, SHIP_RADIUS, b)
      if (!hit) continue
      ship.pos = hit.pos
      const into = -dot(ship.vel, hit.normal)
      if (into > 0) {
        ship.vel = add(ship.vel, scale(hit.normal, into * 1.3)) // remove inbound speed plus a little bounce
        this.impact(into)
      }
    }
  }

  private impact(speed: number): void {
    if (speed < COLLISION_MIN_SPEED) return
    this.damageShip((speed - COLLISION_MIN_SPEED) * COLLISION_DAMAGE_PER_SPEED + 3)
    this.events.push({ type: 'spark', pos: clone(this.state.ship.pos) })
  }

  private damageShip(amount: number): void {
    const s = this.state
    const ship = s.ship
    if (!ship.alive || s.phase !== 'playing') return
    ship.hull = Math.max(0, ship.hull - amount)
    ship.hitFlash = 0.25
    this.events.push({ type: 'hit' })
    if (ship.hull === 0) {
      ship.alive = false
      ship.vel = v3()
      this.events.push({ type: 'explosion', pos: clone(ship.pos), size: 3 })
      s.lives -= 1
      if (s.lives <= 0) {
        this.failMission('GUNSHIP LOST')
        return
      }
      s.phase = 'respawn'
      s.phaseTimer = RESPAWN_TIME
      this.flash('GUNSHIP DOWN', RESPAWN_TIME)
    }
  }

  private targetable(e: Enemy): boolean {
    return e.hostile && e.hp > 0
  }

  private updateTargeting(cycle: boolean): void {
    const ship = this.state.ship
    const enemies = this.state.enemies
    let target = enemies.find((e) => e.id === ship.targetId && this.targetable(e)) ?? null
    if (target && distance(target.pos, ship.pos) > LOCK_RANGE * 1.6) target = null

    if (cycle) {
      const candidates = enemies
        .filter((e) => this.targetable(e) && distance(e.pos, ship.pos) < LOCK_RANGE * 1.6)
        .sort((a, b) => distance(a.pos, ship.pos) - distance(b.pos, ship.pos))
      if (candidates.length > 0) {
        const i = target ? candidates.findIndex((e) => e.id === target?.id) : -1
        target = candidates[(i + 1) % candidates.length]
      }
    }

    if (!target) {
      // Auto-acquire whatever hostile is closest to the nose.
      const fwd = forwardFromYaw(ship.yaw)
      let best = -Infinity
      for (const e of enemies) {
        if (!this.targetable(e)) continue
        const to = sub(e.pos, ship.pos)
        const d = length(to)
        if (d > LOCK_RANGE) continue
        const facing = dot(normalize(v3(to.x, 0, to.z)), fwd)
        if (facing < LOCK_CONE) continue
        const scoreVal = facing - d / LOCK_RANGE
        if (scoreVal > best) {
          best = scoreVal
          target = e
        }
      }
    }

    ship.targetId = target ? target.id : null
    const wasLocked = ship.locked
    ship.locked = false
    if (target) {
      const to = sub(target.pos, ship.pos)
      const flat = normalize(v3(to.x, 0, to.z))
      const reach = LOCK_RANGE + ENEMY_RADIUS[target.kind]
      ship.locked = length(to) < reach && dot(flat, forwardFromYaw(ship.yaw)) >= LOCK_CONE && this.index.lineOfSight(ship.pos, target.pos)
    }
    if (ship.locked && !wasLocked) this.events.push({ type: 'lock' })
  }

  private lockedTarget(): Enemy | null {
    const ship = this.state.ship
    if (!ship.locked) return null
    return this.state.enemies.find((e) => e.id === ship.targetId) ?? null
  }

  private fireCannon(): void {
    const ship = this.state.ship
    ship.cannonCooldown = CANNON_COOLDOWN
    const fwd = forwardFromYaw(ship.yaw)
    let dir = fwd
    const target = this.lockedTarget()
    if (target) {
      // Aim assist: lead the locked target.
      const t = distance(target.pos, ship.pos) / CANNON_SPEED
      dir = normalize(sub(add(target.pos, scale(target.vel, t)), ship.pos))
    }
    const side = Math.floor(this.state.time / CANNON_COOLDOWN) % 2 === 0 ? 1.8 : -1.8
    const muzzle = add(add(ship.pos, scale(rightFromYaw(ship.yaw), side)), scale(fwd, 4))
    this.addProjectile('cannon', 'player', muzzle, add(scale(dir, CANNON_SPEED), ship.vel), CANNON_LIFE, null)
  }

  private fireMissile(): void {
    const ship = this.state.ship
    ship.missileCooldown = MISSILE_COOLDOWN
    ship.missiles -= 1
    const fwd = forwardFromYaw(ship.yaw)
    const target = this.lockedTarget()
    const pos = add(add(ship.pos, scale(fwd, 4)), v3(0, -1.5, 0))
    this.addProjectile('missile', 'player', pos, add(scale(fwd, MISSILE_SPEED), scale(ship.vel, 0.5)), MISSILE_LIFE, target?.id ?? null)
  }

  private addProjectile(kind: Projectile['kind'], owner: Projectile['owner'], pos: Vec3, vel: Vec3, life: number, targetId: number | null): void {
    this.state.projectiles.push({ id: this.nextId++, kind, owner, pos, vel, life, targetId })
    this.events.push({ type: 'shot', kind, owner })
  }

  // ---------------------------------------------------------------- spawning

  private spawnCivilians(count: number): void {
    for (let i = 0; i < count; i++) this.spawnEnemy('civilian', false)
  }

  private randomRoadPath(): RoadPath {
    const fromI = Math.floor(this.rng() * (GRID_BLOCKS + 1))
    const fromJ = Math.floor(this.rng() * (GRID_BLOCKS + 1))
    const [toI, toJ] = this.nextIntersection(fromI, fromJ, -1, -1)
    return { fromI, fromJ, toI, toJ, t: this.rng() }
  }

  /** Pick a neighbouring intersection, avoiding a U-turn unless it's the only way out. */
  private nextIntersection(i: number, j: number, prevI: number, prevJ: number): [number, number] {
    const options: [number, number][] = (
      [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1]
      ] as [number, number][]
    ).filter(([a, b]) => a >= 0 && b >= 0 && a <= GRID_BLOCKS && b <= GRID_BLOCKS)
    const forward = options.filter(([a, b]) => !(a === prevI && b === prevJ))
    const pool = forward.length > 0 ? forward : options
    return pool[Math.floor(this.rng() * pool.length)]
  }

  /**
   * The convoy's road: in from the west edge, along a row to mid-town, across to another row,
   * and out the east edge. Vehicles line up nose to tail at the start.
   */
  private spawnConvoy(count: number): void {
    const j0 = 2 + Math.floor(this.rng() * 5)
    const j1 = GRID_BLOCKS - 2 - Math.floor(this.rng() * 5)
    const turnAt = 6 + Math.floor(this.rng() * 5)
    const route: [number, number][] = []
    for (let i = 0; i <= turnAt; i++) route.push([i, j0])
    for (let j = j0 + 1; j <= j1; j++) route.push([turnAt, j])
    for (let i = turnAt + 1; i <= GRID_BLOCKS; i++) route.push([i, j1])
    for (let k = 0; k < count; k++) {
      // Lead vehicle furthest along; each follower half a block behind.
      const progress = (count - 1 - k) * 0.5
      const seg = Math.floor(progress)
      const e = this.makeEnemy('convoy', false)
      e.route = route
      e.routeIndex = seg + 1
      e.road = { fromI: route[seg][0], fromJ: route[seg][1], toI: route[seg + 1][0], toJ: route[seg + 1][1], t: progress - seg }
      this.placeOnRoad(e)
      this.state.enemies.push(e)
    }
  }

  private farPoint(minDist: number, around: Vec3): Vec3 {
    for (let tries = 0; tries < 30; tries++) {
      const p = v3(roadLine(Math.floor(this.rng() * (GRID_BLOCKS + 1))), randRange(this.rng, 120, 230), roadLine(Math.floor(this.rng() * (GRID_BLOCKS + 1))))
      if (distance(p, around) >= minDist && !this.index.pointBlocked(p)) return p
    }
    return v3(-SPAWN_POINT.x, 200, -SPAWN_POINT.z)
  }

  private makeEnemy(kind: EnemyKind, objective: boolean): Enemy {
    const stats = ENEMY_STATS[kind]
    const friendly = kind === 'civilian' || kind === 'convoy'
    const hpScale = friendly ? 1 : this.state.mission.difficulty
    return {
      id: this.nextId++,
      kind,
      pos: v3(),
      vel: v3(),
      yaw: 0,
      hp: stats.hp * hpScale,
      maxHp: stats.hp * hpScale,
      fireCooldown: randRange(this.rng, 1, Math.min(stats.fireInterval, 4) + 2),
      specialTimer: randRange(this.rng, 3, 6),
      hostile: !friendly,
      objective,
      road: null,
      route: null,
      routeIndex: 0,
      orbitSign: randChance(this.rng, 0.5) ? 1 : -1,
      hue: this.rng()
    }
  }

  private spawnEnemy(kind: HostileKind | 'civilian', objective: boolean): Enemy {
    const s = this.state
    const e = this.makeEnemy(kind, objective)
    if (kind === 'civilian' || kind === 'runner' || kind === 'tank') {
      e.road = this.randomRoadPath()
      this.placeOnRoad(e)
    } else if (kind === 'turret' || kind === 'depot') {
      const roof = this.pickRoof()
      e.pos = v3((roof.minX + roof.maxX) / 2, roof.height + (kind === 'turret' ? 3 : 4), (roof.minZ + roof.maxZ) / 2)
    } else if (kind === 'carrier') {
      e.pos = v3(CARRIER_ORBIT, CARRIER_ALTITUDE, 0)
      e.specialTimer = 4
    } else {
      // Fliers arrive from a distance: around the defended site, the convoy, or the gunship.
      const convoyLead = s.enemies.find((c) => c.kind === 'convoy' && c.hp > 0)
      if (s.beacon) e.pos = this.ringPoint(s.beacon.pos, 450, 650)
      else if (convoyLead) e.pos = this.ringPoint(convoyLead.pos, 420, 620)
      else e.pos = this.farPoint(450, s.ship.pos)
    }
    s.enemies.push(e)
    return e
  }

  private ringPoint(center: Vec3, minR: number, maxR: number): Vec3 {
    for (let tries = 0; tries < 30; tries++) {
      const a = this.rng() * Math.PI * 2
      const r = randRange(this.rng, minR, maxR)
      const p = v3(clamp(center.x + Math.cos(a) * r, -CITY_HALF, CITY_HALF), randRange(this.rng, 140, 240), clamp(center.z + Math.sin(a) * r, -CITY_HALF, CITY_HALF))
      if (!this.index.pointBlocked(p)) return p
    }
    return v3(center.x, 250, center.z - minR)
  }

  private pickRoof(): Building {
    const roofs = this.city.buildings.filter((b) => b.roof && b.maxX - b.minX > 10 && b.maxZ - b.minZ > 10)
    const minH = MIN_ROOF[this.city.district]
    const tall = roofs.filter((b) => b.height > minH && b.height < DOME_CEILING - 40 && !this.usedRoofs.has(b))
    const pool = tall.length > 0 ? tall : roofs.length > 0 ? roofs : this.city.buildings
    if (pool.length === 0) return { minX: -5, maxX: 5, minZ: -5, maxZ: 5, base: 0, height: 0, hue: 0, style: 'office', roof: true }
    const roof = pool[Math.floor(this.rng() * pool.length)]
    this.usedRoofs.add(roof)
    return roof
  }

  private placeOnRoad(e: Enemy): void {
    const r = e.road
    if (!r) return
    const ax = roadLine(r.fromI)
    const az = roadLine(r.fromJ)
    const bx = roadLine(r.toI)
    const bz = roadLine(r.toJ)
    const dir = normalize(v3(bx - ax, 0, bz - az))
    const lane = v3(-dir.z, 0, dir.x) // right-hand side of travel
    e.pos = v3(ax + (bx - ax) * r.t + lane.x * 6, CAR_HEIGHT, az + (bz - az) * r.t + lane.z * 6)
    e.yaw = Math.atan2(-dir.x, -dir.z)
    e.vel = scale(dir, ENEMY_STATS[e.kind].speed)
  }

  // ---------------------------------------------------------------- enemy behaviour

  private updateEnemies(dt: number, hostilesActive: boolean): void {
    const s = this.state
    for (const e of s.enemies) {
      if (e.hp <= 0) continue
      if (e.road) this.driveRoad(e, dt)
      else if (e.kind === 'bomber') this.flyBomber(e, dt)
      else if (FLIERS.has(e.kind)) this.flyDrone(e, dt)
      else if (e.kind === 'carrier') this.flyCarrier(e, dt, hostilesActive)
      else if (e.kind === 'turret') {
        const to = sub(s.ship.pos, e.pos)
        e.yaw = Math.atan2(-to.x, -to.z)
      }
      if (hostilesActive && e.hostile) this.enemyFire(e, dt)
    }
    s.enemies = s.enemies.filter((e) => e.hp > 0)
  }

  private driveRoad(e: Enemy, dt: number): void {
    const r = e.road
    if (!r) return
    const speed = ENEMY_STATS[e.kind].speed * (e.kind === 'runner' ? this.state.mission.difficulty ** 0.3 : 1)
    r.t += (speed * dt) / BLOCK_SIZE
    while (r.t >= 1) {
      r.t -= 1
      let next: [number, number]
      if (e.route) {
        e.routeIndex += 1
        if (e.routeIndex >= e.route.length) {
          this.convoyArrived(e)
          return
        }
        next = e.route[e.routeIndex]
      } else {
        next = this.nextIntersection(r.toI, r.toJ, r.fromI, r.fromJ)
      }
      r.fromI = r.toI
      r.fromJ = r.toJ
      r.toI = next[0]
      r.toJ = next[1]
    }
    this.placeOnRoad(e)
  }

  private convoyArrived(e: Enemy): void {
    const m = this.state.mission
    e.hp = 0 // leaves the map; not a loss
    e.road = null
    if (this.state.phase !== 'playing' && this.state.phase !== 'respawn') {
      return
    }
    m.convoyArrived += 1
    this.events.push({ type: 'convoy', outcome: 'arrived' })
    this.flash(`CONVOY ARRIVED ${m.convoyArrived}/${m.def.convoyMinimum ?? m.def.convoy ?? 0}`, 1.8)
  }

  /** What a raider is after: the defended site, the convoy, or (by default and when close) the gunship. */
  private raiderGoal(e: Enemy): Vec3 {
    const s = this.state
    const shipClose = s.ship.alive && distance(e.pos, s.ship.pos) < 220
    if (!shipClose || e.kind === 'bomber') {
      if (s.beacon && s.beacon.hp > 0) return add(s.beacon.pos, v3(0, BEACON_HEIGHT * 0.7, 0))
      let best: Enemy | null = null
      for (const c of s.enemies) {
        if (c.kind !== 'convoy' || c.hp <= 0) continue
        if (!best || distance(c.pos, e.pos) < distance(best.pos, e.pos)) best = c
      }
      if (best) return best.pos
    }
    return s.ship.pos
  }

  private flyDrone(e: Enemy, dt: number): void {
    const stats = ENEMY_STATS[e.kind]
    const goal = this.raiderGoal(e)
    const radius = e.kind === 'interceptor' ? 110 : e.kind === 'gunship' ? 190 : 160
    const angle = this.state.time * (e.kind === 'interceptor' ? 0.8 : 0.45) * e.orbitSign + e.id
    const desired = v3(goal.x + Math.cos(angle) * radius, Math.max(goal.y + (e.kind === 'gunship' ? 45 : 25), 60), goal.z + Math.sin(angle) * radius)
    this.steer(e, desired, stats.speed, dt)
    const to = sub(goal, e.pos)
    e.yaw = Math.atan2(-to.x, -to.z)
  }

  /** Bombers make wide, slow circles over their target and pound it. */
  private flyBomber(e: Enemy, dt: number): void {
    const goal = this.raiderGoal(e)
    const angle = this.state.time * 0.3 * e.orbitSign + e.id
    const desired = v3(goal.x + Math.cos(angle) * 70, Math.max(goal.y + 70, 90), goal.z + Math.sin(angle) * 70)
    this.steer(e, desired, ENEMY_STATS.bomber.speed, dt)
    if (length(e.vel) > 1) e.yaw = Math.atan2(-e.vel.x, -e.vel.z)
  }

  /** The carrier circles the shipyard and launches drones until it's destroyed. */
  private flyCarrier(e: Enemy, dt: number, active: boolean): void {
    const angle = this.state.time * (ENEMY_STATS.carrier.speed / CARRIER_ORBIT) + e.id
    const desired = v3(Math.cos(angle) * CARRIER_ORBIT, CARRIER_ALTITUDE, Math.sin(angle) * CARRIER_ORBIT)
    const prev = clone(e.pos)
    e.pos = add(e.pos, scale(sub(desired, e.pos), 1 - Math.exp(-0.8 * dt)))
    e.vel = scale(sub(e.pos, prev), 1 / Math.max(dt, 1e-6))
    if (length(e.vel) > 0.5) e.yaw = Math.atan2(-e.vel.x, -e.vel.z)
    if (!active) return
    e.specialTimer -= dt
    if (e.specialTimer > 0) return
    e.specialTimer = CARRIER_LAUNCH_INTERVAL / this.state.mission.difficulty ** 0.5
    const launched = this.state.enemies.filter((d) => d.kind === 'drone' && !d.objective && d.hp > 0).length
    for (let i = 0; i < 2 && launched + i < CARRIER_MAX_DRONES; i++) {
      const d = this.makeEnemy('drone', false)
      d.pos = add(e.pos, v3((i === 0 ? -1 : 1) * 20, -12, 0))
      this.state.enemies.push(d)
    }
    this.flash('CARRIER LAUNCHING DRONES', 1.5)
  }

  private steer(e: Enemy, desired: Vec3, speed: number, dt: number): void {
    const want = scale(normalize(sub(desired, e.pos)), speed)
    e.vel = add(e.vel, scale(sub(want, e.vel), 1 - Math.exp(-2 * dt)))
    // Climb over anything in the way.
    if (this.index.pointBlocked(add(e.pos, scale(e.vel, 0.8)))) e.vel.y += 160 * dt
    e.pos = add(e.pos, scale(e.vel, dt))
    for (const b of this.index.near(e.pos.x, e.pos.z, 10)) {
      const hit = resolveSphereBuilding(e.pos, ENEMY_RADIUS[e.kind], b)
      if (hit) {
        e.pos = hit.pos
        e.vel.y = Math.max(e.vel.y, 30)
      }
    }
    e.pos.y = clamp(e.pos.y, MIN_ALTITUDE + 10, DOME_CEILING)
  }

  private enemyFire(e: Enemy, dt: number): void {
    const s = this.state
    const stats = ENEMY_STATS[e.kind]
    if (!Number.isFinite(stats.fireInterval)) return

    // Gunships also carry homing rockets aimed at the player.
    if (e.kind === 'gunship' && s.ship.alive) {
      e.specialTimer -= dt
      if (e.specialTimer <= 0) {
        e.specialTimer = randRange(this.rng, 4.5, 6.5) / s.mission.difficulty ** 0.5
        const d = distance(e.pos, s.ship.pos)
        if (d < 520 && this.index.lineOfSight(e.pos, s.ship.pos)) {
          const dir = normalize(sub(s.ship.pos, e.pos))
          this.addProjectile('rocket', 'enemy', add(e.pos, scale(dir, 10)), scale(dir, ROCKET_SPEED), ROCKET_LIFE, null)
        }
      }
    }

    e.fireCooldown -= dt
    if (e.fireCooldown > 0) return
    e.fireCooldown = (stats.fireInterval / s.mission.difficulty) * randRange(this.rng, 0.8, 1.3)

    // Raiders shoot whatever they're after; ground units, turrets and the carrier shoot at you.
    const goal = FLIERS.has(e.kind) ? this.raiderGoal(e) : s.ship.pos
    const aimingAtShip = goal === s.ship.pos
    if (aimingAtShip && !s.ship.alive) return
    const d = distance(goal, e.pos)
    if (d > stats.range + ENEMY_RADIUS[e.kind] || !this.index.lineOfSight(e.pos, goal)) return
    const lead = aimingAtShip ? scale(s.ship.vel, (d / ENEMY_BOLT_SPEED) * 0.6) : v3()
    const shots = e.kind === 'carrier' ? 3 : e.kind === 'gunship' ? 2 : 1
    for (let i = 0; i < shots; i++) {
      const spread = v3(randRange(this.rng, -6, 6), randRange(this.rng, -4, 4), randRange(this.rng, -6, 6))
      const dir = normalize(sub(add(add(goal, lead), spread), e.pos))
      this.addProjectile('bolt', 'enemy', add(e.pos, scale(dir, ENEMY_RADIUS[e.kind] + 1)), scale(dir, ENEMY_BOLT_SPEED), ENEMY_BOLT_LIFE, null)
    }
  }

  private damageEnemy(e: Enemy, amount: number): void {
    const s = this.state
    if (e.hp <= 0) return
    e.hp -= amount
    this.events.push({ type: 'spark', pos: clone(e.pos) })
    if (e.hp > 0) return
    const size = e.kind === 'carrier' ? 6 : e.kind === 'civilian' || e.kind === 'convoy' ? 1.2 : e.kind === 'depot' ? 2.4 : 1.6
    this.events.push({ type: 'explosion', pos: clone(e.pos), size })
    if (e.kind === 'civilian') {
      s.score = Math.max(0, s.score - SCORE_CIVILIAN_PENALTY)
      this.flash(`CIVILIAN HIT  -${SCORE_CIVILIAN_PENALTY}`)
      this.events.push({ type: 'civilianHit' })
      return
    }
    if (e.kind === 'convoy') {
      s.mission.convoyLost += 1
      this.events.push({ type: 'convoy', outcome: 'lost' })
      this.flash('CONVOY VEHICLE LOST', 1.8)
      return
    }
    s.score += Math.round(ENEMY_STATS[e.kind].score * s.mission.difficulty)
    if (e.objective) s.mission.remaining = Math.max(0, s.mission.remaining - 1)
    if (e.kind === 'carrier') {
      // Its drones go down with it.
      for (const d of s.enemies) if (d.kind === 'drone' && !d.objective && d.hp > 0) this.damageEnemy(d, d.hp)
    }
    if (randChance(this.rng, PICKUP_DROP_CHANCE)) {
      const kind = s.ship.hull < SHIP_MAX_HULL * 0.6 || randChance(this.rng, 0.4) ? 'hull' : 'missiles'
      const pos = v3(e.pos.x, Math.max(e.pos.y, 20), e.pos.z)
      s.pickups.push({ id: this.nextId++, kind, pos, life: PICKUP_LIFE })
    }
  }

  // ---------------------------------------------------------------- projectiles & pickups

  private updateProjectiles(dt: number): void {
    const s = this.state
    const survivors: Projectile[] = []
    for (const p of s.projectiles) {
      p.life -= dt
      if (p.kind === 'missile' && p.targetId !== null) {
        const target = s.enemies.find((e) => e.id === p.targetId && e.hp > 0)
        if (target) {
          const speed = length(p.vel)
          const dir = rotateToward(normalize(p.vel), normalize(sub(target.pos, p.pos)), MISSILE_TURN_RATE * dt)
          p.vel = scale(dir, Math.max(speed, MISSILE_SPEED))
        }
      } else if (p.kind === 'rocket' && s.ship.alive) {
        const dir = rotateToward(normalize(p.vel), normalize(sub(s.ship.pos, p.pos)), ROCKET_TURN_RATE * dt)
        p.vel = scale(dir, ROCKET_SPEED)
      }
      const from = p.pos
      p.pos = add(p.pos, scale(p.vel, dt))
      if (p.life <= 0) continue
      if (p.pos.y <= 0 || this.index.pointBlocked(p.pos)) {
        const big = p.kind === 'missile' || p.kind === 'rocket'
        this.events.push(big ? { type: 'explosion', pos: clone(p.pos), size: 0.8 } : { type: 'spark', pos: clone(p.pos) })
        continue
      }
      if (this.resolveHit(p, from)) continue
      survivors.push(p)
    }
    s.projectiles = survivors
  }

  /** Returns true when the projectile struck something and should be removed. */
  private resolveHit(p: Projectile, from: Vec3): boolean {
    const s = this.state
    if (p.owner === 'player') {
      for (const e of s.enemies) {
        if (e.hp <= 0 || e.kind === 'convoy') continue // no friendly fire on the convoy
        const r = ENEMY_RADIUS[e.kind] + (p.kind === 'missile' ? 3 : 1)
        if (segmentSphere(from, p.pos, e.pos, r)) {
          this.damageEnemy(e, p.kind === 'missile' ? MISSILE_DAMAGE : CANNON_DAMAGE)
          if (p.kind === 'missile') this.events.push({ type: 'explosion', pos: clone(p.pos), size: 0.8 })
          return true
        }
      }
      return false
    }
    const damage = p.kind === 'rocket' ? ROCKET_DAMAGE : ENEMY_BOLT_DAMAGE
    if (s.ship.alive && segmentSphere(from, p.pos, s.ship.pos, SHIP_RADIUS + 1)) {
      this.damageShip(damage)
      this.events.push(p.kind === 'rocket' ? { type: 'explosion', pos: clone(p.pos), size: 0.9 } : { type: 'spark', pos: clone(p.pos) })
      return true
    }
    for (const c of s.enemies) {
      if (c.kind !== 'convoy' || c.hp <= 0) continue
      if (segmentSphere(from, p.pos, c.pos, ENEMY_RADIUS.convoy + 1)) {
        this.damageEnemy(c, damage)
        return true
      }
    }
    const b = s.beacon
    if (b && b.hp > 0 && p.pos.y < BEACON_HEIGHT && Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) < BEACON_RADIUS) {
      b.hp = Math.max(0, b.hp - damage)
      this.events.push({ type: 'spark', pos: clone(p.pos) })
      if (b.hp === 0) this.events.push({ type: 'explosion', pos: add(b.pos, v3(0, BEACON_HEIGHT / 2, 0)), size: 4 })
      return true
    }
    return false
  }

  private updatePickups(dt: number): void {
    const s = this.state
    const ship = s.ship
    s.pickups = s.pickups.filter((pk: Pickup) => {
      pk.life -= dt
      if (pk.life <= 0) return false
      if (ship.alive && distance(pk.pos, ship.pos) < PICKUP_RADIUS + SHIP_RADIUS) {
        if (pk.kind === 'hull') ship.hull = Math.min(SHIP_MAX_HULL, ship.hull + PICKUP_HULL_AMOUNT)
        else ship.missiles = Math.min(SHIP_MAX_MISSILES, ship.missiles + PICKUP_MISSILE_AMOUNT)
        this.events.push({ type: 'pickup', kind: pk.kind })
        this.flash(pk.kind === 'hull' ? 'HULL REPAIRED' : 'MISSILES RELOADED', 1.5)
        return false
      }
      return true
    })
  }
}

/** Split a mission's spawn list into roughly equal waves. */
export function splitIntoWaves(spawns: MissionSpawn[], waves: number): MissionSpawn[][] {
  const out: MissionSpawn[][] = Array.from({ length: waves }, () => [])
  for (const sp of spawns) {
    for (let w = 0; w < waves; w++) {
      const count = Math.floor(sp.count / waves) + (w < sp.count % waves ? 1 : 0)
      if (count > 0) out[w].push({ kind: sp.kind, count })
    }
  }
  return out
}

/** Does the segment a→b pass within r of centre c? */
export function segmentSphere(a: Vec3, b: Vec3, c: Vec3, r: number): boolean {
  const ab = sub(b, a)
  const lenSq = dot(ab, ab)
  const t = lenSq > 0 ? clamp(dot(sub(c, a), ab) / lenSq, 0, 1) : 0
  const closest = add(a, scale(ab, t))
  return distance(closest, c) < r
}
