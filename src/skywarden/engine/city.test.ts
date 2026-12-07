import { describe, it, expect } from 'vitest'
import type { Building } from './city'
import { BuildingIndex, RELAY_BLOCK, generateCity, resolveSphereBuilding, roadLine, segmentHitsBuilding, sphereHitsBuilding } from './city'
import { mulberry32 } from './rng'
import { v3 } from './vec3'
import { BLOCK_SIZE, ROAD_WIDTH } from './constants'

const box: Building = { minX: 0, maxX: 10, minZ: 0, maxZ: 10, base: 0, height: 20, hue: 0, style: 'office', roof: true }
const span: Building = { minX: 0, maxX: 30, minZ: 0, maxZ: 6, base: 40, height: 45, hue: 0, style: 'bridge', roof: false }

describe('city generation', () => {
  const city = generateCity(mulberry32(1))

  it('is deterministic for a seed', () => {
    expect(generateCity(mulberry32(1)).buildings).toEqual(city.buildings)
  })

  it('keeps every ground building off the roads', () => {
    const half = ROAD_WIDTH / 2
    for (const b of city.buildings.filter((x) => x.base === 0)) {
      for (const line of city.roadLinesX) {
        expect(b.maxX <= line - half || b.minX >= line + half).toBe(true)
      }
    }
  })

  it('builds stepped towers, spires and skybridges in the core', () => {
    const tiers = city.buildings.filter((b) => b.base > 0 && (b.style === 'office' || b.style === 'ribbon'))
    expect(tiers.length).toBeGreaterThan(20)
    expect(city.buildings.some((b) => b.style === 'spire')).toBe(true)
    const bridges = city.buildings.filter((b) => b.style === 'bridge')
    expect(bridges.length).toBeGreaterThan(10)
    for (const b of bridges) expect(b.base).toBeGreaterThanOrEqual(30)
  })

  it('builds tanks, smokestacks and pipe racks in the industrial dome', () => {
    const plant = generateCity(mulberry32(2), 'industrial')
    expect(plant.district).toBe('industrial')
    for (const style of ['tank', 'stack', 'pipe', 'industrial'] as const) {
      expect(plant.buildings.some((b) => b.style === style)).toBe(true)
    }
    // pipe racks clear the road traffic underneath
    for (const p of plant.buildings.filter((b) => b.style === 'pipe')) expect(p.base).toBeGreaterThanOrEqual(9)
  })

  it('lays out crop fields, greenhouses and silos in the farm dome', () => {
    const farm = generateCity(mulberry32(2), 'agri')
    expect(farm.fields.length).toBeGreaterThan(30)
    for (const style of ['greenhouse', 'silo'] as const) expect(farm.buildings.some((b) => b.style === style)).toBe(true)
    // fields stay inside their blocks, off the roads
    const half = ROAD_WIDTH / 2
    for (const f of farm.fields) {
      for (const line of farm.roadLinesX) expect(f.maxX <= line - half + 0.01 || f.minX >= line + half - 0.01).toBe(true)
    }
  })

  it('carves the mines from rock mesas with tunnels over the roads', () => {
    const mine = generateCity(mulberry32(2), 'mining')
    const rock = mine.buildings.filter((b) => b.style === 'rock')
    expect(rock.length).toBeGreaterThan(200)
    const tunnels = rock.filter((b) => b.base > 0)
    expect(tunnels.length).toBeGreaterThan(5)
    for (const t of tunnels) expect(t.base).toBeGreaterThanOrEqual(20) // room for the gunship underneath
  })

  it('builds hangars, gantries and docked hulls on the orbital deck', () => {
    const dock = generateCity(mulberry32(2), 'orbit')
    for (const style of ['hangar', 'gantry', 'hull'] as const) expect(dock.buildings.some((b) => b.style === style)).toBe(true)
  })

  it('keeps every intersection clear in every district', () => {
    for (const district of ['core', 'industrial', 'agri', 'mining', 'orbit'] as const) {
      const c = generateCity(mulberry32(4), district)
      const index = new BuildingIndex(c.buildings)
      for (const line of c.roadLinesX) {
        for (const lineZ of c.roadLinesZ) {
          for (const y of [3, 40, 140]) expect(index.pointBlocked(v3(line, y, lineZ))).toBe(false)
        }
      }
    }
  })

  it('keeps road intersections clear at every height so spawns are safe', () => {
    const index = new BuildingIndex(city.buildings)
    for (const line of city.roadLinesX) {
      for (const lineZ of city.roadLinesZ) {
        for (const y of [3, 50, 140, 250]) expect(index.pointBlocked(v3(line, y, lineZ))).toBe(false)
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

  it('handles boxes that start above the ground', () => {
    expect(sphereHitsBuilding(v3(15, 30, 3), 3, span)).toBe(false) // flying under the bridge
    expect(sphereHitsBuilding(v3(15, 38, 3), 3, span)).toBe(true)
    const below = resolveSphereBuilding(v3(15, 39, 3), 3, span)
    expect(below?.normal).toEqual(v3(0, -1, 0))
    expect(segmentHitsBuilding(v3(15, 30, -5), v3(15, 30, 10), span)).toBe(false)
    expect(segmentHitsBuilding(v3(15, 42, -5), v3(15, 42, 10), span)).toBe(true)
  })

  it('finds a road-spanning box from either end', () => {
    const wide: Building = { ...span, minX: 40, maxX: 160 }
    const index = new BuildingIndex([wide])
    expect(index.near(45, 3, 1)).toContain(wide)
    expect(index.near(155, 3, 1)).toContain(wide)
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
