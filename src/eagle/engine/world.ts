import { rightFromYaw, v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import { CanyonPath } from './path'
import type { Area } from './path'
import { FAR_REACH_M, Terrain } from './terrain'
import { Obstacles, pointInObb } from './obstacles'
import type { Obb, PowerSpan, Tree, Waterfall } from './obstacles'
import { segDist } from './collision'
import type { CollisionWorld } from './collision'
import type { ScoreWorld } from './scoring'
import { tilesNeeded } from './tiles'
import type { TileKey } from './tiles'
import { LOOKAHEAD_M, PATH_SETTLE_M, SEGMENT_M, TRIM_BEHIND_M } from './constants'

export const UPDRAFT_MS = 2.5
/** Faces further than this give no updraft. */
const UPDRAFT_REACH_M = 12
const FACE_SLOPE = 0.7
/** The nest sits on a rock pinnacle this far past the finish line, in the lake. */
export const NEST_AFTER_FINISH_M = 300
export const NEST_HEIGHT_M = 40

/** Distance from p to the surface of a box (0 inside). */
function obbDistance(p: Vec3, b: Obb): number {
  const dx = p.x - b.center.x
  const dy = p.y - b.center.y
  const dz = p.z - b.center.z
  const c = Math.cos(b.yaw)
  const s = Math.sin(b.yaw)
  const lx = Math.max(0, Math.abs(dx * c - dz * s) - b.half.x)
  const ly = Math.max(0, Math.abs(dy) - b.half.y)
  const lz = Math.max(0, Math.abs(-dx * s - dz * c) - b.half.z)
  return Math.hypot(lx, ly, lz)
}

/** The canyon, its ground and everything in it, grown ahead of the eagle and dropped behind. */
export class World implements CollisionWorld, ScoreWorld {
  readonly path: CanyonPath
  readonly terrain: Terrain
  readonly obstacles: Obstacles
  private sNow = 0
  private faceCache: { x: number; y: number; z: number; d: number } | null = null
  private nestPos: Vec3 | null = null
  private groundVer = 0
  private changed: Area | null = null

  constructor(seed: number, arrival: (s: number) => number) {
    this.path = new CanyonPath(seed, arrival)
    this.terrain = new Terrain(seed, this.path)
    this.obstacles = new Obstacles(seed, this.path, this.terrain)
    this.update(0)
  }

  /**
   * Bumped when ground already handed out changes, which happens once: when the finish is placed and
   * the canyon past it is regrown. changedArea is where.
   */
  get groundVersion(): number {
    return this.groundVer
  }

  get changedArea(): Area | null {
    return this.changed
  }

  get waterLevel(): number {
    return this.terrain.waterLevel
  }

  /** Where the eagle lands at the end, once the canyon past the finish has been generated. */
  get nest(): Vec3 | null {
    if (this.nestPos) return this.nestPos
    const finish = this.path.finishS
    if (finish === null || this.path.endS < finish + NEST_AFTER_FINISH_M) return null
    const smp = this.path.sample(finish + NEST_AFTER_FINISH_M)
    this.nestPos = v3(smp.x, NEST_HEIGHT_M, smp.z)
    return this.nestPos
  }

  update(sNow: number): void {
    this.sNow = sNow
    this.path.extendTo(sNow + LOOKAHEAD_M + PATH_SETTLE_M)
    const regrown = this.path.placeFinishBy(sNow + LOOKAHEAD_M)
    if (regrown) {
      this.obstacles.dropPastFinish(this.path.finishS as number)
      const reach = FAR_REACH_M + SEGMENT_M
      this.changed = { minX: regrown.minX - reach, minZ: regrown.minZ - reach, maxX: regrown.maxX + reach, maxZ: regrown.maxZ + reach }
      this.groundVer++
      this.faceCache = null
    }
    this.obstacles.generate(sNow, sNow + LOOKAHEAD_M)
    const behind = sNow - TRIM_BEHIND_M
    if (behind > 0) this.obstacles.trimBefore(behind)
    if (behind - PATH_SETTLE_M > 0) this.path.trimBefore(behind - PATH_SETTLE_M)
  }

  heightAt(x: number, z: number): number {
    return this.terrain.heightAt(x, z)
  }

  treesNear(x: number, z: number, r: number): Tree[] {
    return this.obstacles.treesNear(x, z, r)
  }

  cablesNear(p: Vec3, r: number): Vec3[][] {
    return this.obstacles.cablesNear(p, r)
  }

  rocksNear(p: Vec3, r: number): Obb[] {
    return this.obstacles.rocksNear(p, r)
  }

  spansNear(s0: number, s1: number): PowerSpan[] {
    return this.obstacles.spansIn(s0, s1)
  }

  /**
   * Horizontal distance, across the canyon, to a steep face that reaches the eagle's height; Infinity
   * beyond 12 m. A face that high beside the eagle also means it's below the rim.
   */
  faceDistance(p: Vec3): number {
    const c = this.faceCache
    if (c && c.x === p.x && c.y === p.y && c.z === p.z) return c.d
    const near = this.path.nearest(p.x, p.z, this.sNow)
    const r = rightFromYaw(this.path.sample(near.s).heading)
    let best = Infinity
    for (const side of [-1, 1]) {
      for (let d = 1; d <= UPDRAFT_REACH_M && d < best; d++) {
        const x = p.x + r.x * side * d
        const z = p.z + r.z * side * d
        if (this.terrain.heightAt(x, z, near.s) < p.y) continue
        if (this.terrain.slopeAt(x, z, near.s) > FACE_SLOPE) best = d
        break
      }
    }
    this.faceCache = { x: p.x, y: p.y, z: p.z, d: best }
    return best
  }

  /** Rising air off a cliff face beside the eagle, m/s. */
  updraftAt(p: Vec3): number {
    const d = this.faceDistance(p)
    return d < UPDRAFT_REACH_M ? UPDRAFT_MS * (1 - d / UPDRAFT_REACH_M) : 0
  }

  inWaterfall(p: Vec3): boolean {
    return this.obstacles.waterfallsNear(p, 0).some((w) => pointInObb(p, w.water))
  }

  inWaterfallGap(p: Vec3): Waterfall | null {
    return this.obstacles.waterfallsNear(p, 0).find((w) => w.gap !== null && pointInObb(p, w.gap)) ?? null
  }

  /** For the roar of falling water. */
  nearestWaterfallDist(p: Vec3): number {
    let best = Infinity
    for (const w of this.obstacles.waterfallsNear(p, 1000)) best = Math.min(best, obbDistance(p, w.water))
    return best
  }

  /** For the hum of the power lines. */
  nearestCableDist(p: Vec3): number {
    let best = Infinity
    for (const c of this.obstacles.cablesNear(p, 300)) {
      for (let i = 0; i + 1 < c.length; i++) best = Math.min(best, segDist(p, c[i], c[i + 1]))
    }
    return best
  }

  tilesNeeded(sNow: number): TileKey[] {
    return tilesNeeded(this.path, sNow)
  }
}
