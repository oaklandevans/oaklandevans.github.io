import { describe, it, expect } from 'vitest'
import type { Building } from './city'
import { BuildingIndex, CONTROL_BLOCKS, DEFEND_BLOCK, generateCity, pickRescueRoofs, resolveSphereBuilding, roadLine, segmentHitsBuilding, sphereHitsBuilding } from './city'
import { mulberry32 } from './rng'
import { v3 } from './vec3'
import { BLOCK_SIZE, CITY_HALF, FLIGHT_CEILING, ROAD_WIDTH, TOWER_HEIGHT } from './constants'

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

  it('builds a low town with a few taller blocks in the middle', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const town = generateCity(mulberry32(seed), 'town')
      const tops = town.buildings.filter((b) => b.roof)
      const tall = tops.filter((b) => b.height > 90)
      expect(Math.max(...tops.map((b) => b.height))).toBeLessThanOrEqual(150)
      expect(tall.length).toBeGreaterThan(0)
      expect(tall.length / tops.length).toBeLessThan(0.1)
      for (const b of tall) expect(Math.hypot((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2)).toBeLessThan(CITY_HALF * 0.4)
      expect(town.buildings.some((b) => b.style === 'spire')).toBe(false)
    }
  })

  it('gives the town workshops, and courtyards open in the middle', () => {
    const town = generateCity(mulberry32(1), 'town')
    const index = new BuildingIndex(town.buildings)
    expect(town.buildings.some((b) => b.style === 'industrial')).toBe(true)
    let courtyards = 0
    for (let i = 0; i < 16; i++) {
      for (let j = 0; j < 16; j++) {
        const x = roadLine(i) + 45
        const z = roadLine(j) + 45
        const walls = [[-26, 0], [26, 0], [0, -26], [0, 26]].every(([dx, dz]) => index.pointBlocked(v3(x + dx, 5, z + dz)))
        if (walls && !index.pointBlocked(v3(x, 5, z))) courtyards++
      }
    }
    expect(courtyards).toBeGreaterThan(20)
  })

  it('builds tanks, smokestacks and pipe racks in the smelters', () => {
    const plant = generateCity(mulberry32(2), 'smelter')
    expect(plant.district).toBe('smelter')
    for (const style of ['tank', 'stack', 'pipe', 'industrial'] as const) {
      expect(plant.buildings.some((b) => b.style === style)).toBe(true)
    }
    // pipe racks clear the road traffic underneath
    for (const p of plant.buildings.filter((b) => b.style === 'pipe')) expect(p.base).toBeGreaterThanOrEqual(9)
  })

  it('lays out crop fields, greenhouses and silos on the farms', () => {
    const farm = generateCity(mulberry32(2), 'farm')
    expect(farm.fields.length).toBeGreaterThan(30)
    for (const style of ['greenhouse', 'silo'] as const) expect(farm.buildings.some((b) => b.style === style)).toBe(true)
    // fields stay inside their blocks, off the roads
    const half = ROAD_WIDTH / 2
    for (const f of farm.fields) {
      for (const line of farm.roadLinesX) expect(f.maxX <= line - half + 0.01 || f.minX >= line + half - 0.01).toBe(true)
    }
  })

  it('carves the quarry from rock mesas with tunnels over the roads', () => {
    const mine = generateCity(mulberry32(2), 'quarry')
    const rock = mine.buildings.filter((b) => b.style === 'rock')
    expect(rock.length).toBeGreaterThan(200)
    const tunnels = rock.filter((b) => b.base > 0)
    expect(tunnels.length).toBeGreaterThan(5)
    for (const t of tunnels) expect(t.base).toBeGreaterThanOrEqual(20) // room for the craft underneath
  })

  it('builds warehouses, cranes and ships on stands in the port', () => {
    const dock = generateCity(mulberry32(2), 'port')
    for (const style of ['warehouse', 'gantry', 'hull'] as const) expect(dock.buildings.some((b) => b.style === style)).toBe(true)
  })

  it('keeps the four control blocks for the towers alone', () => {
    const port = generateCity(mulberry32(2), 'port')
    for (const { i, j } of CONTROL_BLOCKS) {
      const inside = port.buildings.filter((b) => b.minX >= roadLine(i) && b.maxX <= roadLine(i + 1) && b.minZ >= roadLine(j) && b.maxZ <= roadLine(j + 1))
      expect(inside.length).toBeGreaterThan(0)
      expect(inside.every((b) => b.style === 'tower' && !b.roof)).toBe(true)
      expect(Math.max(...inside.map((b) => b.height))).toBe(TOWER_HEIGHT)
    }
  })

  it('keeps every intersection clear in every district', () => {
    for (const district of ['town', 'smelter', 'farm', 'quarry', 'port'] as const) {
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

  it('leaves the plaza for the defended structure empty', () => {
    const x0 = roadLine(DEFEND_BLOCK.i)
    const z0 = roadLine(DEFEND_BLOCK.j)
    const inPlaza = city.buildings.filter((b) => b.minX >= x0 && b.maxX <= x0 + BLOCK_SIZE && b.minZ >= z0 && b.maxZ <= z0 + BLOCK_SIZE)
    expect(inPlaza).toHaveLength(0)
  })
})

describe('rescue roofs', () => {
  it('picks safe, well-spaced rescue roofs in every area', () => {
    for (const district of ['town', 'smelter', 'farm', 'quarry', 'port'] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        const city = generateCity(mulberry32(seed), district)
        const roofs = pickRescueRoofs(city, mulberry32(seed), 6, 20)
        expect(roofs).toHaveLength(6)
        const mid = roofs.map((b) => [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2])
        roofs.forEach((b, i) => {
          expect(b.roof && b.style !== 'greenhouse' && b.style !== 'spire').toBe(true)
          expect(b.height).toBeLessThanOrEqual(FLIGHT_CEILING - 40)
          for (let j = 0; j < i; j++) expect(Math.hypot(mid[i][0] - mid[j][0], mid[i][1] - mid[j][1])).toBeGreaterThanOrEqual(180)
        })
      }
    }
  })

  it('heightBelow finds the roof under a point, and the ground beside it', () => {
    const index = new BuildingIndex([box])
    expect(index.heightBelow(v3(5, 50, 5))).toBe(20)
    expect(index.heightBelow(v3(5, 10, 5))).toBe(0)
    expect(index.heightBelow(v3(50, 50, 50))).toBe(0)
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
