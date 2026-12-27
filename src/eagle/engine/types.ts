import type { Vec3 } from '../../shared/vec3'

/** One frame of player intent, merged from every device. Axes are −1…1. */
export interface FlightInput {
  /** + banks right (right wing down), which turns right. */
  bank: number
  /** + climbs. Invert has already been applied by the input layer. */
  pitch: number
  /** Held; the engine flaps on the press edge only. */
  flap: boolean
  /** Held: tuck the wings and dive. */
  dive: boolean
}

export const neutralFlight = (): FlightInput => ({ bank: 0, pitch: 0, flap: false, dive: false })

export interface EagleState {
  pos: Vec3
  /** Same convention as shared/vec3: 0 faces −z, positive turns left. Unwrapped. */
  heading: number
  /** Nose up is positive. */
  pitch: number
  /** Right wing down is positive. */
  bank: number
  /** Airspeed along the nose, m/s. */
  speed: number
  /** Extra vertical velocity from flaps and waterfalls; decays. */
  liftVy: number
  stamina: number
  /** 0 wings spread … 1 tucked. */
  wingFold: number
  /** Seconds since the last flap. */
  flapTimer: number
  stalled: boolean
  /** Whether flap was held last step, for edge detection. */
  flapHeld: boolean
}
