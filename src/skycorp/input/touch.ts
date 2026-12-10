import type { InputState } from '../engine/types'

/** How far (CSS px) a thumb travels from where it landed to reach full deflection. */
export const STICK_RADIUS = 56
/** Radial deadzone, as a fraction of STICK_RADIUS, so a resting thumb doesn't drift the ship. */
export const STICK_DEADZONE = 0.12

export interface StickVector {
  x: number // -1 left … +1 right
  y: number // -1 up … +1 down (screen space, like a gamepad axis)
}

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

/**
 * Turn a thumb offset from its anchor into a stick reading: clamped to the unit circle,
 * zero inside the deadzone and ramping smoothly from its edge to full deflection.
 */
export function stickVector(dx: number, dy: number, radius = STICK_RADIUS, deadzone = STICK_DEADZONE): StickVector {
  const dist = Math.hypot(dx, dy)
  if (radius <= 0 || dist === 0) return { x: 0, y: 0 }
  const mag = Math.min(1, dist / radius)
  if (mag < deadzone) return { x: 0, y: 0 }
  const scaled = (mag - deadzone) / (1 - deadzone)
  return { x: (dx / dist) * scaled, y: (dy / dist) * scaled }
}

/** Where to draw the knob: the thumb offset, clamped to the stick's ring. */
export function knobOffset(dx: number, dy: number, radius = STICK_RADIUS): StickVector {
  const dist = Math.hypot(dx, dy)
  if (dist <= radius || dist === 0) return { x: dx, y: dy }
  return { x: (dx / dist) * radius, y: (dy / dist) * radius }
}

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
