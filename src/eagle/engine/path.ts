import { mulberry32 } from '../../shared/rng'
import type { Rng } from '../../shared/rng'
import { RUN_SECONDS, SEGMENT_M } from './constants'
import { stageAtTime, STAGES } from './stages'
import type { StageN } from './stages'

export interface PathSample {
  s: number
  x: number
  z: number
  /** Unwrapped heading: 0 faces −z, positive turns left. */
  heading: number
  halfWidth: number
  stage: StageN
  /** Estimated arrival time (s) when this part of the canyon was generated. */
  t: number
}

/** After a stage change the canyon eases to its new width over at most this distance. */
export const WIDTH_TRANSITION_M = 600
/** Straight run after the finish while the canyon opens into the lake. */
export const LAKE_RUN_M = 600
export const LAKE_HALF_WIDTH = 400
/** Length of the straight stretches kept for power lines. */
export const STRAIGHT_RUN_M = 300

const CELL_M = 100
const DEG = Math.PI / 180

interface Segment {
  x: number
  z: number
  heading: number
  halfWidth: number
  stage: StageN
  t: number
}

/**
 * The canyon's centre line, grown one 10 m segment at a time ahead of the eagle and dropped behind it.
 * Segment i sits at s = i · SEGMENT_M. Everything is seeded, so a seed always gives the same canyon.
 */
export class CanyonPath {
  private readonly rng: Rng
  private readonly segs: Segment[] = []
  /** Index of segs[0]: segments before it were trimmed. */
  private first = 0
  private readonly grid = new Map<string, number[]>()

  private turnRate = 0 // rad per metre
  private turnTarget = 0
  private untilNewTarget = 0 // metres
  private widthTarget01 = 0.5
  private width01 = 0.5
  private finish: number | null = null
  private sinceStraight = 0
  private straightLeft = 0

  constructor(
    seed: number,
    private readonly arrival: (s: number) => number
  ) {
    this.rng = mulberry32((seed ^ 0x9e3779b9) >>> 0)
    const t = arrival(0)
    const stage = stageAtTime(t)
    const [min, max] = stage.halfWidth
    this.push({ x: 0, z: 0, heading: 0, halfWidth: (min + max) / 2, stage: stage.n, t })
  }

  get startS(): number {
    return this.first * SEGMENT_M
  }

  get endS(): number {
    return (this.first + this.segs.length - 1) * SEGMENT_M
  }

  get finishS(): number | null {
    return this.finish
  }

  extendTo(sMax: number): void {
    while (this.endS < sMax) this.grow()
  }

  trimBefore(sMin: number): void {
    const drop = Math.min(this.segs.length - 2, Math.floor(sMin / SEGMENT_M) - this.first)
    if (drop <= 0) return
    this.segs.splice(0, drop)
    this.first += drop
  }

  sample(s: number): PathSample {
    if (s < this.startS || s > this.endS) throw new RangeError(`s=${s} is outside [${this.startS}, ${this.endS}]`)
    const f = s / SEGMENT_M - this.first
    const i = Math.min(this.segs.length - 2, Math.floor(f))
    const a = this.segs[i]
    const b = this.segs[i + 1] ?? a
    const k = f - i
    const nearer = k < 0.5 ? a : b
    return {
      s,
      x: a.x + (b.x - a.x) * k,
      z: a.z + (b.z - a.z) * k,
      heading: a.heading + (b.heading - a.heading) * k,
      halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * k,
      stage: nearer.stage,
      t: a.t + (b.t - a.t) * k
    }
  }

  headingChange(s0: number, s1: number): number {
    return this.sample(s1).heading - this.sample(s0).heading
  }

  /** Closest point on the centre line: its s, and the signed offset (+ = right of travel). */
  nearest(x: number, z: number, sHint: number): { s: number; lateral: number } {
    const cx = Math.floor(x / CELL_M)
    const cz = Math.floor(z / CELL_M)
    let best: { s: number; lateral: number; d2: number } | null = null
    // Grow the search ring until a hit is found, then one more ring to be sure nothing closer is just across a cell edge.
    let foundAt = -1
    for (let r = 0; r < 64; r++) {
      for (let ix = cx - r; ix <= cx + r; ix++) {
        for (let iz = cz - r; iz <= cz + r; iz++) {
          if (Math.max(Math.abs(ix - cx), Math.abs(iz - cz)) !== r) continue
          const ids = this.grid.get(`${ix},${iz}`)
          if (!ids) continue
          for (const id of ids) {
            const hit = this.project(id, x, z)
            if (!hit) continue
            const better = !best || hit.d2 < best.d2 - 1 || (Math.abs(hit.d2 - best.d2) <= 1 && Math.abs(hit.s - sHint) < Math.abs(best.s - sHint))
            if (better) best = hit
          }
        }
      }
      if (best && foundAt < 0) foundAt = r
      if (foundAt >= 0 && r >= foundAt + 1) break
    }
    if (!best) return { s: this.startS, lateral: 0 }
    return { s: best.s, lateral: best.lateral }
  }

  /** Project (x, z) onto segment id → id+1. Null if that segment was trimmed. */
  private project(id: number, x: number, z: number): { s: number; lateral: number; d2: number } | null {
    const i = id - this.first
    if (i < 0 || i + 1 >= this.segs.length) return null
    const a = this.segs[i]
    const b = this.segs[i + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2))
    const px = a.x + dx * k
    const pz = a.z + dz * k
    const heading = a.heading + (b.heading - a.heading) * k
    // rightFromYaw(heading) = (cos h, 0, −sin h)
    const lateral = (x - px) * Math.cos(heading) - (z - pz) * Math.sin(heading)
    return { s: (id + k) * SEGMENT_M, lateral, d2: (x - px) ** 2 + (z - pz) ** 2 }
  }

  private push(seg: Segment): void {
    const id = this.first + this.segs.length
    this.segs.push(seg)
    if (this.segs.length < 2) return
    // Index the segment ending here (id−1 → id) in every cell its bounding box touches.
    const a = this.segs[this.segs.length - 2]
    const x0 = Math.floor(Math.min(a.x, seg.x) / CELL_M)
    const x1 = Math.floor(Math.max(a.x, seg.x) / CELL_M)
    const z0 = Math.floor(Math.min(a.z, seg.z) / CELL_M)
    const z1 = Math.floor(Math.max(a.z, seg.z) / CELL_M)
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const key = `${ix},${iz}`
        const list = this.grid.get(key)
        if (list) list.push(id - 1)
        else this.grid.set(key, [id - 1])
      }
    }
  }

  private grow(): void {
    const prev = this.segs[this.segs.length - 1]
    const s = this.endS + SEGMENT_M
    const t = this.arrival(s)
    const stage = STAGES[Math.min(prev.stage - 1 + (stageAtTime(t).n > prev.stage ? 1 : 0), 4)]
    const finished = this.finish !== null && s > this.finish
    if (this.finish === null && t >= RUN_SECONDS) this.finish = s

    let heading = prev.heading
    let halfWidth: number
    if (finished) {
      this.turnRate = 0
      const k = Math.min(1, (s - (this.finish as number)) / LAKE_RUN_M)
      halfWidth = prev.halfWidth + (LAKE_HALF_WIDTH - prev.halfWidth) * Math.min(1, k * 2 + 0.02)
      if (k >= 1) halfWidth = LAKE_HALF_WIDTH
    } else {
      // Turn: ease toward a target rate that changes every 80–250 m; sometimes the target is straight.
      const maxRate = (stage.maxTurnDegPer100m * DEG) / 100
      // Power lines need a straight approach, so stages with them get a straight stretch regularly.
      if (stage.spansPerKm > 0) {
        this.sinceStraight += SEGMENT_M
        if (this.straightLeft <= 0 && this.sinceStraight >= (0.6 * 1000) / stage.spansPerKm) {
          this.straightLeft = STRAIGHT_RUN_M
          this.sinceStraight = 0
        }
      }
      this.untilNewTarget -= SEGMENT_M
      if (this.straightLeft > 0) {
        this.straightLeft -= SEGMENT_M
        this.turnTarget = 0
        this.untilNewTarget = Math.max(this.untilNewTarget, SEGMENT_M)
      } else if (this.untilNewTarget <= 0) {
        this.untilNewTarget = 80 + this.rng() * 170
        this.turnTarget = this.rng() < 0.25 ? 0 : (this.rng() * 2 - 1) * maxRate
      }
      const step = maxRate * 0.15
      this.turnRate += Math.max(-step, Math.min(step, this.turnTarget - this.turnRate))
      this.turnRate = Math.max(-maxRate, Math.min(maxRate, this.turnRate))
      heading += this.turnRate * SEGMENT_M

      // Width: a slow random walk inside the stage's range; after a stage change it eases there.
      this.widthTarget01 = Math.max(0, Math.min(1, this.widthTarget01 + (this.rng() - 0.5) * 0.12))
      this.width01 += (this.widthTarget01 - this.width01) * 0.1
      const [min, max] = stage.halfWidth
      const target = min + (max - min) * this.width01
      const maxStep = ((STAGES[0].halfWidth[1] - STAGES[4].halfWidth[0]) / WIDTH_TRANSITION_M) * SEGMENT_M
      halfWidth = prev.halfWidth + Math.max(-maxStep, Math.min(maxStep, target - prev.halfWidth))
    }

    const mid = (prev.heading + heading) / 2
    this.push({
      x: prev.x - Math.sin(mid) * SEGMENT_M,
      z: prev.z - Math.cos(mid) * SEGMENT_M,
      heading,
      halfWidth,
      stage: stage.n,
      t
    })
  }
}
