/** Eagle Canyon tuning. Units: metres, seconds, radians unless a name says otherwise. */

const DEG = Math.PI / 180

// The run
export const RUN_SECONDS = 300
export const STAGE_SECONDS = 60

// The canyon path
export const SEGMENT_M = 10
export const LOOKAHEAD_M = 1200
export const TRIM_BEHIND_M = 300

// Speeds (m/s). Cruise rises by stage: 61 → 79 km/h. Dives reach about 200 km/h.
export const CRUISE_MS = [17, 18, 19.5, 21, 22] as const
export const DIVE_MAX_MS = 56
export const STALL_MS = 9

// Limits
export const HEADING_LIMIT = 70 * DEG
export const CEILING = { soft: 150, hard: 180 } as const
export const STAGE1_CEILING_START = { soft: 270, hard: 300 } as const
