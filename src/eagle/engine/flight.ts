import { forwardFromYaw, v3, wrapAngle } from '../../shared/vec3'
import type { EagleState, FlightInput } from './types'
import {
  BANK_RATE,
  CRUISE_MS,
  DIVE_EXTRA,
  DIVE_MAX_MS,
  DRAG_GLIDE,
  DRAG_TUCK,
  FLAP_COST,
  FLAP_SPEED,
  FLAP_VY,
  FOLD_RATE,
  G,
  GLIDE_SINK,
  HALF_SPAN_GLIDE,
  HALF_SPAN_TUCK,
  HEADING_LIMIT,
  LEVEL_RATE,
  LIFT_DECAY,
  MAX_BANK,
  MAX_CLIMB,
  MAX_DIVE,
  MAX_TURN_RATE,
  MIN_SPEED_MS,
  PITCH_RATE,
  STALL_MS,
  STALL_PITCH,
  STALL_RECOVER_MS,
  STAMINA_REFILL,
  STAMINA_REST_S,
  TUCK_SINK,
  WATERFALL_SLOW,
  WATERFALL_VY
} from './constants'

export interface FlightEnv {
  /** The speed a level glide settles to (rises by stage). */
  cruise: number
  ceiling: { soft: number; hard: number }
  /** Unwrapped heading of the canyon here. */
  pathHeading: number
  /** Rising air from a nearby cliff face, m/s. */
  updraft: number
  inWaterfall: boolean
}

const DEG = Math.PI / 180
/** The crosswind starts pushing back this far before the heading limit… */
const PUSHBACK_MARGIN = 10 * DEG
/** …and never lets the heading get further than this past it. */
const HARD_OVERSHOOT = 3 * DEG

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const approach = (v: number, target: number, maxStep: number): number => v + clamp(target - v, -maxStep, maxStep)

export function initialEagle(): EagleState {
  return {
    pos: v3(0, 260, 0),
    heading: 0,
    pitch: 0,
    bank: 0,
    speed: CRUISE_MS[0],
    liftVy: 0,
    stamina: 1,
    wingFold: 0,
    flapTimer: 99,
    stalled: false,
    flapHeld: false
  }
}

/** Half the wingspan: 1.05 m spread, 0.45 m tucked. */
export function halfSpan(e: EagleState): number {
  return HALF_SPAN_GLIDE + (HALF_SPAN_TUCK - HALF_SPAN_GLIDE) * e.wingFold
}

/** Advance the eagle by dt (≤ 1/60 s). Pure: returns a new state. */
export function stepFlight(e: EagleState, input: FlightInput, env: FlightEnv, dt: number): EagleState {
  const { soft, hard } = env.ceiling
  const climbRoom = clamp((hard - e.pos.y) / (hard - soft), 0, 1)

  // Wings
  const wingFold = approach(e.wingFold, input.dive ? 1 : 0, FOLD_RATE * dt)

  // Flap on the press edge, if there's stamina for it
  let { stamina, liftVy, speed } = e
  let flapTimer = e.flapTimer + dt
  if (input.flap && !e.flapHeld && stamina >= FLAP_COST) {
    stamina -= FLAP_COST
    liftVy += FLAP_VY * climbRoom
    speed += FLAP_SPEED
    flapTimer = 0
  }
  if (flapTimer >= STAMINA_REST_S) stamina = Math.min(1, stamina + STAMINA_REFILL * dt)

  // Stall, with a little hysteresis so it doesn't flicker
  const stalled = e.stalled ? speed < STALL_MS + STALL_RECOVER_MS : speed < STALL_MS

  // Bank: steer, level out when let go, or get pushed back by the crosswind near the heading limit
  const rel = wrapAngle(e.heading - env.pathHeading)
  // rel > 0 means turned left of the canyon; steering further away means banking left (input.bank < 0).
  const steeringAway = input.bank !== 0 && Math.sign(input.bank) === -Math.sign(rel)
  let bank: number
  if (Math.abs(rel) > HEADING_LIMIT - PUSHBACK_MARGIN && steeringAway) {
    bank = approach(e.bank, Math.sign(rel) * 0.6 * MAX_BANK, BANK_RATE * dt)
  } else if (input.bank !== 0) {
    bank = approach(e.bank, input.bank * MAX_BANK, BANK_RATE * dt)
  } else {
    bank = approach(e.bank, 0, LEVEL_RATE * dt)
  }

  // Pitch
  let pitchTarget: number
  if (stalled) pitchTarget = STALL_PITCH
  else if (input.dive) pitchTarget = -MAX_DIVE - DIVE_EXTRA * Math.max(0, -input.pitch) + DIVE_EXTRA * Math.max(0, input.pitch)
  else pitchTarget = input.pitch > 0 ? input.pitch * MAX_CLIMB : input.pitch * MAX_DIVE
  pitchTarget = Math.min(pitchTarget, MAX_CLIMB * climbRoom)
  const pitchRate = input.pitch === 0 && !input.dive && !stalled ? LEVEL_RATE : PITCH_RATE
  const pitch = approach(e.pitch, pitchTarget, pitchRate * dt)

  // Speed: gravity along the nose, and drag toward a target that moves from cruise to the dive maximum as the wings fold
  const drag = DRAG_GLIDE + (DRAG_TUCK - DRAG_GLIDE) * wingFold
  const target = env.cruise + (DIVE_MAX_MS - env.cruise) * wingFold
  speed += (-G * Math.sin(pitch) - drag * (speed - target)) * dt
  if (env.inWaterfall) {
    speed -= speed * WATERFALL_SLOW * dt
    liftVy += WATERFALL_VY * dt
  }
  speed = clamp(speed, MIN_SPEED_MS, DIVE_MAX_MS)
  liftVy *= Math.exp(-LIFT_DECAY * dt)

  // Turn
  const turn = clamp((-G * Math.tan(bank)) / Math.max(speed, 8), -MAX_TURN_RATE, MAX_TURN_RATE)
  let heading = e.heading + turn * dt
  const relAfter = wrapAngle(heading - env.pathHeading)
  const limit = HEADING_LIMIT + HARD_OVERSHOOT
  if (Math.abs(relAfter) > limit) heading = env.pathHeading + Math.sign(relAfter) * limit

  // Move
  const fwd = forwardFromYaw(heading)
  const horiz = speed * Math.cos(pitch)
  const sink = GLIDE_SINK + TUCK_SINK * wingFold
  let vy = speed * Math.sin(pitch) - sink + liftVy + env.updraft * climbRoom
  if (e.pos.y >= hard && vy > 0) vy = 0
  const y = Math.min(hard, e.pos.y + vy * dt)

  return {
    pos: v3(e.pos.x + fwd.x * horiz * dt, y, e.pos.z + fwd.z * horiz * dt),
    heading,
    pitch,
    bank,
    speed,
    liftVy,
    stamina,
    wingFold,
    flapTimer,
    stalled,
    flapHeld: input.flap
  }
}
