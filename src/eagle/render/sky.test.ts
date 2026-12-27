import { describe, it, expect } from 'vitest'
import { sunAt } from './sky'

describe('sunAt', () => {
  it('sinks from 28° to 6° and swings from 110° to 250° over the run, then holds', () => {
    expect(sunAt(0)).toEqual({ elevationDeg: 28, azimuthDeg: 110 })
    expect(sunAt(150)).toEqual({ elevationDeg: 17, azimuthDeg: 180 })
    expect(sunAt(300)).toEqual({ elevationDeg: 6, azimuthDeg: 250 })
    expect(sunAt(400)).toEqual(sunAt(300))
    expect(sunAt(-5)).toEqual(sunAt(0))
  })
})
