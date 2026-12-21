import type { InputState } from '../engine/types'
import { neutralInput } from '../engine/types'

import { BUTTON, applyDeadzone, buttonPressed as pressed, buttonValue as value } from '../../shared/input/pad'
import type { PadLike } from '../../shared/input/pad'

export { BUTTON, DEADZONE, applyDeadzone, firstGamepad } from '../../shared/input/pad'
export type { PadLike } from '../../shared/input/pad'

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
