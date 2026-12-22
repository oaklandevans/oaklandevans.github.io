import { normalize, v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import { LAKE_HALF_WIDTH } from './path'
import type { CanyonPath } from './path'
import { createNoise2D, ridged } from './noise'
import type { Noise2D } from './noise'

const smootherstep = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10)
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** Distance after the finish over which the canyon floor floods into the lake. */
const LAKE_FLOOD_M = 150
const LAKE_FLOOR = -3
/** Past the rim, mountains blend over this distance into a far field that ignores the canyon. */
const FAR_BLEND_M = 400
/** Widest half-width (the lake) plus the blend: anything further from the path is far field. */
/** Ground further than this from the centre line doesn't depend on the canyon. */
export const FAR_REACH_M = LAKE_HALF_WIDTH + FAR_BLEND_M
/** Segments per bounding box in heightGrid. */
const CHUNK = 8

/**
 * Height of the ground anywhere, carved from the canyon path. The renderer builds its meshes from
 * this same function, and collision reads it too, so what you see is what you hit.
 */
export class Terrain {
  readonly waterLevel = 0.5
  private readonly nFloor: Noise2D
  private readonly nRim: Noise2D
  private readonly nCrag: Noise2D
  private readonly nRidge: Noise2D
  private lastS = 0

  constructor(
    seed: number,
    private readonly path: CanyonPath
  ) {
    this.nFloor = createNoise2D(seed * 4 + 1)
    this.nRim = createNoise2D(seed * 4 + 2)
    this.nCrag = createNoise2D(seed * 4 + 3)
    this.nRidge = createNoise2D(seed * 4 + 4)
  }

  heightAt(x: number, z: number, sHint?: number): number {
    const near = this.path.nearestWithin(x, z, sHint ?? this.lastS, FAR_REACH_M)
    if (near) this.lastS = near.s
    return this.heightFrom(x, z, near)
  }

  /**
   * Heights on a grid of nx × nz points starting at (x0, z0), row by row along +x, spaced `step` apart.
   * Gives the same values as heightAt, much faster: it tests only the path segments near the grid,
   * starting each point from the segment that won the point before.
   */
  heightGrid(x0: number, z0: number, step: number, nx: number, nz = nx): Float32Array {
    const out = new Float32Array(nx * nz)
    const x1 = x0 + (nx - 1) * step
    const z1 = z0 + (nz - 1) * step
    const ids = this.path.segmentIdsNear(x0 - FAR_REACH_M, z0 - FAR_REACH_M, x1 + FAR_REACH_M, z1 + FAR_REACH_M)
    // Chunks of consecutive segments with bounding boxes, so most are skipped with one box test.
    const chunks: { ids: number[]; minX: number; minZ: number; maxX: number; maxZ: number }[] = []
    for (const id of ids) {
      const e = this.path.segmentEnds(id)
      if (!e) continue
      let c = chunks[chunks.length - 1]
      if (!c || c.ids.length >= CHUNK || c.ids[c.ids.length - 1] !== id - 1) {
        c = { ids: [], minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity }
        chunks.push(c)
      }
      c.ids.push(id)
      c.minX = Math.min(c.minX, e.ax, e.bx)
      c.maxX = Math.max(c.maxX, e.ax, e.bx)
      c.minZ = Math.min(c.minZ, e.az, e.bz)
      c.maxZ = Math.max(c.maxZ, e.az, e.bz)
    }
    const reach2 = FAR_REACH_M * FAR_REACH_M
    let lastChunk = 0
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * step
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * step
        let best: { s: number; lateral: number; d2: number } | null = null
        const tryChunk = (ci: number): void => {
          const c = chunks[ci]
          const dx = Math.max(c.minX - x, 0, x - c.maxX)
          const dz = Math.max(c.minZ - z, 0, z - c.maxZ)
          const box2 = dx * dx + dz * dz
          if (box2 > reach2 || (best && box2 > best.d2)) return
          for (const id of c.ids) {
            const hit = this.path.projectSegment(id, x, z)
            if (hit && (!best || hit.d2 < best.d2)) {
              best = hit
              lastChunk = ci
            }
          }
        }
        if (chunks.length) {
          const first = lastChunk
          tryChunk(first)
          for (let ci = 0; ci < chunks.length; ci++) if (ci !== first) tryChunk(ci)
        }
        const near = best as { s: number; lateral: number; d2: number } | null
        out[j * nx + i] = this.heightFrom(x, z, near && near.d2 <= reach2 ? near : null)
      }
    }
    return out
  }

  /** The height at (x, z) given its nearest point on the path, or null when that is beyond FAR_REACH_M. */
  private heightFrom(x: number, z: number, near: { s: number; lateral: number } | null): number {
    const rimNoise = 0.5 + 0.5 * this.nRim(x * 0.003, z * 0.003)
    const farRim = 240 + 80 * rimNoise
    const peaks = 350 * ridged(this.nRidge, x * 0.0012, z * 0.0012)
    if (!near) return farRim + peaks

    const smp = this.path.sample(near.s)
    const w = smp.halfWidth
    const d = Math.abs(near.lateral)

    // Rim height follows the width smoothly: low walls in the wide valley, tall ones in the canyon.
    const rimK = clamp01((260 - w) / 60)
    const rim = 120 + 120 * rimK + (60 + 20 * rimK) * rimNoise

    if (d > w) {
      // Beyond the rim the ground climbs into mountains that, 400 m out, no longer depend on the canyon.
      const k = clamp01((d - w) / FAR_BLEND_M)
      return rim + (farRim - rim) * smootherstep(k) + peaks * k
    }

    const finish = this.path.finishS
    const lake = finish === null ? 0 : clamp01((near.s - finish) / LAKE_FLOOD_M)
    const inner = 0.35 + 0.45 * lake

    const floor = 2 + 1.5 * this.nFloor(x * 0.02, z * 0.02)
    const riverHalf = 0.12 * w
    const river = d < riverHalf ? -2.5 * (1 - (d / riverHalf) ** 2) : 0
    const base = floor + river + (LAKE_FLOOR - (floor + river)) * lake

    const u = clamp01((d - inner * w) / ((1 - inner) * w))
    // Crags break up the wall face but fade out at the floor and the rim so nothing steps.
    const crag = 15 * this.nCrag(x * 0.05, z * 0.05) * 4 * u * (1 - u)
    const wall = (rim - base) * Math.pow(smootherstep(u), 0.6) + crag
    return base + wall
  }

  normalAt(x: number, z: number, sHint?: number): Vec3 {
    const e = 1
    const hx = this.heightAt(x - e, z, sHint) - this.heightAt(x + e, z, sHint)
    const hz = this.heightAt(x, z - e, sHint) - this.heightAt(x, z + e, sHint)
    return normalize(v3(hx, 2 * e, hz))
  }

  /** 0 for flat ground, 1 for a vertical face (the angle from horizontal over 90°). */
  slopeAt(x: number, z: number, sHint?: number): number {
    const n = this.normalAt(x, z, sHint)
    return Math.acos(Math.max(-1, Math.min(1, n.y))) / (Math.PI / 2)
  }
}
