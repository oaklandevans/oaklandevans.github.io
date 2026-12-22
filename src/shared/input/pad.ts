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

export const buttonPressed = (pad: PadLike, i: number): boolean => pad.buttons[i]?.pressed ?? false
export const buttonValue = (pad: PadLike, i: number): number => pad.buttons[i]?.value ?? 0

/** The first connected pad, if any. */
export function firstGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return null
  for (const pad of navigator.getGamepads()) if (pad && pad.connected) return pad
  return null
}
