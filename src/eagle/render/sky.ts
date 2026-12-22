import { Color, DirectionalLight, FogExp2, MathUtils, PMREMGenerator, Scene, Vector3 } from 'three/webgpu'
import type { PerspectiveCamera, RenderTarget, WebGPURenderer } from 'three/webgpu'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js'
import type { Vec3 } from '../../shared/vec3'
import { sunAt } from './sun'

export { sunAt } from './sun'

const SKY_SCALE = 5000
const ENV_BAKE_S = 2
const FOG_DENSITY = 0.00055
const DAY_FOG = new Color(0xa7b9cb)
const EVENING_FOG = new Color(0xd2ad8c)
const DAY_SUN = new Color(0xfff1df)
const EVENING_SUN = new Color(0xffb878)
/** How far behind each cascade (toward the sun) shadow casters are still caught. */
const LIGHT_MARGIN_M = 900
const SHADOW_FAR_M = 1400

function configureSky(sky: SkyMesh): void {
  sky.turbidity.value = 3.5
  sky.rayleigh.value = 1.6
  sky.mieCoefficient.value = 0.004
  sky.mieDirectionalG.value = 0.8
  sky.cloudCoverage.value = 0.25
  sky.cloudDensity.value = 0.3
}

/**
 * The sky, the sun with its cascaded shadows, an environment map baked from the sky every 2 s, and
 * haze coloured to match the horizon.
 */
export class SkyLight {
  readonly sun: DirectionalLight
  readonly fog: FogExp2
  /** Multiplies the haze, e.g. inside the cloud deck. */
  fogBoost = 1
  private readonly sky = new SkyMesh()
  private readonly envScene = new Scene()
  private readonly envSky = new SkyMesh()
  private readonly pmrem: PMREMGenerator
  private envTarget: RenderTarget | null = null
  private lastBake = -Infinity
  private csm: CSMShadowNode | null = null
  private readonly sunDir = new Vector3()

  constructor(
    private readonly scene: Scene,
    renderer: WebGPURenderer
  ) {
    configureSky(this.sky)
    configureSky(this.envSky)
    this.sky.scale.setScalar(SKY_SCALE)
    this.envSky.scale.setScalar(50)
    this.envScene.add(this.envSky)
    scene.add(this.sky)

    this.fog = new FogExp2(DAY_FOG.getHex(), FOG_DENSITY)
    scene.fog = this.fog

    this.sun = new DirectionalLight(DAY_SUN, 3)
    this.sun.castShadow = true
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = LIGHT_MARGIN_M + SHADOW_FAR_M * 2
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.4
    scene.add(this.sun, this.sun.target)
    this.pmrem = new PMREMGenerator(renderer)
  }

  /** (Re)build the cascaded shadows for this camera. Call again when the quality's cascade count changes. */
  setShadows(camera: PerspectiveCamera, cascades: number, mapSize: number): void {
    this.csm?.dispose()
    this.sun.shadow.mapSize.set(mapSize, mapSize)
    this.csm = new CSMShadowNode(this.sun, { cascades, maxFar: SHADOW_FAR_M, mode: 'practical', lightMargin: LIGHT_MARGIN_M })
    this.csm.fade = true
    this.sun.shadow.shadowNode = this.csm
    void camera
  }

  /** After the camera's field of view or aspect changes. */
  updateFrustums(): void {
    if (this.csm?.camera) this.csm.updateFrustums()
  }

  update(t: number, cameraPos: Vec3): void {
    const { elevationDeg, azimuthDeg } = sunAt(t)
    this.sunDir.setFromSphericalCoords(1, MathUtils.degToRad(90 - elevationDeg), MathUtils.degToRad(azimuthDeg))
    this.sky.position.set(cameraPos.x, cameraPos.y, cameraPos.z)
    this.sky.sunPosition.value.copy(this.sunDir)
    this.envSky.sunPosition.value.copy(this.sunDir)

    // Only the direction matters to the cascades.
    this.sun.position.set(cameraPos.x + this.sunDir.x * 100, cameraPos.y + this.sunDir.y * 100, cameraPos.z + this.sunDir.z * 100)
    this.sun.target.position.set(cameraPos.x, cameraPos.y, cameraPos.z)
    this.sun.target.updateMatrixWorld()

    const day = MathUtils.clamp((elevationDeg - 6) / (28 - 6), 0, 1)
    this.sun.color.copy(EVENING_SUN).lerp(DAY_SUN, day)
    this.sun.intensity = 2.2 + 0.8 * day
    this.fog.color.copy(EVENING_FOG).lerp(DAY_FOG, day)
    this.fog.density = FOG_DENSITY * this.fogBoost

    if (t - this.lastBake >= ENV_BAKE_S || t < this.lastBake) {
      this.lastBake = t
      const target = this.pmrem.fromScene(this.envScene, 0, 0.1, 100)
      this.scene.environment = target.texture
      this.envTarget?.dispose()
      this.envTarget = target
    }
  }

  dispose(): void {
    this.csm?.dispose()
    this.envTarget?.dispose()
    this.pmrem.dispose()
    this.sky.geometry.dispose()
    this.sky.material.dispose()
    this.envSky.geometry.dispose()
    this.envSky.material.dispose()
  }
}
