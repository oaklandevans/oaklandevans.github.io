import {
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  NoColorSpace,
  PlaneGeometry,
  RepeatWrapping
} from 'three/webgpu'
import type { Scene } from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  float,
  fract,
  length,
  mix,
  normalMap,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  time,
  uv,
  vec2,
  vec3,
  vec4
} from 'three/tsl'
import { mulberry32 } from '../../shared/rng'
import { rightFromYaw } from '../../shared/vec3'
import type { Waterfall } from '../engine/obstacles'
import type { World } from '../engine/world'
import { keepSurfaceTargets } from './mrt'

const CHUNK_M = 250
const STEP_M = 5
const BEHIND_M = 400
const AHEAD_M = 2000
/** The lake floods in over this distance past the finish (as the terrain does). */
const LAKE_FLOOD_M = 150
const FLOW_MS = 1.2
const FALL_MS = 9

// ── textures ────────────────────────────────────────────────────────────────

/** A tiling normal map of small ripples, from integer-frequency waves so it wraps cleanly. */
function rippleNormals(seed: number): CanvasTexture {
  const N = 256
  const rand = mulberry32(seed)
  const waves = Array.from({ length: 14 }, () => ({
    fx: Math.round((rand() - 0.5) * 16),
    fy: Math.round(1 + rand() * 10),
    a: 0.4 + rand(),
    p: rand() * Math.PI * 2
  }))
  const h = new Float32Array(N * N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let v = 0
      for (const w of waves) v += (w.a / Math.hypot(w.fx, w.fy)) * Math.sin(((w.fx * x + w.fy * y) / N) * Math.PI * 2 + w.p)
      h[y * N + x] = v
    }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = N
  const g = canvas.getContext('2d')
  if (!g) throw new Error('Eagle Canyon: no 2D canvas for the water textures')
  const img = g.createImageData(N, N)
  const k = 6
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]
      const dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]
      const nx = -dx * k
      const ny = -dy * k
      const l = Math.hypot(nx, ny, 1)
      const i = (y * N + x) * 4
      img.data[i] = ((nx / l) * 0.5 + 0.5) * 255
      img.data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255
      img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255
      img.data[i + 3] = 255
    }
  g.putImageData(img, 0, 0)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = NoColorSpace
  tex.wrapS = tex.wrapT = RepeatWrapping
  return tex
}

/** Falling-water streaks: white, with alpha in long vertical dashes. Tiles vertically. */
function streaks(): CanvasTexture {
  const W = 128
  const H = 512
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) throw new Error('Eagle Canyon: no 2D canvas for the water textures')
  const rand = mulberry32(3)
  g.clearRect(0, 0, W, H)
  for (let i = 0; i < 420; i++) {
    const x = rand() * W
    const y = rand() * H
    const len = 30 + rand() * 160
    const a = 0.08 + rand() * 0.3
    const w = 1 + rand() * 3
    const grad = g.createLinearGradient(0, y, 0, y + len)
    grad.addColorStop(0, 'rgba(255,255,255,0)')
    grad.addColorStop(0.5, `rgba(255,255,255,${a})`)
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    // Draw twice where it would cross the bottom, so the texture tiles.
    g.fillRect(x, y, w, len)
    if (y + len > H) g.fillRect(x, y - H, w, len)
  }
  const tex = new CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = RepeatWrapping
  return tex
}

// ── the river and lake ──────────────────────────────────────────────────────

/** A ribbon of water along the canyon from s0 to s1, widening to cover the lake past the finish. */
function riverChunk(world: World, s0: number, s1: number): BufferGeometry {
  const path = world.path
  const finish = path.finishS
  const pos: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  const y = world.terrain.waterLevel
  let rows = 0
  for (let s = s0; s <= s1 + 0.01; s += STEP_M) {
    const smp = path.sample(Math.min(s, path.endS))
    const lake = finish === null ? 0 : Math.max(0, Math.min(1, (s - finish) / LAKE_FLOOD_M))
    const half = (0.12 * smp.halfWidth + 1.5) * (1 - lake) + 0.97 * smp.halfWidth * lake
    const r = rightFromYaw(smp.heading)
    for (const side of [-1, 1]) {
      pos.push(smp.x + r.x * side * half, y, smp.z + r.z * side * half)
      uvs.push((side * half) / 14, s / 14)
    }
    if (rows > 0) {
      const a = (rows - 1) * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    rows++
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  const normals = new Float32Array(pos.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

function riverMaterial(n1: CanvasTexture, n2: CanvasTexture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.08, metalness: 0 })
  // Ribbon UVs are in units of 14 m; two layers at unrelated scales hide each other's repeat.
  const flow = time.mul(FLOW_MS / 14)
  const a = texture(n1, uv().mul(0.47).add(vec2(0, flow.mul(-0.47))))
  const b = texture(n2, uv().mul(1.31).add(vec2(flow.mul(0.2), flow.mul(-0.9))))
  // Ripples fade with distance, where they would only shimmer and show their repeat.
  const dist = positionWorld.sub(cameraPosition).length()
  const strength = float(0.35).mul(float(1).sub(smoothstep(40, 350, dist)))
  m.normalNode = normalMap(mix(a, b, 0.5).rgb, vec2(strength, strength))
  m.colorNode = vec3(0.025, 0.07, 0.075)
  return m
}

// ── waterfalls ──────────────────────────────────────────────────────────────

/** The falling sheet: a little proud of the wall at the top, where it leaves the lip. */
function sheetGeometry(f: Waterfall, world: World): BufferGeometry {
  const smp = world.path.sample(Math.min(f.s, world.path.endS))
  const r = rightFromYaw(smp.heading)
  const fwd = { x: -Math.sin(smp.heading), z: -Math.cos(smp.heading) }
  const H = f.top.y - f.bottom.y
  const g = new PlaneGeometry(1, 1, 8, Math.max(6, Math.round(H / 6)))
  const p = g.getAttribute('position')
  const uvs = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) // −0.5…0.5 across
    const t = 0.5 - p.getY(i) // 0 at the top … 1 at the bottom
    const bulge = 0.8 * (1 - t) * (1 - t)
    const along = u * f.width * (1 + 0.15 * t)
    const lat = -f.side * bulge
    p.setXYZ(i, f.top.x + fwd.x * along + r.x * lat, f.top.y - H * t, f.top.z + fwd.z * along + r.z * lat)
    uvs.setXY(i, u + 0.5, (t * H) / 30)
  }
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

function sheetMaterial(streak: CanvasTexture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.35, metalness: 0 })
  m.mrtNode = keepSurfaceTargets()
  const fall = time.mul(FALL_MS / 30)
  const s1 = texture(streak, uv().add(vec2(0, fall.negate()))).a
  const s2 = texture(streak, uv().mul(vec2(1.7, 0.6)).add(vec2(0.3, fall.mul(-0.7)))).a
  const edge = smoothstep(0, 0.12, uv().x).mul(smoothstep(0, 0.12, float(1).sub(uv().x)))
  m.colorNode = vec3(0.82, 0.88, 0.9)
  m.emissiveNode = vec3(0.12, 0.14, 0.15)
  m.opacityNode = s1.add(s2).mul(1.3).add(0.12).min(0.92).mul(edge)
  return m
}

interface SpriteParams {
  rate: number
  rise: number
  spread: number
  size0: number
  size1: number
  alpha: number
}

/**
 * Camera-facing puffs that rise, spread and fade, each on its own cycle from a per-instance seed.
 * Everything moves in the vertex shader, so it runs the same on WebGPU and WebGL 2.
 */
function spriteMaterial(p: SpriteParams): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  m.mrtNode = keepSurfaceTargets()
  const origin = attribute<'vec3'>('origin', 'vec3')
  const seed = attribute<'vec4'>('seed', 'vec4')
  const life = fract(time.mul(p.rate).mul(seed.x.mul(0.6).add(0.7)).add(seed.y))
  const ang = seed.z.mul(6.2832)
  const out = vec3(sin(ang.add(1.5708)), float(0), sin(ang)).mul(life.mul(p.spread).mul(seed.w.mul(0.6).add(0.4)))
  const up = vec3(0, sin(life.mul(Math.PI)).mul(p.rise), 0)
  const size = mix(float(p.size0), float(p.size1), life)
  const right = vec4(1, 0, 0, 0).mul(cameraViewMatrix).xyz
  const camUp = vec4(0, 1, 0, 0).mul(cameraViewMatrix).xyz
  const local = positionLocal
  m.positionNode = origin.add(out).add(up).add(right.mul(local.x.mul(size))).add(camUp.mul(local.y.mul(size)))
  const radial = float(1).sub(smoothstep(0.1, 0.5, length(uv().sub(0.5))))
  m.colorNode = vec3(0.9, 0.93, 0.95)
  m.opacityNode = radial.mul(life.mul(float(1).sub(life)).mul(4)).mul(p.alpha)
  return m
}

const SPRAY: SpriteParams = { rate: 0.55, rise: 7, spread: 9, size0: 2, size1: 6, alpha: 0.5 }
const MIST: SpriteParams = { rate: 0.1, rise: 18, spread: 18, size0: 14, size1: 30, alpha: 0.13 }

function spriteField(f: Waterfall, count: number, seed: number, mat: MeshBasicNodeMaterial, world: World): Mesh {
  const quad = new PlaneGeometry(1, 1)
  const g = new InstancedBufferGeometry()
  g.index = quad.index
  g.setAttribute('position', quad.getAttribute('position'))
  g.setAttribute('uv', quad.getAttribute('uv'))
  const smp = world.path.sample(Math.min(f.s, world.path.endS))
  const fwd = { x: -Math.sin(smp.heading), z: -Math.cos(smp.heading) }
  const r = rightFromYaw(smp.heading)
  const rand = mulberry32(seed)
  const origin = new Float32Array(count * 3)
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const along = (rand() - 0.5) * f.width
    // Out from the foot of the fall toward the middle of the canyon.
    const lat = -f.side * rand() * 3
    origin[i * 3] = f.bottom.x + fwd.x * along + r.x * lat
    origin[i * 3 + 1] = Math.max(f.bottom.y, world.terrain.waterLevel) + 0.5
    origin[i * 3 + 2] = f.bottom.z + fwd.z * along + r.z * lat
    for (let k = 0; k < 4; k++) seeds[i * 4 + k] = rand()
  }
  g.setAttribute('origin', new InstancedBufferAttribute(origin, 3))
  g.setAttribute('seed', new InstancedBufferAttribute(seeds, 4))
  g.instanceCount = count
  const mesh = new Mesh(g, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  return mesh
}

interface FallMeshes {
  sheet: Mesh
  spray: Mesh
  mist: Mesh
}

/** The river, the lake past the finish, and the waterfalls with their spray and mist. */
export class WaterLayer {
  private readonly normals: [CanvasTexture, CanvasTexture]
  private readonly streak: CanvasTexture
  private readonly riverMat: MeshStandardNodeMaterial
  private readonly sheetMat: MeshStandardNodeMaterial
  private readonly sprayMat: MeshBasicNodeMaterial
  private readonly mistMat: MeshBasicNodeMaterial
  private readonly chunks = new Map<number, Mesh>()
  private readonly falls = new Map<number, FallMeshes>()
  private world: World | null = null
  private groundVersion = -1
  private obstacleVersion = -1

  constructor(private readonly scene: Scene) {
    this.normals = [rippleNormals(1), rippleNormals(2)]
    this.streak = streaks()
    this.riverMat = riverMaterial(...this.normals)
    this.sheetMat = sheetMaterial(this.streak)
    this.sprayMat = spriteMaterial(SPRAY)
    this.mistMat = spriteMaterial(MIST)
  }

  sync(world: World, sNow: number): void {
    if (world !== this.world || world.groundVersion !== this.groundVersion) {
      // A new run, or the canyon past the finish was regrown: rebuild the river.
      this.clearRiver()
      if (world !== this.world) this.clearFalls()
      this.world = world
      this.groundVersion = world.groundVersion
      this.obstacleVersion = -1
    }
    this.syncRiver(world, sNow)
    if (world.obstacles.version !== this.obstacleVersion) {
      this.obstacleVersion = world.obstacles.version
      this.syncFalls(world)
    }
  }

  private syncRiver(world: World, sNow: number): void {
    const path = world.path
    const first = Math.floor(Math.max(path.startS, sNow - BEHIND_M) / CHUNK_M)
    const last = Math.floor(Math.min(path.endS - STEP_M, sNow + AHEAD_M) / CHUNK_M)
    for (const [k, mesh] of this.chunks) {
      if (k >= first && k <= last) continue
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      this.chunks.delete(k)
    }
    for (let k = first; k <= last; k++) {
      if (this.chunks.has(k)) continue
      const s0 = Math.max(path.startS, k * CHUNK_M)
      const s1 = Math.min(path.endS, (k + 1) * CHUNK_M)
      if (s1 - s0 < STEP_M) continue
      const mesh = new Mesh(riverChunk(world, s0, s1), this.riverMat)
      mesh.receiveShadow = true
      this.scene.add(mesh)
      this.chunks.set(k, mesh)
    }
  }

  private syncFalls(world: World): void {
    const live = world.obstacles.inRange(-Infinity, Infinity).waterfalls
    const ids = new Set(live.map((f) => f.id))
    for (const [id, m] of this.falls) if (!ids.has(id)) this.removeFall(id, m)
    for (const f of live) {
      if (this.falls.has(f.id)) continue
      const sheet = new Mesh(sheetGeometry(f, world), this.sheetMat)
      sheet.renderOrder = 1
      const spray = spriteField(f, 110, f.id * 7 + 1, this.sprayMat, world)
      const mist = spriteField(f, 16, f.id * 7 + 2, this.mistMat, world)
      this.scene.add(sheet, spray, mist)
      this.falls.set(f.id, { sheet, spray, mist })
    }
  }

  private removeFall(id: number, m: FallMeshes): void {
    for (const mesh of [m.sheet, m.spray, m.mist]) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
    }
    this.falls.delete(id)
  }

  private clearRiver(): void {
    for (const mesh of this.chunks.values()) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
    }
    this.chunks.clear()
  }

  private clearFalls(): void {
    for (const [id, m] of this.falls) this.removeFall(id, m)
  }

  /** Everything animates on the shader clock; nothing to do per frame yet. */
  update(_t: number): void {}

  get counts(): { riverChunks: number; waterfalls: number } {
    return { riverChunks: this.chunks.size, waterfalls: this.falls.size }
  }

  dispose(): void {
    this.clearRiver()
    this.clearFalls()
    for (const m of [this.riverMat, this.sheetMat, this.sprayMat, this.mistMat]) m.dispose()
    for (const t of [...this.normals, this.streak]) t.dispose()
  }
}
