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
  | 'greenhouse' // low glass hall with grow lights
  | 'silo' // grain silo (box is its bounding square)
  | 'rock' // canyon mesa, or a rock span roofing a road tunnel
  | 'hangar' // shipyard hangar
  | 'hull' // a docked ship, held up on pylons
  | 'gantry' // shipyard crane tower or pylon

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

/** Districts are separate domes (or, for the finale, the open shipyard); missions say which. */
export type District = 'core' | 'industrial' | 'agri' | 'mining' | 'orbit'

/** A crop field: flat ground decoration, no collision. */
export interface Field {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  crop: number // 0..1, picks the crop colour
}

export interface City {
  district: District
  buildings: Building[]
  fields: Field[]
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
  const fields: Field[] = []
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
      switch (district) {
        case 'core':
          coreBlock(buildings, rng, x0, z0, size, edge)
          break
        case 'industrial':
          industrialBlock(buildings, rng, x0, z0, size, edge)
          break
        case 'agri':
          agriBlock(buildings, fields, rng, x0, z0, size)
          break
        case 'mining':
          miningBlock(buildings, rng, x0, z0, size, edge)
          break
        case 'orbit':
          orbitBlock(buildings, rng, x0, z0, size)
          break
      }
      info.footings = buildings.slice(before).filter((b) => b.base === 0 && FOOTING_STYLES.has(b.style))
    }
  }
  connectBlocks(buildings, blocks, rng, district)
  const lines = Array.from({ length: GRID_BLOCKS + 1 }, (_, i) => roadLine(i))
  return { district, buildings, fields, roadLinesX: lines, roadLinesZ: [...lines] }
}

/** Boxes solid and wide enough to hang a bridge, pipe or tunnel roof from. */
const FOOTING_STYLES = new Set<BuildingStyle>(['office', 'ribbon', 'industrial', 'rock', 'hangar', 'tank', 'silo'])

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

/** Farm dome: crop fields, rows of greenhouses, silo clusters and a few processing plants. */
function agriBlock(out: Building[], fields: Field[], rng: Rng, x0: number, z0: number, size: number): void {
  const hue = rng()
  const roll = rng()
  if (roll < 0.4) {
    fields.push({ minX: x0, maxX: x0 + size, minZ: z0, maxZ: z0 + size, crop: rng() })
    if (rng() < 0.5) out.push(box(x0 + 3, z0 + 3, 14, 10, 0, randRange(rng, 7, 11), 'industrial', hue, true)) // farmhouse
  } else if (roll < 0.7) {
    const rows = 2 + Math.floor(rng() * 2)
    const gap = 4
    const d = (size - gap * (rows + 1)) / rows
    for (let r = 0; r < rows; r++) out.push(box(x0 + gap, z0 + gap + r * (d + gap), size - gap * 2, d, 0, randRange(rng, 7, 12), 'greenhouse', hue, true))
  } else if (roll < 0.87) {
    const n = 2 + Math.floor(rng() * 3)
    for (let i = 0; i < n; i++) {
      const r = randRange(rng, 5, 7)
      const cx = x0 + 10 + i * ((size - 20) / Math.max(1, n - 1))
      out.push(box(cx - r, z0 + size * 0.3 - r, r * 2, r * 2, 0, randRange(rng, 30, 58), 'silo', hue, true))
    }
    out.push(box(x0 + 4, z0 + size * 0.55, size - 8, size * 0.4, 0, randRange(rng, 12, 22), 'industrial', hue, true))
  } else {
    out.push(box(x0 + 4, z0 + 4, size - 8, size - 8, 0, randRange(rng, 18, 40), rng() < 0.5 ? 'ribbon' : 'industrial', hue, true))
  }
}

/** Mining district: towering rock mesas cut by road canyons, with quarry works between them. */
function miningBlock(out: Building[], rng: Rng, x0: number, z0: number, size: number, edge: number): void {
  if (rng() < 0.68 || edge > 0.8) {
    // Mesas get taller toward the dome wall, so the middle reads as a quarry bowl.
    tower(out, rng, [x0 + 2, z0 + 2, size - 4, size - 4], randRange(rng, 95, 150) + edge * 110, 'rock')
  } else {
    const hue = rng()
    out.push(box(x0 + 3, z0 + 3, size * 0.55, size * 0.5, 0, randRange(rng, 14, 26), 'industrial', hue, true))
    const r = randRange(rng, 6, 9)
    out.push(box(x0 + size * 0.75 - r, z0 + size * 0.25 - r, r * 2, r * 2, 0, randRange(rng, 12, 22), 'tank', hue, true))
    const sr = randRange(rng, 3, 4)
    out.push(box(x0 + size * 0.3 - sr, z0 + size * 0.78 - sr, sr * 2, sr * 2, 0, randRange(rng, 70, 120), 'stack', hue))
    out.push(box(x0 + size * 0.62, z0 + size * 0.6, 3, 3, 0, randRange(rng, 45, 80), 'gantry', hue)) // drill derrick
  }
}

/** Open-space shipyard: hangars, ships docked on pylons, crane gantries and control towers. */
function orbitBlock(out: Building[], rng: Rng, x0: number, z0: number, size: number): void {
  const hue = rng()
  const roll = rng()
  if (roll < 0.3) {
    out.push(box(x0 + 3, z0 + 3, size - 6, size - 6, 0, randRange(rng, 28, 55), 'hangar', hue, true))
  } else if (roll < 0.58) {
    const alongX = rng() < 0.5
    const w = randRange(rng, 18, 26)
    const len = size - 4
    const base = randRange(rng, 14, 24)
    const top = base + randRange(rng, 16, 28)
    const off = (size - w) / 2
    const hx = alongX ? x0 + 2 : x0 + off
    const hz = alongX ? z0 + off : z0 + 2
    out.push(box(hx, hz, alongX ? len : w, alongX ? w : len, base, top, 'hull', hue, true))
    for (const t of [0.2, 0.75]) {
      const px = alongX ? x0 + 2 + len * t : x0 + size / 2 - 2
      const pz = alongX ? z0 + size / 2 - 2 : z0 + 2 + len * t
      out.push(box(px, pz, 4, 4, 0, base, 'gantry', hue))
    }
  } else if (roll < 0.78) {
    const n = 1 + Math.floor(rng() * 2)
    for (let i = 0; i < n; i++) out.push(box(x0 + 8 + i * (size - 22), z0 + 8, 6, 6, 0, randRange(rng, 90, 170), 'gantry', hue))
    out.push(box(x0 + 4, z0 + size * 0.5, size - 8, size * 0.45, 0, randRange(rng, 10, 18), 'hangar', hue, true))
  } else {
    tower(out, rng, [x0 + 10, z0 + 10, size - 20, size - 20], randRange(rng, 60, 150), 'ribbon')
  }
}

/**
 * Hang skybridges (core) or pipe racks (industrial) across roads between neighbouring blocks,
 * from the face of a building on one side to the facing building on the other.
 */
function connectBlocks(out: Building[], blocks: BlockInfo[], rng: Rng, district: District): void {
  const at = (bx: number, bz: number): BlockInfo | undefined => blocks[bx * GRID_BLOCKS + bz]
  const chance = { core: 0.3, industrial: 0.35, agri: 0.15, mining: 0.4, orbit: 0.2 }[district]
  for (const a of blocks) {
    for (const [dx, dz] of [
      [1, 0],
      [0, 1]
    ]) {
      const b = at(a.bx + dx, a.bz + dz)
      if (!b || a.bx + dx >= GRID_BLOCKS || a.bz + dz >= GRID_BLOCKS || rng() > chance) continue
      const alongX = dx === 1 // the link runs along x, across a north–south road
      const crossedRoad = alongX ? a.bx + 1 : a.bz + 1
      const span = SPANS[district]
      if (span.avoidLanes && isLaneRoad(crossedRoad)) continue
      // Facing buildings: the most easterly/southerly in A and most westerly/northerly in B.
      const pa = [...a.footings].sort((p, q) => (alongX ? q.maxX - p.maxX : q.maxZ - p.maxZ))[0]
      const pb = [...b.footings].sort((p, q) => (alongX ? p.minX - q.minX : p.minZ - q.minZ))[0]
      if (!pa || !pb) continue
      const lo = alongX ? Math.max(pa.minZ, pb.minZ) : Math.max(pa.minX, pb.minX)
      const hi = alongX ? Math.min(pa.maxZ, pb.maxZ) : Math.min(pa.maxX, pb.maxX)
      const maxTop = Math.min(pa.height, pb.height)
      // Tunnels roof most of the shared frontage; bridges and pipes are narrow.
      const width = span.tunnel ? hi - lo - 4 : span.width
      if (hi - lo < width + 4 || width < 2) continue
      if (maxTop - 6 < span.minY + 4) continue
      const y = randRange(rng, span.minY, Math.min(maxTop - 6, span.maxY))
      const top = span.tunnel ? maxTop - randRange(rng, 0, 25) : y + span.thick
      if (top <= y + 2) continue
      const mid = span.tunnel ? (lo + hi) / 2 : randRange(rng, lo + width / 2 + 1, hi - width / 2 - 1)
      if (alongX) out.push(box(pa.maxX, mid - width / 2, pb.minX - pa.maxX, width, y, top, span.style, pa.hue))
      else out.push(box(mid - width / 2, pa.maxZ, width, pb.minZ - pa.maxZ, y, top, span.style, pa.hue))
    }
  }
}

interface SpanRule {
  style: BuildingStyle
  width: number
  thick: number
  minY: number
  maxY: number
  tunnel: boolean // roof the road from y up to the mesa tops
  avoidLanes: boolean
}

const SPANS: Record<District, SpanRule> = {
  core: { style: 'bridge', width: 7, thick: 4.5, minY: 30, maxY: 400, tunnel: false, avoidLanes: true },
  industrial: { style: 'pipe', width: 4, thick: 3, minY: 9, maxY: 18, tunnel: false, avoidLanes: false },
  agri: { style: 'pipe', width: 3, thick: 2.5, minY: 9, maxY: 13, tunnel: false, avoidLanes: false },
  mining: { style: 'rock', width: 0, thick: 0, minY: 20, maxY: 42, tunnel: true, avoidLanes: false },
  orbit: { style: 'bridge', width: 6, thick: 4, minY: 26, maxY: 70, tunnel: false, avoidLanes: true }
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
