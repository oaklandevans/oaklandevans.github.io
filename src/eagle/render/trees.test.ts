import { describe, expect, it } from 'vitest'
import type { Tree } from '../engine/obstacles'
import { partitionTrees } from './trees'

const tree = (id: number, x: number, z: number): Tree => ({ id, s: 0, x, z, y: 0, height: 20, radius: 3, variant: 0 })

describe('partitionTrees', () => {
  it('partition splits at nearM and drops beyond farM', () => {
    const trees = [tree(1, 0, 100), tree(2, 350, 0), tree(3, 0, -351), tree(4, 600, 0), tree(5, 900, 1)]
    const { near, far } = partitionTrees(trees, { x: 0, y: 500, z: 0 }, 350, 900)
    expect(near.map((t) => t.id)).toEqual([1, 2])
    expect(far.map((t) => t.id)).toEqual([3, 4])
  })

  it('measures distance across the ground, ignoring height', () => {
    const { near } = partitionTrees([tree(1, 0, 300)], { x: 0, y: 2000, z: 0 }, 350, 900)
    expect(near).toHaveLength(1)
  })
})
