import type { EagleState } from '../engine/types'
import type { RunPhase } from '../engine/run'

/** One flap's wing stroke, down and back up. */
export const FLAP_STROKE_S = 0.45

/** Everything the eagle model needs to pose itself. */
export interface EaglePose {
  bank: number
  pitch: number
  /** 0 spread … 1 tucked. */
  wingFold: number
  /** 0…1 through a flap stroke, or null between strokes. */
  flapPhase: number | null
  /** 0…1 through the landing: wings flare, talons reach. */
  landing: number
  /** Airspeed, m/s: the primaries bend up more as it rises. */
  speed: number
  /** Seconds, for small idle movements. */
  time: number
}

export function poseFromState(e: EagleState, phase: RunPhase, landing: number, time: number): EaglePose {
  const stroking = e.flapTimer >= 0 && e.flapTimer < FLAP_STROKE_S
  return {
    bank: e.bank,
    pitch: e.pitch,
    wingFold: e.wingFold,
    flapPhase: stroking ? e.flapTimer / FLAP_STROKE_S : null,
    landing: phase === 'landing' || phase === 'finished' ? landing : 0,
    speed: e.speed,
    time
  }
}
