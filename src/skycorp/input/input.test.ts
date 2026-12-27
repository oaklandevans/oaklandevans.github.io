import { describe, it, expect } from 'vitest'
import { actionForCode, keyboardInput } from './keymap'
import type { KeyAction } from './keymap'
import { BUTTON, applyDeadzone, gamepadInput, mergeInputs, startPressed } from './gamepad'
import type { PadLike } from './gamepad'
import { neutralInput } from '../engine/types'

function pad(axes: number[] = [0, 0, 0, 0], pressedButtons: number[] = [], values: Record<number, number> = {}): PadLike {
  return {
    connected: true,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressedButtons.includes(i), value: values[i] ?? (pressedButtons.includes(i) ? 1 : 0) }))
  }
}

describe('keyboard', () => {
  it('maps physical key codes', () => {
    expect(actionForCode('KeyW')).toBe('forward')
    expect(actionForCode('Space')).toBe('cannon')
    expect(actionForCode('ShiftLeft')).toBe('missile')
    expect(actionForCode('KeyZ')).toBeNull()
  })

  it('builds axes from held keys and cancels opposites', () => {
    const held = new Set<KeyAction>(['forward', 'strafeLeft', 'turnLeft', 'turnRight', 'cannon'])
    const input = keyboardInput(held)
    expect(input.forward).toBe(1)
    expect(input.strafe).toBe(-1)
    expect(input.yaw).toBe(0)
    expect(input.fireCannon).toBe(true)
    expect(input.fireMissile).toBe(false)
  })
})

describe('gamepad', () => {
  it('ignores stick drift inside the deadzone and rescales outside it', () => {
    expect(applyDeadzone(0.1)).toBe(0)
    expect(applyDeadzone(1)).toBeCloseTo(1)
    expect(applyDeadzone(-1)).toBeCloseTo(-1)
  })

  it('maps sticks to flight axes (stick up = forward, right stick left = turn left)', () => {
    const input = gamepadInput(pad([0.5, -1, -1, -1]))
    expect(input.forward).toBeCloseTo(1)
    expect(input.strafe).toBeGreaterThan(0)
    expect(input.yaw).toBeCloseTo(1)
    expect(input.lift).toBeCloseTo(1)
  })

  it('maps triggers and face buttons to weapons', () => {
    expect(gamepadInput(pad(undefined, [], { [BUTTON.RT]: 0.8 })).fireCannon).toBe(true)
    expect(gamepadInput(pad(undefined, [BUTTON.A])).fireCannon).toBe(true)
    expect(gamepadInput(pad(undefined, [], { [BUTTON.LT]: 0.9 })).fireMissile).toBe(true)
    expect(gamepadInput(pad(undefined, [BUTTON.RB])).cycleTarget).toBe(true)
  })

  it('returns neutral input with no pad', () => {
    expect(gamepadInput(null)).toEqual(neutralInput())
    expect(startPressed(null)).toBe(false)
    expect(startPressed(pad(undefined, [BUTTON.START]))).toBe(true)
  })

  it('merges keyboard and pad, taking the stronger axis', () => {
    const merged = mergeInputs({ ...neutralInput(), forward: 1, fireCannon: true }, { ...neutralInput(), forward: 0.3, yaw: -0.6 })
    expect(merged.forward).toBe(1)
    expect(merged.yaw).toBe(-0.6)
    expect(merged.fireCannon).toBe(true)
  })
})
