import { BoxGeometry, Float32BufferAttribute, Matrix4, Mesh, Vector3 } from 'three/webgpu'
import type { BufferGeometry, MeshStandardNodeMaterial, Scene } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Obb, Rock } from '../engine/obstacles'
import type { World } from '../engine/world'

/** Rocks may bulge or dip this far from their collision box, so what you see is what you hit. */
export const ROCK_TOLERANCE_M = 0.6
const CELL_M = 2.5
const MAX_SEGMENTS = 40

/** Smooth 3D value noise in −1…1, from a hashed lattice. */
function noise3(x: number, y: number, z: number, seed: number): number {
  const hash = (i: number, j: number, k: number): number => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683) ^ Math.imul(seed, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295
  }
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const f = (t: number): number => t * t * (3 - 2 * t)
  const u = f(x - xi)
  const v = f(y - yi)
  const w = f(z - zi)
  const l = (a: number, b: number, t: number): number => a + (b - a) * t
  const c = (i: number, j: number, k: number): number => hash(xi + i, yi + j, zi + k)
  const x00 = l(c(0, 0, 0), c(1, 0, 0), u)
  const x10 = l(c(0, 1, 0), c(1, 1, 0), u)
  const x01 = l(c(0, 0, 1), c(1, 0, 1), u)
  const x11 = l(c(0, 1, 1), c(1, 1, 1), u)
  return l(l(x00, x10, v), l(x01, x11, v), w) * 2 - 1
}

/** Two octaves of 3D value noise, within ±1. */
export const fbm = (x: number, y: number, z: number, seed: number): number => (noise3(x, y, z, seed) * 0.67 + noise3(x * 2.3, y * 2.3, z * 2.3, seed + 1) * 0.33)

/**
 * A box subdivided about every 2.5 m and pushed about by noise. Each vertex moves by a 3D offset that
 * depends only on where it is, so the box's faces still meet at the edges, and no point moves more
 * than ROCK_TOLERANCE_M on any axis.
 */
export function rockGeometry(box: Obb, seed: number): BufferGeometry {
  const seg = (h: number): number => Math.max(1, Math.min(MAX_SEGMENTS, Math.ceil((2 * h) / CELL_M)))
  const g = new BoxGeometry(box.half.x * 2, box.half.y * 2, box.half.z * 2, seg(box.half.x), seg(box.half.y), seg(box.half.z))
  g.deleteAttribute('uv')
  const m = new Matrix4().makeRotationY(box.yaw).setPosition(box.center.x, box.center.y, box.center.z)
  const p = g.getAttribute('position')
  const k = 0.12
  const w = new Vector3()
  for (let i = 0; i < p.count; i++) {
    // Noise is looked up where the vertex sits in the world, but the offset is along the box's own axes.
    w.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m)
    p.setXYZ(
      i,
      p.getX(i) + ROCK_TOLERANCE_M * fbm(w.x * k, w.y * k, w.z * k, seed),
      p.getY(i) + ROCK_TOLERANCE_M * fbm(w.x * k + 17, w.y * k, w.z * k, seed + 5),
      p.getZ(i) + ROCK_TOLERANCE_M * fbm(w.x * k, w.y * k + 31, w.z * k, seed + 9)
    )
  }
  g.applyMatrix4(m)
  g.computeVertexNormals()
  // The terrain material reads a forest weight; rocks have none.
  g.setAttribute('forest', new Float32BufferAttribute(new Float32Array(p.count), 1))
  return g
}

/** Arches, overhangs and the ledges waterfalls pour from, drawn in the canyon's own rock material. */
export class RockLayer {
  private readonly rocks = new Map<number, Mesh>()
  private world: World | null = null
  private version = -1

  constructor(
    private readonly scene: Scene,
    private readonly material: MeshStandardNodeMaterial
  ) {}

  sync(world: World, _sNow: number): void {
    if (world !== this.world) {
      this.clear()
      this.world = world
      this.version = -1
    }
    if (world.obstacles.version === this.version) return
    this.version = world.obstacles.version
    const live = world.obstacles.inRange(-Infinity, Infinity).rocks
    const ids = new Set(live.map((r) => r.id))
    for (const [id, m] of this.rocks) if (!ids.has(id)) this.remove(id, m)
    for (const r of live) if (!this.rocks.has(r.id)) this.add(r)
  }

  private add(r: Rock): void {
    const parts = r.boxes.map((b, i) => rockGeometry(b, r.id * 13 + i))
    const g = parts.length === 1 ? parts[0] : (mergeGeometries(parts) as BufferGeometry)
    const mesh = new Mesh(g, this.material)
    mesh.castShadow = mesh.receiveShadow = true
    this.scene.add(mesh)
    this.rocks.set(r.id, mesh)
  }

  private remove(id: number, m: Mesh): void {
    this.scene.remove(m)
    m.geometry.dispose()
    this.rocks.delete(id)
  }

  private clear(): void {
    for (const [id, m] of this.rocks) this.remove(id, m)
  }

  update(_t: number): void {}

  get count(): number {
    return this.rocks.size
  }

  dispose(): void {
    this.clear()
  }
}
