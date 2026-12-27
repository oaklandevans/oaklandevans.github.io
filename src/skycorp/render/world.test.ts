import * as THREE from 'three'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { generateCity } from '../engine/city'
import type { BuildingStyle, City, District } from '../engine/city'
import { mulberry32 } from '../engine/rng'
import { SkyCorpEngine } from '../engine/SkyCorpEngine'
import { CAMPAIGN } from '../engine/missions'
import { CityWorld, smokingStacks } from './world'

// jsdom has no 2D canvas, and these tests only look at shapes, so painting does nothing.
beforeAll(() => {
  const gradient = { addColorStop: () => undefined }
  const pixels = (w: number, h: number): object => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
  const known: Record<string, unknown> = {
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: () => ({ width: 50 }),
    createImageData: pixels,
    getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h)
  }
  const ctx = new Proxy(known, { get: (t, k) => t[k as string] ?? (() => undefined), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
})
afterAll(() => vi.restoreAllMocks())

/** The bounds of every triangle the scenery draws. Lamp posts and trees, drawn as instances, aren't included. */
function drawn(city: City): THREE.Box3[] {
  const world = new CityWorld(city, new THREE.Texture())
  world.group.updateMatrixWorld(true)
  const out: THREE.Box3[] = []
  world.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return
    const { index, attributes } = o.geometry as THREE.BufferGeometry
    const count = index?.count ?? attributes.position.count
    const corner = new THREE.Vector3()
    for (let i = 0; i < count; i += 3) {
      const box = new THREE.Box3()
      for (let k = i; k < i + 3; k++) {
        box.expandByPoint(corner.fromBufferAttribute(attributes.position, index?.getX(k) ?? k).applyMatrix4(o.matrixWorld))
      }
      out.push(box)
    }
  })
  world.dispose()
  return out
}

it.each<District>(['town', 'smelter', 'farm', 'quarry', 'port'])('draws something wherever a building is solid: %s', (district) => {
  const city = generateCity(mulberry32(5), district)
  const triangles = drawn(city)
  const looked = new Map<BuildingStyle, number>()
  for (const b of city.buildings) {
    const n = looked.get(b.style) ?? 0
    if (n === 3) continue
    looked.set(b.style, n + 1)
    // A triangle that belongs to this box, and isn't just the roof of the one below.
    const mine = triangles.some(
      ({ min, max }) =>
        min.x > b.minX - 1 && max.x < b.maxX + 1 && min.z > b.minZ - 1 && max.z < b.maxZ + 1 &&
        min.y > b.base - 1 && max.y < b.height + 1 && max.y - min.y > 0.1
    )
    expect(mine, b.style).toBe(true)
  }
})

it.each(['SC-03', 'SC-11'])('leaves room for a rescue crew to stand on every roof it picks: %s', (code) => {
  for (let seed = 1; seed <= 2; seed++) {
    const engine = new SkyCorpEngine({ rng: mulberry32(seed * 31) })
    engine.startMission('campaign', CAMPAIGN.findIndex((m) => m.code === code))
    const triangles = drawn(engine.city)
    for (const { pos } of engine.getState().mission.crews) {
      const here = triangles.filter(({ min, max }) => min.x < pos.x + 3 && max.x > pos.x - 3 && min.z < pos.z + 3 && max.z > pos.z - 3)
      const tops = here.map((t) => t.max.y).filter((y) => y < pos.y + 9)
      expect(Math.max(...tops), `seed ${seed}`).toBeCloseTo(pos.y, 0)
    }
  }
})

it('smokes only from the nearest chimneys, so other effects have room', () => {
  const tops = Array.from({ length: 40 }, (_, i) => new THREE.Vector3((40 - i) * 30, 80, 0))
  const smoking = smokingStacks(tops, new THREE.Vector3(0, 80, 0))
  expect(smoking.map((t) => t.x / 30)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  expect(smokingStacks(tops, new THREE.Vector3(-800, 80, 0)).map((t) => t.x / 30)).toEqual([1, 2, 3])
})
