import { describe, expect, it } from 'vitest'
import { mixLevels } from './soundMix'

const base = { speed: 17, altitude: 60, waterfallDist: Infinity, cableDist: Infinity }

describe('mixLevels', () => {
  it('wind rises with speed', () => {
    const slow = mixLevels({ ...base, speed: 17 })
    const fast = mixLevels({ ...base, speed: 56 })
    expect(slow.wind).toEqual({ gain: 0.05, freq: 300 })
    expect(fast.wind.gain).toBeCloseTo(0.4)
    expect(fast.wind.freq).toBeCloseTo(2000)
    expect(mixLevels({ ...base, speed: 36.5 }).wind.gain).toBeCloseTo(0.225)
  })

  it('river fades out by 120 m', () => {
    expect(mixLevels({ ...base, altitude: 10 }).river).toBeCloseTo(0.15)
    expect(mixLevels({ ...base, altitude: 30 }).river).toBeCloseTo(0.15)
    expect(mixLevels({ ...base, altitude: 75 }).river).toBeCloseTo(0.075)
    expect(mixLevels({ ...base, altitude: 120 }).river).toBe(0)
    expect(mixLevels({ ...base, altitude: 300 }).river).toBe(0)
  })

  it('waterfall and hum are 0 beyond range and rise when near', () => {
    expect(mixLevels({ ...base, waterfallDist: 300 }).waterfall).toBe(0)
    expect(mixLevels({ ...base, waterfallDist: 125 }).waterfall).toBeCloseTo(0.25)
    expect(mixLevels({ ...base, waterfallDist: 0 }).waterfall).toBeCloseTo(0.5)
    expect(mixLevels({ ...base, cableDist: 90 }).hum).toBe(0)
    expect(mixLevels({ ...base, cableDist: 30 }).hum).toBeCloseTo(0.03)
    expect(mixLevels({ ...base, cableDist: 0 }).hum).toBeCloseTo(0.06)
  })
})
