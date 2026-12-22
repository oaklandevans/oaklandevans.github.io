import { CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu'
import type { BufferGeometry, Scene } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../../shared/rng'
import type { Vec3 } from '../../shared/vec3'
import type { World } from '../engine/world'
import { fbm } from './rocks'

const PINNACLE_FOOT_Y = -4
const TOP_R = 5.5
const FOOT_R = 13

/** A tapering rock pillar from the lake bed up to the nest, roughened by noise. */
function pinnacleGeometry(top: Vec3): BufferGeometry {
  const H = top.y - PINNACLE_FOOT_Y
  const g = new CylinderGeometry(TOP_R, FOOT_R, H, 32, Math.ceil(H / 2.5), false)
  g.deleteAttribute('uv')
  g.translate(0, H / 2 + PINNACLE_FOOT_Y, 0)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const r = Math.hypot(x, z)
    if (r < 0.01) continue
    // Rough sides, and a top that stays fairly flat for the nest.
    const edge = r / Math.max(TOP_R, r)
    const k = 1 + (0.22 * fbm(x * 0.15, y * 0.15, z * 0.15, 77) + 0.08 * fbm(x * 0.6, y * 0.6, z * 0.6, 78)) * edge
    p.setXYZ(i, x * k, y + (y > top.y - 0.5 ? 0.3 * fbm(x * 0.4, 0, z * 0.4, 79) : 0), z * k)
  }
  g.translate(top.x, 0, top.z)
  g.computeVertexNormals()
  g.setAttribute('forest', new Float32BufferAttribute(new Float32Array(p.count), 1))
  return g
}

/** A ring of crossing sticks around a shallow bowl. */
function nestGeometry(top: Vec3): BufferGeometry {
  const rand = mulberry32(9)
  const parts: BufferGeometry[] = []
  const up = new Vector3(0, 1, 0)
  for (let i = 0; i < 120; i++) {
    const a = rand() * Math.PI * 2
    const r = 0.9 + rand() * 0.7
    const y = rand() * 0.6
    const len = 1.2 + rand() * 1.2
    const g = new CylinderGeometry(0.03 + rand() * 0.025, 0.04 + rand() * 0.03, len, 5)
    g.deleteAttribute('uv')
    // Roughly tangent to the ring, tilted at random.
    const dir = new Vector3(-Math.sin(a), (rand() - 0.5) * 0.5, Math.cos(a)).add(new Vector3((rand() - 0.5) * 0.6, 0, (rand() - 0.5) * 0.6)).normalize()
    g.applyMatrix4(new Matrix4().compose(new Vector3(Math.cos(a) * r, y + 0.1, Math.sin(a) * r), new Quaternion().setFromUnitVectors(up, dir), new Vector3(1, 1, 1)))
    parts.push(g)
  }
  const bowl = new SphereGeometry(1.15, 16, 8)
  bowl.deleteAttribute('uv')
  bowl.scale(1, 0.28, 1)
  bowl.translate(0, 0.22, 0)
  parts.push(bowl)
  const g = mergeGeometries(parts) as BufferGeometry
  g.translate(top.x, top.y, top.z)
  return g
}

/** The finish: a rock pinnacle in the lake with the eagle's nest on top. */
export class NestLayer {
  private readonly sticks = new MeshStandardNodeMaterial({ color: 0x5b4632, roughness: 0.95, metalness: 0 })
  private group: Group | null = null
  private at: Vec3 | null = null
  private world: World | null = null

  constructor(
    private readonly scene: Scene,
    private readonly rock: MeshStandardNodeMaterial
  ) {}

  sync(world: World, _sNow: number): void {
    if (world !== this.world) {
      this.clear()
      this.world = world
    }
    const nest = world.nest
    if (!nest || (this.at && this.at.x === nest.x && this.at.z === nest.z)) return
    this.clear()
    this.at = nest
    const pillar = new Mesh(pinnacleGeometry(nest), this.rock)
    const sticks = new Mesh(nestGeometry(nest), this.sticks)
    for (const m of [pillar, sticks]) m.castShadow = m.receiveShadow = true
    this.group = new Group()
    this.group.add(pillar, sticks)
    this.scene.add(this.group)
  }

  private clear(): void {
    if (!this.group) return
    this.scene.remove(this.group)
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose()
    })
    this.group = null
    this.at = null
  }

  update(_t: number): void {}

  get placed(): boolean {
    return this.group !== null
  }

  dispose(): void {
    this.clear()
    this.sticks.dispose()
  }
}
