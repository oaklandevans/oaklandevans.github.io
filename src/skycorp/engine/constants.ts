// World layout. The city is a square grid of blocks under a glass dome; units are roughly metres.
export const BLOCK_SIZE = 90 // one city block, including its share of road
export const ROAD_WIDTH = 26
export const GRID_BLOCKS = 16 // blocks per side
export const CITY_HALF = (BLOCK_SIZE * GRID_BLOCKS) / 2 // city spans [-CITY_HALF, CITY_HALF] on x and z
export const DOME_CEILING = 360 // highest the gunship may climb
export const MIN_ALTITUDE = 6
export const BUILDING_MIN_HEIGHT = 25
export const BUILDING_MAX_HEIGHT = 280

// Gunship flight model (VTOL: yaw-only orientation, the model banks/pitches for show).
export const SHIP_RADIUS = 5
export const SHIP_ACCEL = 140 // horizontal thrust, units/s^2
export const SHIP_STRAFE_ACCEL = 110
export const SHIP_LIFT_ACCEL = 90
export const SHIP_DRAG = 1.6 // per second, exponential
export const SHIP_YAW_RATE = 1.9 // rad/s at full stick
export const SHIP_MAX_HULL = 100
export const SHIP_START_MISSILES = 12
export const SHIP_MAX_MISSILES = 20
export const COLLISION_DAMAGE_PER_SPEED = 0.18 // hull lost per unit/s of impact speed
export const COLLISION_MIN_SPEED = 25 // softer bumps are free

// Weapons
export const CANNON_COOLDOWN = 0.09
export const CANNON_SPEED = 520
export const CANNON_LIFE = 1.4
export const CANNON_DAMAGE = 7
export const MISSILE_COOLDOWN = 0.55
export const MISSILE_SPEED = 260
export const MISSILE_TURN_RATE = 3.2 // rad/s
export const MISSILE_LIFE = 5
export const MISSILE_DAMAGE = 60
export const LOCK_RANGE = 650
export const LOCK_CONE = Math.cos((40 * Math.PI) / 180) // targets within ±40° of the nose
export const ENEMY_BOLT_SPEED = 260
export const ENEMY_BOLT_LIFE = 3
export const ENEMY_BOLT_DAMAGE = 6

// Ground traffic
export const CAR_SPEED = 38
export const CAR_HEIGHT = 2

// Pickups
export const PICKUP_LIFE = 20
export const PICKUP_RADIUS = 8
export const PICKUP_DROP_CHANCE = 0.3
export const PICKUP_HULL_AMOUNT = 30
export const PICKUP_MISSILE_AMOUNT = 6

// Scoring
export const SCORE_CIVILIAN_PENALTY = 500
export const SCORE_MISSION_BONUS = 2000

// Timing
export const MISSION_INTRO_TIME = 3 // seconds the briefing banner shows before hostiles move
export const MISSION_COMPLETE_TIME = 3.5
export const RESPAWN_TIME = 2.5
export const START_LIVES = 3

// Campaign
export const CHECKPOINT_RADIUS = 20
export const WAVE_INTERVAL = 22
export const ROCKET_SPEED = 170
export const ROCKET_TURN_RATE = 1.5
export const ROCKET_LIFE = 6
export const ROCKET_DAMAGE = 14
export const CARRIER_LAUNCH_INTERVAL = 11
export const CARRIER_MAX_DRONES = 6
