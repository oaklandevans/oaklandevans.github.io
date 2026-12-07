import type { Rng } from './rng'
import { defaultRng, randChance, randRange } from './rng'
import type { Vec3 } from './vec3'
import {
  add,
  clamp,
  clone,
  distance,
  dot,
  forwardFromYaw,
  length,
  normalize,
  rightFromYaw,
  rotateToward,
  scale,
  sub,
  v3
} from './vec3'
import type { Building, City, District } from './city'
import { BuildingIndex, RELAY_BLOCK, generateCity, resolveSphereBuilding, roadLine } from './city'
import { ENEMY_STATS, missionFor } from './missions'
import type {
  Enemy,
  EnemyKind,
  GameEvent,
  GameState,
  InputState,
  MissionSpawn,
  MissionState,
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
  CAR_HEIGHT,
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
  START_LIVES
} from './constants'

export const SPAWN_POINT: Vec3 = v3(roadLine(8), 140, roadLine(13))
export const BEACON_POS: Vec3 = v3(roadLine(RELAY_BLOCK.i) + BLOCK_SIZE / 2, 0, roadLine(RELAY_BLOCK.j) + BLOCK_SIZE / 2)
export const BEACON_HEIGHT = 70
const BEACON_RADIUS = 10
const WAVE_INTERVAL = 22
const BOUNDS = CITY_HALF + 60

export const ENEMY_RADIUS: Record<EnemyKind, number> = {
  drone: 6,
  interceptor: 6,
  turret: 7,
  runner: 5,
  civilian: 4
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

  constructor(options: EngineOptions = {}) {
    this.rng = options.rng ?? defaultRng
    this.fixedCity = !!options.city
    this.city = options.city ?? generateCity(this.rng, 'core')
    this.index = new BuildingIndex(this.city.buildings)
    this.state = this.initialState()
  }

  private initialState(): GameState {
    const { def, difficulty } = missionFor(0)
    return {
      phase: 'ready',
      phaseTimer: 0,
      ship: freshShip(),
      enemies: [],
      projectiles: [],
      pickups: [],
      beacon: null,
      mission: { index: 0, def, timeLeft: null, remaining: 0, pendingWaves: [], waveTimer: 0, difficulty },
      score: 0,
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

  start(): void {
    this.state = this.initialState()
    this.state.score = 0
    this.state.lives = START_LIVES
    this.loadMission(0)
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

    if (s.phase === 'gameOver' || s.phase === 'ready') {
      this.updateEnemies(dt, false)
      return
    }

    const cycle = input.cycleTarget && !this.prevCycle
    this.prevCycle = input.cycleTarget

    if (s.ship.alive) this.updateShip(dt, input, cycle)
    const hostilesActive = s.phase === 'playing'
    this.updateEnemies(dt, hostilesActive)
    this.updateProjectiles(dt)
    this.updatePickups(dt)
    this.updatePhase(dt)
  }

  // ---------------------------------------------------------------- missions

  private loadMission(index: number): void {
    const s = this.state
    const { def, difficulty } = missionFor(index)
    this.useDistrict(def.district)
    s.enemies = []
    s.projectiles = []
    s.pickups = []
    this.usedRoofs.clear()
    s.ship = { ...freshShip(), missiles: Math.max(SHIP_START_MISSILES, s.ship.missiles) }
    s.beacon = def.defend ? { pos: clone(BEACON_POS), hp: 300, maxHp: 300 } : null

    const total = def.spawns.reduce((n, sp) => n + sp.count, 0)
    const mission: MissionState = {
      index,
      def,
      timeLeft: def.timeLimit ?? null,
      remaining: total,
      pendingWaves: [],
      waveTimer: 0,
      difficulty
    }
    s.mission = mission

    this.spawnCivilians(def.civilians)
    if (def.defend) {
      mission.pendingWaves = splitIntoWaves(def.spawns, 3)
      this.spawnWave(mission.pendingWaves.shift() ?? [])
      mission.waveTimer = WAVE_INTERVAL
    } else {
      this.spawnWave(def.spawns)
    }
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

  private spawnWave(spawns: MissionSpawn[]): void {
    for (const sp of spawns) for (let i = 0; i < sp.count; i++) this.spawnEnemy(sp.kind, true)
  }

  private updatePhase(dt: number): void {
    const s = this.state
    const m = s.mission
    s.phaseTimer -= dt

    switch (s.phase) {
      case 'briefing':
        if (s.phaseTimer <= 0) s.phase = 'playing'
        break
      case 'playing':
        if (m.pendingWaves.length > 0) {
          m.waveTimer -= dt
          if (m.waveTimer <= 0) {
            this.spawnWave(m.pendingWaves.shift() ?? [])
            m.waveTimer = WAVE_INTERVAL
          }
        }
        if (m.timeLeft !== null) {
          m.timeLeft = Math.max(0, m.timeLeft - dt)
          if (m.timeLeft === 0 && m.remaining > 0) return this.failMission('OUT OF TIME')
        }
        if (s.beacon && s.beacon.hp <= 0) return this.failMission('RELAY DESTROYED')
        if (m.remaining <= 0) {
          const timeBonus = m.timeLeft !== null ? Math.floor(m.timeLeft) * 10 : 0
          s.score += Math.round((SCORE_MISSION_BONUS + timeBonus) * m.difficulty)
          s.phase = 'complete'
          s.phaseTimer = MISSION_COMPLETE_TIME
          s.projectiles = s.projectiles.filter((p) => p.owner === 'player')
        }
        break
      case 'complete':
        if (s.phaseTimer <= 0) this.loadMission(m.index + 1)
        break
      case 'failed':
        if (s.phaseTimer <= 0) {
          if (s.lives <= 0) s.phase = 'gameOver'
          else this.loadMission(m.index)
        }
        break
      case 'respawn':
        if (s.phaseTimer <= 0) {
          if (s.lives <= 0) {
            s.phase = 'gameOver'
          } else {
            s.ship = { ...freshShip(), missiles: Math.max(SHIP_START_MISSILES / 2, s.ship.missiles) }
            s.phase = 'playing'
          }
        }
        break
    }
  }

  private failMission(reason: string): void {
    const s = this.state
    s.lives -= 1
    s.phase = 'failed'
    s.phaseTimer = MISSION_COMPLETE_TIME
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
    if (!ship.alive || s.phase === 'complete' || s.phase === 'failed') return
    ship.hull = Math.max(0, ship.hull - amount)
    ship.hitFlash = 0.25
    this.events.push({ type: 'hit' })
    if (ship.hull === 0) {
      ship.alive = false
      ship.vel = v3()
      this.events.push({ type: 'explosion', pos: clone(ship.pos), size: 3 })
      s.lives -= 1
      s.phase = 'respawn'
      s.phaseTimer = RESPAWN_TIME
      this.flash(s.lives > 0 ? 'GUNSHIP DOWN' : 'GUNSHIP LOST', RESPAWN_TIME)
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
        const flat = normalize(v3(to.x, 0, to.z))
        const facing = dot(flat, fwd)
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
      ship.locked =
        length(to) < LOCK_RANGE && dot(flat, forwardFromYaw(ship.yaw)) >= LOCK_CONE && this.index.lineOfSight(ship.pos, target.pos)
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

  private addProjectile(
    kind: Projectile['kind'],
    owner: Projectile['owner'],
    pos: Vec3,
    vel: Vec3,
    life: number,
    targetId: number | null
  ): void {
    this.state.projectiles.push({ id: this.nextId++, kind, owner, pos, vel, life, targetId })
    this.events.push({ type: 'shot', kind, owner })
  }

  // ---------------------------------------------------------------- enemies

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

  private farPoint(minDist: number, around: Vec3): Vec3 {
    for (let tries = 0; tries < 30; tries++) {
      const p = v3(roadLine(Math.floor(this.rng() * (GRID_BLOCKS + 1))), randRange(this.rng, 120, 230), roadLine(Math.floor(this.rng() * (GRID_BLOCKS + 1))))
      if (distance(p, around) >= minDist && !this.index.pointBlocked(p)) return p
    }
    return v3(-SPAWN_POINT.x, 200, -SPAWN_POINT.z)
  }

  private spawnEnemy(kind: EnemyKind, objective: boolean): void {
    const s = this.state
    const stats = ENEMY_STATS[kind]
    const hpScale = kind === 'civilian' ? 1 : s.mission.difficulty
    const e: Enemy = {
      id: this.nextId++,
      kind,
      pos: v3(),
      vel: v3(),
      yaw: 0,
      hp: stats.hp * hpScale,
      maxHp: stats.hp * hpScale,
      fireCooldown: randRange(this.rng, 1, stats.fireInterval + 2),
      hostile: kind !== 'civilian',
      objective,
      road: null,
      orbitSign: randChance(this.rng, 0.5) ? 1 : -1,
      hue: this.rng()
    }

    if (kind === 'civilian' || kind === 'runner') {
      e.road = this.randomRoadPath()
      this.placeOnRoad(e)
    } else if (kind === 'turret') {
      const roof = this.pickRoof()
      e.pos = v3((roof.minX + roof.maxX) / 2, roof.height + 3, (roof.minZ + roof.maxZ) / 2)
    } else {
      const anchor = s.beacon ? s.beacon.pos : s.ship.pos
      e.pos = s.beacon ? this.ringPoint(anchor, 450, 650) : this.farPoint(450, anchor)
    }
    s.enemies.push(e)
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

  private usedRoofs = new Set<Building>()

  private pickRoof(): Building {
    const roofs = this.city.buildings.filter((b) => b.roof && b.maxX - b.minX > 10 && b.maxZ - b.minZ > 10)
    const tall = roofs.filter((b) => b.height > (this.city.district === 'core' ? 70 : 25) && b.height < DOME_CEILING - 40 && !this.usedRoofs.has(b))
    const pool = tall.length > 0 ? tall : roofs.length > 0 ? roofs : this.city.buildings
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

  private updateEnemies(dt: number, hostilesActive: boolean): void {
    const s = this.state
    for (const e of s.enemies) {
      if (e.hp <= 0) continue
      if (e.road) this.driveRoad(e, dt)
      else if (e.kind === 'drone' || e.kind === 'interceptor') this.flyDrone(e, dt)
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
      const [ni, nj] = this.nextIntersection(r.toI, r.toJ, r.fromI, r.fromJ)
      r.fromI = r.toI
      r.fromJ = r.toJ
      r.toI = ni
      r.toJ = nj
    }
    this.placeOnRoad(e)
  }

  /** The drone's current objective: the relay in defend missions (unless the gunship is close), else the gunship. */
  private droneGoal(e: Enemy): Vec3 {
    const s = this.state
    if (s.beacon && s.beacon.hp > 0) {
      const nearShip = s.ship.alive && distance(e.pos, s.ship.pos) < 220
      if (!nearShip) return add(s.beacon.pos, v3(0, BEACON_HEIGHT * 0.7, 0))
    }
    return s.ship.pos
  }

  private flyDrone(e: Enemy, dt: number): void {
    const stats = ENEMY_STATS[e.kind]
    const goal = this.droneGoal(e)
    const radius = e.kind === 'interceptor' ? 110 : 160
    const angle = this.state.time * (e.kind === 'interceptor' ? 0.8 : 0.45) * e.orbitSign + e.id
    const desired = v3(goal.x + Math.cos(angle) * radius, Math.max(goal.y + 25, 60), goal.z + Math.sin(angle) * radius)
    const want = scale(normalize(sub(desired, e.pos)), stats.speed)
    const k = 1 - Math.exp(-2 * dt)
    e.vel = add(e.vel, scale(sub(want, e.vel), k))

    // Climb over anything in the way.
    const ahead = add(e.pos, scale(e.vel, 0.8))
    if (this.index.pointBlocked(ahead)) e.vel.y += 160 * dt
    e.pos = add(e.pos, scale(e.vel, dt))
    for (const b of this.index.near(e.pos.x, e.pos.z, 8)) {
      const hit = resolveSphereBuilding(e.pos, ENEMY_RADIUS[e.kind], b)
      if (hit) {
        e.pos = hit.pos
        e.vel.y = Math.max(e.vel.y, 30)
      }
    }
    e.pos.y = clamp(e.pos.y, MIN_ALTITUDE + 10, DOME_CEILING)
    const to = sub(goal, e.pos)
    e.yaw = Math.atan2(-to.x, -to.z)
  }

  private enemyFire(e: Enemy, dt: number): void {
    const s = this.state
    const stats = ENEMY_STATS[e.kind]
    e.fireCooldown -= dt
    if (e.fireCooldown > 0) return
    e.fireCooldown = (stats.fireInterval / s.mission.difficulty) * randRange(this.rng, 0.8, 1.3)

    // Shoot at the relay if that's what the drone is after, otherwise the gunship.
    const goal = (e.kind === 'drone' || e.kind === 'interceptor') && s.beacon ? this.droneGoal(e) : s.ship.pos
    const aimingAtShip = goal === s.ship.pos
    if (aimingAtShip && !s.ship.alive) return
    const d = distance(goal, e.pos)
    if (d > stats.range || !this.index.lineOfSight(e.pos, goal)) return
    const lead = aimingAtShip ? scale(s.ship.vel, (d / ENEMY_BOLT_SPEED) * 0.6) : v3()
    const spread = v3(randRange(this.rng, -6, 6), randRange(this.rng, -4, 4), randRange(this.rng, -6, 6))
    const dir = normalize(sub(add(add(goal, lead), spread), e.pos))
    this.addProjectile('bolt', 'enemy', add(e.pos, scale(dir, ENEMY_RADIUS[e.kind] + 1)), scale(dir, ENEMY_BOLT_SPEED), ENEMY_BOLT_LIFE, null)
  }

  private damageEnemy(e: Enemy, amount: number): void {
    const s = this.state
    if (e.hp <= 0) return
    e.hp -= amount
    this.events.push({ type: 'spark', pos: clone(e.pos) })
    if (e.hp > 0) return
    this.events.push({ type: 'explosion', pos: clone(e.pos), size: e.kind === 'civilian' ? 1 : 1.6 })
    if (e.kind === 'civilian') {
      s.score = Math.max(0, s.score - SCORE_CIVILIAN_PENALTY)
      this.flash(`CIVILIAN HIT  -${SCORE_CIVILIAN_PENALTY}`)
      this.events.push({ type: 'civilianHit' })
      return
    }
    s.score += Math.round(ENEMY_STATS[e.kind].score * s.mission.difficulty)
    if (e.objective) s.mission.remaining = Math.max(0, s.mission.remaining - 1)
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
      }
      const from = p.pos
      p.pos = add(p.pos, scale(p.vel, dt))
      if (p.life <= 0) continue
      if (p.pos.y <= 0 || this.index.pointBlocked(p.pos)) {
        this.events.push(p.kind === 'missile' ? { type: 'explosion', pos: clone(p.pos), size: 0.8 } : { type: 'spark', pos: clone(p.pos) })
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
        if (e.hp <= 0) continue
        const r = ENEMY_RADIUS[e.kind] + (p.kind === 'missile' ? 3 : 1)
        if (segmentSphere(from, p.pos, e.pos, r)) {
          this.damageEnemy(e, p.kind === 'missile' ? MISSILE_DAMAGE : CANNON_DAMAGE)
          if (p.kind === 'missile') this.events.push({ type: 'explosion', pos: clone(p.pos), size: 0.8 })
          return true
        }
      }
      return false
    }
    if (s.ship.alive && segmentSphere(from, p.pos, s.ship.pos, SHIP_RADIUS + 1)) {
      this.damageShip(ENEMY_BOLT_DAMAGE)
      this.events.push({ type: 'spark', pos: clone(p.pos) })
      return true
    }
    const b = s.beacon
    if (b && b.hp > 0 && p.pos.y < BEACON_HEIGHT && Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) < BEACON_RADIUS) {
      b.hp = Math.max(0, b.hp - ENEMY_BOLT_DAMAGE)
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
  return out.filter((w) => w.length > 0)
}

/** Does the segment a→b pass within r of centre c? */
export function segmentSphere(a: Vec3, b: Vec3, c: Vec3, r: number): boolean {
  const ab = sub(b, a)
  const lenSq = dot(ab, ab)
  const t = lenSq > 0 ? clamp(dot(sub(c, a), ab) / lenSq, 0, 1) : 0
  const closest = add(a, scale(ab, t))
  return distance(closest, c) < r
}
