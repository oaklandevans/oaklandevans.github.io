import type { Vec3 } from '../../shared/vec3'
import type { EagleState } from './types'
import type { PowerSpan, Tree, Waterfall } from './obstacles'
import { segDist } from './collision'

export type BonusKind = 'treetop' | 'cable' | 'waterfall' | 'cliff' | 'finish'

export const BONUS: Readonly<Record<BonusKind, number>> = { treetop: 50, cable: 150, waterfall: 250, cliff: 100, finish: 2000 }

/** What scoring needs to know about the world; World implements it. */
export interface ScoreWorld {
  treesNear(x: number, z: number, r: number): Tree[]
  /** Spans whose s lies in [s0, s1]. */
  spansNear(s0: number, s1: number): PowerSpan[]
  inWaterfallGap(p: Vec3): Waterfall | null
  /** Horizontal distance to a steep face (slope > 0.7) at the eagle's height, or Infinity. */
  faceDistance(p: Vec3): number
}

export interface ScoreState {
  total: number
  /** Furthest distance reached; only new ground scores. */
  maxS: number
  skimTime: number
  wallTime: number
  wallCooldown: number
  scoredSpans: Set<number>
  scoredFalls: Set<number>
}

export interface Bonus {
  kind: BonusKind
  points: number
}

const NEAR_M = 6
const SKIM_M = 4
const WALL_COOLDOWN_S = 3
/** Float sums of 1/120 fall a hair short of 1. */
const EPS = 1e-9

export function newScore(): ScoreState {
  return { total: 0, maxS: 0, skimTime: 0, wallTime: 0, wallCooldown: 0, scoredSpans: new Set(), scoredFalls: new Set() }
}

function skimming(e: EagleState, world: ScoreWorld): boolean {
  let top = -Infinity
  for (const t of world.treesNear(e.pos.x, e.pos.z, NEAR_M)) {
    if (Math.hypot(t.x - e.pos.x, t.z - e.pos.z) <= NEAR_M) top = Math.max(top, t.y + t.height)
  }
  const above = e.pos.y - top
  return above >= 0 && above <= SKIM_M
}

function nearCable(span: PowerSpan, p: Vec3): boolean {
  return span.cables.some((c) => c.some((q, i) => i + 1 < c.length && segDist(p, q, c[i + 1]) <= NEAR_M))
}

/** Score one substep: distance, then close-call bonuses. */
export function stepScore(sc: ScoreState, e: EagleState, world: ScoreWorld, s: number, dt: number): { score: ScoreState; bonuses: Bonus[] } {
  const bonuses: Bonus[] = []
  const next: ScoreState = { ...sc }
  const award = (kind: BonusKind): void => {
    bonuses.push({ kind, points: BONUS[kind] })
    next.total += BONUS[kind]
  }

  if (s > sc.maxS) {
    for (const span of world.spansNear(sc.maxS, s)) {
      if (span.s <= sc.maxS || span.s > s || sc.scoredSpans.has(span.id)) continue
      if (!nearCable(span, e.pos)) continue
      next.scoredSpans = new Set(next.scoredSpans).add(span.id)
      award('cable')
    }
    next.total += Math.floor(s) - Math.floor(sc.maxS)
    next.maxS = s
  }

  if (skimming(e, world)) {
    next.skimTime = sc.skimTime + dt
    if (next.skimTime >= 1 - EPS) {
      next.skimTime -= 1
      award('treetop')
    }
  } else next.skimTime = 0

  const fall = world.inWaterfallGap(e.pos)
  if (fall && !sc.scoredFalls.has(fall.id)) {
    next.scoredFalls = new Set(sc.scoredFalls).add(fall.id)
    award('waterfall')
  }

  if (sc.wallCooldown > 0) {
    next.wallCooldown = Math.max(0, sc.wallCooldown - dt)
    next.wallTime = 0
  } else if (world.faceDistance(e.pos) <= NEAR_M) {
    next.wallTime = sc.wallTime + dt
    if (next.wallTime >= 1 - EPS) {
      next.wallTime = 0
      next.wallCooldown = WALL_COOLDOWN_S
      award('cliff')
    }
  } else next.wallTime = 0

  return { score: next, bonuses }
}
