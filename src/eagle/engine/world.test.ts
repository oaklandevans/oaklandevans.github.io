import { describe, expect, it } from 'vitest'
import { World } from './world'
import { TILE_M, parseTileKey } from './tiles'
import { CRUISE_MS, LOOKAHEAD_M } from './constants'

/** Heights on a coarse grid over each tile: enough to catch a wall that comes or goes. */
function sampleTiles(world: World, keys: string[]): Map<string, number[]> {
  const out = new Map<string, number[]>()
  for (const key of keys) {
    const { ix, iz } = parseTileKey(key)
    const hs: number[] = []
    for (let j = 0; j <= 8; j++) {
      for (let i = 0; i <= 8; i++) hs.push(world.heightAt(ix * TILE_M + (i * TILE_M) / 8, iz * TILE_M + (j * TILE_M) / 8))
    }
    out.set(key, hs)
  }
  return out
}

describe('World', () => {
  it('keeps the ground of every tile it asks for unchanged as the canyon grows and is trimmed', () => {
    for (const seed of [1, 7, 42]) {
      const world = new World(seed, (s) => s / CRUISE_MS[0])
      const before = sampleTiles(world, world.tilesNeeded(0))
      for (let s = 100; s <= 1500; s += 100) world.update(s)
      const still = world.tilesNeeded(1500).filter((k) => before.has(k))
      expect(still.length).toBeGreaterThan(5)
      const after = sampleTiles(world, still)
      for (const key of still) expect(after.get(key), `seed ${seed}, tile ${key}`).toEqual(before.get(key))
    }
  })

  it('places the finish about LOOKAHEAD_M ahead and reports the area whose ground changed', () => {
    const arrival = (s: number): number => s / 20
    const world = new World(3, arrival)
    // At 20 m/s the estimate first reaches 300 s within LOOKAHEAD_M when the eagle is at 4800 m.
    for (let s = 0; s < 4800; s += 100) world.update(s)
    expect(world.path.finishS).toBeNull()
    expect(world.groundVersion).toBe(0)
    const s = 4800
    const keys = world.tilesNeeded(s)
    const before = sampleTiles(world, keys)
    world.update(s)
    expect(world.path.finishS).toBe(6000)
    expect(s + LOOKAHEAD_M).toBeGreaterThanOrEqual(6000)
    expect(world.groundVersion).toBe(1)
    const area = world.changedArea as NonNullable<typeof world.changedArea>
    const after = sampleTiles(world, keys)
    let changedTiles = 0
    for (const key of keys) {
      if (JSON.stringify(after.get(key)) === JSON.stringify(before.get(key))) continue
      changedTiles++
      const { ix, iz } = parseTileKey(key)
      const overlaps = ix * TILE_M <= area.maxX && (ix + 1) * TILE_M >= area.minX && iz * TILE_M <= area.maxZ && (iz + 1) * TILE_M >= area.minZ
      expect(overlaps, `tile ${key} changed outside the reported area`).toBe(true)
    }
    expect(changedTiles).toBeGreaterThan(0)
    // Obstacles keep the same distance from the line as if it had been known all along.
    expect(world.obstacles.inRange(5950 + 1e-6, 7000).trees).toEqual([])
    const hazards = world.obstacles.inRange(5800 + 1e-6, 7000)
    expect([...hazards.spans, ...hazards.waterfalls, ...hazards.rocks]).toEqual([])
  })
})
