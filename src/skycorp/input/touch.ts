import type { InputState } from '../engine/types'

import type { StickVector } from '../../shared/input/stick'

export { STICK_RADIUS, STICK_DEADZONE, stickVector, knobOffset } from '../../shared/input/stick'
export type { StickVector } from '../../shared/input/stick'

/** What the on-screen controls are doing right now. */
export interface TouchState {
  move: StickVector // left stick: fly / strafe
  look: StickVector // right stick: turn / climb
  cannon: boolean
  missile: boolean
  cycle: boolean
}

export const neutralTouch = (): TouchState => ({
  move: { x: 0, y: 0 },
  look: { x: 0, y: 0 },
  cannon: false,
  missile: false,
  cycle: false
})

/** Same layout as the gamepad: left stick flies and strafes, right stick turns and climbs. */
export function touchInput(t: TouchState): InputState {
  return {
    forward: -t.move.y || 0,
    strafe: t.move.x || 0,
    yaw: -t.look.x || 0,
    lift: -t.look.y || 0,
    fireCannon: t.cannon,
    fireMissile: t.missile,
    cycleTarget: t.cycle
  }
}
