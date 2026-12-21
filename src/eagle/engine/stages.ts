import { CEILING, CRUISE_MS, DIVE_MAX_MS, STAGE1_CEILING_START, STAGE_SECONDS } from './constants'

export type StageN = 1 | 2 | 3 | 4 | 5

export interface StageDef {
  n: StageN
  name: string
  /** Half-width of the flyable canyon, [min, max] metres. */
  halfWidth: [number, number]
  maxTurnDegPer100m: number
  treeDensity: number
  spansPerKm: number
  /** Power-line levels per span; stage 3 switches from 1 to 2 at 150 s. */
  spanLevels: 1 | 2
  waterfallsPerKm: number
  archesPerKm: number
  minHazardSpacingM: number
}

export const STAGES: readonly StageDef[] = [
  { n: 1, name: 'Open valley', halfWidth: [260, 400], maxTurnDegPer100m: 6, treeDensity: 0.15, spansPerKm: 0, spanLevels: 1, waterfallsPerKm: 0, archesPerKm: 0, minHazardSpacingM: 250 },
  { n: 2, name: 'Forest', halfWidth: [120, 200], maxTurnDegPer100m: 10, treeDensity: 1.0, spansPerKm: 0, spanLevels: 1, waterfallsPerKm: 0, archesPerKm: 0, minHazardSpacingM: 250 },
  { n: 3, name: 'Power lines', halfWidth: [80, 130], maxTurnDegPer100m: 12, treeDensity: 0.6, spansPerKm: 1.5, spanLevels: 1, waterfallsPerKm: 0, archesPerKm: 0, minHazardSpacingM: 250 },
  { n: 4, name: 'Waterfalls', halfWidth: [60, 100], maxTurnDegPer100m: 20, treeDensity: 0.4, spansPerKm: 0.8, spanLevels: 2, waterfallsPerKm: 2, archesPerKm: 1, minHazardSpacingM: 250 },
  { n: 5, name: 'The gorge', halfWidth: [35, 60], maxTurnDegPer100m: 22, treeDensity: 0.4, spansPerKm: 1, spanLevels: 2, waterfallsPerKm: 1.5, archesPerKm: 1.5, minHazardSpacingM: 150 }
]

/** Stage 3 adds a second power-line level from this time on. */
export const STAGE3_TWO_LEVELS_AT = 150

export function stageAtTime(t: number): StageDef {
  const i = Math.max(0, Math.min(STAGES.length - 1, Math.floor(t / STAGE_SECONDS)))
  return STAGES[i]
}

/** The height band the eagle can climb in: it starts high over the valley and settles by the end of stage 1. */
export function ceilingAt(t: number): { soft: number; hard: number } {
  if (t >= STAGE_SECONDS) return { soft: CEILING.soft, hard: CEILING.hard }
  const k = Math.max(0, t) / STAGE_SECONDS
  return {
    soft: STAGE1_CEILING_START.soft + (CEILING.soft - STAGE1_CEILING_START.soft) * k,
    hard: STAGE1_CEILING_START.hard + (CEILING.hard - STAGE1_CEILING_START.hard) * k
  }
}

/** When the eagle is expected to reach distance s, from its average speed so far (cruise until 5 s have passed). */
export function arrivalEstimate(s: number, sNow: number, tNow: number, tStart = 0): number {
  const elapsed = tNow - tStart
  const v = elapsed < 5 ? CRUISE_MS[0] : Math.min(DIVE_MAX_MS, Math.max(CRUISE_MS[0], sNow / elapsed))
  return tNow + (s - sNow) / v
}
