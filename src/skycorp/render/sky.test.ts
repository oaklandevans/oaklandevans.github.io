import { describe, it, expect } from 'vitest'
import { SEA_LEVEL, landHeight, shadowMapSize, sunDirection } from './sky'
import { THEMES } from './world'

describe('daylight', () => {
  it('points at the sun', () => {
    const up = sunDirection(0, 90)
    expect(up.y).toBeCloseTo(1)
    const east = sunDirection(90, 0)
    expect(east.x).toBeCloseTo(1)
    expect(sunDirection(0, 0).z).toBeCloseTo(-1)
  })

  it('caps the shadow map to what the device supports', () => {
    expect(shadowMapSize(16384, false)).toBe(4096)
    expect(shadowMapSize(16384, true)).toBe(2048)
    expect(shadowMapSize(1024, true)).toBe(1024)
  })

  it('is daytime everywhere, with sea on three sides of the port', () => {
    for (const t of Object.values(THEMES)) {
      expect(t.sun.elevation).toBeGreaterThan(5)
      expect(t.sea.length).toBeGreaterThan(0)
    }
    expect(THEMES.port.sea).toHaveLength(3)
  })

  it('runs the land from the streets down into the sea, or up into hills', () => {
    expect(landHeight(0, 720, ['south'], 200)).toBe(0)
    expect(landHeight(0, 900, ['south'], 200)).toBe(0)
    expect(landHeight(0, 960, ['south'], 200)).toBeLessThan(SEA_LEVEL)
    expect(landHeight(0, -2000, ['south'], 200)).toBeGreaterThan(10)
    expect(landHeight(0, 722, ['south'], 0)).toBeLessThan(SEA_LEVEL) // a quay has no beach
  })
})
