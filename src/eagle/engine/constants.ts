/** Eagle Canyon tuning. Units: metres, seconds, radians unless a name says otherwise. */

const DEG = Math.PI / 180

// The run
export const RUN_SECONDS = 300
export const STAGE_SECONDS = 60

// The canyon path
export const SEGMENT_M = 10
export const LOOKAHEAD_M = 1200
export const TRIM_BEHIND_M = 300
/**
 * The path runs this much further, ahead and behind, than the ground that is drawn and the
 * obstacles: ground within reach of the path's ends would change as the path grows or is trimmed.
 */
export const PATH_SETTLE_M = 2500

// Speeds (m/s). Cruise rises by stage: 61 → 79 km/h. Dives reach about 200 km/h.
export const CRUISE_MS = [17, 18, 19.5, 21, 22] as const
export const DIVE_MAX_MS = 56
export const STALL_MS = 9

// Limits
export const HEADING_LIMIT = 70 * DEG
export const CEILING = { soft: 150, hard: 180 } as const
export const STAGE1_CEILING_START = { soft: 270, hard: 300 } as const

// Flight tuning
export const G = 9.81
export const MAX_BANK = 60 * DEG
export const MAX_CLIMB = 30 * DEG
export const MAX_DIVE = 45 * DEG
/** Extra nose-down a held dive allows on top of MAX_DIVE. */
export const DIVE_EXTRA = 30 * DEG
export const BANK_RATE = 2.5
export const PITCH_RATE = 1.5
export const LEVEL_RATE = 1.2
/** Cap on how fast the heading can swing, so steep banks at low speed stay controllable. */
export const MAX_TURN_RATE = 1.0
export const DRAG_GLIDE = 0.25
export const DRAG_TUCK = 0.02
export const GLIDE_SINK = 0.8
export const TUCK_SINK = 6
export const FLAP_VY = 3.5
export const FLAP_SPEED = 1.5
export const FLAP_COST = 0.18
export const STAMINA_REFILL = 0.08
export const STAMINA_REST_S = 1
export const FOLD_RATE = 4
export const LIFT_DECAY = 1.2
export const STALL_PITCH = -20 * DEG
/** A stall clears once speed is this far above STALL_MS. */
export const STALL_RECOVER_MS = 3
export const WATERFALL_VY = -8
export const WATERFALL_SLOW = 0.6
export const MIN_SPEED_MS = 4
export const BODY_R = 0.35
export const HALF_SPAN_GLIDE = 1.05
export const HALF_SPAN_TUCK = 0.45
