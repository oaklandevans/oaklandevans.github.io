import type { Vec3 } from './vec3'
import type { District } from './city'

/** One frame of player intent, already merged from keyboard and gamepad. Axes are -1..1. */
export interface InputState {
  forward: number // + = nose-forward thrust
  strafe: number // + = slide right
  yaw: number // + = turn left
  lift: number // + = climb
  fireCannon: boolean
  fireMissile: boolean
  cycleTarget: boolean // edge-detected inside the engine
}

export const neutralInput = (): InputState => ({
  forward: 0,
  strafe: 0,
  yaw: 0,
  lift: 0,
  fireCannon: false,
  fireMissile: false,
  cycleTarget: false
})

export type GamePhase = 'ready' | 'briefing' | 'playing' | 'complete' | 'failed' | 'respawn' | 'gameOver'

export interface Ship {
  pos: Vec3
  vel: Vec3
  yaw: number
  bank: number // visual roll, radians
  pitch: number // visual pitch, radians
  hull: number
  missiles: number
  cannonCooldown: number
  missileCooldown: number
  targetId: number | null
  locked: boolean
  alive: boolean
  hitFlash: number // seconds of red screen tint remaining
}

export type EnemyKind = 'drone' | 'interceptor' | 'turret' | 'runner' | 'civilian'

/** Ground vehicles drive between road intersections (i, j are road-line indices). */
export interface RoadPath {
  fromI: number
  fromJ: number
  toI: number
  toJ: number
  t: number // 0..1 progress along the current segment
}

export interface Enemy {
  id: number
  kind: EnemyKind
  pos: Vec3
  vel: Vec3
  yaw: number
  hp: number
  maxHp: number
  fireCooldown: number
  hostile: boolean
  /** Counts toward the current mission objective. */
  objective: boolean
  road: RoadPath | null
  orbitSign: number // drones circle the player clockwise or counter-clockwise
  hue: number
}

export type ProjectileKind = 'cannon' | 'missile' | 'bolt'

export interface Projectile {
  id: number
  kind: ProjectileKind
  owner: 'player' | 'enemy'
  pos: Vec3
  vel: Vec3
  life: number
  targetId: number | null
}

export type PickupKind = 'hull' | 'missiles'

export interface Pickup {
  id: number
  kind: PickupKind
  pos: Vec3
  life: number
}

/** The relay tower defended in some missions. */
export interface Beacon {
  pos: Vec3
  hp: number
  maxHp: number
}

/** Fire-and-forget happenings the renderer and sound layer react to, cleared each update. */
export type GameEvent =
  | { type: 'explosion'; pos: Vec3; size: number }
  | { type: 'spark'; pos: Vec3 }
  | { type: 'shot'; kind: ProjectileKind; owner: 'player' | 'enemy' }
  | { type: 'pickup'; kind: PickupKind }
  | { type: 'hit' }
  | { type: 'lock' }
  | { type: 'civilianHit' }

export interface MissionSpawn {
  kind: Exclude<EnemyKind, 'civilian'>
  count: number
}

export interface MissionDef {
  code: string
  name: string
  briefing: string
  spawns: MissionSpawn[]
  timeLimit?: number // seconds; failing to finish in time fails the mission
  defend?: boolean // a relay tower must survive; spawns arrive in waves
  civilians: number
  district: District
}

export interface MissionState {
  index: number // absolute mission number, keeps counting after the list loops
  def: MissionDef
  timeLeft: number | null
  remaining: number // objective enemies still alive or still to arrive
  pendingWaves: MissionSpawn[][]
  waveTimer: number
  difficulty: number // 1 on the first loop through the missions, +0.5 per loop
}

export interface GameState {
  phase: GamePhase
  phaseTimer: number
  ship: Ship
  enemies: Enemy[]
  projectiles: Projectile[]
  pickups: Pickup[]
  beacon: Beacon | null
  mission: MissionState
  score: number
  lives: number
  time: number
  message: string | null // transient HUD line, e.g. "CIVILIAN HIT"
  messageTimer: number
}
