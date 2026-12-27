import { describe, expect, it } from 'vitest'
import { initialEagle } from '../engine/flight'
import { FLAP_STROKE_S, poseFromState } from './eaglePose'

const eagle = (over: Partial<ReturnType<typeof initialEagle>>) => ({ ...initialEagle(), ...over })

describe('poseFromState', () => {
  it('flapPhase runs 0→1 over 0.45 s after a flap, then null', () => {
    expect(poseFromState(eagle({ flapTimer: 0 }), 'flying', 0, 0).flapPhase).toBe(0)
    expect(poseFromState(eagle({ flapTimer: FLAP_STROKE_S / 2 }), 'flying', 0, 0).flapPhase).toBeCloseTo(0.5)
    expect(poseFromState(eagle({ flapTimer: FLAP_STROKE_S * 0.99 }), 'flying', 0, 0).flapPhase).toBeCloseTo(0.99)
    expect(poseFromState(eagle({ flapTimer: FLAP_STROKE_S }), 'flying', 0, 0).flapPhase).toBeNull()
    expect(poseFromState(eagle({ flapTimer: 99 }), 'flying', 0, 0).flapPhase).toBeNull()
  })

  it('wingFold and landing pass through', () => {
    const p = poseFromState(eagle({ wingFold: 0.7, bank: 0.3, pitch: -0.2, speed: 40 }), 'landing', 0.4, 12)
    expect(p).toMatchObject({ wingFold: 0.7, landing: 0.4, bank: 0.3, pitch: -0.2, speed: 40, time: 12 })
  })

  it('landing is 0 outside the landing', () => {
    expect(poseFromState(eagle({}), 'flying', 0.4, 0).landing).toBe(0)
  })
})
