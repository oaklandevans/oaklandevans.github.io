import { describe, it, expect } from 'vitest'
import { UI_CODES, keyForCode, keyboardFlight } from './keymap'
import type { EagleKey } from './keymap'
import { gamepadFlight, padButtons } from './gamepad'
import { mergeFlight, neutralEagleTouch, touchFlight } from './touch'
import { neutralFlight } from '../engine/types'
import type { PadLike } from '../../shared/input/pad'
import { BUTTON } from '../../shared/input/pad'

const keys = (...k: EagleKey[]): Set<EagleKey> => new Set(k)

function pad(over: { axes?: number[]; pressed?: number[]; values?: Record<number, number>; connected?: boolean } = {}): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: over.pressed?.includes(i) ?? false,
    value: over.values?.[i] ?? (over.pressed?.includes(i) ? 1 : 0)
  }))
  return { connected: over.connected ?? true, axes: over.axes ?? [0, 0, 0, 0], buttons }
}

describe('keyboard', () => {
  it('maps WASD, the arrows, Space and Shift', () => {
    expect(keyForCode('KeyW')).toBe('up')
    expect(keyForCode('ArrowUp')).toBe('up')
    expect(keyForCode('KeyS')).toBe('down')
    expect(keyForCode('ArrowDown')).toBe('down')
    expect(keyForCode('KeyA')).toBe('left')
    expect(keyForCode('ArrowLeft')).toBe('left')
    expect(keyForCode('KeyD')).toBe('right')
    expect(keyForCode('ArrowRight')).toBe('right')
    expect(keyForCode('Space')).toBe('flap')
    expect(keyForCode('ShiftLeft')).toBe('dive')
    expect(keyForCode('ShiftRight')).toBe('dive')
    expect(keyForCode('KeyQ')).toBeNull()
    expect(UI_CODES).toEqual({ view: ['KeyV'], pause: ['KeyP', 'Escape'], mute: ['KeyM'] })
  })

  it('climbs with up, dives with down, banks with left and right, flaps and dives', () => {
    expect(keyboardFlight(keys(), false)).toEqual(neutralFlight())
    expect(keyboardFlight(keys('up'), false).pitch).toBe(1)
    expect(keyboardFlight(keys('down'), false).pitch).toBe(-1)
    expect(keyboardFlight(keys('left'), false).bank).toBe(-1)
    expect(keyboardFlight(keys('right'), false).bank).toBe(1)
    expect(keyboardFlight(keys('left', 'right'), false).bank).toBe(0)
    expect(keyboardFlight(keys('flap'), false).flap).toBe(true)
    expect(keyboardFlight(keys('dive'), false).dive).toBe(true)
  })
})

describe('gamepad', () => {
  it('reads nothing from a missing or disconnected pad', () => {
    expect(gamepadFlight(null, false)).toEqual(neutralFlight())
    expect(gamepadFlight(pad({ connected: false, axes: [1, 1, 0, 0], pressed: [BUTTON.A] }), false)).toEqual(neutralFlight())
    expect(padButtons(null)).toEqual({ view: false, pause: false, confirm: false, back: false, up: false, down: false })
  })

  it('banks and pitches with the left stick, ignoring the deadzone', () => {
    expect(gamepadFlight(pad({ axes: [0.1, -0.1, 0, 0] }), false)).toEqual(neutralFlight())
    const f = gamepadFlight(pad({ axes: [1, -1, 0, 0] }), false)
    expect(f.bank).toBeCloseTo(1)
    expect(f.pitch).toBeCloseTo(1)
  })

  it('flaps with A or the right trigger and dives with B or the left trigger', () => {
    expect(gamepadFlight(pad({ pressed: [BUTTON.A] }), false).flap).toBe(true)
    expect(gamepadFlight(pad({ values: { [BUTTON.RT]: 0.5 } }), false).flap).toBe(true)
    expect(gamepadFlight(pad({ values: { [BUTTON.RT]: 0.2 } }), false).flap).toBe(false)
    expect(gamepadFlight(pad({ pressed: [BUTTON.B] }), false).dive).toBe(true)
    expect(gamepadFlight(pad({ values: { [BUTTON.LT]: 0.5 } }), false).dive).toBe(true)
  })

  it('reads the menu buttons', () => {
    expect(padButtons(pad({ pressed: [BUTTON.Y, BUTTON.START] }))).toMatchObject({ view: true, pause: true })
    expect(padButtons(pad({ pressed: [BUTTON.A, BUTTON.B] }))).toMatchObject({ confirm: true, back: true })
    expect(padButtons(pad({ pressed: [BUTTON.DPAD_UP] })).up).toBe(true)
    expect(padButtons(pad({ pressed: [BUTTON.DPAD_DOWN] })).down).toBe(true)
    expect(padButtons(pad({ axes: [0, -0.7, 0, 0] })).up).toBe(true)
    expect(padButtons(pad({ axes: [0, 0.7, 0, 0] })).down).toBe(true)
    expect(padButtons(pad({ axes: [0, 0.5, 0, 0] })).down).toBe(false)
  })
})

describe('touch', () => {
  it('banks with stick x and climbs when the stick is pushed up', () => {
    expect(touchFlight(neutralEagleTouch(), false)).toEqual(neutralFlight())
    const f = touchFlight({ stick: { x: 0.5, y: -1 }, flap: true, dive: false }, false)
    expect(f).toEqual({ bank: 0.5, pitch: 1, flap: true, dive: false })
  })
})

describe('invert', () => {
  it('flips pitch only, on every device', () => {
    expect(keyboardFlight(keys('up', 'right'), true)).toEqual({ bank: 1, pitch: -1, flap: false, dive: false })
    const p = gamepadFlight(pad({ axes: [1, -1, 0, 0] }), true)
    expect(p.bank).toBeCloseTo(1)
    expect(p.pitch).toBeCloseTo(-1)
    expect(touchFlight({ stick: { x: 0.5, y: -1 }, flap: false, dive: false }, true)).toEqual({ bank: 0.5, pitch: -1, flap: false, dive: false })
  })
})

describe('mergeFlight', () => {
  it('takes the input pushed furthest on each axis and ORs the buttons', () => {
    const a = { bank: 0.3, pitch: -0.9, flap: false, dive: true }
    const b = { bank: -0.6, pitch: 0.2, flap: true, dive: false }
    expect(mergeFlight(a, b)).toEqual({ bank: -0.6, pitch: -0.9, flap: true, dive: true })
    expect(mergeFlight()).toEqual(neutralFlight())
  })
})
