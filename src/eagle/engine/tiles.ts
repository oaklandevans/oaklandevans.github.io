import type { CanyonPath } from './path'
import { LOOKAHEAD_M } from './constants'

export const TILE_M = 256
export type TileKey = string

/** How far past the canyon edge the terrain is built; fog hides what lies beyond. */
export const TILE_MARGIN_M = 700

export function tileKeyAt(x: number, z: number): TileKey {
  return `${Math.floor(x / TILE_M)},${Math.floor(z / TILE_M)}`
}

export function parseTileKey(key: TileKey): { ix: number; iz: number } {
  const [ix, iz] = key.split(',').map(Number)
  return { ix, iz }
}

/** Tiles within halfWidth + TILE_MARGIN_M of the path, from just behind the eagle to LOOKAHEAD_M ahead. */
export function tilesNeeded(path: CanyonPath, sNow: number): TileKey[] {
  const keys = new Set<TileKey>()
  const s0 = Math.max(path.startS, sNow - 100)
  const s1 = Math.min(path.endS, sNow + LOOKAHEAD_M)
  for (let s = s0; s <= s1; s += 50) {
    const p = path.sample(s)
    const r = p.halfWidth + TILE_MARGIN_M
    const ix0 = Math.floor((p.x - r) / TILE_M)
    const ix1 = Math.floor((p.x + r) / TILE_M)
    const iz0 = Math.floor((p.z - r) / TILE_M)
    const iz1 = Math.floor((p.z + r) / TILE_M)
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        // Keep the tile if any of it lies inside the disc around this path point.
        const nx = Math.max(ix * TILE_M, Math.min(p.x, (ix + 1) * TILE_M))
        const nz = Math.max(iz * TILE_M, Math.min(p.z, (iz + 1) * TILE_M))
        if ((nx - p.x) ** 2 + (nz - p.z) ** 2 <= r * r) keys.add(`${ix},${iz}`)
      }
    }
  }
  return [...keys]
}
