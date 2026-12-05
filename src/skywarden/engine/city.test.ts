import { describe, it, expect } from 'vitest'
import { BuildingIndex, RELAY_BLOCK, generateCity, resolveSphereBuilding, roadLine, segmentHitsBuilding, sphereHitsBuilding } from './city'
import { mulberry32 } from './rng'
import { v3 } from './vec3'
import { BLOCK_SIZE, ROAD_WIDTH } from './constants'

const box = { minX: 0, maxX: 10, minZ: 0, maxZ: 10, height: 20, hue: 0 }

describe('city generation', () => {
  const city = generateCity(mulberry32(1))

  it('is deterministic for a seed', () => {
    expect(generateCity(mulberry32(1)).buildings).toEqual(city.buildings)
  })

  it('keeps every building off the roads', () => {
    const half = ROAD_WIDTH / 2
    for (const b of city.buildings) {
      for (const line of city.roadLinesX) {
        expect(b.maxX <= line - half || b.minX >= line + half).toBe(true)
      }
    }
  })

  it('leaves the relay plaza empty', () => {
    const x0 = roadLine(RELAY_BLOCK.i)
    const z0 = roadLine(RELAY_BLOCK.j)
    const inPlaza = city.buildings.filter((b) => b.minX >= x0 && b.maxX <= x0 + BLOCK_SIZE && b.minZ >= z0 && b.maxZ <= z0 + BLOCK_SIZE)
    expect(inPlaza).toHaveLength(0)
  })
})

describe('building collision', () => {
  it('detects sphere overlap', () => {
    expect(sphereHitsBuilding(v3(12, 5, 5), 3, box)).toBe(true)
    expect(sphereHitsBuilding(v3(14, 5, 5), 3, box)).toBe(false)
    expect(sphereHitsBuilding(v3(5, 22, 5), 3, box)).toBe(true)
  })

  it('pushes a sphere out through the nearest face', () => {
    const hit = resolveSphereBuilding(v3(11, 5, 5), 3, box)
    expect(hit?.normal).toEqual(v3(1, 0, 0))
    expect(hit?.pos.x).toBeCloseTo(13)
    const roof = resolveSphereBuilding(v3(5, 21, 5), 3, box)
    expect(roof?.normal).toEqual(v3(0, 1, 0))
  })

  it('segment test finds blocked lines of sight', () => {
    expect(segmentHitsBuilding(v3(-5, 5, 5), v3(15, 5, 5), box)).toBe(true)
    expect(segmentHitsBuilding(v3(-5, 25, 5), v3(15, 25, 5), box)).toBe(false)
  })

  it('index queries return nearby buildings and answer line of sight', () => {
    const index = new BuildingIndex([box])
    expect(index.near(5, 5, 1)).toContain(box)
    expect(index.lineOfSight(v3(-20, 5, 5), v3(30, 5, 5))).toBe(false)
    expect(index.lineOfSight(v3(-20, 50, 5), v3(30, 50, 5))).toBe(true)
    expect(index.pointBlocked(v3(5, 5, 5))).toBe(true)
  })
})
