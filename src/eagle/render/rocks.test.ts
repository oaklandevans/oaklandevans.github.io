import { describe, expect, it } from 'vitest'
import { Matrix4, Vector3 } from 'three/webgpu'
import { ROCK_TOLERANCE_M, rockGeometry } from './rocks'
import type { Obb } from '../engine/obstacles'

describe('rockGeometry', () => {
  it('stays within the tolerance of its collision box, on every local axis', () => {
    const box: Obb = { center: { x: 120, y: 60, z: -300 }, half: { x: 90, y: 6, z: 7.5 }, yaw: 0.7 }
    const g = rockGeometry(box, 3)
    const inv = new Matrix4().makeRotationY(box.yaw).setPosition(box.center.x, box.center.y, box.center.z).invert()
    const p = g.getAttribute('position')
    const v = new Vector3()
    let maxOut = 0
    let moved = 0
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(inv)
      maxOut = Math.max(maxOut, Math.abs(v.x) - box.half.x, Math.abs(v.y) - box.half.y, Math.abs(v.z) - box.half.z)
      // Each vertex started on the box's surface, so its largest axis is near a face.
      moved = Math.max(moved, Math.min(Math.abs(Math.abs(v.x) - box.half.x), Math.abs(Math.abs(v.y) - box.half.y), Math.abs(Math.abs(v.z) - box.half.z)))
    }
    expect(maxOut).toBeLessThanOrEqual(ROCK_TOLERANCE_M + 1e-6)
    expect(moved).toBeGreaterThan(0.05)
    expect(moved).toBeLessThanOrEqual(ROCK_TOLERANCE_M + 1e-6)
  })
})
