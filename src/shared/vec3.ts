export interface Vec3 {
  x: number
  y: number
  z: number
}

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z)
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z)
export const scale = (a: Vec3, s: number): Vec3 => v3(a.x * s, a.y * s, a.z * s)
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z)
export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b))
export const clone = (a: Vec3): Vec3 => v3(a.x, a.y, a.z)

export function normalize(a: Vec3): Vec3 {
  const len = length(a)
  return len > 1e-9 ? scale(a, 1 / len) : v3()
}

/**
 * Unit vector the ship's nose points along for a given yaw. Yaw 0 faces -z (Three.js "forward"),
 * and positive yaw turns left (counter-clockwise seen from above), matching Three.js rotation.y.
 */
export function forwardFromYaw(yaw: number): Vec3 {
  return v3(-Math.sin(yaw), 0, -Math.cos(yaw))
}

/** Unit vector pointing out of the ship's right side for a given yaw. */
export function rightFromYaw(yaw: number): Vec3 {
  return v3(Math.cos(yaw), 0, -Math.sin(yaw))
}

/** Wrap an angle to (-π, π]. */
export function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2)
  if (r <= -Math.PI) r += Math.PI * 2
  if (r > Math.PI) r -= Math.PI * 2
  return r
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** Rotate unit vector `from` toward `to` by at most `maxAngle` radians (both assumed normalized). */
export function rotateToward(from: Vec3, to: Vec3, maxAngle: number): Vec3 {
  const cos = clamp(dot(from, to), -1, 1)
  const angle = Math.acos(cos)
  if (angle <= maxAngle || angle < 1e-6) return clone(to)
  const t = maxAngle / angle
  // Linear blend then renormalize is a good-enough slerp for small per-frame steps.
  return normalize(add(scale(from, 1 - t), scale(to, t)))
}
