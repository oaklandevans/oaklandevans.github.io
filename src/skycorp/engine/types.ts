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

/**
 * ready → briefing → playing → complete → (next mission's briefing | victory)
 * playing → respawn → playing, or playing → failed → gameOver (the mission-failed screen).
 */
export type GamePhase = 'ready' | 'briefing' | 'playing' | 'complete' | 'failed' | 'respawn' | 'gameOver' | 'victory'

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

export type EnemyKind =
  | 'drone'
  | 'courier'
  | 'lifter' // heavy hover craft; fires homing rockets
  | 'sprayer' // slow, armoured; pounds whatever it's sent after
  | 'tower' // one of the Foreman's control towers; launches drones, and restarts after going dark
  | 'weldingArm'
  | 'charger' // static fuel/ammo store: a bombing target
  | 'hauler'
  | 'crusher'
  | 'islander'
  | 'bus' // friendly vehicle you escort

export type HostileKind = Exclude<EnemyKind, 'islander' | 'bus'>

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
  /** Second weapon or ability timer: lifter rockets, drone launches. */
  specialTimer: number
  hostile: boolean
  /** Counts toward the current mission objective. */
  objective: boolean
  /** Cars and buses break down instead of exploding, and stay on the map. */
  status: 'active' | 'brokenDown' | 'dark'
  kerb: number // broken-down vehicles: 0 in lane, 1 pulled over at the kerb
  restartTimer: number // dark towers: seconds until they come back
  scored: boolean // a restarted tower doesn't score again
  road: RoadPath | null
  /** Fixed list of intersections to follow (convoys); null means wander. */
  route: [number, number][] | null
  routeIndex: number
  orbitSign: number // fliers circle their target clockwise or counter-clockwise
  hue: number
}

export type ProjectileKind = 'cannon' | 'missile' | 'bolt' | 'rocket'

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

/** The structure defended in defend missions (a radio mast, pump room, harbour control…). */
export interface Beacon {
  pos: Vec3
  hp: number
  maxHp: number
  name: string
}

/** Fire-and-forget happenings the renderer and sound layer react to, cleared each update. */
export type GameEvent =
  | { type: 'explosion'; pos: Vec3; size: number }
  | { type: 'spark'; pos: Vec3 }
  | { type: 'shot'; kind: ProjectileKind; owner: 'player' | 'enemy' }
  | { type: 'pickup'; kind: PickupKind }
  | { type: 'hit' }
  | { type: 'lock' }
  | { type: 'islanderHit' }
  | { type: 'breakdown'; pos: Vec3 }
  | { type: 'crewAboard'; pos: Vec3 }
  | { type: 'tower'; state: 'dark' | 'warning' | 'restarted'; pos: Vec3 }
  | { type: 'checkpoint' }
  | { type: 'convoy'; outcome: 'arrived' | 'lost' }

export interface MissionSpawn {
  kind: HostileKind
  count: number
}

export type ObjectiveType =
  | 'destroy' // wipe out the objective hostiles
  | 'intercept' // stop fleeing vehicles before the clock runs out
  | 'defend' // keep a structure alive until every wave is beaten
  | 'escort' // get enough of a convoy through to the far side
  | 'chargers' // destroy the machines' rooftop chargers
  | 'survey' // fly a route of checkpoints, dealing with any ambush
  | 'rescue' // hover beside every stranded crew until they're aboard
  | 'shutdown' // have every control tower dark at the same time

export type MissionSet = 'campaign' | 'training'

export interface MissionDef {
  code: string
  name: string
  act: number // 1–5 for the campaign, 0 for training
  briefing: string
  district: District
  objective: ObjectiveType
  /** Hostiles that must be destroyed to win. */
  spawns: MissionSpawn[]
  /** Extra hostiles that harass you but don't have to die (escort raiders, boss escorts). */
  support?: MissionSpawn[]
  /** Spread spawns over this many waves (defend and escort default to 3). */
  waves?: number
  timeLimit?: number // seconds; failing to finish in time fails the mission
  defendName?: string // what the defended structure is called on the HUD
  convoy?: number // escort: vehicles in the convoy
  convoyMinimum?: number // escort: how many must get through
  checkpoints?: number // survey: rings to fly through, in order
  crews?: number // rescue: crews to pick up off the roofs
  islanders: number
}

export interface MissionWave {
  objective: MissionSpawn[]
  support: MissionSpawn[]
}

/** A crew waiting on a roof. */
export interface StrandedCrew {
  pos: Vec3 // the middle of the roof; y is the roof's height
  progress: number // 0..1 while they climb aboard
  aboard: boolean
}

export interface MissionState {
  set: MissionSet
  index: number
  def: MissionDef
  timeLeft: number | null
  remaining: number // objective hostiles still alive or still to arrive
  pendingWaves: MissionWave[]
  waveTimer: number
  difficulty: number
  checkpoints: Vec3[]
  checkpointIndex: number // next ring to fly through
  crews: StrandedCrew[]
  convoyArrived: number
  convoyLost: number
  failReason: string | null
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
  scoreAtStart: number // restored when a failed mission is retried
  lives: number // craft left for this mission
  time: number
  message: string | null // transient HUD line, e.g. "ISLANDER HIT"
  messageTimer: number
}
