import { describe, it, expect } from 'vitest'
import { STICK_RADIUS, knobOffset, neutralTouch, stickVector, touchInput } from './touch'
import { neutralInput } from '../engine/types'

describe('touch sticks', () => {
  it('reads zero inside the deadzone', () => {
    expect(stickVector(0, 0)).toEqual({ x: 0, y: 0 })
    expect(stickVector(3, -2)).toEqual({ x: 0, y: 0 })
  })

  it('reaches full deflection at the radius and clamps beyond it', () => {
    const full = stickVector(STICK_RADIUS, 0)
    expect(full.x).toBeCloseTo(1)
    expect(full.y).toBeCloseTo(0)
    const past = stickVector(0, -STICK_RADIUS * 3)
    expect(past.y).toBeCloseTo(-1)
    expect(Math.hypot(past.x, past.y)).toBeLessThanOrEqual(1 + 1e-9)
  })

  it('ramps smoothly from the deadzone edge', () => {
    const half = stickVector(STICK_RADIUS * 0.56, 0)
    expect(half.x).toBeCloseTo(0.5)
  })

  it('keeps diagonal readings on the unit circle', () => {
    const d = stickVector(STICK_RADIUS, STICK_RADIUS)
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1)
    expect(d.x).toBeCloseTo(d.y)
  })

  it('clamps the knob to the ring', () => {
    expect(knobOffset(10, 5)).toEqual({ x: 10, y: 5 })
    const k = knobOffset(STICK_RADIUS * 2, 0)
    expect(k.x).toBeCloseTo(STICK_RADIUS)
    expect(k.y).toBeCloseTo(0)
  })
})

describe('touchInput', () => {
  it('is neutral at rest', () => {
    expect(touchInput(neutralTouch())).toEqual(neutralInput())
  })

  it('maps sticks like the gamepad: up flies forward / climbs, left turns left', () => {
    const t = neutralTouch()
    t.move = { x: 0.5, y: -1 }
    t.look = { x: -1, y: -0.25 }
    const input = touchInput(t)
    expect(input.forward).toBe(1)
    expect(input.strafe).toBe(0.5)
    expect(input.yaw).toBe(1)
    expect(input.lift).toBe(0.25)
  })

  it('passes buttons through', () => {
    const t = neutralTouch()
    t.cannon = true
    t.cycle = true
    const input = touchInput(t)
    expect(input.fireCannon).toBe(true)
    expect(input.fireMissile).toBe(false)
    expect(input.cycleTarget).toBe(true)
  })
})
