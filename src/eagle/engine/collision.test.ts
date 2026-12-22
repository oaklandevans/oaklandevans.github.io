import { describe, it, expect } from 'vitest'
import { checkContact } from './collision'
import type { CollisionWorld } from './collision'
import { initialEagle } from './flight'
import type { EagleState } from './types'
import type { Obb, Tree } from './obstacles'
import { v3 } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'

function fakeWorld(over: Partial<{ ground: number; trees: Tree[]; cables: Vec3[][]; rocks: Obb[] }> = {}): CollisionWorld {
  const ground = over.ground ?? 0
  return {
    heightAt: () => ground,
    waterLevel: 0.5,
    treesNear: () => over.trees ?? [],
    cablesNear: () => over.cables ?? [],
    rocksNear: () => over.rocks ?? []
  }
}

const eagle = (over: Partial<EagleState> = {}): EagleState => ({ ...initialEagle(), pos: v3(0, 20, 0), ...over })
const tree = (over: Partial<Tree>): Tree => ({ id: 1, s: 0, x: 0, z: 0, y: 0, height: 24, radius: 4, variant: 0, ...over })

describe('checkContact', () => {
  it('finds nothing in clear air', () => {
    expect(checkContact(eagle(), fakeWorld())).toBeNull()
  })

  it('crashes into the ground', () => {
    expect(checkContact(eagle({ pos: v3(0, 5.2, 0) }), fakeWorld({ ground: 5 }))).toEqual({ kind: 'solid', what: 'terrain' })
  })

  it('crashes into the river', () => {
    expect(checkContact(eagle({ pos: v3(0, 0.6, 0) }), fakeWorld({ ground: -1.5 }))).toEqual({ kind: 'solid', what: 'water' })
  })

  it('glances off a tree with only the left wingtip', () => {
    // Heading 0: right is +x, so the left wingtip is at x ≈ −1.05. At y = 10 the crown (radius 3.11) reaches x ≈ −1.09.
    const t = tree({ x: -4.2, height: 24, radius: 4 })
    const contact = checkContact(eagle({ pos: v3(0, 10, 0) }), fakeWorld({ trees: [t] }))
    expect(contact).toEqual({ kind: 'glance', what: 'tree', side: -1 })
  })

  it('crashes when the body flies into a tree', () => {
    expect(checkContact(eagle({ pos: v3(0, 10, 0) }), fakeWorld({ trees: [tree({ x: 1 })] }))).toEqual({ kind: 'solid', what: 'tree' })
  })

  it('crashes when the body flies through a cable', () => {
    const cable = [v3(-50, 20, 0), v3(50, 20, 0)]
    expect(checkContact(eagle(), fakeWorld({ cables: [cable] }))).toEqual({ kind: 'solid', what: 'cable' })
  })

  it('lets tucked wings through a 1.6 m gap that spread wings glance', () => {
    const cables = [
      [v3(-0.8, 20, 50), v3(-0.8, 20, -50)],
      [v3(0.8, 20, 50), v3(0.8, 20, -50)]
    ]
    const world = fakeWorld({ cables })
    expect(checkContact(eagle({ wingFold: 0 }), world)?.kind).toBe('glance')
    expect(checkContact(eagle({ wingFold: 1 }), world)).toBeNull()
  })

  it('tilts the wings with the bank', () => {
    // Banked 90° right: the right wing points straight down, so a cable 0.9 m below hits it, not one off to the side.
    const below = [[v3(-50, 19.1, 0), v3(50, 19.1, 0)]]
    const side = [[v3(1, 0, 0), v3(1, 40, 0)]]
    expect(checkContact(eagle({ bank: Math.PI / 2 }), fakeWorld({ cables: below }))?.side).toBe(1)
    expect(checkContact(eagle({ bank: Math.PI / 2 }), fakeWorld({ cables: side }))).toBeNull()
  })

  it('crashes into rock', () => {
    const box: Obb = { center: v3(0, 20, 0), half: v3(10, 3, 3), yaw: 0 }
    expect(checkContact(eagle(), fakeWorld({ rocks: [box] }))).toEqual({ kind: 'solid', what: 'rock' })
  })
})
