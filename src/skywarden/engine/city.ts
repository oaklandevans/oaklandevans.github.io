import type { Rng } from './rng'
import { randRange } from './rng'
import type { Vec3 } from './vec3'
import { v3 } from './vec3'
import {
  BLOCK_SIZE,
  BUILDING_MAX_HEIGHT,
  BUILDING_MIN_HEIGHT,
  CITY_HALF,
  GRID_BLOCKS,
  ROAD_WIDTH
} from './constants'

/** Axis-aligned box: a building footprint extruded from the ground (minY is always 0). */
export interface Building {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  height: number
  hue: number // 0..1, window-light tint for the renderer
}

export interface City {
  buildings: Building[]
  /** Road centrelines: x positions of north–south roads and z positions of east–west roads. */
  roadLinesX: number[]
  roadLinesZ: number[]
}

/** The block left empty for the relay tower (defend missions). */
export const RELAY_BLOCK = { i: 7, j: 7 }

/** Centre of road line i (0..GRID_BLOCKS), on either axis. */
export const roadLine = (i: number): number => -CITY_HALF + i * BLOCK_SIZE

/**
 * Generate the city: each block holds 1–4 towers, taller toward the centre so the skyline peaks
 * in a downtown core. A few blocks are left open as plazas for breathing room.
 */
export function generateCity(rng: Rng): City {
  const buildings: Building[] = []
  const half = ROAD_WIDTH / 2
  for (let bx = 0; bx < GRID_BLOCKS; bx++) {
    for (let bz = 0; bz < GRID_BLOCKS; bz++) {
      const x0 = roadLine(bx) + half
      const z0 = roadLine(bz) + half
      const size = BLOCK_SIZE - ROAD_WIDTH
      const cx = x0 + size / 2
      const cz = z0 + size / 2
      // 0 at the centre, 1 at the edge
      const edge = Math.min(1, Math.hypot(cx, cz) / CITY_HALF)
      if (bx === RELAY_BLOCK.i && bz === RELAY_BLOCK.j) continue // relay plaza
      if (rng() < 0.08) continue // plaza

      const heightScale = 1 - edge * 0.75
      const split = rng() < 0.55
      const parts = split ? subdivide(x0, z0, size, rng) : [[x0 + 3, z0 + 3, size - 6, size - 6]]
      for (const [px, pz, w, d] of parts) {
        const h = randRange(rng, BUILDING_MIN_HEIGHT, BUILDING_MIN_HEIGHT + (BUILDING_MAX_HEIGHT - BUILDING_MIN_HEIGHT) * heightScale)
        buildings.push({ minX: px, maxX: px + w, minZ: pz, maxZ: pz + d, height: Math.round(h), hue: rng() })
      }
    }
  }
  const lines = Array.from({ length: GRID_BLOCKS + 1 }, (_, i) => roadLine(i))
  return { buildings, roadLinesX: lines, roadLinesZ: [...lines] }
}

function subdivide(x0: number, z0: number, size: number, rng: Rng): [number, number, number, number][] {
  const gap = 4
  const s = (size - gap * 3) / 2
  const out: [number, number, number, number][] = []
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      if (rng() < 0.15) continue
      out.push([x0 + gap + i * (s + gap), z0 + gap + j * (s + gap), s, s])
    }
  }
  return out.length > 0 ? out : [[x0 + gap, z0 + gap, size - gap * 2, size - gap * 2]]
}

/** True when a sphere overlaps the building. */
export function sphereHitsBuilding(p: Vec3, r: number, b: Building): boolean {
  const cx = Math.max(b.minX, Math.min(p.x, b.maxX))
  const cy = Math.max(0, Math.min(p.y, b.height))
  const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ))
  return (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2 < r * r
}

/**
 * Push a sphere out of a building along the shallowest axis. Returns the corrected position and
 * the outward normal of the face it was pushed through, or null if there was no overlap.
 */
export function resolveSphereBuilding(p: Vec3, r: number, b: Building): { pos: Vec3; normal: Vec3 } | null {
  if (!sphereHitsBuilding(p, r, b)) return null
  const pushes: [number, Vec3][] = [
    [p.x + r - b.minX, v3(-1, 0, 0)],
    [b.maxX - (p.x - r), v3(1, 0, 0)],
    [p.z + r - b.minZ, v3(0, 0, -1)],
    [b.maxZ - (p.z - r), v3(0, 0, 1)],
    [b.height - (p.y - r), v3(0, 1, 0)]
  ]
  let best = pushes[0]
  for (const candidate of pushes) if (candidate[0] < best[0]) best = candidate
  const [depth, n] = best
  return { pos: v3(p.x + n.x * depth, p.y + n.y * depth, p.z + n.z * depth), normal: n }
}

/** True when a point is inside a building volume. */
export function pointInBuilding(p: Vec3, b: Building): boolean {
  return p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y >= 0 && p.y < b.height
}

/** Slab test: does the segment a→b pass through the building? */
export function segmentHitsBuilding(a: Vec3, c: Vec3, b: Building): boolean {
  let tMin = 0
  let tMax = 1
  const d = [c.x - a.x, c.y - a.y, c.z - a.z]
  const o = [a.x, a.y, a.z]
  const lo = [b.minX, 0, b.minZ]
  const hi = [b.maxX, b.height, b.maxZ]
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo[i] || o[i] > hi[i]) return false
    } else {
      let t1 = (lo[i] - o[i]) / d[i]
      let t2 = (hi[i] - o[i]) / d[i]
      if (t1 > t2) [t1, t2] = [t2, t1]
      tMin = Math.max(tMin, t1)
      tMax = Math.min(tMax, t2)
      if (tMin > tMax) return false
    }
  }
  return true
}

/**
 * Spatial hash of buildings by city block so collision queries only test nearby boxes.
 * Buildings never straddle blocks, so each lands in exactly one cell.
 */
export class BuildingIndex {
  private cells = new Map<number, Building[]>()

  constructor(public readonly buildings: Building[]) {
    for (const b of buildings) {
      const key = this.key(this.cell((b.minX + b.maxX) / 2), this.cell((b.minZ + b.maxZ) / 2))
      const list = this.cells.get(key)
      if (list) list.push(b)
      else this.cells.set(key, [b])
    }
  }

  private cell(v: number): number {
    return Math.floor((v + CITY_HALF) / BLOCK_SIZE)
  }

  private key(i: number, j: number): number {
    return (i + 64) * 256 + (j + 64)
  }

  /** Buildings whose block lies within `radius` of (x, z). */
  near(x: number, z: number, radius: number): Building[] {
    const out: Building[] = []
    const i0 = this.cell(x - radius)
    const i1 = this.cell(x + radius)
    const j0 = this.cell(z - radius)
    const j1 = this.cell(z + radius)
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.cells.get(this.key(i, j))
        if (list) out.push(...list)
      }
    }
    return out
  }

  /** True when the straight line between two points is not blocked by any building. */
  lineOfSight(a: Vec3, b: Vec3): boolean {
    const mx = (a.x + b.x) / 2
    const mz = (a.z + b.z) / 2
    const r = Math.hypot(a.x - b.x, a.z - b.z) / 2 + BLOCK_SIZE
    for (const bld of this.near(mx, mz, r)) if (segmentHitsBuilding(a, b, bld)) return false
    return true
  }

  pointBlocked(p: Vec3): boolean {
    for (const b of this.near(p.x, p.z, 1)) if (pointInBuilding(p, b)) return true
    return false
  }
}
