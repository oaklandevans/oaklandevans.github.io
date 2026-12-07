import type { Rng } from './rng'
import { randRange } from './rng'
import type { Vec3 } from './vec3'
import { v3 } from './vec3'
import { BLOCK_SIZE, BUILDING_MAX_HEIGHT, BUILDING_MIN_HEIGHT, CITY_HALF, GRID_BLOCKS, ROAD_WIDTH } from './constants'

/** How the renderer should dress a box; collision treats them all as boxes. */
export type BuildingStyle =
  | 'office' // grid of windows
  | 'ribbon' // horizontal window bands
  | 'industrial' // panelled walls, few lights
  | 'spire' // thin rooftop needle
  | 'bridge' // enclosed skybridge spanning a road
  | 'tank' // cylindrical storage tank (box is its bounding square)
  | 'stack' // smokestack (box is its bounding square)
  | 'pipe' // elevated pipe rack spanning a road

/** Axis-aligned solid box from `base` up to `height` (both world y). */
export interface Building {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  base: number
  height: number
  hue: number // 0..1, light tint for the renderer
  style: BuildingStyle
  /** Nothing sits on top of it, so a rooftop turret can stand at its centre. */
  roof: boolean
}

/** Districts are separate domes with their own look; missions say which one they're in. */
export type District = 'core' | 'industrial'

export interface City {
  district: District
  buildings: Building[]
  /** Road centrelines: x positions of north–south roads and z positions of east–west roads. */
  roadLinesX: number[]
  roadLinesZ: number[]
}

/** The block left empty for the relay tower (defend missions). */
export const RELAY_BLOCK = { i: 7, j: 7 }

/** Air-traffic lanes follow even-numbered roads, so skybridges only cross odd ones. */
export const isLaneRoad = (i: number): boolean => i % 2 === 0

/** Centre of road line i (0..GRID_BLOCKS), on either axis. */
export const roadLine = (i: number): number => -CITY_HALF + i * BLOCK_SIZE

type Lot = [number, number, number, number] // x, z, width, depth

interface BlockInfo {
  bx: number
  bz: number
  /** Ground-level boxes in this block, for hanging bridges and pipes between blocks. */
  footings: Building[]
}

const box = (
  minX: number,
  minZ: number,
  w: number,
  d: number,
  base: number,
  top: number,
  style: BuildingStyle,
  hue: number,
  roof = false
): Building => ({ minX, maxX: minX + w, minZ, maxZ: minZ + d, base, height: Math.round(top), hue, style, roof })

/**
 * Generate a district. The core is a dense downtown whose towers step back as they rise and peak
 * in the middle, joined by skybridges. The industrial dome is low and sprawling: tank farms,
 * smokestacks, sheds and pipe racks, with a few mid-rise blocks.
 */
export function generateCity(rng: Rng, district: District = 'core'): City {
  const buildings: Building[] = []
  const blocks: BlockInfo[] = []
  const half = ROAD_WIDTH / 2
  const size = BLOCK_SIZE - ROAD_WIDTH
  for (let bx = 0; bx < GRID_BLOCKS; bx++) {
    for (let bz = 0; bz < GRID_BLOCKS; bz++) {
      const info: BlockInfo = { bx, bz, footings: [] }
      blocks.push(info)
      if (bx === RELAY_BLOCK.i && bz === RELAY_BLOCK.j) continue // relay plaza
      const x0 = roadLine(bx) + half
      const z0 = roadLine(bz) + half
      // 0 at the centre, 1 at the edge
      const edge = Math.min(1, Math.hypot(x0 + size / 2, z0 + size / 2) / CITY_HALF)
      const before = buildings.length
      if (district === 'core') coreBlock(buildings, rng, x0, z0, size, edge)
      else industrialBlock(buildings, rng, x0, z0, size, edge)
      info.footings = buildings.slice(before).filter((b) => b.base === 0 && (b.style === 'office' || b.style === 'ribbon' || b.style === 'industrial'))
    }
  }
  connectBlocks(buildings, blocks, rng, district)
  const lines = Array.from({ length: GRID_BLOCKS + 1 }, (_, i) => roadLine(i))
  return { district, buildings, roadLinesX: lines, roadLinesZ: [...lines] }
}

function coreBlock(out: Building[], rng: Rng, x0: number, z0: number, size: number, edge: number): void {
  if (rng() < 0.06) return // plaza
  const heightScale = 1 - edge * 0.7
  const roll = rng()
  const lots: Lot[] = roll < 0.35 ? [[x0 + 3, z0 + 3, size - 6, size - 6]] : roll < 0.6 ? splitTwo(x0, z0, size, rng) : subdivide(x0, z0, size, rng)
  for (const lot of lots) {
    const total = randRange(rng, BUILDING_MIN_HEIGHT + 15, BUILDING_MIN_HEIGHT + 15 + (BUILDING_MAX_HEIGHT - BUILDING_MIN_HEIGHT) * heightScale)
    tower(out, rng, lot, total, rng() < 0.6 ? 'office' : 'ribbon')
  }
}

/** A stepped tower: each tier is inset from the one below, like a setback skyscraper. */
function tower(out: Building[], rng: Rng, [x, z, w, d]: Lot, total: number, style: BuildingStyle): void {
  const hue = rng()
  const tiers = total > 170 ? 3 : total > 90 ? 2 : 1
  let base = 0
  let lx = x
  let lz = z
  let lw = w
  let ld = d
  for (let t = 0; t < tiers; t++) {
    const last = t === tiers - 1
    const share = last ? 1 : randRange(rng, 0.45, 0.65)
    const top = last ? total : base + (total - base) * share
    const tier = box(lx, lz, lw, ld, base, top, style, hue, last)
    out.push(tier)
    base = tier.height
    const inset = Math.min(lw, ld) * randRange(rng, 0.12, 0.2)
    lx += inset
    lz += inset
    lw -= inset * 2
    ld -= inset * 2
    if (lw < 8 || ld < 8) {
      tier.roof = true
      break
    }
  }
  const top = out[out.length - 1]
  if (total > 140 && rng() < 0.45) {
    const s = randRange(rng, 2, 4)
    const cx = (top.minX + top.maxX) / 2 - s / 2
    const cz = (top.minZ + top.maxZ) / 2 - s / 2
    out.push(box(cx, cz, s, s, top.height, top.height + randRange(rng, 18, 55), 'spire', hue))
    top.roof = false
  }
}

function industrialBlock(out: Building[], rng: Rng, x0: number, z0: number, size: number, edge: number): void {
  const hue = rng()
  const roll = rng()
  if (roll < 0.28) {
    // Tank farm: a grid of round tanks.
    const n = rng() < 0.5 ? 2 : 3
    const cell = size / n
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (rng() < 0.15) continue
        const r = cell * randRange(rng, 0.32, 0.42)
        const cx = x0 + cell * (i + 0.5)
        const cz = z0 + cell * (j + 0.5)
        out.push(box(cx - r, cz - r, r * 2, r * 2, 0, randRange(rng, 14, 34), 'tank', hue, true))
      }
    }
  } else if (roll < 0.55) {
    // Smelter: a long shed with a row of smokestacks behind it.
    const shedD = size * 0.55
    out.push(box(x0 + 3, z0 + 3, size - 6, shedD, 0, randRange(rng, 22, 40), 'industrial', hue, true))
    const stacks = 1 + Math.floor(rng() * 3)
    for (let i = 0; i < stacks; i++) {
      const r = randRange(rng, 3, 4.5)
      const cx = x0 + (size / (stacks + 1)) * (i + 1)
      const cz = z0 + shedD + (size - shedD) / 2 + 2
      out.push(box(cx - r, cz - r, r * 2, r * 2, 0, randRange(rng, 95, 175), 'stack', hue))
    }
  } else if (roll < 0.8 || edge > 0.75) {
    // Factory sheds of mixed heights.
    for (const [x, z, w, d] of splitTwo(x0, z0, size, rng)) out.push(box(x, z, w, d, 0, randRange(rng, 18, 55), 'industrial', hue, true))
  } else {
    // Company offices and worker housing: plain mid-rise slabs.
    for (const lot of subdivide(x0, z0, size, rng)) tower(out, rng, lot, randRange(rng, 50, 130), rng() < 0.5 ? 'ribbon' : 'industrial')
  }
}

/**
 * Hang skybridges (core) or pipe racks (industrial) across roads between neighbouring blocks,
 * from the face of a building on one side to the facing building on the other.
 */
function connectBlocks(out: Building[], blocks: BlockInfo[], rng: Rng, district: District): void {
  const at = (bx: number, bz: number): BlockInfo | undefined => blocks[bx * GRID_BLOCKS + bz]
  const chance = district === 'core' ? 0.3 : 0.35
  for (const a of blocks) {
    for (const [dx, dz] of [
      [1, 0],
      [0, 1]
    ]) {
      const b = at(a.bx + dx, a.bz + dz)
      if (!b || a.bx + dx >= GRID_BLOCKS || a.bz + dz >= GRID_BLOCKS || rng() > chance) continue
      const alongX = dx === 1 // the link runs along x, across a north–south road
      const crossedRoad = alongX ? a.bx + 1 : a.bz + 1
      if (district === 'core' && isLaneRoad(crossedRoad)) continue
      // Facing buildings: the most easterly/southerly in A and most westerly/northerly in B.
      const pa = [...a.footings].sort((p, q) => (alongX ? q.maxX - p.maxX : q.maxZ - p.maxZ))[0]
      const pb = [...b.footings].sort((p, q) => (alongX ? p.minX - q.minX : p.minZ - q.minZ))[0]
      if (!pa || !pb) continue
      const lo = alongX ? Math.max(pa.minZ, pb.minZ) : Math.max(pa.minX, pb.minX)
      const hi = alongX ? Math.min(pa.maxZ, pb.maxZ) : Math.min(pa.maxX, pb.maxX)
      const width = district === 'core' ? 7 : 4
      if (hi - lo < width + 4) continue
      const maxY = Math.min(pa.height, pb.height) - 6
      const minY = district === 'core' ? 30 : 9
      if (maxY < minY + 4) continue
      const y = district === 'core' ? randRange(rng, minY, maxY) : randRange(rng, minY, Math.min(maxY, 18))
      const thick = district === 'core' ? 4.5 : 3
      const mid = randRange(rng, lo + width / 2 + 1, hi - width / 2 - 1)
      const style: BuildingStyle = district === 'core' ? 'bridge' : 'pipe'
      if (alongX) out.push(box(pa.maxX, mid - width / 2, pb.minX - pa.maxX, width, y, y + thick, style, pa.hue))
      else out.push(box(mid - width / 2, pa.maxZ, width, pb.minZ - pa.maxZ, y, y + thick, style, pa.hue))
    }
  }
}

function splitTwo(x0: number, z0: number, size: number, rng: Rng): Lot[] {
  const gap = 4
  const cut = size * randRange(rng, 0.35, 0.65)
  return rng() < 0.5
    ? [
        [x0 + gap, z0 + gap, cut - gap * 1.5, size - gap * 2],
        [x0 + cut + gap / 2, z0 + gap, size - cut - gap * 1.5, size - gap * 2]
      ]
    : [
        [x0 + gap, z0 + gap, size - gap * 2, cut - gap * 1.5],
        [x0 + gap, z0 + cut + gap / 2, size - gap * 2, size - cut - gap * 1.5]
      ]
}

function subdivide(x0: number, z0: number, size: number, rng: Rng): Lot[] {
  const gap = 4
  const s = (size - gap * 3) / 2
  const out: Lot[] = []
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
  const cy = Math.max(b.base, Math.min(p.y, b.height))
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
    [b.height - (p.y - r), v3(0, 1, 0)],
    [p.y + r - b.base, v3(0, -1, 0)]
  ]
  let best = pushes[0]
  for (const candidate of pushes) if (candidate[0] < best[0]) best = candidate
  const [depth, n] = best
  return { pos: v3(p.x + n.x * depth, p.y + n.y * depth, p.z + n.z * depth), normal: n }
}

/** True when a point is inside a building volume. */
export function pointInBuilding(p: Vec3, b: Building): boolean {
  return p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y >= b.base && p.y < b.height
}

/** Slab test: does the segment a→b pass through the building? */
export function segmentHitsBuilding(a: Vec3, c: Vec3, b: Building): boolean {
  let tMin = 0
  let tMax = 1
  const d = [c.x - a.x, c.y - a.y, c.z - a.z]
  const o = [a.x, a.y, a.z]
  const lo = [b.minX, b.base, b.minZ]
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
 * Bridges and pipe racks span roads, so each box is filed under every block it overlaps.
 */
export class BuildingIndex {
  private cells = new Map<number, Building[]>()

  constructor(public readonly buildings: Building[]) {
    for (const b of buildings) {
      for (let i = this.cell(b.minX); i <= this.cell(b.maxX); i++) {
        for (let j = this.cell(b.minZ); j <= this.cell(b.maxZ); j++) {
          const key = this.key(i, j)
          const list = this.cells.get(key)
          if (list) list.push(b)
          else this.cells.set(key, [b])
        }
      }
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
    const i0 = this.cell(x - radius)
    const i1 = this.cell(x + radius)
    const j0 = this.cell(z - radius)
    const j1 = this.cell(z + radius)
    if (i0 === i1 && j0 === j1) return this.cells.get(this.key(i0, j0)) ?? []
    const out = new Set<Building>()
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = this.cells.get(this.key(i, j))
        if (list) for (const b of list) out.add(b)
      }
    }
    return [...out]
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
