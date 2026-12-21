import { normalize, v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import type { CanyonPath } from './path'
import { createNoise2D, ridged } from './noise'
import type { Noise2D } from './noise'

const smootherstep = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10)
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** Distance after the finish over which the canyon floor floods into the lake. */
const LAKE_FLOOD_M = 150
const LAKE_FLOOR = -3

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
    const near = this.path.nearest(x, z, sHint ?? this.lastS)
    this.lastS = near.s
    const smp = this.path.sample(near.s)
    const w = smp.halfWidth
    const d = Math.abs(near.lateral)

    // Rim height follows the width smoothly: low walls in the wide valley, tall ones in the canyon.
    const rimK = clamp01((260 - w) / 60)
    const rimBase = 120 + 120 * rimK
    const rim = rimBase + (60 + 20 * rimK) * (0.5 + 0.5 * this.nRim(x * 0.003, z * 0.003))

    if (d > w) {
      const beyond = d - w
      return rim + 350 * ridged(this.nRidge, x * 0.0012, z * 0.0012) * clamp01(beyond / 400)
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
