import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Building, BuildingStyle, City, District } from '../engine/city'
import { DEFEND_BLOCK, roadLine } from '../engine/city'
import { mulberry32, randRange } from '../engine/rng'
import type { Rng } from '../engine/rng'
import { BLOCK_SIZE, CITY_HALF, GRID_BLOCKS, ROAD_WIDTH } from '../engine/constants'
import { buildTowerBody } from './models'
import type { Side } from './sky'
import type { Facade, GroundKind } from './textures'
import {
  FACADE_TILE,
  fieldTexture,
  greenhouseFacade,
  warehouseFacade,
  hullFacade,
  industrialFacade,
  latticeTexture,
  officeFacade,
  ribbonFacade,
  roadTexture,
  rockFacade,
  signAtlas,
  signUv,
  SIGNS
} from './textures'

/** The time of day, colours and surroundings of one area. */
export interface WorldTheme {
  zenith: number // sky overhead
  fog: number // haze, and the sky at the horizon
  fogDensity: number
  sun: { azimuth: number; elevation: number; color: number; intensity: number } // degrees; azimuth 0 is north
  sea: Side[]
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  ground: GroundKind
  apron: number // colour of the land outside the block grid
  signRate: number // chance of a painted board on a building
}

export const THEMES: Record<District, WorldTheme> = {
  town: {
    zenith: 0x3f83c8,
    fog: 0xcfe3ee,
    fogDensity: 0.0005,
    sun: { azimuth: 110, elevation: 35, color: 0xfff1d6, intensity: 2.6 },
    sea: ['south'],
    hemiSky: 0xbfdcf5,
    hemiGround: 0x8a8272,
    hemiIntensity: 1.5,
    ground: 'asphalt',
    apron: 0x7f9a5a,
    signRate: 0.5
  },
  smelter: {
    zenith: 0x7d9bb0,
    fog: 0xe2cfae,
    fogDensity: 0.0013,
    sun: { azimuth: 180, elevation: 65, color: 0xfff0cf, intensity: 2.2 },
    sea: ['west'],
    hemiSky: 0xe6dcc4,
    hemiGround: 0x8a7458,
    hemiIntensity: 1.5,
    ground: 'asphalt',
    apron: 0xa39a72,
    signRate: 0.25
  },
  farm: {
    zenith: 0x2f7fd0,
    fog: 0xd8ebf2,
    fogDensity: 0.0005,
    sun: { azimuth: 230, elevation: 50, color: 0xfff6e0, intensity: 2.8 },
    sea: ['south', 'west'],
    hemiSky: 0xc4e2f7,
    hemiGround: 0x7f8f55,
    hemiIntensity: 1.5,
    ground: 'farm',
    apron: 0x7fa648,
    signRate: 0.25
  },
  quarry: {
    zenith: 0x5b86b5,
    fog: 0xf2c48a,
    fogDensity: 0.0009,
    sun: { azimuth: 265, elevation: 18, color: 0xffc37a, intensity: 2.6 },
    sea: ['north'],
    hemiSky: 0xbcc8dc,
    hemiGround: 0xa87a50,
    hemiIntensity: 1.5,
    ground: 'dirt',
    apron: 0xb98f5c,
    signRate: 0.2
  },
  port: {
    zenith: 0x5a7fb8,
    fog: 0xffc9a8,
    fogDensity: 0.0007,
    sun: { azimuth: 85, elevation: 8, color: 0xffb27d, intensity: 2.2 },
    sea: ['north', 'east', 'south'],
    hemiSky: 0xc9cfe8,
    hemiGround: 0x9a8580,
    hemiIntensity: 1.7,
    ground: 'deck',
    apron: 0x8a9a62,
    signRate: 0.4
  }
}

/** Paint for walls and roofs. Each building picks from its row. */
const paints = (...hex: number[]): THREE.Color[] => hex.map((h) => new THREE.Color(h))
const WALLS: Record<FacadeGroup, THREE.Color[]> = {
  office: paints(0xf6e8c6, 0xe09a74, 0xb9cda2, 0xaed0e6, 0xf3efe6),
  ribbon: paints(0xf7f2e6, 0xdfe8ea, 0xefdcc0, 0xc9dcd2),
  industrial: paints(0xc3d2cc, 0xd99b78, 0xe3cc8c, 0x9fbccb, 0xb6bf96),
  greenhouse: paints(0xffffff),
  rock: paints(0xfff0dc, 0xf9e2c8, 0xfff4e6),
  warehouse: paints(0x9fc0d2, 0xe0d5c0, 0xb7cbb0, 0xdba890),
  hull: paints(0x4f86ad, 0xc4604a, 0x4d8f7c, 0xe9e4d8)
}
const ROOFS: Record<FacadeGroup, THREE.Color[]> = {
  office: paints(0xc67f5d, 0xb9b1a2, 0xcdbf9f, 0xa9674c),
  ribbon: paints(0xcbc6ba, 0xb6b9b6, 0xa8b59a),
  industrial: paints(0xb2b0a8, 0x9fa9aa, 0xb98a70),
  greenhouse: paints(0xffffff),
  rock: paints(0xd8ab76, 0xcf9f6c),
  warehouse: paints(0xc2c5c4, 0xaab3b6, 0xcfc6b4),
  hull: paints(0xa98a62, 0x9a7f5c)
}
const pick = (from: THREE.Color[], hue: number): THREE.Color => from[Math.floor(hue * 997) % from.length]

/** Which facade a box style is dressed in (null: a shape of its own, drawn further down). */
type FacadeGroup = 'office' | 'ribbon' | 'industrial' | 'greenhouse' | 'rock' | 'warehouse' | 'hull'
const FACADE_OF: Record<BuildingStyle, FacadeGroup | null> = {
  office: 'office',
  ribbon: 'ribbon',
  bridge: 'ribbon',
  industrial: 'industrial',
  greenhouse: 'greenhouse',
  rock: 'rock',
  warehouse: 'warehouse',
  hull: 'hull',
  spire: null,
  tank: null,
  stack: null,
  pipe: null,
  silo: null,
  gantry: null,
  tower: null
}
const FACADE_MAKERS: Record<FacadeGroup, (rng: Rng) => Facade> = {
  office: officeFacade,
  ribbon: ribbonFacade,
  industrial: industrialFacade,
  greenhouse: greenhouseFacade,
  rock: rockFacade,
  warehouse: warehouseFacade,
  hull: hullFacade
}
const SIGNABLE = new Set<Building['style']>(['office', 'ribbon', 'industrial', 'warehouse'])
const DISTRICT_SEED: Record<District, number> = { town: 11, smelter: 23, farm: 37, quarry: 41, port: 53 }

const ROOF_CLEAR = 5 // half the width of the space kept free in the middle of a roof
const BOW = 7 // how far a ship's bow reaches past its hull box
const tmpMatrix = new THREE.Matrix4()

/** Scenery that never moves casts the sun's shadow and catches it. */
function solid(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** Accumulates triangles for one material group. */
class MeshBuilder {
  pos: number[] = []
  nrm: number[] = []
  uv: number[] = []
  col: number[] = []

  quad(a: number[], b: number[], c: number[], d: number[], n: number[], uv: number[][], color: THREE.Color): void {
    const pts = [a, b, c, d]
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(pts[i][0], pts[i][1], pts[i][2])
      this.nrm.push(n[0], n[1], n[2])
      this.uv.push(uv[i][0], uv[i][1])
      this.col.push(color.r, color.g, color.b)
    }
  }

  get count(): number {
    return this.pos.length / 3
  }
}

const SMOKING_STACKS = 10
const SMOKE_RANGE = 900

/** The chimneys to draw smoke from: only the nearest few, so breakdowns and explosions aren't crowded out. */
export function smokingStacks(tops: THREE.Vector3[], from: THREE.Vector3): THREE.Vector3[] {
  return tops
    .filter((t) => t.distanceTo(from) <= SMOKE_RANGE)
    .sort((a, b) => a.distanceTo(from) - b.distanceTo(from))
    .slice(0, SMOKING_STACKS)
}

/** Builds and animates everything static about one area: streets, buildings, props, signs, lamp posts. */
export class CityWorld {
  readonly group = new THREE.Group()
  readonly theme: WorldTheme
  /** Smokestack mouths, for smoke and flare effects. */
  readonly stackTops: THREE.Vector3[] = []
  private disposables: { dispose(): void }[] = []
  private flares: { sprite: THREE.Sprite; phase: number; base: number }[] = []

  constructor(
    readonly city: City,
    private glow: THREE.Texture
  ) {
    this.theme = THEMES[city.district]
    const rng = mulberry32(DISTRICT_SEED[city.district])
    this.buildGround()
    if (city.fields.length) this.buildFields()
    if (city.district === 'town') this.buildSquares(city.buildings)
    this.buildBuildings(city.buildings, rng)
    this.buildRoundThings(city.buildings)
    this.buildTowers(city.buildings)
    this.buildLattices(city.buildings, rng)
    this.buildRoofProps(city.buildings, rng)
    this.buildSigns(city.buildings, rng)
    this.buildStreetLamps()
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x)
    return x
  }

  // ------------------------------------------------------------ ground

  private buildGround(): void {
    const kind = this.theme.ground
    const road = this.track(roadTexture(kind))
    road.repeat.set(GRID_BLOCKS, GRID_BLOCKS)
    const geo = this.track(new THREE.PlaneGeometry(CITY_HALF * 2, CITY_HALF * 2))
    const ground = new THREE.Mesh(geo, this.track(new THREE.MeshLambertMaterial({ map: road })))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.group.add(ground)
    if (kind !== 'deck') return
    // The port stands on a concrete quay that drops straight into the sea.
    const side = CITY_HALF * 2 + 4
    const quay = this.track(new THREE.BoxGeometry(side, 20, side).translate(0, -10.1, 0))
    this.group.add(new THREE.Mesh(quay, this.track(new THREE.MeshLambertMaterial({ color: 0xb4aca0 }))))
  }

  // ------------------------------------------------------------ crop fields

  private buildFields(): void {
    const rows = new MeshBuilder()
    const color = new THREE.Color()
    const tile = 30
    for (const f of this.city.fields) {
      // Mostly greens, some ripening gold.
      if (f.crop < 0.45) color.setHSL(0.24 + f.crop * 0.15, 0.5, 0.52)
      else if (f.crop < 0.8) color.setHSL(0.115 + (f.crop - 0.45) * 0.08, 0.72, 0.6)
      else color.setHSL(0.3, 0.42, 0.42)
      const alongX = f.crop * 1000 % 1 < 0.5
      const w = (f.maxX - f.minX) / tile
      const d = (f.maxZ - f.minZ) / tile
      const uv = alongX ? [[0, 0], [d, 0], [d, w], [0, w]] : [[0, 0], [w, 0], [w, d], [0, d]]
      const y = 0.15
      rows.quad([f.minX, y, f.maxZ], [f.maxX, y, f.maxZ], [f.maxX, y, f.minZ], [f.minX, y, f.minZ], [0, 1, 0], uv, color)
    }
    const tex = this.track(fieldTexture())
    const geo = this.track(new THREE.BufferGeometry())
    geo.setAttribute('position', new THREE.Float32BufferAttribute(rows.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(rows.nrm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(rows.uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rows.col, 3))
    const mat = this.track(new THREE.MeshLambertMaterial({ map: tex, vertexColors: true }))
    const fields = new THREE.Mesh(geo, mat)
    fields.receiveShadow = true
    this.group.add(fields)
  }

  // ------------------------------------------------------------ town squares

  /** Lawns and trees wherever the middle of a town block is open: squares, and courtyards between flats. */
  private buildSquares(buildings: Building[]): void {
    const rng = mulberry32(77)
    const size = BLOCK_SIZE - ROAD_WIDTH
    const lawns: THREE.BufferGeometry[] = []
    const trees: THREE.Matrix4[] = []
    for (let i = 0; i < GRID_BLOCKS; i++) {
      for (let j = 0; j < GRID_BLOCKS; j++) {
        if (i === DEFEND_BLOCK.i && j === DEFEND_BLOCK.j) continue
        const x = roadLine(i) + BLOCK_SIZE / 2
        const z = roadLine(j) + BLOCK_SIZE / 2
        const near = buildings.filter((b) => b.base === 0 && b.maxX > x - size / 2 && b.minX < x + size / 2 && b.maxZ > z - size / 2 && b.minZ < z + size / 2)
        if (near.some((b) => b.minX < x + 15 && b.maxX > x - 15 && b.minZ < z + 15 && b.maxZ > z - 15)) continue
        const half = near.length === 0 ? size / 2 - 5 : 14
        lawns.push(new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2).translate(x, 0.15, z))
        for (let k = near.length === 0 ? 14 : 5; k > 0; k--) {
          const s = randRange(rng, 0.8, 1.4)
          const at = new THREE.Vector3(x + randRange(rng, -1, 1) * (half - 3), 0, z + randRange(rng, -1, 1) * (half - 3))
          trees.push(new THREE.Matrix4().compose(at, new THREE.Quaternion(), new THREE.Vector3(s, s, s)))
        }
      }
    }
    if (lawns.length === 0) return
    const lawn = this.track(mergeGeometries(lawns))
    for (const g of lawns) g.dispose()
    const grass = new THREE.Mesh(lawn, this.track(new THREE.MeshLambertMaterial({ color: 0x8db35c })))
    grass.receiveShadow = true
    this.group.add(grass)
    for (const [geo, color] of [
      [new THREE.CylinderGeometry(0.35, 0.5, 4, 6).translate(0, 2, 0), 0x8a6a4a],
      [new THREE.IcosahedronGeometry(2.8, 1).scale(1, 1.15, 1).translate(0, 6, 0), 0x5f9142]
    ] as const) {
      const mesh = this.track(new THREE.InstancedMesh(this.track(geo), this.track(new THREE.MeshLambertMaterial({ color })), trees.length))
      trees.forEach((m, k) => mesh.setMatrixAt(k, m))
      solid(mesh)
      this.group.add(mesh)
    }
  }

  // ------------------------------------------------------------ box buildings

  private buildBuildings(buildings: Building[], rng: Rng): void {
    const groups: Record<FacadeGroup | 'roof', MeshBuilder> = {
      office: new MeshBuilder(),
      ribbon: new MeshBuilder(),
      industrial: new MeshBuilder(),
      greenhouse: new MeshBuilder(),
      rock: new MeshBuilder(),
      warehouse: new MeshBuilder(),
      hull: new MeshBuilder(),
      roof: new MeshBuilder()
    }
    const tint = new THREE.Color()
    const roofTint = new THREE.Color()
    for (const b of buildings) {
      const kind = FACADE_OF[b.style]
      if (!kind) continue
      const shade = 0.92 + ((b.hue * 131) % 1) * 0.08
      tint.copy(pick(WALLS[kind], b.hue)).multiplyScalar(shade)
      roofTint.copy(pick(ROOFS[kind], b.hue)).multiplyScalar(shade)
      const sides = groups[kind]
      // Random offsets so neighbouring towers don't show the same window pattern; v steps by whole floors.
      const uo = Math.floor(rng() * 8) / 8
      const vo = kind === 'warehouse' ? 0 : Math.floor(rng() * 8) / 8 // warehouse hazard stripes sit on the floor
      const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, base: y0, height: y1 } = b
      // A ship's side runs once from keel to rail; other walls repeat as they go up.
      const v0 = kind === 'hull' ? 0 : y0 / FACADE_TILE + vo
      const v1 = kind === 'hull' ? 1 : y1 / FACADE_TILE + vo
      const u = (len: number): number => len / FACADE_TILE
      const faces: [number[], number[], number[], number[], number[], number][] = [
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], x1 - x0],
        [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], x1 - x0],
        [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], z1 - z0],
        [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], z1 - z0]
      ]
      if (kind === 'hull') {
        // Swap the front wall for a pointed bow, a little past the box that shots and craft hit.
        const alongX = x1 - x0 > z1 - z0
        const beam = alongX ? z1 - z0 : x1 - x0
        const tip = alongX ? [x1 + BOW, (z0 + z1) / 2] : [(x0 + x1) / 2, z1 + BOW]
        const [p, q] = alongX ? [[x1, z1], [x1, z0]] : [[x0, z1], [x1, z1]]
        const side = Math.hypot(beam / 2, BOW)
        const out = beam / 2 / side
        const fwd = BOW / side
        const plate = (from: number[], to: number[], n: number[]): void => {
          sides.quad([from[0], y0, from[1]], [to[0], y0, to[1]], [to[0], y1, to[1]], [from[0], y1, from[1]], n, [[0, 0], [u(side), 0], [u(side), 1], [0, 1]], tint)
        }
        plate(p, tip, alongX ? [out, 0, fwd] : [-fwd, 0, out])
        plate(tip, q, alongX ? [out, 0, -fwd] : [fwd, 0, out])
        const corner = [0, 0]
        for (const [y, n] of [[y1, 1], [y0, -1]]) {
          const [s, e] = n > 0 ? [p, q] : [q, p]
          groups.roof.quad([s[0], y, s[1]], [tip[0], y, tip[1]], [e[0], y, e[1]], [e[0], y, e[1]], [0, n, 0], [corner, corner, corner, corner], roofTint)
        }
        faces.splice(alongX ? 2 : 0, 1)
      }
      for (const [a, bb, c, d, n, len] of faces) {
        sides.quad(a, bb, c, d, n, [[uo, v0], [uo + u(len), v0], [uo + u(len), v1], [uo, v1]], tint)
      }
      const flat = [[0, 0], [1, 0], [1, 1], [0, 1]]
      // Greenhouse roofs are glazed too.
      const top = kind === 'greenhouse' ? groups.greenhouse : groups.roof
      const topUv = kind === 'greenhouse' ? [[0, 0], [u(x1 - x0), 0], [u(x1 - x0), u(z1 - z0)], [0, u(z1 - z0)]] : flat
      top.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], topUv, roofTint)
      if (y0 > 0) groups.roof.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], flat, roofTint)
    }

    const geo = new THREE.BufferGeometry()
    const pos: number[] = []
    const nrm: number[] = []
    const uv: number[] = []
    const col: number[] = []
    const materials: THREE.Material[] = []
    let start = 0
    for (const key of Object.keys(groups) as (FacadeGroup | 'roof')[]) {
      const g = groups[key]
      if (g.count === 0) continue
      let mat: THREE.Material
      if (key === 'roof') {
        mat = new THREE.MeshLambertMaterial({ vertexColors: true })
      } else {
        const f = FACADE_MAKERS[key](rng)
        this.track(f.map)
        mat = new THREE.MeshLambertMaterial({ map: f.map, vertexColors: true })
      }
      materials.push(this.track(mat))
      for (let i = 0; i < g.pos.length; i++) pos.push(g.pos[i])
      for (let i = 0; i < g.nrm.length; i++) nrm.push(g.nrm[i])
      for (let i = 0; i < g.uv.length; i++) uv.push(g.uv[i])
      for (let i = 0; i < g.col.length; i++) col.push(g.col[i])
      geo.addGroup(start, g.count, materials.length - 1)
      start += g.count
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    this.track(geo)
    this.group.add(solid(new THREE.Mesh(geo, materials)))
  }

  // ------------------------------------------------------------ control towers

  /** The towers stand in every port mission. Their lights and dish belong to the machine, in the finale. */
  private buildTowers(buildings: Building[]): void {
    for (const b of buildings) {
      if (b.style !== 'tower' || b.base > 0) continue
      const body = buildTowerBody()
      body.position.set((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2)
      body.traverse((o) => {
        if (o instanceof THREE.Mesh) this.track(solid(o).geometry)
      })
      this.group.add(body)
    }
  }

  // ------------------------------------------------------------ tanks, stacks, pipes, spires

  private buildRoundThings(buildings: Building[]): void {
    const tanks: THREE.BufferGeometry[] = []
    const stacks: THREE.BufferGeometry[] = []
    const metal: THREE.BufferGeometry[] = []
    const silos: THREE.BufferGeometry[] = []
    const houses: THREE.BufferGeometry[] = []
    const funnels: THREE.BufferGeometry[] = []
    for (const b of buildings) {
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      const r = (b.maxX - b.minX) / 2
      const h = b.height - b.base
      if (b.style === 'tank') {
        // The lid tops out at the height that's solid, so crews and machines stand on it.
        tanks.push(new THREE.CylinderGeometry(r, r, h - 2.5, 24).translate(cx, b.height - 2.5 - (h - 2.5) / 2, cz))
        tanks.push(new THREE.CylinderGeometry(r * 0.96, r, 2.5, 24).translate(cx, b.height - 1.25, cz))
      } else if (b.style === 'stack') {
        stacks.push(new THREE.CylinderGeometry(r * 0.7, r, h, 14).translate(cx, b.height - h / 2, cz))
        metal.push(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 1.2, 14).translate(cx, b.height - 6, cz)) // service ring
        this.stackTops.push(new THREE.Vector3(cx, b.height + 1, cz))
      } else if (b.style === 'pipe') {
        const alongX = b.maxX - b.minX > b.maxZ - b.minZ
        const len = alongX ? b.maxX - b.minX : b.maxZ - b.minZ
        const width = alongX ? b.maxZ - b.minZ : b.maxX - b.minX
        for (let k = 0; k < 3; k++) {
          const off = (k - 1) * (width / 3)
          const g = new THREE.CylinderGeometry(0.7, 0.7, len, 8).rotateZ(alongX ? Math.PI / 2 : 0)
          if (!alongX) g.rotateX(Math.PI / 2)
          g.translate(alongX ? cx : cx + off, (b.base + b.height) / 2, alongX ? cz + off : cz)
          metal.push(g)
        }
      } else if (b.style === 'spire') {
        metal.push(new THREE.CylinderGeometry(0.25, r, h, 6).translate(cx, b.height - h / 2, cz))
      } else if (b.style === 'silo') {
        silos.push(new THREE.CylinderGeometry(r, r, h - r * 0.6, 20).translate(cx, (h - r * 0.6) / 2, cz))
        silos.push(new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(cx, h - r * 0.6, cz))
        for (let k = 1; k * 9 < h - 6; k++) metal.push(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.6, 20).translate(cx, k * 9, cz)) // hoops
      } else if (b.style === 'hull') {
        // Wheelhouse and funnel at the stern of each ship.
        const alongX = b.maxX - b.minX > b.maxZ - b.minZ
        const place = (g: THREE.BufferGeometry, along: number, y: number): THREE.BufferGeometry =>
          (alongX ? g.rotateY(Math.PI / 2) : g).translate(alongX ? b.minX + along : cx, b.height + y, alongX ? cz : b.minZ + along)
        const beam = Math.min(b.maxX - b.minX, b.maxZ - b.minZ)
        houses.push(place(new THREE.BoxGeometry(beam * 0.7, 6, 8), 8, 3), place(new THREE.BoxGeometry(beam * 0.9, 2.4, 5), 10, 7.2))
        funnels.push(place(new THREE.CylinderGeometry(1.6, 1.9, 6, 12), 4.5, 9))
      }
    }
    const add = (geos: THREE.BufferGeometry[], mat: THREE.Material): void => {
      if (geos.length === 0) return
      const merged = this.track(mergeGeometries(geos))
      for (const g of geos) g.dispose()
      this.group.add(solid(new THREE.Mesh(merged, this.track(mat))))
    }
    add(tanks, new THREE.MeshLambertMaterial({ color: 0xe6e3da }))
    add(stacks, new THREE.MeshLambertMaterial({ color: 0xc7a48c }))
    add(metal, new THREE.MeshLambertMaterial({ color: 0xa4a9aa }))
    add(silos, new THREE.MeshLambertMaterial({ color: 0xf0e8d2 }))
    add(houses, new THREE.MeshLambertMaterial({ color: 0xf5f2ea }))
    add(funnels, new THREE.MeshLambertMaterial({ color: 0xc4604a }))

    // Flare flames on top of the smelter's stacks.
    for (const top of this.city.district === 'smelter' ? this.stackTops : []) {
      const mat = this.track(new THREE.SpriteMaterial({ map: this.glow, color: 0xff7a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
      const sprite = new THREE.Sprite(mat)
      sprite.position.copy(top).add(new THREE.Vector3(0, 4, 0))
      this.group.add(sprite)
      this.flares.push({ sprite, phase: Math.random() * 10, base: 10 + Math.random() * 6 })
    }
  }

  // ------------------------------------------------------------ cranes, derricks and pylons

  private buildLattices(buildings: Building[], rng: Rng): void {
    const frames = new MeshBuilder()
    const yellow = new THREE.Color(0xf0b429)
    const grey = new THREE.Color(0xb4babd)
    const counter: THREE.BufferGeometry[] = []
    const addFrame = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: THREE.Color): void => {
      const w = x1 - x0
      const d = z1 - z0
      const h = y1 - y0
      // Square bays: one across the short way of each face, as many as fit along the other.
      const bays = (len: number): number[][] => {
        const u = Math.max(1, Math.round(len / h))
        const v = Math.max(1, Math.round(h / len))
        return [[0, 0], [u, 0], [u, v], [0, v]]
      }
      frames.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], bays(w), color)
      frames.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], bays(w), color)
      frames.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], bays(d), color)
      frames.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], bays(d), color)
    }
    for (const b of buildings) {
      if (b.style !== 'gantry') continue
      const h = b.height - b.base
      const color = h > 60 ? yellow : grey
      addFrame(b.minX, b.maxX, b.base, b.height, b.minZ, b.maxZ, color)
      if (h < 80) continue
      // Tower crane: a jib out one side, a short counter-jib and its weight the other.
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      const dir = Math.floor(rng() * 4)
      const jib = randRange(rng, 28, 40)
      const back = 12
      const t = 2.4
      const y0 = b.height - 3
      const y1 = b.height
      const ex = [1, 0, -1, 0][dir]
      const ez = [0, 1, 0, -1][dir]
      const span = (len: number, sgn: number): void => {
        const ax = cx + ex * sgn * len
        const az = cz + ez * sgn * len
        addFrame(Math.min(cx, ax) - (ex ? 0 : t / 2), Math.max(cx, ax) + (ex ? 0 : t / 2), y0, y1, Math.min(cz, az) - (ez ? 0 : t / 2), Math.max(cz, az) + (ez ? 0 : t / 2), yellow)
      }
      span(jib, 1)
      span(back, -1)
      counter.push(new THREE.BoxGeometry(4, 3, 4).translate(cx - ex * back, y0 - 1.5, cz - ez * back))
    }
    if (frames.count === 0) return
    const tex = this.track(latticeTexture())
    const geo = this.track(new THREE.BufferGeometry())
    geo.setAttribute('position', new THREE.Float32BufferAttribute(frames.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(frames.nrm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(frames.uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(frames.col, 3))
    const mat = this.track(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }))
    this.group.add(solid(new THREE.Mesh(geo, mat)))
    if (counter.length) {
      const merged = this.track(mergeGeometries(counter))
      for (const g of counter) g.dispose()
      this.group.add(solid(new THREE.Mesh(merged, this.track(new THREE.MeshLambertMaterial({ color: 0x7d8287 })))))
    }
  }

  // ------------------------------------------------------------ rooftop clutter

  private buildRoofProps(buildings: Building[], rng: Rng): void {
    const boxes: THREE.BufferGeometry[] = []
    const tanks: THREE.BufferGeometry[] = []
    for (const b of buildings) {
      if (!b.roof || !SIGNABLE.has(b.style)) continue
      const w = b.maxX - b.minX
      const d = b.maxZ - b.minZ
      if (w < 10 || d < 10) continue
      // Keep the middle clear, where machines and crews stand.
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      const inTheWay = (x0: number, x1: number, z0: number, z1: number): boolean =>
        x0 < cx + ROOF_CLEAR && x1 > cx - ROOF_CLEAR && z0 < cz + ROOF_CLEAR && z1 > cz - ROOF_CLEAR
      const count = 1 + Math.floor(rng() * 3)
      for (let i = 0; i < count; i++) {
        const sw = randRange(rng, 3, Math.min(10, w * 0.4))
        const sd = randRange(rng, 3, Math.min(10, d * 0.4))
        const sh = randRange(rng, 1.5, 5)
        const x = rng() < 0.5 ? randRange(rng, b.minX + 1, b.minX + w * 0.3) : randRange(rng, b.maxX - w * 0.3 - sw, b.maxX - 1 - sw)
        const z = randRange(rng, b.minZ + 1, b.maxZ - 1 - sd)
        if (inTheWay(x, x + sw, z, z + sd)) continue
        boxes.push(new THREE.BoxGeometry(sw, sh, sd).translate(x + sw / 2, b.height + sh / 2, z + sd / 2))
      }
      if (b.height > 150 && rng() < 0.6) {
        const ax = b.minX + 2
        const az = b.minZ + 2
        const ah = randRange(rng, 12, 28)
        boxes.push(new THREE.BoxGeometry(0.5, ah, 0.5).translate(ax, b.height + ah / 2, az))
      } else if (b.height > 40 && b.height < 130 && rng() < 0.3 && !inTheWay(b.maxX - 6.4, b.maxX - 1.6, b.maxZ - 6.4, b.maxZ - 1.6)) {
        tanks.push(new THREE.CylinderGeometry(2.4, 2.4, 4.5, 12).translate(b.maxX - 4, b.height + 4.5, b.maxZ - 4))
        boxes.push(new THREE.BoxGeometry(4, 2.2, 4).translate(b.maxX - 4, b.height + 1.1, b.maxZ - 4))
      }
    }
    const mat = this.track(new THREE.MeshLambertMaterial({ color: 0xb0b4b3 }))
    for (const set of [boxes, tanks]) {
      if (set.length === 0) continue
      const merged = this.track(mergeGeometries(set))
      for (const g of set) g.dispose()
      this.group.add(solid(new THREE.Mesh(merged, mat)))
    }
  }

  // ------------------------------------------------------------ painted boards

  private buildSigns(buildings: Building[], rng: Rng): void {
    const boards = new MeshBuilder()
    const white = new THREE.Color(1, 1, 1)
    const town = this.city.district === 'town'
    for (const b of buildings) {
      const h = b.height - b.base
      if (!SIGNABLE.has(b.style) || b.base > 0 || h < 16 || rng() >= this.theme.signRate) continue
      const f = faceFrames(b)[Math.floor(rng() * 4)]
      // Shops hang their board over the door. Numbers go up high, where pilots can read them.
      const shop = town && rng() < 0.7
      const w = Math.min(f.len * 0.8, shop ? randRange(rng, 9, 13) : randRange(rng, 14, 20))
      const top = shop ? w / 2 + 4.5 : b.height - 2
      if (top - w / 2 < b.base + 2) continue
      const anchor = f.origin.clone().addScaledVector(f.right, f.len / 2).addScaledVector(f.normal, 0.4)
      addSignQuad(boards, anchor, f.right, w / 2, top - w / 2, top, signUv(shop ? 'board' : 'number', Math.floor(rng() * SIGNS)), white, f.normal)
    }
    if (boards.count === 0) return
    const geo = this.track(new THREE.BufferGeometry())
    geo.setAttribute('position', new THREE.Float32BufferAttribute(boards.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(boards.nrm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(boards.uv, 2))
    const mesh = new THREE.Mesh(geo, this.track(new THREE.MeshLambertMaterial({ map: this.track(signAtlas()) })))
    mesh.receiveShadow = true
    this.group.add(mesh)
  }

  // ------------------------------------------------------------ street lamps

  private buildStreetLamps(): void {
    const posts: THREE.Vector3[] = []
    const side = ROAD_WIDTH / 2 - 1.5
    for (let i = 0; i <= GRID_BLOCKS; i++) {
      const line = roadLine(i)
      for (let s = -CITY_HALF + 6; s < CITY_HALF; s += 30) {
        // skip intersections
        const offset = (((s + CITY_HALF) % BLOCK_SIZE) + BLOCK_SIZE) % BLOCK_SIZE
        if (offset < ROAD_WIDTH / 2 + 4 || offset > BLOCK_SIZE - ROAD_WIDTH / 2 - 4) continue
        for (const sgn of [-1, 1]) {
          posts.push(new THREE.Vector3(line + sgn * side, 0, s)) // north–south road
          posts.push(new THREE.Vector3(s, 0, line + sgn * side)) // east–west road
        }
      }
    }
    const pole = new THREE.BoxGeometry(0.35, 9, 0.35).translate(0, 4.5, 0)
    const lamp = new THREE.BoxGeometry(1.6, 0.3, 1.6).translate(0, 9.1, 0)
    const geo = this.track(mergeGeometries([pole, lamp]))
    pole.dispose()
    lamp.dispose()
    const mesh = this.track(new THREE.InstancedMesh(geo, this.track(new THREE.MeshLambertMaterial({ color: 0x6d747c })), posts.length))
    posts.forEach((p, i) => mesh.setMatrixAt(i, tmpMatrix.makeTranslation(p.x, 0, p.z)))
    this.group.add(mesh)
  }

  // ------------------------------------------------------------ per frame

  update(time: number): void {
    for (const f of this.flares) {
      const flicker = 0.75 + Math.sin(time * 13 + f.phase) * 0.12 + Math.sin(time * 29 + f.phase * 2) * 0.08
      f.sprite.scale.set(f.base * flicker, f.base * 1.6 * flicker, 1)
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose()
  }
}

/** The four walls of a box as origin (left end at ground of that tier), rightward direction, outward normal, length. */
function faceFrames(b: Building): { origin: THREE.Vector3; right: THREE.Vector3; normal: THREE.Vector3; len: number }[] {
  return [
    { origin: new THREE.Vector3(b.minX, 0, b.maxZ), right: new THREE.Vector3(1, 0, 0), normal: new THREE.Vector3(0, 0, 1), len: b.maxX - b.minX },
    { origin: new THREE.Vector3(b.maxX, 0, b.minZ), right: new THREE.Vector3(-1, 0, 0), normal: new THREE.Vector3(0, 0, -1), len: b.maxX - b.minX },
    { origin: new THREE.Vector3(b.maxX, 0, b.maxZ), right: new THREE.Vector3(0, 0, -1), normal: new THREE.Vector3(1, 0, 0), len: b.maxZ - b.minZ },
    { origin: new THREE.Vector3(b.minX, 0, b.minZ), right: new THREE.Vector3(0, 0, 1), normal: new THREE.Vector3(-1, 0, 0), len: b.maxZ - b.minZ }
  ]
}

/** A vertical sign quad centred on `anchor`, spanning ±halfW along `across`, from y0 to y1. */
function addSignQuad(
  out: MeshBuilder,
  anchor: THREE.Vector3,
  across: THREE.Vector3,
  halfW: number,
  y0: number,
  y1: number,
  [u0, v0, u1, v1]: [number, number, number, number],
  color: THREE.Color,
  n: THREE.Vector3
): void {
  const l = anchor.clone().addScaledVector(across, -halfW)
  const r = anchor.clone().addScaledVector(across, halfW)
  out.quad([l.x, y0, l.z], [r.x, y0, r.z], [r.x, y1, r.z], [l.x, y1, l.z], [n.x, n.y, n.z], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], color)
}
