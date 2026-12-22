import { describe, it, expect } from 'vitest'
import { CanyonPath } from './path'
import { Terrain } from './terrain'
import { Obstacles, pointInObb } from './obstacles'
import type { Obb, PowerSpan, Rock, Tree, Waterfall } from './obstacles'
import { STAGES, ceilingAt } from './stages'
import { rightFromYaw, v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'

const arrival = (s: number): number => s / 20
const END = 7000

interface Built {
  path: CanyonPath
  terrain: Terrain
  obs: Obstacles
}

const cache = new Map<number, Built>()
function build(seed: number): Built {
  const hit = cache.get(seed)
  if (hit) return hit
  const path = new CanyonPath(seed, arrival)
  path.extendTo(END + 400)
  const terrain = new Terrain(seed, path)
  const obs = new Obstacles(seed, path, terrain)
  obs.generate(0, END)
  const b = { path, terrain, obs }
  cache.set(seed, b)
  return b
}

function hazards(obs: Obstacles): { s: number; kind: string }[] {
  const r = obs.inRange(0, END)
  return [
    ...r.spans.map((h: PowerSpan) => ({ s: h.s, kind: 'span' })),
    ...r.waterfalls.map((h: Waterfall) => ({ s: h.s, kind: 'waterfall' })),
    ...r.rocks.filter((h: Rock) => h.kind !== 'lip').map((h: Rock) => ({ s: h.s, kind: h.kind }))
  ].sort((a, b) => a.s - b.s)
}

function segDist(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = v3(b.x - a.x, b.y - a.y, b.z - a.z)
  const len2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / len2))
  return Math.hypot(p.x - a.x - ab.x * k, p.y - a.y - ab.y * k, p.z - a.z - ab.z * k)
}

function treeBlocks(t: Tree, p: Vec3): boolean {
  const dx = p.x - t.x
  const dz = p.z - t.z
  const r = Math.hypot(dx, dz)
  const h = p.y - t.y
  if (h < 0 || h > t.height) return false
  if (r <= 0.4) return true
  const crownBase = 0.25 * t.height
  if (h < crownBase) return false
  return r <= t.radius * (1 - (h - crownBase) / (t.height - crownBase))
}

/** Is there a free 10 × 10 m square in the canyon's cross-section at s, below the ceiling? (2 m grid) */
function hasFreeSquare(b: Built, s: number): boolean {
  const smp = b.path.sample(s)
  const right = rightFromYaw(smp.heading)
  const hard = ceilingAt(smp.t).hard
  const step = 2
  const cells = 5
  const cols = Math.floor((2 * smp.halfWidth) / step)
  const rows = Math.floor(hard / step)
  const near = (p: Vec3): boolean => {
    for (const t of b.obs.treesNear(p.x, p.z, 6)) if (treeBlocks(t, p)) return true
    for (const cable of b.obs.cablesNear(p, 2)) for (let i = 0; i + 1 < cable.length; i++) if (segDist(p, cable[i], cable[i + 1]) < 1) return true
    for (const box of b.obs.rocksNear(p, 2)) if (pointInObb(p, box)) return true
    return false
  }
  // run[r] = how many free cells in a row end at the current column, per height row.
  const run = new Array<number>(rows).fill(0)
  for (let c = 0; c < cols; c++) {
    const lat = -smp.halfWidth + c * step
    const x = smp.x + right.x * lat
    const z = smp.z + right.z * lat
    const ground = b.terrain.heightAt(x, z, s)
    for (let r = 0; r < rows; r++) {
      const y = r * step + 1
      const free = y > ground + 1 && !near(v3(x, y, z))
      run[r] = free ? run[r] + 1 : 0
    }
    let stack = 0
    for (let r = 0; r < rows; r++) {
      stack = run[r] >= cells ? stack + 1 : 0
      if (stack >= cells) return true
    }
  }
  return false
}

describe('Obstacles', () => {
  it('is deterministic for a seed', () => {
    const a = build(1).obs.inRange(0, 3000)
    const path = new CanyonPath(1, arrival)
    path.extendTo(END + 400)
    const again = new Obstacles(1, path, new Terrain(1, path))
    again.generate(0, END)
    expect(again.inRange(0, 3000)).toEqual(a)
  })

  it('puts no spans, waterfalls or rocks in stages 1 and 2', () => {
    const { obs, path } = build(1)
    for (const h of hazards(obs)) expect(path.sample(h.s).stage).toBeGreaterThanOrEqual(3)
  })

  it('has all three hazard kinds in stage 5', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { obs, path } = build(seed)
      const kinds = new Set(hazards(obs).filter((h) => path.sample(h.s).stage === 5).map((h) => (h.kind === 'overhang' ? 'arch' : h.kind)))
      expect([...kinds].sort()).toEqual(['arch', 'span', 'waterfall'])
    }
  })

  it('grows forests in stage 2 and sparse trees in stage 1', () => {
    const { obs, path } = build(2)
    const trees = obs.inRange(0, END).trees
    const per100 = (stage: number): number => {
      const inStage = trees.filter((t) => path.sample(t.s).stage === stage)
      let len = 0
      for (let s = 0; s < END; s += 10) if (path.sample(s).stage === stage) len += 10
      return (inStage.length / len) * 100
    }
    expect(per100(2)).toBeGreaterThan(per100(1) * 1.5)
    expect(per100(2)).toBeGreaterThan(40)
  })

  it('leaves a free 10 m square in every cross-section near a hazard and every 50 m', { timeout: 120_000 }, () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const b = build(seed)
      const sections = new Set<number>()
      for (let s = 0; s <= END; s += 50) sections.add(s)
      for (const h of hazards(b.obs)) for (let d = -20; d <= 20; d += 5) sections.add(Math.round(h.s + d))
      for (const s of sections) {
        if (s < 0 || s > END) continue
        expect(hasFreeSquare(b, s), `seed ${seed}, s ${s}`).toBe(true)
      }
    }
  })

  it('keeps hazards out of the 200 m after a sharp bend in stages 1–3', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { obs, path } = build(seed)
      for (const h of hazards(obs)) {
        if (path.sample(h.s).stage > 3) continue
        for (let b = h.s - 200; b <= h.s; b += 10) {
          if (b - 150 < path.startS) continue
          expect(Math.abs(path.headingChange(b - 150, b)) * (180 / Math.PI)).toBeLessThanOrEqual(35)
        }
      }
    }
  })

  it('gives every power line a straight 200 m approach', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { obs, path } = build(seed)
      for (const span of obs.inRange(0, END).spans) {
        expect(Math.abs(path.headingChange(Math.max(path.startS, span.s - 200), span.s)) * (180 / Math.PI)).toBeLessThan(20)
      }
    }
  })

  it('spaces hazards by the stage minimum', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { obs, path } = build(seed)
      const hs = hazards(obs)
      for (let i = 1; i < hs.length; i++) {
        const min = STAGES[path.sample(hs[i].s).stage - 1].minHazardSpacingM
        expect(hs[i].s - hs[i - 1].s).toBeGreaterThanOrEqual(min)
      }
    }
  })

  it('builds power lines with sagging cables, marker balls and levels 25 m apart', () => {
    const { obs } = build(3)
    const spans = obs.inRange(0, END).spans
    expect(spans.length).toBeGreaterThan(0)
    for (const span of spans) {
      expect(span.markers.length).toBeGreaterThan(0)
      for (const c of span.cables) {
        expect(c).toHaveLength(9)
        expect(c[4].y).toBeLessThan(Math.min(c[0].y, c[8].y) - 7)
      }
      const levels = [...new Set(span.cables.map((c) => Math.round(c[0].y)))].sort((a, b) => a - b)
      for (let i = 1; i < levels.length; i++) if (levels[i] - levels[i - 1] > 3) expect(levels[i] - levels[i - 1]).toBeGreaterThanOrEqual(25)
    }
  })

  it('drops old obstacles and bumps the version when trimmed', () => {
    const path = new CanyonPath(1, arrival)
    path.extendTo(4000)
    const obs = new Obstacles(1, path, new Terrain(1, path))
    obs.generate(0, 3500)
    const v = obs.version
    expect(obs.inRange(0, 500).trees.length).toBeGreaterThan(0)
    obs.trimBefore(1000)
    expect(obs.version).toBeGreaterThan(v)
    expect(obs.inRange(0, 999).trees).toHaveLength(0)
    expect(obs.inRange(1000, 3500).trees.length).toBeGreaterThan(0)
  })

  it('answers point-in-box for a rotated box', () => {
    const box: Obb = { center: v3(0, 10, 0), half: v3(5, 2, 1), yaw: Math.PI / 2 }
    // yaw 90°: local x (right) points along −z, local z (forward) along −x
    expect(pointInObb(v3(0, 10, -4.5), box)).toBe(true)
    expect(pointInObb(v3(4.5, 10, 0), box)).toBe(false)
  })
})
