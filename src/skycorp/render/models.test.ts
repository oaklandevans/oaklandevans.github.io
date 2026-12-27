import * as THREE from 'three'
import { it, expect } from 'vitest'
import { buildEnemy, buildRepairCraft, buildTowerBody } from './models'
import { PAINT } from './palette'

const colours = (g: THREE.Object3D): Set<number> => {
  const out = new Set<number>()
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined
    if (m?.color) out.add(m.color.getHex())
  })
  return out
}
const MACHINES = ['drone', 'courier', 'lifter', 'sprayer', 'weldingArm', 'crusher', 'hauler', 'charger', 'tower'] as const

it('paints friends white and orange, and machines grey with hazard yellow and a red light', () => {
  for (const g of [buildRepairCraft().group, buildEnemy('bus', 0)]) {
    const c = colours(g)
    expect(c.has(PAINT.white) && c.has(PAINT.orange)).toBe(true)
    expect(c.has(PAINT.hazard) || c.has(PAINT.alert)).toBe(false)
  }
  for (const kind of MACHINES) {
    const g = buildEnemy(kind, 0)
    if (kind === 'tower') g.add(buildTowerBody())
    const c = colours(g)
    expect(c.has(PAINT.machine) && c.has(PAINT.hazard) && c.has(PAINT.alert)).toBe(true)
    expect(c.has(PAINT.orange)).toBe(false)
  }
})
