import { describe, it, expect } from 'vitest'
import { chaseCamera, eyeCamera, shakeOffset } from './camera'
import type { CamPose } from './camera'
import { initialEagle } from '../engine/flight'
import type { EagleState } from '../engine/types'
import { v3 } from '../../shared/vec3'

const eagle = (over: Partial<EagleState> = {}): EagleState => ({ ...initialEagle(), pos: v3(10, 50, -20), ...over })

describe('eye camera', () => {
  it('sits just ahead of and above the eagle and rolls exactly half the bank', () => {
    const cam = eyeCamera(eagle({ bank: 0.6 }), false)
    expect(cam.roll).toBe(0.3)
    expect(cam.position.x).toBeCloseTo(10)
    expect(cam.position.y).toBeCloseTo(50.12)
    expect(cam.position.z).toBeCloseTo(-20.45)
    expect(cam.target.z).toBeLessThan(cam.position.z)
  })

  it('widens the view with speed', () => {
    expect(eyeCamera(eagle({ speed: 17 }), false).fov).toBeCloseTo(72)
    expect(eyeCamera(eagle({ speed: 36.5 }), false).fov).toBeCloseTo(79)
    expect(eyeCamera(eagle({ speed: 56 }), false).fov).toBeCloseTo(86)
    expect(eyeCamera(eagle({ speed: 10 }), false).fov).toBeCloseTo(72)
  })

  it('caps the widening at +5° and zeroes shake with reduce motion', () => {
    expect(eyeCamera(eagle({ speed: 56 }), true).fov).toBeCloseTo(77)
    for (let t = 0; t < 2; t += 0.013) expect(shakeOffset(t, 56, true)).toEqual(v3(0, 0, 0))
  })
})

describe('shake', () => {
  it('is zero below 40 m/s and at most 4 cm at 56 m/s', () => {
    let max = 0
    for (let t = 0; t < 2; t += 0.013) {
      expect(shakeOffset(t, 39, false)).toEqual(v3(0, 0, 0))
      const s = shakeOffset(t, 56, false)
      max = Math.max(max, Math.hypot(s.x, s.y, s.z))
    }
    expect(max).toBeGreaterThan(0.01)
    expect(max).toBeLessThanOrEqual(0.04 + 1e-9)
  })
})

describe('chase camera', () => {
  it('settles 6 m behind and 2 m above, looking 4 m ahead, rolling 0.3 of the bank', () => {
    const e = eagle({ heading: Math.PI / 2, bank: 0.5 }) // facing −x
    let cam: CamPose | null = chaseCamera(eagle(), null, 1 / 60, false)
    for (let i = 0; i < 300; i++) cam = chaseCamera(e, cam, 1 / 60, false)
    expect(cam!.position.x).toBeCloseTo(16, 1)
    expect(cam!.position.y).toBeCloseTo(52, 1)
    expect(cam!.position.z).toBeCloseTo(-20, 1)
    expect(cam!.target).toEqual(v3(6, 50, -20 - 4 * Math.cos(Math.PI / 2)))
    expect(cam!.roll).toBeCloseTo(0.15)
  })

  it('starts in place when there is no previous pose', () => {
    const cam = chaseCamera(eagle(), null, 1 / 60, false)
    expect(cam.position.z).toBeCloseTo(-14)
  })
})
