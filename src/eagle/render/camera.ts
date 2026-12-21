import { forwardFromYaw, v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import type { EagleState } from '../engine/types'

export interface CamPose {
  position: Vec3
  target: Vec3
  /** Roll about the view axis; positive follows a right bank. */
  roll: number
  /** Vertical field of view, degrees. */
  fov: number
}

const BASE_FOV = 72
const SPEED_FOV = 14
const REDUCED_FOV = 5
const CHASE_BACK = 6
const CHASE_UP = 2
const CHASE_AHEAD = 4
const CHASE_RATE = 6
const SHAKE_FROM = 40
const SHAKE_FULL = 56
const SHAKE_M = 0.04

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

export function fovFor(speed: number, reduceMotion: boolean): number {
  const extra = SPEED_FOV * clamp01((speed - 17) / (56 - 17))
  return BASE_FOV + (reduceMotion ? Math.min(REDUCED_FOV, extra) : extra)
}

/** Where the eagle is looking: nose and pitch included. */
function noseDir(e: EagleState): Vec3 {
  const c = Math.cos(e.pitch)
  return v3(-Math.sin(e.heading) * c, Math.sin(e.pitch), -Math.cos(e.heading) * c)
}

/** The eagle's-eye view: just ahead of and above the body; the horizon rolls half the bank. */
export function eyeCamera(e: EagleState, reduceMotion: boolean): CamPose {
  const f = noseDir(e)
  const position = v3(e.pos.x + f.x * 0.45, e.pos.y + f.y * 0.45 + 0.12, e.pos.z + f.z * 0.45)
  return {
    position,
    target: v3(position.x + f.x * 10, position.y + f.y * 10, position.z + f.z * 10),
    roll: 0.5 * e.bank,
    fov: fovFor(e.speed, reduceMotion)
  }
}

/** Behind and above, following the heading (not the pitch) so dives don't swing the camera overhead. */
export function chaseCamera(e: EagleState, prev: CamPose | null, dt: number, reduceMotion: boolean): CamPose {
  const f = forwardFromYaw(e.heading)
  const want = v3(e.pos.x - f.x * CHASE_BACK, e.pos.y + CHASE_UP, e.pos.z - f.z * CHASE_BACK)
  const k = prev ? 1 - Math.exp(-CHASE_RATE * dt) : 1
  const from = prev?.position ?? want
  return {
    position: v3(from.x + (want.x - from.x) * k, from.y + (want.y - from.y) * k, from.z + (want.z - from.z) * k),
    target: v3(e.pos.x + f.x * CHASE_AHEAD, e.pos.y, e.pos.z + f.z * CHASE_AHEAD),
    roll: 0.3 * e.bank,
    fov: fovFor(e.speed, reduceMotion)
  }
}

/** A faint buffet in fast dives. */
export function shakeOffset(t: number, speed: number, reduceMotion: boolean): Vec3 {
  if (reduceMotion || speed <= SHAKE_FROM) return v3(0, 0, 0)
  const amp = SHAKE_M * clamp01((speed - SHAKE_FROM) / (SHAKE_FULL - SHAKE_FROM))
  // 0.6² + 0.8² = 1, so the offset never exceeds amp.
  return v3(amp * 0.6 * Math.sin(t * 31), amp * 0.8 * Math.sin(t * 43 + 1.3), 0)
}
