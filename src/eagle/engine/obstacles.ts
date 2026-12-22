import { mulberry32 } from '../../shared/rng'
import type { Rng } from '../../shared/rng'
import { forwardFromYaw, rightFromYaw, v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import type { CanyonPath } from './path'
import type { Terrain } from './terrain'
import { STAGES, STAGE3_TWO_LEVELS_AT } from './stages'
import type { StageDef } from './stages'

/** Oriented box: local x runs along rightFromYaw(yaw), y up, local z along forwardFromYaw(yaw). */
export interface Obb {
  center: Vec3
  half: Vec3
  yaw: number
}

export interface Tree {
  id: number
  s: number
  x: number
  z: number
  /** Ground height at the trunk. */
  y: number
  height: number
  /** Crown radius at its base (a quarter of the way up). */
  radius: number
  variant: 0 | 1 | 2
}

export interface Tower {
  base: Vec3
  top: Vec3
}

export interface PowerSpan {
  id: number
  s: number
  towers: [Tower, Tower]
  /** Each cable is a 9-point polyline sagging 8 m between the towers. */
  cables: Vec3[][]
  /** Orange marker balls (radius MARKER_R) on the top cable. */
  markers: Vec3[]
}

export interface Waterfall {
  id: number
  s: number
  side: -1 | 1
  top: Vec3
  bottom: Vec3
  width: number
  water: Obb
  gap: Obb | null
}

export interface Rock {
  id: number
  s: number
  /** 'lip' is the ledge a waterfall pours from; it travels with its waterfall rather than counting as a hazard. */
  kind: 'arch' | 'overhang' | 'lip'
  boxes: Obb[]
}

export const MARKER_R = 0.6
export const CABLE_SAG = 8

type HazardKind = 'span' | 'waterfall' | 'arch'

const BLOCK_M = 100
const TREE_GRID_M = 8
const TREE_CELL_M = 32
/** Nothing grows within this of the finish line, and no hazard stands within the second. */
const TREE_FINISH_GAP_M = 50
const HAZARD_FINISH_GAP_M = 200
const DEG = Math.PI / 180

export function pointInObb(p: Vec3, b: Obb): boolean {
  const dx = p.x - b.center.x
  const dy = p.y - b.center.y
  const dz = p.z - b.center.z
  const c = Math.cos(b.yaw)
  const s = Math.sin(b.yaw)
  const lx = dx * c - dz * s // dot with rightFromYaw = (cos, 0, −sin)
  const lz = -dx * s - dz * c // dot with forwardFromYaw = (−sin, 0, −cos)
  return Math.abs(lx) <= b.half.x && Math.abs(dy) <= b.half.y && Math.abs(lz) <= b.half.z
}

/** Trees, power lines, waterfalls and rocks along the canyon, placed ahead of the eagle by fixed rules. */
export class Obstacles {
  private trees: Tree[] = []
  private spans: PowerSpan[] = []
  private falls: Waterfall[] = []
  private rocks: Rock[] = []
  private readonly treeGrid = new Map<string, Tree[]>()
  private readonly hazardRng: Rng
  private genTo = 0
  private nextId = 1
  private nextHazardS: number | null = null
  private lastHazardS = -Infinity
  private owed: Record<HazardKind, number> = { span: 0, waterfall: 0, arch: 0 }
  private owedStage = 0
  private ver = 0

  constructor(
    private readonly seed: number,
    private readonly path: CanyonPath,
    private readonly terrain: Terrain
  ) {
    this.hazardRng = mulberry32((seed * 2654435761) >>> 0)
  }

  get version(): number {
    return this.ver
  }

  /** Generate everything up to s1 (blocks are always generated in order, so the result only depends on the seed). */
  generate(_s0: number, s1: number): void {
    const limit = Math.min(s1, this.path.endS - BLOCK_M)
    let changed = false
    while (this.genTo < limit) {
      this.genBlock(this.genTo, this.genTo + BLOCK_M)
      this.genTo += BLOCK_M
      changed = true
    }
    if (changed) this.ver++
  }

  trimBefore(s: number): void {
    this.drop((o) => o.s < s, (o) => o.s < s)
  }

  /** Drop what lies too close past a finish placed after it was generated, as if it had been known. */
  dropPastFinish(finish: number): void {
    this.drop((t) => t.s > finish - TREE_FINISH_GAP_M, (o) => o.s > finish - HAZARD_FINISH_GAP_M)
  }

  private drop(tree: (t: Tree) => boolean, hazard: (o: { s: number }) => boolean): void {
    const before = this.trees.length + this.spans.length + this.falls.length + this.rocks.length
    for (const t of this.trees.filter(tree)) {
      const key = this.cellKey(t.x, t.z)
      const list = this.treeGrid.get(key)
      if (!list) continue
      const left = list.filter((o) => o !== t)
      if (left.length) this.treeGrid.set(key, left)
      else this.treeGrid.delete(key)
    }
    this.trees = this.trees.filter((t) => !tree(t))
    this.spans = this.spans.filter((o) => !hazard(o))
    this.falls = this.falls.filter((o) => !hazard(o))
    this.rocks = this.rocks.filter((o) => !hazard(o))
    if (this.trees.length + this.spans.length + this.falls.length + this.rocks.length !== before) this.ver++
  }

  inRange(s0: number, s1: number): { trees: Tree[]; spans: PowerSpan[]; waterfalls: Waterfall[]; rocks: Rock[] } {
    const pick = <T extends { s: number }>(list: T[]): T[] => list.filter((o) => o.s >= s0 && o.s <= s1)
    return { trees: pick(this.trees), spans: pick(this.spans), waterfalls: pick(this.falls), rocks: pick(this.rocks) }
  }

  /** Power-line spans whose s lies in [s0, s1]. */
  spansIn(s0: number, s1: number): PowerSpan[] {
    return this.spans.filter((o) => o.s >= s0 && o.s <= s1)
  }

  treesNear(x: number, z: number, r: number): Tree[] {
    const out: Tree[] = []
    const reach = r + 5
    const x0 = Math.floor((x - reach) / TREE_CELL_M)
    const x1 = Math.floor((x + reach) / TREE_CELL_M)
    const z0 = Math.floor((z - reach) / TREE_CELL_M)
    const z1 = Math.floor((z + reach) / TREE_CELL_M)
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = this.treeGrid.get(`${ix},${iz}`)
        if (!list) continue
        for (const t of list) if (Math.hypot(t.x - x, t.z - z) <= r + t.radius) out.push(t)
      }
    }
    return out
  }

  cablesNear(p: Vec3, r: number): Vec3[][] {
    const out: Vec3[][] = []
    for (const span of this.spans) {
      const [a, b] = span.towers
      const cx = (a.top.x + b.top.x) / 2
      const cz = (a.top.z + b.top.z) / 2
      const reach = Math.hypot(a.top.x - b.top.x, a.top.z - b.top.z) / 2 + 10 + r
      if (Math.hypot(p.x - cx, p.z - cz) <= reach) out.push(...span.cables)
    }
    return out
  }

  rocksNear(p: Vec3, r: number): Obb[] {
    const out: Obb[] = []
    for (const rock of this.rocks) {
      for (const box of rock.boxes) {
        const reach = Math.hypot(box.half.x, box.half.y, box.half.z) + r
        if (Math.hypot(p.x - box.center.x, p.y - box.center.y, p.z - box.center.z) <= reach) out.push(box)
      }
    }
    return out
  }

  waterfallsNear(p: Vec3, r: number): Waterfall[] {
    return this.falls.filter((w) => {
      const reach = Math.hypot(w.water.half.x, w.water.half.y, w.water.half.z) + r + (w.gap ? 12 : 0)
      return Math.hypot(p.x - w.water.center.x, p.y - w.water.center.y, p.z - w.water.center.z) <= reach
    })
  }

  // ── generation ────────────────────────────────────────────────────────────

  private genBlock(a: number, b: number): void {
    this.genTrees(a, b)
    for (let s = a; s < b; s += 10) this.considerHazard(s)
  }

  private cellKey(x: number, z: number): string {
    return `${Math.floor(x / TREE_CELL_M)},${Math.floor(z / TREE_CELL_M)}`
  }

  private genTrees(a: number, b: number): void {
    const rng = mulberry32(((this.seed * 73856093) ^ ((a / BLOCK_M) * 19349663)) >>> 0)
    const finish = this.path.finishS
    for (let gs = a; gs < b; gs += TREE_GRID_M) {
      const mid = this.path.sample(Math.min(gs, this.path.endS))
      const w = mid.halfWidth
      const density = STAGES[mid.stage - 1].treeDensity * 0.35
      for (let gl = -w; gl <= w; gl += TREE_GRID_M) {
        const s = gs + (rng() - 0.5) * 6
        const lat = gl + (rng() - 0.5) * 6
        const keep = rng() < density
        const hRoll = rng()
        const rRoll = rng()
        const vRoll = rng()
        if (!keep || s < a || s >= b || s < this.path.startS || s > this.path.endS) continue
        if (finish !== null && s > finish - TREE_FINISH_GAP_M) continue
        const smp = this.path.sample(s)
        if (Math.abs(lat) < 0.12 * smp.halfWidth + 2 || Math.abs(lat) > smp.halfWidth) continue
        const r = rightFromYaw(smp.heading)
        const x = smp.x + r.x * lat
        const z = smp.z + r.z * lat
        const y = this.terrain.heightAt(x, z, s)
        if (y >= 60 || y < this.terrain.waterLevel + 0.5) continue
        if (this.terrain.slopeAt(x, z, s) >= 0.5) continue
        const tree: Tree = {
          id: this.nextId++,
          s,
          x,
          z,
          y,
          height: 14 + 14 * hRoll,
          radius: 2.5 + 2 * rRoll,
          variant: Math.min(2, Math.floor(vRoll * 3)) as 0 | 1 | 2
        }
        this.trees.push(tree)
        const key = this.cellKey(x, z)
        const list = this.treeGrid.get(key)
        if (list) list.push(tree)
        else this.treeGrid.set(key, [tree])
      }
    }
  }

  private considerHazard(s: number): void {
    if (s > this.path.endS) return
    const smp = this.path.sample(s)
    const def = STAGES[smp.stage - 1]
    const rate = def.spansPerKm + def.waterfallsPerKm + def.archesPerKm
    if (rate <= 0) {
      this.nextHazardS = null
      return
    }
    if (this.owedStage !== def.n) {
      this.owed = { span: 0, waterfall: 0, arch: 0 }
      this.owedStage = def.n
    }
    this.owed.span += def.spansPerKm * 0.01
    this.owed.waterfall += def.waterfallsPerKm * 0.01
    this.owed.arch += def.archesPerKm * 0.01

    if (this.nextHazardS === null) this.nextHazardS = s + this.interval(def, rate) * 0.5
    if (s < this.nextHazardS) return
    const finish = this.path.finishS
    if (finish !== null && s > finish - HAZARD_FINISH_GAP_M) return
    if (s - this.lastHazardS < def.minHazardSpacingM) return
    if (def.n <= 3 && this.sharpBendBefore(s)) return

    // The kind owed the most goes first; a span needs a straight approach, so it may wait while another kind goes.
    let kinds: HazardKind[] = (['span', 'waterfall', 'arch'] as const)
      .filter((k) => (k === 'span' ? def.spansPerKm : k === 'waterfall' ? def.waterfallsPerKm : def.archesPerKm) > 0)
      .sort((x, y) => this.owed[y] - this.owed[x])
    // Straight stretches are scarce in the twisty stages, so a power line takes one when it's due.
    if (def.spansPerKm > 0 && this.owed.span >= 0.3 && this.straightApproach(s)) kinds = ['span', ...kinds.filter((k) => k !== 'span')]
    for (const kind of kinds) {
      if (kind === 'span' && !this.straightApproach(s)) continue
      if (kind === 'span') this.spans.push(this.buildSpan(s, smp.stage === 3 ? (smp.t >= STAGE3_TWO_LEVELS_AT ? 2 : 1) : def.spanLevels))
      else if (kind === 'waterfall') this.buildWaterfall(s)
      else this.rocks.push(this.buildArch(s))
      this.owed[kind] -= 1
      this.lastHazardS = s
      this.nextHazardS = s + Math.max(def.minHazardSpacingM, this.interval(def, rate))
      return
    }
  }

  private interval(_def: StageDef, rate: number): number {
    return (1000 / rate) * (0.7 + 0.6 * this.hazardRng())
  }

  /** Any 150 m stretch turning more than 35° that ends within the last 200 m. */
  private sharpBendBefore(s: number): boolean {
    for (let b = s - 200; b <= s; b += 10) {
      const b0 = Math.max(this.path.startS, b - 150)
      if (b <= b0) continue
      if (Math.abs(this.path.headingChange(b0, b)) > 35 * DEG) return true
    }
    return false
  }

  private straightApproach(s: number): boolean {
    const s0 = Math.max(this.path.startS, s - 200)
    for (let b = s0; b <= s; b += 10) if (Math.abs(this.path.headingChange(s0, b)) >= 20 * DEG) return false
    return true
  }

  /** Lateral distance from the centre (on one side) where the ground first reaches height y. */
  private wallAt(s: number, side: -1 | 1, y: number): number {
    const smp = this.path.sample(s)
    const r = rightFromYaw(smp.heading)
    for (let d = 0.25 * smp.halfWidth; d <= 1.2 * smp.halfWidth; d += 1) {
      const h = this.terrain.heightAt(smp.x + r.x * side * d, smp.z + r.z * side * d, s)
      if (h >= y) return d
    }
    return 1.2 * smp.halfWidth
  }

  private at(s: number, lateral: number, y: number): Vec3 {
    const smp = this.path.sample(s)
    const r = rightFromYaw(smp.heading)
    return v3(smp.x + r.x * lateral, y, smp.z + r.z * lateral)
  }

  private buildSpan(s: number, levels: 1 | 2): PowerSpan {
    const rng = this.hazardRng
    const heights = levels === 1 ? [45 + 65 * rng()] : ((): number[] => {
      const h1 = 40 + 30 * rng()
      return [h1, h1 + 28 + 17 * rng()]
    })()
    const top = heights[heights.length - 1]
    const smp = this.path.sample(s)
    const fwd = forwardFromYaw(smp.heading)
    const towers = ([-1, 1] as const).map((side) => {
      const d = this.wallAt(s, side, heights[0] - 18)
      const base = this.at(s, side * d, 0)
      base.y = this.terrain.heightAt(base.x, base.z, s)
      return { base, top: v3(base.x, top + 4, base.z) }
    }) as [Tower, Tower]

    const cables: Vec3[][] = []
    let markerCable: Vec3[] = []
    for (const h of heights) {
      for (const o of [-3, 0, 3]) {
        const a = v3(towers[0].base.x + fwd.x * o, h, towers[0].base.z + fwd.z * o)
        const b = v3(towers[1].base.x + fwd.x * o, h, towers[1].base.z + fwd.z * o)
        const pts: Vec3[] = []
        for (let i = 0; i <= 8; i++) {
          const k = i / 8
          pts.push(v3(a.x + (b.x - a.x) * k, h - CABLE_SAG * 4 * k * (1 - k), a.z + (b.z - a.z) * k))
        }
        cables.push(pts)
        if (h === top && o === 0) markerCable = pts
      }
    }
    const markers: Vec3[] = []
    const lens = markerCable.slice(1).map((p, i) => Math.hypot(p.x - markerCable[i].x, p.y - markerCable[i].y, p.z - markerCable[i].z))
    for (let along = 15, seg = 0, acc = 0; seg < lens.length; ) {
      if (along > acc + lens[seg]) {
        acc += lens[seg]
        seg++
        continue
      }
      const k = (along - acc) / lens[seg]
      const p = markerCable[seg]
      const q = markerCable[seg + 1]
      markers.push(v3(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k))
      along += 30
    }
    return { id: this.nextId++, s, towers, cables, markers }
  }

  private buildWaterfall(s: number): void {
    const rng = this.hazardRng
    const side: -1 | 1 = rng() < 0.5 ? -1 : 1
    const topH = 120 + 50 * rng()
    const width = 8 + 12 * rng()
    const hasGap = rng() < 0.5
    const gapDepth = 6 + 4 * rng()
    const smp = this.path.sample(s)
    const wallTop = this.wallAt(s, side, topH)
    const sheet = hasGap ? this.wallAt(s, side, 30) - gapDepth - 1 : this.wallAt(s, side, 5)
    const bottomPt = this.at(s, side * sheet, 0)
    bottomPt.y = this.terrain.heightAt(bottomPt.x, bottomPt.z, s)
    const topPt = this.at(s, side * sheet, topH)

    const box = (latFrom: number, latTo: number, y0: number, y1: number, along: number): Obb => {
      const mid = (latFrom + latTo) / 2
      const c = this.at(s, side * mid, (y0 + y1) / 2)
      return { center: c, half: v3(Math.abs(latTo - latFrom) / 2, (y1 - y0) / 2, along), yaw: smp.heading }
    }
    const water = hasGap ? box(sheet - 1, sheet + 1, bottomPt.y, topH, width / 2) : box(sheet - 1, wallTop, bottomPt.y, topH, width / 2)
    const gap = hasGap ? box(sheet + 1, sheet + 1 + gapDepth, 30, topH - 8, width / 2 - 1) : null
    const id = this.nextId++
    this.falls.push({ id, s, side, top: topPt, bottom: bottomPt, width, water, gap })
    const lip = box(sheet - 1, wallTop + 3, topH, topH + 4, width / 2 + 2)
    this.rocks.push({ id: this.nextId++, s, kind: 'lip', boxes: [lip] })
  }

  private buildArch(s: number): Rock {
    const rng = this.hazardRng
    const smp = this.path.sample(s)
    const w = smp.halfWidth
    if (rng() < 0.7) {
      const under = 50 + 50 * rng()
      const center = this.at(s, 0, under + 6)
      return { id: this.nextId++, s, kind: 'arch', boxes: [{ center, half: v3(w + 10, 6, 7.5), yaw: smp.heading }] }
    }
    const side = rng() < 0.5 ? -1 : 1
    const y = 30 + 60 * rng()
    const inner = 0.3 * w * rng()
    const outer = w + 10
    const center = this.at(s, (side * (inner + outer)) / 2, y)
    return { id: this.nextId++, s, kind: 'overhang', boxes: [{ center, half: v3((outer - inner) / 2, 5, 10), yaw: smp.heading }] }
  }
}
