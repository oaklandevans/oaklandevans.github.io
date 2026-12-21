import { DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu'
import type { Scene } from 'three/webgpu'
import { cameraPosition, float, mx_fractal_noise_float, positionWorld, smoothstep, time, uniform, vec2, vec3 } from 'three/tsl'
import type { Vec3 } from '../../shared/vec3'
import { keepSurfaceTargets } from './mrt'

const DECK_BELOW_CEILING_M = 15
const SIZE_M = 6000
/** How much thicker the haze gets with the camera above the deck. */
const ABOVE_FOG_BOOST = 8

/** A broken cloud layer just under the ceiling: a hint of how high you can go. */
export class CloudDeck {
  private readonly mesh: Mesh
  private readonly material: MeshBasicNodeMaterial
  private readonly sunWarmth = uniform(1)
  private above = false

  constructor(scene: Scene) {
    const geo = new PlaneGeometry(SIZE_M, SIZE_M, 1, 1)
    geo.rotateX(-Math.PI / 2)
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
    m.mrtNode = keepSurfaceTargets()
    const drift = vec2(time.mul(3), time.mul(1.2))
    const p = positionWorld.xz.add(drift).mul(0.0022)
    const n = mx_fractal_noise_float(vec3(p.x, p.y, time.mul(0.01)), 4, 2, 0.5).mul(0.5).add(0.5)
    const toCam = positionWorld.sub(cameraPosition)
    const dist = toCam.xz.length()
    const edge = float(1).sub(smoothstep(SIZE_M * 0.3, SIZE_M * 0.48, dist))
    // Seen nearly edge-on the noise squashes into streaks, so the deck fades out toward the horizon.
    const grazing = smoothstep(0.06, 0.22, toCam.normalize().y.abs())
    m.colorNode = vec3(1, 0.97, 0.94).mul(float(0.85).add(this.sunWarmth.mul(0.15)))
    m.opacityNode = smoothstep(0.52, 0.78, n).mul(0.85).mul(edge).mul(grazing)
    this.material = m
    this.mesh = new Mesh(geo, m)
    this.mesh.renderOrder = 2
    scene.add(this.mesh)
  }

  /** The haze multiplier for SkyLight: thick when the camera is in or above the deck. */
  get fogBoost(): number {
    return this.above ? ABOVE_FOG_BOOST : 1
  }

  update(ceilingHard: number, cameraPos: Vec3, _t: number): void {
    const y = ceilingHard - DECK_BELOW_CEILING_M
    this.mesh.position.set(cameraPos.x, y, cameraPos.z)
    this.above = cameraPos.y > y - 2
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
