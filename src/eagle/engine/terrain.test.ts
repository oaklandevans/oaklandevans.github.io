import { describe, it, expect } from 'vitest'
import { CanyonPath } from './path'
import { Terrain } from './terrain'
import { createNoise2D, ridged } from './noise'
import { CEILING } from './constants'
import { rightFromYaw } from '../../shared/vec3'

const arrival = (s: number): number => s / 20

function world(seed = 1, to = 6000): { path: CanyonPath; terrain: Terrain } {
  const path = new CanyonPath(seed, arrival)
  path.extendTo(to)
  path.placeFinishBy(to)
  return { path, terrain: new Terrain(seed, path) }
}

function at(path: CanyonPath, s: number, lateral: number): { x: number; z: number } {
  const p = path.sample(s)
  const r = rightFromYaw(p.heading)
  return { x: p.x + r.x * lateral, z: p.z + r.z * lateral }
}

describe('noise', () => {
  it('is seeded, bounded and smooth', () => {
    const a = createNoise2D(3)
    const b = createNoise2D(3)
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37
      const z = i * 0.71
      expect(a(x, z)).toBe(b(x, z))
      expect(Math.abs(a(x, z))).toBeLessThanOrEqual(1)
      expect(Math.abs(a(x, z) - a(x + 0.001, z))).toBeLessThan(0.01)
    }
  })

  it('ridged noise stays in [0, 1]', () => {
    const n = createNoise2D(5)
    for (let i = 0; i < 200; i++) {
      const v = ridged(n, i * 1.3, i * 0.9)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})

describe('Terrain', () => {
  it('gives the same heights for the same seed', () => {
    const a = world(2)
    const b = world(2)
    for (let s = 0; s <= 3000; s += 250) {
      for (const lat of [-500, -60, 0, 40, 300]) {
        const p = at(a.path, s, lat)
        expect(b.terrain.heightAt(p.x, p.z)).toBe(a.terrain.heightAt(p.x, p.z))
      }
    }
  })

  it('keeps the centre line low', () => {
    const { path, terrain } = world(3)
    for (let s = 0; s <= 3000; s += 100) {
      const p = path.sample(s)
      expect(terrain.heightAt(p.x, p.z, s)).toBeLessThan(3)
    }
  })

  it('has a river below the water level in every 500 m', () => {
    const { path, terrain } = world(4)
    for (let s0 = 0; s0 < 3000; s0 += 500) {
      let wet = false
      for (let s = s0; s < s0 + 500; s += 10) {
        const p = path.sample(s)
        if (terrain.heightAt(p.x, p.z, s) < terrain.waterLevel) wet = true
      }
      expect(wet).toBe(true)
    }
  })

  it('keeps the corridor open', () => {
    const { path, terrain } = world(5)
    for (let s = 0; s <= 5000; s += 100) {
      const w = path.sample(s).halfWidth
      for (const side of [-1, 1]) {
        const p = at(path, s, side * 0.3 * w)
        expect(terrain.heightAt(p.x, p.z, s)).toBeLessThan(6)
      }
    }
  })

  it('raises the rim above the ceiling after stage 1', () => {
    const { path, terrain } = world(6)
    for (let s = 0; s <= 5800; s += 50) {
      const smp = path.sample(s)
      if (smp.stage < 2 || smp.halfWidth > 200) continue
      for (const side of [-1, 1]) {
        const p = at(path, s, side * 1.05 * smp.halfWidth)
        expect(terrain.heightAt(p.x, p.z, s)).toBeGreaterThan(CEILING.hard + 30)
      }
    }
  })

  it('has walls that rise without a step where they meet the mountains', () => {
    const { path, terrain } = world(7)
    for (let s = 1500; s <= 4000; s += 250) {
      const w = path.sample(s).halfWidth
      const inside = at(path, s, w - 0.05)
      const outside = at(path, s, w + 0.05)
      expect(Math.abs(terrain.heightAt(inside.x, inside.z, s) - terrain.heightAt(outside.x, outside.z, s))).toBeLessThan(2)
    }
  })

  it('has floor normals that point up', () => {
    const { path, terrain } = world(8)
    for (let s = 0; s <= 2000; s += 200) {
      const p = at(path, s, 0.25 * path.sample(s).halfWidth)
      const n = terrain.normalAt(p.x, p.z, s)
      expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 6)
      expect(n.y).toBeGreaterThan(0.9)
      expect(terrain.slopeAt(p.x, p.z, s)).toBeLessThan(0.3)
    }
  })

  it('has steep canyon walls', () => {
    const { path, terrain } = world(9)
    let steep = 0
    for (let s = 1500; s <= 5000; s += 50) {
      const p = at(path, s, 0.7 * path.sample(s).halfWidth)
      if (terrain.slopeAt(p.x, p.z, s) > 0.6) steep++
    }
    expect(steep).toBeGreaterThan(20)
  })

  it('makes the far mountains independent of the canyon', () => {
    // Same terrain seed, different canyons: points far from both get the same height.
    const a = new CanyonPath(1, arrival)
    const b = new CanyonPath(2, arrival)
    a.extendTo(3000)
    b.extendTo(3000)
    const ta = new Terrain(5, a)
    const tb = new Terrain(5, b)
    for (const [x, z] of [[5000, 300], [-4200, -900], [3000, 4000]]) {
      expect(a.nearestWithin(x, z, 0, 800)).toBeNull()
      expect(b.nearestWithin(x, z, 0, 800)).toBeNull()
      expect(ta.heightAt(x, z)).toBe(tb.heightAt(x, z))
    }
  })

  it('samples a whole grid exactly as heightAt does', () => {
    const { path, terrain } = world(3, 3000)
    for (const s of [400, 1500, 2600]) {
      const p = path.sample(s)
      for (const off of [0, 300, -700]) {
        const x0 = p.x + off
        const z0 = p.z - off / 2
        const grid = terrain.heightGrid(x0, z0, 8, 33)
        expect(grid).toHaveLength(33 * 33)
        for (let j = 0; j < 33; j += 4) {
          for (let i = 0; i < 33; i += 4) expect(grid[j * 33 + i]).toBeCloseTo(terrain.heightAt(x0 + i * 8, z0 + j * 8), 3)
        }
      }
    }
  })

  it('samples a band of rows the same as the whole grid', () => {
    const { path, terrain } = world(3, 3000)
    const p = path.sample(1200)
    const whole = terrain.heightGrid(p.x, p.z, 4, 20)
    const band = terrain.heightGrid(p.x, p.z + 5 * 4, 4, 20, 6)
    expect(band).toHaveLength(20 * 6)
    expect([...band]).toEqual([...whole.slice(5 * 20, 11 * 20)])
  })

  it('floods the lake past the finish', () => {
    const { path, terrain } = world(1, 7000)
    const f = path.finishS as number
    const p = at(path, f + 400, 0.5 * path.sample(f + 400).halfWidth)
    expect(terrain.heightAt(p.x, p.z, f + 400)).toBeLessThan(terrain.waterLevel)
  })
})
