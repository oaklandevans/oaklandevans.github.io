import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Building, City, District } from '../engine/city'
import { isLaneRoad, roadLine } from '../engine/city'
import { mulberry32, randRange } from '../engine/rng'
import type { Rng } from '../engine/rng'
import { BLOCK_SIZE, CITY_HALF, GRID_BLOCKS, ROAD_WIDTH } from '../engine/constants'
import {
  FACADE_TILE,
  beamTexture,
  industrialFacade,
  officeFacade,
  ribbonFacade,
  roadTexture,
  signAtlas,
  signUv,
  SIGN_ATLAS
} from './textures'

/** Per-district mood: smog colour and thickness, ambient light and street lamp colour. */
export interface WorldTheme {
  fog: number
  fogDensity: number
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  lamp: number
  laneAltitudes: number[]
  laneEvery: number // every nth road carries air traffic
  carsPerLane: number
}

export const THEMES: Record<District, WorldTheme> = {
  core: {
    fog: 0x1c1830,
    fogDensity: 0.0031,
    hemiSky: 0x6a74b8,
    hemiGround: 0x3a2a40,
    hemiIntensity: 1.1,
    lamp: 0xd6e4ff,
    laneAltitudes: [48, 84, 128, 182],
    laneEvery: 2,
    carsPerLane: 7
  },
  industrial: {
    fog: 0x2e1d12,
    fogDensity: 0.0035,
    hemiSky: 0x9a7458,
    hemiGround: 0x40281a,
    hemiIntensity: 1.0,
    lamp: 0xffa548,
    laneAltitudes: [44, 76],
    laneEvery: 4,
    carsPerLane: 4
  }
}

const tmpMatrix = new THREE.Matrix4()
const tmpQuat = new THREE.Quaternion()
const tmpPos = new THREE.Vector3()
const tmpScale = new THREE.Vector3(1, 1, 1)
const UP = new THREE.Vector3(0, 1, 0)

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

/** Builds and animates everything static about one district: buildings, props, signs, lamps, traffic. */
export class CityWorld {
  readonly group = new THREE.Group()
  readonly theme: WorldTheme
  /** Smokestack mouths, for smoke and flare effects. */
  readonly stackTops: THREE.Vector3[] = []
  private disposables: { dispose(): void }[] = []
  private searchlights: { pivot: THREE.Object3D; phase: number; speed: number }[] = []
  private flares: { sprite: THREE.Sprite; phase: number; base: number }[] = []
  private aviation!: THREE.Points
  private boardMaterial!: THREE.MeshBasicMaterial
  private traffic: Traffic

  constructor(
    readonly city: City,
    private glow: THREE.Texture
  ) {
    this.theme = THEMES[city.district]
    const rng = mulberry32(city.district === 'core' ? 11 : 23)
    const aviation: THREE.Vector3[] = []
    this.buildGround()
    this.buildBuildings(city.buildings, rng)
    this.buildRoundThings(city.buildings, aviation)
    this.buildRoofProps(city.buildings, rng, aviation)
    this.buildSigns(city.buildings, rng)
    this.buildStreetLamps()
    if (city.district === 'core') this.buildSearchlights(city.buildings, rng)
    this.buildAviationLights(aviation)
    this.traffic = new Traffic(this.theme, glow)
    this.group.add(this.traffic.group)
    this.disposables.push(this.traffic)
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x)
    return x
  }

  // ------------------------------------------------------------ ground

  private buildGround(): void {
    const road = this.track(roadTexture())
    road.repeat.set(GRID_BLOCKS, GRID_BLOCKS)
    const geo = this.track(new THREE.PlaneGeometry(CITY_HALF * 2, CITY_HALF * 2))
    const mat = this.track(new THREE.MeshPhongMaterial({ map: road, shininess: 70, specular: 0x2a2a30 }))
    const ground = new THREE.Mesh(geo, mat)
    ground.rotation.x = -Math.PI / 2
    this.group.add(ground)
    const apronGeo = this.track(new THREE.PlaneGeometry(CITY_HALF * 6, CITY_HALF * 6))
    const apron = new THREE.Mesh(apronGeo, this.track(new THREE.MeshLambertMaterial({ color: 0x15151a })))
    apron.rotation.x = -Math.PI / 2
    apron.position.y = -0.3
    this.group.add(apron)
  }

  // ------------------------------------------------------------ box buildings

  private buildBuildings(buildings: Building[], rng: Rng): void {
    const groups = {
      office: new MeshBuilder(),
      ribbon: new MeshBuilder(),
      industrial: new MeshBuilder(),
      roof: new MeshBuilder()
    }
    const tint = new THREE.Color()
    const roofTint = new THREE.Color()
    for (const b of buildings) {
      const kind = b.style === 'office' ? 'office' : b.style === 'ribbon' || b.style === 'bridge' ? 'ribbon' : b.style === 'industrial' ? 'industrial' : null
      if (!kind) continue
      tint.setHSL(0.58 + b.hue * 0.25, 0.12, 0.62 + b.hue * 0.25)
      roofTint.setHSL(0.6, 0.05, 0.22 + b.hue * 0.08)
      const sides = groups[kind]
      // Random offsets so neighbouring towers don't show the same window pattern; v steps by whole floors.
      const uo = Math.floor(rng() * 8) / 8
      const vo = Math.floor(rng() * 8) / 8
      const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, base: y0, height: y1 } = b
      const v0 = y0 / FACADE_TILE + vo
      const v1 = y1 / FACADE_TILE + vo
      const u = (len: number): number => len / FACADE_TILE
      const faces: [number[], number[], number[], number[], number[], number][] = [
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], x1 - x0],
        [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], x1 - x0],
        [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], z1 - z0],
        [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], z1 - z0]
      ]
      for (const [a, bb, c, d, n, len] of faces) {
        sides.quad(a, bb, c, d, n, [[uo, v0], [uo + u(len), v0], [uo + u(len), v1], [uo, v1]], tint)
      }
      const flat = [[0, 0], [1, 0], [1, 1], [0, 1]]
      groups.roof.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], flat, roofTint)
      if (y0 > 0) groups.roof.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], flat, roofTint)
    }

    const office = officeFacade(rng)
    const ribbon = ribbonFacade(rng)
    const industrial = industrialFacade(rng)
    for (const f of [office, ribbon, industrial]) {
      this.track(f.map)
      this.track(f.emissive)
    }
    const facadeMat = (f: { map: THREE.Texture; emissive: THREE.Texture }): THREE.MeshLambertMaterial =>
      this.track(new THREE.MeshLambertMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1, vertexColors: true }))
    const materials = [facadeMat(office), facadeMat(ribbon), facadeMat(industrial), this.track(new THREE.MeshLambertMaterial({ vertexColors: true }))]

    const order = [groups.office, groups.ribbon, groups.industrial, groups.roof]
    const geo = new THREE.BufferGeometry()
    const pos: number[] = []
    const nrm: number[] = []
    const uv: number[] = []
    const col: number[] = []
    let start = 0
    order.forEach((g, i) => {
      pos.push(...g.pos)
      nrm.push(...g.nrm)
      uv.push(...g.uv)
      col.push(...g.col)
      geo.addGroup(start, g.count, i)
      start += g.count
    })
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    this.track(geo)
    this.group.add(new THREE.Mesh(geo, materials))
  }

  // ------------------------------------------------------------ tanks, stacks, pipes, spires

  private buildRoundThings(buildings: Building[], aviation: THREE.Vector3[]): void {
    const tanks: THREE.BufferGeometry[] = []
    const stacks: THREE.BufferGeometry[] = []
    const metal: THREE.BufferGeometry[] = []
    const tankLights: THREE.Vector3[] = []
    for (const b of buildings) {
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      const r = (b.maxX - b.minX) / 2
      const h = b.height - b.base
      if (b.style === 'tank') {
        tanks.push(new THREE.CylinderGeometry(r, r, h, 24).translate(cx, b.height - h / 2, cz))
        tanks.push(new THREE.CylinderGeometry(r * 0.96, r, 2.5, 24).translate(cx, b.height + 1.25, cz)) // domed lid
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2
          tankLights.push(new THREE.Vector3(cx + Math.cos(a) * r, b.height + 0.6, cz + Math.sin(a) * r))
        }
      } else if (b.style === 'stack') {
        stacks.push(new THREE.CylinderGeometry(r * 0.7, r, h, 14).translate(cx, b.height - h / 2, cz))
        metal.push(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 1.2, 14).translate(cx, b.height - 6, cz)) // service ring
        this.stackTops.push(new THREE.Vector3(cx, b.height + 1, cz))
        aviation.push(new THREE.Vector3(cx, b.height + 0.5, cz))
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
        aviation.push(new THREE.Vector3(cx, b.height + 0.4, cz))
      }
    }
    const add = (geos: THREE.BufferGeometry[], mat: THREE.Material): void => {
      if (geos.length === 0) return
      const merged = this.track(mergeGeometries(geos))
      for (const g of geos) g.dispose()
      this.group.add(new THREE.Mesh(merged, this.track(mat)))
    }
    add(tanks, new THREE.MeshLambertMaterial({ color: 0x8f9298 }))
    add(stacks, new THREE.MeshLambertMaterial({ color: 0x5a463c }))
    add(metal, new THREE.MeshLambertMaterial({ color: 0x6c6a68 }))
    if (tankLights.length) this.group.add(this.points(tankLights, 0xffb050, 3.5))

    // Flare flames on top of every stack.
    for (const top of this.stackTops) {
      const mat = this.track(new THREE.SpriteMaterial({ map: this.glow, color: 0xff7a1a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
      const sprite = new THREE.Sprite(mat)
      sprite.position.copy(top).add(new THREE.Vector3(0, 4, 0))
      this.group.add(sprite)
      this.flares.push({ sprite, phase: Math.random() * 10, base: 10 + Math.random() * 6 })
    }
  }

  // ------------------------------------------------------------ rooftop clutter

  private buildRoofProps(buildings: Building[], rng: Rng, aviation: THREE.Vector3[]): void {
    const boxes: THREE.BufferGeometry[] = []
    const tanks: THREE.BufferGeometry[] = []
    for (const b of buildings) {
      if (!b.roof || (b.style !== 'office' && b.style !== 'ribbon' && b.style !== 'industrial')) continue
      const w = b.maxX - b.minX
      const d = b.maxZ - b.minZ
      if (w < 10 || d < 10) continue
      const count = 1 + Math.floor(rng() * 3)
      for (let i = 0; i < count; i++) {
        const sw = randRange(rng, 3, Math.min(10, w * 0.4))
        const sd = randRange(rng, 3, Math.min(10, d * 0.4))
        const sh = randRange(rng, 1.5, 5)
        // Keep clear of the middle, where turrets stand.
        const x = rng() < 0.5 ? randRange(rng, b.minX + 1, b.minX + w * 0.3) : randRange(rng, b.maxX - w * 0.3 - sw, b.maxX - 1 - sw)
        const z = randRange(rng, b.minZ + 1, b.maxZ - 1 - sd)
        boxes.push(new THREE.BoxGeometry(sw, sh, sd).translate(x + sw / 2, b.height + sh / 2, z + sd / 2))
      }
      if (b.height > 150 && rng() < 0.6) {
        const ax = b.minX + 2
        const az = b.minZ + 2
        const ah = randRange(rng, 12, 28)
        boxes.push(new THREE.BoxGeometry(0.5, ah, 0.5).translate(ax, b.height + ah / 2, az))
        aviation.push(new THREE.Vector3(ax, b.height + ah, az))
      } else if (b.height > 40 && b.height < 130 && rng() < 0.3) {
        tanks.push(new THREE.CylinderGeometry(2.4, 2.4, 4.5, 12).translate(b.maxX - 4, b.height + 4.5, b.maxZ - 4))
        boxes.push(new THREE.BoxGeometry(4, 2.2, 4).translate(b.maxX - 4, b.height + 1.1, b.maxZ - 4))
      }
      if (b.height > 60) aviation.push(new THREE.Vector3(b.maxX, b.height + 0.3, b.maxZ), new THREE.Vector3(b.minX, b.height + 0.3, b.minZ))
    }
    const mat = this.track(new THREE.MeshLambertMaterial({ color: 0x4a4d55 }))
    for (const set of [boxes, tanks]) {
      if (set.length === 0) continue
      const merged = this.track(mergeGeometries(set))
      for (const g of set) g.dispose()
      this.group.add(new THREE.Mesh(merged, mat))
    }
  }

  // ------------------------------------------------------------ neon blades and billboards

  private buildSigns(buildings: Building[], rng: Rng): void {
    const blades = new MeshBuilder()
    const boards = new MeshBuilder()
    const white = new THREE.Color(1, 1, 1)
    const core = this.city.district === 'core'
    for (const b of buildings) {
      if (b.style !== 'office' && b.style !== 'ribbon' && b.style !== 'industrial') continue
      const h = b.height - b.base
      const faces = faceFrames(b)
      // Blade signs stick out from the lower floors at street level.
      if (b.base === 0 && h > 30 && rng() < (core ? 0.45 : 0.12)) {
        const f = faces[Math.floor(rng() * 4)]
        const sh = randRange(rng, 12, Math.min(26, h - 8))
        const y = randRange(rng, 7, Math.min(36, h - sh - 2))
        const along = randRange(rng, 0.2, 0.8) * f.len
        const anchor = f.origin.clone().addScaledVector(f.right, along).addScaledVector(f.normal, 2.6)
        const uvr = signUv('blade', Math.floor(rng() * SIGN_ATLAS.blades))
        // The blade's face is perpendicular to the wall, so it reads from along the street.
        addSignQuad(blades, anchor, f.normal, 2.2, y, y + sh, uvr, white)
      }
      // Billboards near the top of mid and tall buildings.
      if (h > 40 && rng() < (core ? 0.22 : 0.1)) {
        const f = faces[Math.floor(rng() * 4)]
        const bw = Math.min(f.len * 0.8, randRange(rng, 16, 30))
        const bh = bw / 2
        const top = b.height - randRange(rng, 3, 10)
        if (top - bh < b.base + 4) continue
        const anchor = f.origin.clone().addScaledVector(f.right, f.len / 2).addScaledVector(f.normal, 0.5)
        const uvr = signUv('board', Math.floor(rng() * SIGN_ATLAS.boards))
        addSignQuad(boards, anchor, f.right, bw / 2, top - bh, top, uvr, white, f.normal)
      }
    }
    const atlas = this.track(signAtlas(rng))
    const bladeMat = this.track(new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide, color: new THREE.Color(1.7, 1.7, 1.7) }))
    this.boardMaterial = this.track(new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide, color: new THREE.Color(1.3, 1.3, 1.3) }))
    for (const [builder, mat] of [
      [blades, bladeMat],
      [boards, this.boardMaterial]
    ] as const) {
      if (builder.count === 0) continue
      const geo = this.track(new THREE.BufferGeometry())
      geo.setAttribute('position', new THREE.Float32BufferAttribute(builder.pos, 3))
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(builder.nrm, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(builder.uv, 2))
      this.group.add(new THREE.Mesh(geo, mat))
    }
  }

  // ------------------------------------------------------------ street lamps

  private buildStreetLamps(): void {
    const heads: THREE.Vector3[] = []
    const spacing = 30
    const side = ROAD_WIDTH / 2 - 1.5
    for (let i = 0; i <= GRID_BLOCKS; i++) {
      const line = roadLine(i)
      for (let s = -CITY_HALF + 6; s < CITY_HALF; s += spacing) {
        // skip intersections
        const offset = (((s + CITY_HALF) % BLOCK_SIZE) + BLOCK_SIZE) % BLOCK_SIZE
        if (offset < ROAD_WIDTH / 2 + 4 || offset > BLOCK_SIZE - ROAD_WIDTH / 2 - 4) continue
        for (const sgn of [-1, 1]) {
          heads.push(new THREE.Vector3(line + sgn * side, 9, s)) // north–south road
          heads.push(new THREE.Vector3(s, 9, line + sgn * side)) // east–west road
        }
      }
    }
    // Poles
    const poleGeo = this.track(new THREE.BoxGeometry(0.35, 9, 0.35).translate(0, 4.5, 0))
    const poles = new THREE.InstancedMesh(poleGeo, this.track(new THREE.MeshLambertMaterial({ color: 0x2b2d33 })), heads.length)
    // Pools of light on the road under each lamp.
    const poolGeo = this.track(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2))
    const poolMat = this.track(
      new THREE.MeshBasicMaterial({ map: this.glow, color: this.theme.lamp, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false })
    )
    const pools = new THREE.InstancedMesh(poolGeo, poolMat, heads.length)
    heads.forEach((h, i) => {
      tmpMatrix.makeTranslation(h.x, 0, h.z)
      poles.setMatrixAt(i, tmpMatrix)
      tmpMatrix.makeTranslation(h.x, 0.12, h.z)
      pools.setMatrixAt(i, tmpMatrix)
    })
    this.group.add(poles, pools, this.points(heads, this.theme.lamp, 4.5))
  }

  // ------------------------------------------------------------ searchlights

  private buildSearchlights(buildings: Building[], rng: Rng): void {
    const roofs = buildings.filter((b) => b.roof && b.height > 110 && b.style !== 'spire')
    const beamTex = this.track(beamTexture())
    const length = 320
    const geo = this.track(new THREE.ConeGeometry(26, length, 20, 1, true).translate(0, -length / 2, 0))
    const mat = this.track(
      new THREE.MeshBasicMaterial({ map: beamTex, color: 0xcfe0ff, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    )
    for (let i = 0; i < Math.min(14, roofs.length); i++) {
      const b = roofs[Math.floor(rng() * roofs.length)]
      const pivot = new THREE.Object3D()
      pivot.position.set(b.minX + 2, b.height + 1, b.maxZ - 2)
      const cone = new THREE.Mesh(geo, mat)
      cone.rotation.x = Math.PI - 0.5 // tip at the lamp, opening up and outward
      pivot.add(cone)
      this.group.add(pivot)
      this.searchlights.push({ pivot, phase: rng() * Math.PI * 2, speed: randRange(rng, 0.15, 0.4) * (rng() < 0.5 ? -1 : 1) })
    }
  }

  private buildAviationLights(points: THREE.Vector3[]): void {
    this.aviation = this.points(points, 0xff2a2a, 5)
    this.group.add(this.aviation)
  }

  private points(list: THREE.Vector3[], color: number, size: number): THREE.Points {
    const arr = new Float32Array(list.length * 3)
    list.forEach((p, i) => p.toArray(arr, i * 3))
    const geo = this.track(new THREE.BufferGeometry())
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
    const mat = this.track(
      new THREE.PointsMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), size, map: this.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    )
    return new THREE.Points(geo, mat)
  }

  // ------------------------------------------------------------ per frame

  update(time: number): void {
    for (const s of this.searchlights) s.pivot.rotation.y = s.phase + Math.sin(time * s.speed + s.phase) * 1.6
    for (const f of this.flares) {
      const flicker = 0.75 + Math.sin(time * 13 + f.phase) * 0.12 + Math.sin(time * 29 + f.phase * 2) * 0.08
      f.sprite.scale.set(f.base * flicker, f.base * 1.6 * flicker, 1)
    }
    ;(this.aviation.material as THREE.PointsMaterial).opacity = Math.sin(time * 2.6) > 0.2 ? 1 : 0.12
    if (this.boardMaterial) {
      const flick = Math.sin(time * 37) > 0.97 ? 0.4 : 1 // occasional failing-tube flicker
      this.boardMaterial.color.setScalar(1.3 * flick)
    }
    this.traffic.update(time)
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
  facing?: THREE.Vector3
): void {
  const l = anchor.clone().addScaledVector(across, -halfW)
  const r = anchor.clone().addScaledVector(across, halfW)
  const n = facing ?? new THREE.Vector3().crossVectors(across, UP)
  out.quad([l.x, y0, l.z], [r.x, y0, r.z], [r.x, y1, r.z], [l.x, y1, l.z], [n.x, n.y, n.z], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], color)
}

/**
 * Hover-car traffic flying in lanes above the roads. Purely scenery: it doesn't collide with
 * anything, so it lives in the renderer rather than the engine.
 */
class Traffic {
  readonly group = new THREE.Group()
  private body: THREE.InstancedMesh
  private head: THREE.Points
  private tail: THREE.Points
  private lanes: { alongX: boolean; line: number; y: number; dir: number; speed: number; phases: number[] }[] = []
  private disposables: { dispose(): void }[] = []
  private span = CITY_HALF * 2 + 200

  constructor(theme: WorldTheme, glow: THREE.Texture) {
    const rng = mulberry32(99)
    for (let i = 0; i <= GRID_BLOCKS; i++) {
      if (!isLaneRoad(i) || i % theme.laneEvery !== 0) continue
      for (const alongX of [true, false]) {
        const y = theme.laneAltitudes[(i / theme.laneEvery + (alongX ? 1 : 0)) % theme.laneAltitudes.length]
        for (const dir of [-1, 1]) {
          const phases = Array.from({ length: theme.carsPerLane }, () => rng() * this.span)
          this.lanes.push({ alongX, line: roadLine(i) + dir * 4, y: y + (dir > 0 ? 0 : 3), dir, speed: randRange(rng, 38, 60), phases })
        }
      }
    }
    const total = this.lanes.reduce((n, l) => n + l.phases.length, 0)
    const geo = new THREE.BoxGeometry(2.8, 1.2, 6)
    const mat = new THREE.MeshLambertMaterial({ color: 0x3a3f4a })
    this.body = new THREE.InstancedMesh(geo, mat, total)
    this.body.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    const mk = (color: number): THREE.Points => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3).setUsage(THREE.DynamicDrawUsage))
      const m = new THREE.PointsMaterial({ color: new THREE.Color(color).multiplyScalar(1.8), size: 3.2, map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
      this.disposables.push(g, m)
      const p = new THREE.Points(g, m)
      p.frustumCulled = false
      return p
    }
    this.head = mk(0xeaf2ff)
    this.tail = mk(0xff3030)
    this.body.frustumCulled = false
    this.disposables.push(geo, mat)
    this.group.add(this.body, this.head, this.tail)
  }

  update(time: number): void {
    const hp = this.head.geometry.getAttribute('position') as THREE.BufferAttribute
    const tp = this.tail.geometry.getAttribute('position') as THREE.BufferAttribute
    let i = 0
    for (const lane of this.lanes) {
      const yaw = lane.alongX ? (lane.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : lane.dir > 0 ? Math.PI : 0
      tmpQuat.setFromAxisAngle(UP, yaw)
      for (const phase of lane.phases) {
        const s = ((((phase + time * lane.speed) % this.span) + this.span) % this.span) - this.span / 2
        const along = s * lane.dir
        const x = lane.alongX ? along : lane.line
        const z = lane.alongX ? lane.line : along
        tmpPos.set(x, lane.y, z)
        tmpMatrix.compose(tmpPos, tmpQuat, tmpScale)
        this.body.setMatrixAt(i, tmpMatrix)
        const fx = lane.alongX ? lane.dir * 3.2 : 0
        const fz = lane.alongX ? 0 : lane.dir * 3.2
        hp.setXYZ(i, x + fx, lane.y, z + fz)
        tp.setXYZ(i, x - fx, lane.y, z - fz)
        i++
      }
    }
    this.body.instanceMatrix.needsUpdate = true
    hp.needsUpdate = true
    tp.needsUpdate = true
  }

  dispose(): void {
    this.body.dispose()
    for (const d of this.disposables) d.dispose()
  }
}
