import { rightFromYaw, v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import type { EagleState } from './types'
import type { Obb, Tree } from './obstacles'
import { pointInObb } from './obstacles'
import { BODY_R } from './constants'
import { halfSpan } from './flight'

/** What collision needs to know about the world; World implements it, tests pass a fake. */
export interface CollisionWorld {
  heightAt(x: number, z: number): number
  waterLevel: number
  treesNear(x: number, z: number, r: number): Tree[]
  cablesNear(p: Vec3, r: number): Vec3[][]
  rocksNear(p: Vec3, r: number): Obb[]
}

export type Contact = { kind: 'solid' | 'glance'; what: 'terrain' | 'water' | 'tree' | 'cable' | 'rock'; side?: -1 | 1 }

/** Collision radius of a cable (the drawn cable is much thinner). */
export const CABLE_R = 0.25
const TRUNK_R = 0.4
/** Radius of each sampled point along a wing. */
const WING_R = 0.08
/** Fractions of the half-span sampled along each wing; only the inner one counts as a solid hit. */
const WING_POINTS = [0.35, 0.7, 1.0] as const

/** Distance from p to the segment a–b. */
export function segDist(p: Vec3, a: Vec3, b: Vec3): number {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const abz = b.z - a.z
  const len2 = abx * abx + aby * aby + abz * abz
  const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2))
  return Math.hypot(p.x - a.x - abx * k, p.y - a.y - aby * k, p.z - a.z - abz * k)
}

function inTree(t: Tree, p: Vec3, r: number): boolean {
  const h = p.y - t.y
  if (h < -r || h > t.height + r) return false
  const d = Math.hypot(p.x - t.x, p.z - t.z)
  if (d <= TRUNK_R + r) return true
  const crownBase = 0.25 * t.height
  if (h < crownBase) return false
  const crown = t.radius * Math.max(0, 1 - (h - crownBase) / (t.height - crownBase))
  return d <= crown + r
}

function inflate(b: Obb, r: number): Obb {
  return { center: b.center, half: v3(b.half.x + r, b.half.y + r, b.half.z + r), yaw: b.yaw }
}

/** What a sphere at p of radius r touches, if anything. */
function touch(p: Vec3, r: number, world: CollisionWorld): Contact['what'] | null {
  const ground = world.heightAt(p.x, p.z)
  if (ground < world.waterLevel && p.y - r < world.waterLevel) return 'water'
  if (p.y - r < ground) return 'terrain'
  for (const t of world.treesNear(p.x, p.z, r + 1)) if (inTree(t, p, r)) return 'tree'
  for (const cable of world.cablesNear(p, r + 1)) {
    for (let i = 0; i + 1 < cable.length; i++) if (segDist(p, cable[i], cable[i + 1]) < CABLE_R + r) return 'cable'
  }
  for (const box of world.rocksNear(p, r + 1)) if (pointInObb(p, inflate(box, r))) return 'rock'
  return null
}

/**
 * The body and the inner part of each wing hitting something is a crash; only the outer wing touching
 * knocks the eagle off course. Wings follow the bank: right wing down when bank is positive.
 */
export function checkContact(e: EagleState, world: CollisionWorld): Contact | null {
  const body = touch(e.pos, BODY_R, world)
  if (body) return { kind: 'solid', what: body }

  const right = rightFromYaw(e.heading)
  const c = Math.cos(e.bank)
  const s = Math.sin(e.bank)
  const dir = v3(right.x * c, -s, right.z * c)
  const span = halfSpan(e)
  let glance: Contact | null = null
  for (const side of [1, -1] as const) {
    for (const f of WING_POINTS) {
      const d = side * f * span
      const what = touch(v3(e.pos.x + dir.x * d, e.pos.y + dir.y * d, e.pos.z + dir.z * d), WING_R, world)
      if (!what) continue
      if (f === WING_POINTS[0]) return { kind: 'solid', what }
      glance ??= { kind: 'glance', what, side }
    }
  }
  return glance
}
