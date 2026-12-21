import { describe, it, expect } from 'vitest'
import { CanyonPath, WIDTH_TRANSITION_M } from './path'
import { STAGES } from './stages'
import { rightFromYaw } from '../../shared/vec3'

const arrival = (s: number): number => s / 20

function makePath(seed = 1, to = 3000): CanyonPath {
  const p = new CanyonPath(seed, arrival)
  p.extendTo(to)
  p.placeFinishBy(to)
  return p
}

describe('CanyonPath', () => {
  it('starts at the origin facing -z', () => {
    const s0 = makePath().sample(0)
    expect(s0.x).toBe(0)
    expect(s0.z).toBe(0)
    expect(s0.heading).toBe(0)
  })

  it('gives identical samples for the same seed and different ones for another seed', () => {
    const a = makePath(7)
    const b = makePath(7)
    const c = makePath(8)
    let differs = false
    for (let s = 0; s <= 3000; s += 50) {
      expect(b.sample(s)).toEqual(a.sample(s))
      if (Math.abs(c.sample(s).x - a.sample(s).x) > 1) differs = true
    }
    expect(differs).toBe(true)
  })

  it('never turns more in 100 m than its stage allows', () => {
    for (const seed of [1, 2, 3]) {
      const p = makePath(seed, 7000)
      for (let s = 0; s + 100 <= 7000; s += 10) {
        const limit = Math.max(STAGES[p.sample(s).stage - 1].maxTurnDegPer100m, STAGES[p.sample(s + 100).stage - 1].maxTurnDegPer100m)
        expect(Math.abs(p.headingChange(s, s + 100)) * (180 / Math.PI)).toBeLessThanOrEqual(limit + 1e-6)
      }
    }
  })

  it('keeps the half-width inside its stage range once past a stage change', () => {
    const p = makePath(4, 7000)
    const finish = p.finishS ?? Infinity
    let lastStage = 0
    let changedAt = -Infinity
    for (let s = 0; s < Math.min(7000, finish); s += 10) {
      const smp = p.sample(s)
      if (smp.stage !== lastStage) {
        if (lastStage !== 0) changedAt = s
        lastStage = smp.stage
      }
      if (s - changedAt < WIDTH_TRANSITION_M) continue
      const [min, max] = STAGES[smp.stage - 1].halfWidth
      expect(smp.halfWidth).toBeGreaterThanOrEqual(min - 1e-6)
      expect(smp.halfWidth).toBeLessThanOrEqual(max + 1e-6)
    }
  })

  it('assigns each segment the stage of its estimated arrival time', () => {
    const p = makePath(1, 6000)
    expect(p.sample(1300).stage).toBe(2) // arrives at 65 s
    expect(p.sample(5000).stage).toBe(5) // arrives at 250 s
    expect(p.sample(1300).t).toBeCloseTo(65)
  })

  it('places the finish where the estimated arrival reaches 300 s', () => {
    const p = makePath(1, 7000)
    expect(p.finishS).not.toBeNull()
    expect(p.finishS as number).toBeGreaterThanOrEqual(6000)
    expect(p.finishS as number).toBeLessThanOrEqual(6010)
  })

  it('places the finish only when asked, then regrows the path after it', () => {
    const p = new CanyonPath(1, arrival)
    p.extendTo(7000)
    expect(p.finishS).toBeNull()
    expect(p.placeFinishBy(5900)).toBeNull()
    const curvy = p.sample(6600)
    const changed = p.placeFinishBy(6500)
    expect(p.finishS).toBe(6000)
    expect(p.endS).toBe(7000)
    expect(Math.abs(p.headingChange(6000, 7000))).toBeLessThan(1e-9)
    expect(p.sample(6600).halfWidth).toBeCloseTo(400)
    // The area covers the centre line past the finish, before and after it was regrown.
    const box = changed as NonNullable<typeof changed>
    for (const q of [curvy, p.sample(6600), p.sample(6000), p.sample(7000)]) {
      expect(q.x).toBeGreaterThanOrEqual(box.minX)
      expect(q.x).toBeLessThanOrEqual(box.maxX)
      expect(q.z).toBeGreaterThanOrEqual(box.minZ)
      expect(q.z).toBeLessThanOrEqual(box.maxZ)
    }
    expect(p.placeFinishBy(7000)).toBeNull()
  })

  it('has no finish before the run reaches 300 s', () => {
    expect(makePath(1, 3000).finishS).toBeNull()
  })

  it('runs straight and widens to a lake after the finish', () => {
    const p = makePath(1, 7000)
    const f = p.finishS as number
    expect(Math.abs(p.headingChange(f, f + 600))).toBeLessThan(1e-9)
    expect(p.sample(f + 600).halfWidth).toBeCloseTo(400)
  })

  it('recovers s and the signed lateral offset of a nearby point', () => {
    const p = makePath(3)
    const smp = p.sample(2000)
    const r = rightFromYaw(smp.heading)
    const right = p.nearest(smp.x + r.x * 30, smp.z + r.z * 30, 1990)
    expect(Math.abs(right.s - 2000)).toBeLessThanOrEqual(1)
    expect(right.lateral).toBeCloseTo(30, 0)
    const left = p.nearest(smp.x - r.x * 30, smp.z - r.z * 30, 1990)
    expect(left.lateral).toBeCloseTo(-30, 0)
  })

  it('finds the nearest point even far from the path', () => {
    const p = makePath(3)
    const smp = p.sample(1500)
    const r = rightFromYaw(smp.heading)
    const far = p.nearest(smp.x + r.x * 900, smp.z + r.z * 900, 1500)
    expect(Math.abs(far.lateral)).toBeGreaterThan(500)
  })

  it('finds the true nearest point, matching a brute-force search', () => {
    const path = makePath(7, 4000)
    const ids = path.segmentIdsNear(-1e6, -1e6, 1e6, 1e6)
    let seed = 1
    const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    for (let i = 0; i < 400; i++) {
      const p = path.sample(Math.abs(rand()) * 3900)
      const x = p.x + rand() * 900
      const z = p.z + rand() * 900
      let best = Infinity
      for (const id of ids) best = Math.min(best, path.projectSegment(id, x, z)?.d2 ?? Infinity)
      const near = path.nearestWithin(x, z, p.s, Infinity)
      expect(near).not.toBeNull()
      expect(near!.d2).toBeCloseTo(best, 6)
    }
  })

  it('gives up beyond the search distance', () => {
    const path = makePath()
    const p = path.sample(1000)
    const r = rightFromYaw(p.heading)
    expect(path.nearestWithin(p.x + r.x * 900, p.z + r.z * 900, 1000, 800)).toBeNull()
    expect(path.nearestWithin(p.x + r.x * 700, p.z + r.z * 700, 1000, 800)?.lateral).toBeCloseTo(700, 0)
  })

  it('throws for a trimmed range but still samples what is left', () => {
    const p = makePath(1)
    p.trimBefore(1000)
    expect(() => p.sample(500)).toThrow(RangeError)
    expect(() => p.sample(1500)).not.toThrow()
    expect(p.startS).toBeLessThanOrEqual(1000)
    expect(p.startS).toBeGreaterThan(900)
  })

  it('throws beyond the generated end', () => {
    const p = makePath(1, 1000)
    expect(() => p.sample(p.endS + 50)).toThrow(RangeError)
  })
})
