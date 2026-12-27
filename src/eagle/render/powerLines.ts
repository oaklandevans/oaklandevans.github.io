import {
  BoxGeometry,
  CatmullRomCurve3,
  Group,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3
} from 'three/webgpu'
import type { BufferGeometry, Scene } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { forwardFromYaw } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import { MARKER_R } from '../engine/obstacles'
import type { PowerSpan, Tower } from '../engine/obstacles'
import type { World } from '../engine/world'

const CABLE_R = 0.03
const MARKER_COLOR = 0xff6a00
const LEVEL_M = 6
const BEAM_M = 0.22

const UP = new Vector3(0, 1, 0)

/** A thin square beam from p to q. */
function beam(p: Vector3, q: Vector3, t = BEAM_M): BufferGeometry {
  const d = new Vector3().subVectors(q, p)
  const len = d.length()
  const g = new BoxGeometry(t, len, t)
  g.deleteAttribute('uv')
  const m = new Matrix4().compose(
    new Vector3().addVectors(p, q).multiplyScalar(0.5),
    new Quaternion().setFromUnitVectors(UP, d.normalize()),
    new Vector3(1, 1, 1)
  )
  g.applyMatrix4(m)
  return g
}

/**
 * A steel lattice tower: four tapering legs, X-bracing on every face, and a crossarm at each cable
 * height wide enough for the three cables 3 m apart along the canyon.
 */
function towerGeometry(t: Tower, cableHeights: number[], heading: number): BufferGeometry {
  const H = t.top.y - t.base.y
  const half = (y: number): number => 2.6 + (0.9 - 2.6) * Math.min(1, y / H)
  const parts: BufferGeometry[] = []
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1]
  ] as const
  const at = (cx: number, cz: number, y: number) => new Vector3(cx * half(y), y, cz * half(y))
  const levels = Math.max(2, Math.ceil(H / LEVEL_M))
  for (let i = 0; i < levels; i++) {
    const y0 = (i / levels) * H
    const y1 = ((i + 1) / levels) * H
    for (let c = 0; c < 4; c++) {
      const [ax, az] = corners[c]
      const [bx, bz] = corners[(c + 1) % 4]
      parts.push(beam(at(ax, az, y0), at(ax, az, y1), 0.32))
      parts.push(beam(at(ax, az, y0), at(bx, bz, y1)))
      parts.push(beam(at(bx, bz, y0), at(ax, az, y1)))
      parts.push(beam(at(ax, az, y1), at(bx, bz, y1)))
    }
  }
  // Crossarms along the canyon (local x), with braces back to the body.
  for (const h of cableHeights) {
    // The crossarm sits one insulator length above its cables.
    const y = h - t.base.y + 1.2
    const w = half(y)
    for (const z of [-w, w]) parts.push(beam(new Vector3(-4.2, y, z), new Vector3(4.2, y, z)))
    for (const x of [-4.2, 4.2]) {
      parts.push(beam(new Vector3(x, y, -w), new Vector3(x, y, w)))
      parts.push(beam(new Vector3(Math.sign(x) * w, y - 2.5, 0), new Vector3(x, y, 0)))
      // Insulator string down to the cable.
      parts.push(beam(new Vector3(x * (3 / 4.2), y, 0), new Vector3(x * (3 / 4.2), y - 1.2, 0), 0.12))
    }
    parts.push(beam(new Vector3(0, y, 0), new Vector3(0, y - 1.2, 0), 0.12))
  }
  const g = mergeGeometries(parts) as BufferGeometry
  // Local x runs along the canyon, so the crossarms carry the cables 3 m apart.
  const f = forwardFromYaw(heading)
  const fwd = new Vector3(f.x, 0, f.z)
  const side = new Vector3().crossVectors(fwd, UP)
  g.applyMatrix4(new Matrix4().makeBasis(fwd, UP, side).setPosition(t.base.x, t.base.y, t.base.z))
  return g
}

function cableGeometry(cables: Vec3[][]): BufferGeometry {
  const tubes = cables.map((pts) => {
    const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(p.x, p.y, p.z)))
    const g = new TubeGeometry(curve, 32, CABLE_R, 4, false)
    g.deleteAttribute('uv')
    return g
  })
  return mergeGeometries(tubes) as BufferGeometry
}

function markerGeometry(markers: Vec3[]): BufferGeometry {
  return mergeGeometries(
    markers.map((p) => {
      const g = new SphereGeometry(MARKER_R, 14, 10)
      g.deleteAttribute('uv')
      g.translate(p.x, p.y, p.z)
      return g
    })
  ) as BufferGeometry
}

/** Power lines across the canyon: lattice towers on each wall, sagging cables and orange marker balls. */
export class PowerLineLayer {
  private readonly steel = new MeshStandardNodeMaterial({ color: 0x8a8f94, roughness: 0.55, metalness: 0.7 })
  private readonly cable = new MeshStandardNodeMaterial({ color: 0x2a2c2e, roughness: 0.5, metalness: 0.6 })
  private readonly marker = new MeshStandardNodeMaterial({ color: MARKER_COLOR, emissive: MARKER_COLOR, emissiveIntensity: 0.35, roughness: 0.5 })
  private readonly spans = new Map<number, Group>()
  private world: World | null = null
  private version = -1

  constructor(private readonly scene: Scene) {}

  sync(world: World, _sNow: number): void {
    if (world !== this.world) {
      this.clear()
      this.world = world
      this.version = -1
    }
    if (world.obstacles.version === this.version) return
    this.version = world.obstacles.version
    const live = world.obstacles.inRange(-Infinity, Infinity).spans
    const ids = new Set(live.map((s) => s.id))
    for (const [id, g] of this.spans) if (!ids.has(id)) this.remove(id, g)
    for (const span of live) if (!this.spans.has(span.id)) this.add(span, world)
  }

  private add(span: PowerSpan, world: World): void {
    const heading = world.path.sample(Math.min(span.s, world.path.endS)).heading
    const heights = [...new Set(span.cables.map((c) => c[0].y))]
    const group = new Group()
    for (const t of span.towers) {
      const m = new Mesh(towerGeometry(t, heights, heading), this.steel)
      m.castShadow = m.receiveShadow = true
      group.add(m)
    }
    const cables = new Mesh(cableGeometry(span.cables), this.cable)
    cables.castShadow = true
    const markers = new Mesh(markerGeometry(span.markers), this.marker)
    markers.castShadow = true
    group.add(cables, markers)
    this.scene.add(group)
    this.spans.set(span.id, group)
  }

  private remove(id: number, g: Group): void {
    this.scene.remove(g)
    g.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose()
    })
    this.spans.delete(id)
  }

  private clear(): void {
    for (const [id, g] of this.spans) this.remove(id, g)
  }

  update(_t: number): void {}

  get count(): number {
    return this.spans.size
  }

  dispose(): void {
    this.clear()
    for (const m of [this.steel, this.cable, this.marker]) m.dispose()
  }
}
