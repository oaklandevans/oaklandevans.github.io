/** How far (CSS px) a thumb travels from where it landed to reach full deflection. */
export const STICK_RADIUS = 56
/** Radial deadzone, as a fraction of STICK_RADIUS, so a resting thumb doesn't drift the ship. */
export const STICK_DEADZONE = 0.12

export interface StickVector {
  x: number // -1 left … +1 right
  y: number // -1 up … +1 down (screen space, like a gamepad axis)
}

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
