import type { InputState } from '../engine/types'
import { neutralInput } from '../engine/types'

/**
 * Bluetooth controllers (Xbox, PlayStation, Switch Pro, 8BitDo…) all show up through the
 * Gamepad API; with mapping === 'standard' the button and axis indices below are fixed.
 */
export const BUTTON = {
  A: 0, // Cross
  B: 1, // Circle
  X: 2, // Square
  Y: 3, // Triangle
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  SELECT: 8,
  START: 9,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15
} as const

export const DEADZONE = 0.18

/** Rescale so the stick reads 0 inside the deadzone and ramps smoothly from its edge to 1. */
export function applyDeadzone(v: number, dz = DEADZONE): number {
  const a = Math.abs(v)
  if (a < dz) return 0
  return (Math.sign(v) * (a - dz)) / (1 - dz)
}

/** Minimal shape of a Gamepad we read, so tests can pass plain objects. */
export interface PadLike {
  connected: boolean
  axes: readonly number[]
  buttons: readonly { pressed: boolean; value: number }[]
}

const pressed = (pad: PadLike, i: number): boolean => pad.buttons[i]?.pressed ?? false
const value = (pad: PadLike, i: number): number => pad.buttons[i]?.value ?? 0

/**
 * Default layout:
 *   Left stick  – fly forward/back, strafe left/right
 *   Right stick – turn (x), climb/descend (y)
 *   RT / A      – cannon        LT / B / X – missile
 *   RB / Y      – cycle target  LB / D-pad up/down – climb/descend
 *   Start       – pause
 */
export function gamepadInput(pad: PadLike | null): InputState {
  if (!pad || !pad.connected) return neutralInput()
  const lx = applyDeadzone(pad.axes[0] ?? 0)
  const ly = applyDeadzone(pad.axes[1] ?? 0)
  const rx = applyDeadzone(pad.axes[2] ?? 0)
  const ry = applyDeadzone(pad.axes[3] ?? 0)
  const dpadLift = (pressed(pad, BUTTON.DPAD_UP) ? 1 : 0) - (pressed(pad, BUTTON.DPAD_DOWN) ? 1 : 0)
  const dpadTurn = (pressed(pad, BUTTON.DPAD_LEFT) ? 1 : 0) - (pressed(pad, BUTTON.DPAD_RIGHT) ? 1 : 0)
  return {
    forward: -ly,
    strafe: lx,
    yaw: clampUnit(-rx + dpadTurn),
    lift: clampUnit(-ry + dpadLift + (pressed(pad, BUTTON.LB) ? 1 : 0)),
    fireCannon: value(pad, BUTTON.RT) > 0.3 || pressed(pad, BUTTON.A),
    fireMissile: value(pad, BUTTON.LT) > 0.3 || pressed(pad, BUTTON.B) || pressed(pad, BUTTON.X),
    cycleTarget: pressed(pad, BUTTON.RB) || pressed(pad, BUTTON.Y)
  }
}

export function startPressed(pad: PadLike | null): boolean {
  return !!pad && pad.connected && pressed(pad, BUTTON.START)
}

function clampUnit(v: number): number {
  return Math.max(-1, Math.min(1, v))
}

/** The first connected pad, if any. */
export function firstGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return null
  for (const pad of navigator.getGamepads()) if (pad && pad.connected) return pad
  return null
}

/** Combine keyboard and gamepad: axes take whichever is pushed further, buttons OR together. */
export function mergeInputs(a: InputState, b: InputState): InputState {
  const pick = (x: number, y: number): number => (Math.abs(x) >= Math.abs(y) ? x : y)
  return {
    forward: pick(a.forward, b.forward),
    strafe: pick(a.strafe, b.strafe),
    yaw: pick(a.yaw, b.yaw),
    lift: pick(a.lift, b.lift),
    fireCannon: a.fireCannon || b.fireCannon,
    fireMissile: a.fireMissile || b.fireMissile,
    cycleTarget: a.cycleTarget || b.cycleTarget
  }
}
