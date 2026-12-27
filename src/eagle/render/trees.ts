import {
  AmbientLight,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  RenderTarget,
  Scene,
  Vector3
} from 'three/webgpu'
import type { BufferGeometry, Texture, WebGPURenderer } from 'three/webgpu'
import { attribute, cameraViewMatrix, float, instanceIndex, normalize, positionLocal, sin, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl'
import type { Vec3 } from '../../shared/vec3'
import type { Tree } from '../engine/obstacles'
import type { World } from '../engine/world'
import type { TerrainTextures } from './assets'
import type { QualitySettings } from './quality'
import { buildConifer, buildTrunk, createNeedleAtlas } from './treeGeometry'

/** Trees closer than this are full meshes; further out, flat impostors. */
export const NEAR_TREE_M = 350
const CAPACITY = 6000
const SYNC_S = 0.2
const SYNC_MOVE_M = 12
/** Wind: the top of the tree moves this far, metres. */
const WIND_M = 0.25
const WIND_RATE = 1.3
/** The impostor frame, in unit-tree space, and the height-to-radius ratio it was drawn at. */
/** Impostors are lit as one flat card; this brings them up to the full trees' brightness. */
const IMPOSTOR_GAIN = 1.5
const IMP = { left: -1.3, right: 1.3, bottom: -0.01, top: 1.02, ratio: 6, w: 512, h: 1024 }

/** Split trees by horizontal distance from the camera: full meshes, impostors, and the rest dropped. */
export function partitionTrees(trees: readonly Tree[], cam: Vec3, nearM: number, farM: number): { near: Tree[]; far: Tree[] } {
  const near: Tree[] = []
  const far: Tree[] = []
  const n2 = nearM * nearM
  const f2 = farM * farM
  for (const t of trees) {
    const d2 = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2
    if (d2 <= n2) near.push(t)
    else if (d2 <= f2) far.push(t)
  }
  return { near, far }
}

/** A random-looking phase per instance, for the wind. */
const phase = instanceIndex.toFloat().mul(12.9898).sin().mul(43758.5453).fract().mul(6.2832)

function needleMaterial(atlas: Texture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ map: atlas, alphaTest: 0.45, side: DoubleSide, roughness: 0.9, metalness: 0 })
  // positionLocal already has the instance transform here, so the sway is in metres.
  const h = attribute<'vec3'>('position', 'vec3').y
  const sway = h.mul(h).mul(WIND_M).mul(sin(time.mul(WIND_RATE).add(phase)))
  const flutter = attribute<'float'>('tip', 'float').mul(0.06).mul(sin(time.mul(3.1).add(phase.mul(2)).add(h.mul(9))))
  m.positionNode = positionLocal.add(vec3(sway.add(flutter), flutter.mul(0.5), sway.mul(0.6)))
  return m
}

function barkMaterial(t: TerrainTextures): { mat: MeshStandardNodeMaterial; set: (t: TerrainTextures) => void } {
  const m = new MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 })
  const tiled = uv().mul(vec2(2, 10))
  const color = texture(t.bark.color, tiled)
  m.colorNode = color.rgb.mul(0.8)
  return { mat: m, set: (next) => void (color.value = next.bark.color) }
}

/** Draw one unit tree from the side into a texture, for the far impostors. */
function bakeImpostor(renderer: WebGPURenderer, needles: BufferGeometry, trunk: BufferGeometry, atlas: Texture, barkMat: MeshStandardNodeMaterial): RenderTarget {
  // No wind here: the impostor is drawn standing straight.
  const needleMat = new MeshStandardNodeMaterial({ map: atlas, alphaTest: 0.45, side: DoubleSide, roughness: 0.9, metalness: 0 })
  const rt = new RenderTarget(IMP.w, IMP.h, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter })
  const scene = new Scene()
  // Lit only by an even ambient light, so the texture holds plain colour; the world lights the impostor.
  scene.add(new AmbientLight(0xffffff, Math.PI))
  const tree = new Mesh(needles, needleMat)
  const stem = new Mesh(trunk, barkMat)
  for (const m of [tree, stem]) {
    m.scale.set(1, IMP.ratio, 1)
    scene.add(m)
  }
  const cam = new OrthographicCamera(IMP.left, IMP.right, IMP.top * IMP.ratio, IMP.bottom * IMP.ratio, 0.1, 10)
  cam.position.set(0, 0, 5)
  cam.lookAt(0, 0, 0)
  const prevColor = new Color()
  renderer.getClearColor(prevColor)
  const prevAlpha = renderer.getClearAlpha()
  const prevTarget = renderer.getRenderTarget()
  // Clear to needle green with no alpha, so the edges of the smaller mip levels stay green, not black.
  renderer.setClearColor(0x0d1f10, 0)
  renderer.setRenderTarget(rt)
  renderer.clear()
  renderer.render(scene, cam)
  renderer.setRenderTarget(prevTarget)
  renderer.setClearColor(prevColor, prevAlpha)
  needleMat.dispose()
  return rt
}

/** Camera-facing quads that turn about their own vertical axis, one per far tree. */
class ImpostorField {
  readonly mesh: Mesh
  private readonly pos: InstancedBufferAttribute
  private readonly size: InstancedBufferAttribute
  private readonly geo: InstancedBufferGeometry
  private readonly mat: MeshStandardNodeMaterial

  constructor(map: Texture) {
    const quad = new PlaneGeometry(IMP.right - IMP.left, IMP.top - IMP.bottom)
    quad.translate((IMP.right + IMP.left) / 2, (IMP.top + IMP.bottom) / 2, 0)
    const geo = new InstancedBufferGeometry()
    geo.index = quad.index
    geo.setAttribute('position', quad.getAttribute('position'))
    geo.setAttribute('normal', quad.getAttribute('normal'))
    geo.setAttribute('uv', quad.getAttribute('uv'))
    this.pos = new InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(DynamicDrawUsage)
    this.size = new InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2).setUsage(DynamicDrawUsage)
    geo.setAttribute('treePos', this.pos)
    geo.setAttribute('treeSize', this.size)
    geo.instanceCount = 0
    this.geo = geo

    const mat = new MeshStandardNodeMaterial({ alphaTest: 0.5, side: DoubleSide, roughness: 0.95, metalness: 0 })
    const local = attribute<'vec3'>('position', 'vec3')
    const at = attribute<'vec3'>('treePos', 'vec3')
    const size = attribute<'vec2'>('treeSize', 'vec2')
    // The camera's right vector, flattened: the quad turns only about the vertical.
    // Row vector × view matrix = the view matrix's first row: the camera's right in world space.
    const r4 = vec4(1, 0, 0, 0).mul(cameraViewMatrix)
    const right = normalize(vec3(r4.x, float(0), r4.z))
    mat.positionNode = at.add(right.mul(local.x.mul(size.x))).add(vec3(0, local.y.mul(size.y), 0))
    const s = vec4(texture(map, uv()))
    // Brightened to match the full trees, which catch more light on their many upright cards.
    mat.colorNode = s.rgb.mul(IMPOSTOR_GAIN)
    mat.opacityNode = s.a
    // Lit as if facing up and a little toward the viewer, like a crown seen from afar.
    mat.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.add(vec3(0, 0, 0.6)))
    this.mat = mat

    this.mesh = new Mesh(geo, mat)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
  }

  set(trees: readonly Tree[]): void {
    const n = Math.min(trees.length, CAPACITY)
    const p = this.pos.array as Float32Array
    const s = this.size.array as Float32Array
    for (let i = 0; i < n; i++) {
      const t = trees[i]
      p[i * 3] = t.x
      p[i * 3 + 1] = t.y - 0.3
      p[i * 3 + 2] = t.z
      s[i * 2] = t.radius
      s[i * 2 + 1] = t.height
    }
    this.geo.instanceCount = n
    this.pos.needsUpdate = true
    this.size.needsUpdate = true
  }

  dispose(): void {
    this.geo.dispose()
    this.mat.dispose()
  }
}

/** The forests: full conifers near the camera, impostors out to the quality setting's draw distance. */
export class TreeLayer {
  private readonly needles: BufferGeometry[]
  private readonly trunk: BufferGeometry
  private readonly atlas: Texture
  private readonly needleMat: MeshStandardNodeMaterial
  private readonly bark: { mat: MeshStandardNodeMaterial; set: (t: TerrainTextures) => void }
  private readonly near: { needles: InstancedMesh; trunks: InstancedMesh }[]
  private readonly far: ImpostorField[]
  private readonly bakes: RenderTarget[]
  private sinceSync = Infinity
  private lastCam: Vec3 = { x: Infinity, y: 0, z: Infinity }
  private lastTrees: readonly Tree[] | null = null
  private list: readonly Tree[] = []
  private listWorld: World | null = null
  private listVersion = -1
  private listS = -Infinity
  private lastDrawM = 0
  private readonly m = new Matrix4()
  private readonly q = new Quaternion()
  private readonly v = new Vector3()
  private readonly sc = new Vector3()
  private readonly up = new Vector3(0, 1, 0)

  constructor(
    private readonly scene: Scene,
    renderer: WebGPURenderer,
    tex: TerrainTextures
  ) {
    this.atlas = createNeedleAtlas()
    this.needleMat = needleMaterial(this.atlas)
    this.bark = barkMaterial(tex)
    this.trunk = buildTrunk()
    this.needles = ([0, 1, 2] as const).map((v) => buildConifer(v))
    this.bakes = this.needles.map((g) => bakeImpostor(renderer, g, this.trunk, this.atlas, this.bark.mat))
    this.near = this.needles.map((g) => {
      const needles = new InstancedMesh(g, this.needleMat, CAPACITY)
      const trunks = new InstancedMesh(this.trunk, this.bark.mat, CAPACITY)
      for (const im of [needles, trunks]) {
        im.instanceMatrix.setUsage(DynamicDrawUsage)
        im.count = 0
        im.frustumCulled = false
        im.castShadow = true
        im.receiveShadow = true
        scene.add(im)
      }
      return { needles, trunks }
    })
    this.far = this.bakes.map((rt) => {
      const f = new ImpostorField(rt.texture)
      scene.add(f.mesh)
      return f
    })
  }

  /** New bark texture after the 2k set loads. */
  setTextures(t: TerrainTextures): void {
    this.bark.set(t)
  }

  /** Follow the run: fetch its trees when they change or the eagle has moved on, then sort them. */
  update(world: World, s: number, cam: Vec3, q: QualitySettings, dt: number): void {
    const ob = world.obstacles
    if (world !== this.listWorld || ob.version !== this.listVersion || Math.abs(s - this.listS) > 100) {
      this.listWorld = world
      this.listVersion = ob.version
      this.listS = s
      const reach = q.treeDrawM + 300
      this.list = ob.inRange(s - reach, s + reach).trees
    }
    this.sync(this.list, cam, q, dt)
  }

  /** Re-sort trees into near and far as the camera moves (every 0.2 s or 12 m, or when the trees change). */
  sync(trees: readonly Tree[], cam: Vec3, q: QualitySettings, dt: number): void {
    this.sinceSync += dt
    const moved = Math.hypot(cam.x - this.lastCam.x, cam.z - this.lastCam.z)
    const changed = trees !== this.lastTrees || q.treeDrawM !== this.lastDrawM
    if (!changed && this.sinceSync < SYNC_S && moved < SYNC_MOVE_M) return
    if (!changed && moved < 0.5) return
    this.sinceSync = 0
    this.lastCam = { ...cam }
    this.lastTrees = trees
    this.lastDrawM = q.treeDrawM

    const { near, far } = partitionTrees(trees, cam, Math.min(NEAR_TREE_M, q.treeDrawM), q.treeDrawM)
    const counts = [0, 0, 0]
    for (const t of near) {
      const k = counts[t.variant]
      if (k >= CAPACITY) continue
      counts[t.variant] = k + 1
      // A steady turn per tree, so neighbours don't look alike.
      this.q.setFromAxisAngle(this.up, (t.id * 2.399) % (Math.PI * 2))
      this.m.compose(this.v.set(t.x, t.y - 0.3, t.z), this.q, this.sc.set(t.radius, t.height, t.radius))
      this.near[t.variant].needles.setMatrixAt(k, this.m)
      this.near[t.variant].trunks.setMatrixAt(k, this.m)
    }
    for (let v = 0; v < 3; v++) {
      const { needles, trunks } = this.near[v]
      needles.count = trunks.count = counts[v]
      needles.instanceMatrix.needsUpdate = trunks.instanceMatrix.needsUpdate = true
    }
    const byVariant: Tree[][] = [[], [], []]
    for (const t of far) byVariant[t.variant].push(t)
    for (let v = 0; v < 3; v++) this.far[v].set(byVariant[v])
  }

  /** Trees drawn now, near and far, for the dev console. */
  get counts(): { near: number; far: number } {
    let near = 0
    let far = 0
    for (const n of this.near) near += n.needles.count
    for (const f of this.far) far += (f.mesh.geometry as InstancedBufferGeometry).instanceCount
    return { near, far }
  }

  dispose(): void {
    for (const { needles, trunks } of this.near) {
      this.scene.remove(needles, trunks)
      needles.dispose()
      trunks.dispose()
    }
    for (const f of this.far) {
      this.scene.remove(f.mesh)
      f.dispose()
    }
    for (const g of this.needles) g.dispose()
    this.trunk.dispose()
    this.needleMat.dispose()
    this.bark.mat.dispose()
    this.atlas.dispose()
    for (const rt of this.bakes) rt.dispose()
  }
}
