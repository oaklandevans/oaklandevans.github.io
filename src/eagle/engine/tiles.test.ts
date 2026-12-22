import { describe, it, expect } from 'vitest'
import { CanyonPath } from './path'
import { TILE_M, tileKeyAt, tilesNeeded } from './tiles'
import { LOOKAHEAD_M } from './constants'
import { rightFromYaw } from '../../shared/vec3'

const arrival = (s: number): number => s / 20

describe('tilesNeeded', () => {
  for (const sNow of [0, 2500, 5000]) {
    it(`covers the eagle and 1 km ahead, not 2 km sideways, at most 120 tiles (s=${sNow})`, () => {
      const path = new CanyonPath(1, arrival)
      path.extendTo(sNow + LOOKAHEAD_M)
      const keys = new Set(tilesNeeded(path, sNow))
      const here = path.sample(sNow)
      const ahead = path.sample(sNow + 1000)
      expect(keys.has(tileKeyAt(here.x, here.z))).toBe(true)
      expect(keys.has(tileKeyAt(ahead.x, ahead.z))).toBe(true)
      const r = rightFromYaw(here.heading)
      expect(keys.has(tileKeyAt(here.x + r.x * 2600, here.z + r.z * 2600))).toBe(false)
      expect(keys.size).toBeLessThanOrEqual(120)
    })
  }

  it('uses 256 m tiles keyed "ix,iz"', () => {
    expect(TILE_M).toBe(256)
    expect(tileKeyAt(10, -10)).toBe('0,-1')
    expect(tileKeyAt(300, 520)).toBe('1,2')
  })
})
