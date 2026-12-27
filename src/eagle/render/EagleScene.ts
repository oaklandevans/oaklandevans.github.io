import { AgXToneMapping, Mesh, MeshStandardNodeMaterial, PCFSoftShadowMap, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu'
import type { BufferGeometry, WebGPURenderer } from 'three/webgpu'
import type { EagleRun, RunState } from '../engine/run'
import type { World } from '../engine/world'
import type { TileKey } from '../engine/tiles'
import { TILE_M, parseTileKey } from '../engine/tiles'
import { ceilingAt } from '../engine/stages'
import type { QualityLevel, Settings } from '../storage'
import { createRenderer } from './createRenderer'
import type { Backend } from './backend'
import { AutoQuality, PRESETS, applyReduceMotion, initialLevel, pixelRatio } from './quality'
import type { QualitySettings } from './quality'
import { chaseCamera, eyeCamera, shakeOffset } from './camera'
import type { CamPose } from './camera'
import { SkyLight } from './sky'
import { CloudDeck } from './clouds'
import { disposeTextures, loadTerrainTextures } from './assets'
import type { TerrainTextures } from './assets'
import { TreeLayer } from './trees'
import { buildPipeline, buildPlainPipeline, unsupportedEffects } from './effects'
import type { Effect, Pipeline } from './effects'
import { WaterLayer } from './water'
import { PowerLineLayer } from './powerLines'
import { RockLayer } from './rocks'
import { NestLayer } from './nest'
import { createCodeEagle } from './eagleModel'
import type { EagleModel } from './eagleModel'
import { FLAP_STROKE_S, poseFromState } from './eaglePose'
import type { EaglePose } from './eaglePose'
import { createTerrainMaterial, segmentsForDistance, setTerrainTextures, tileGeometrySteps } from './terrainMesh'
import type { TileSegments } from './terrainMesh'

const NEAR = 0.1
const FAR = 6000
/** Main-thread time per frame for building terrain tiles. */
const TILE_BUDGET_MS = 4
const TILE_CHECK_S = 0.25
const EXPOSURE = 0.6
/** Auto quality changes rebuild the effects; at most this often. */
const REBUILD_EVERY_S = 1
/** Effects to give up first when one fails on this device: the most demanding first. */
const GIVE_UP_ORDER: Effect[] = ['ssgi', 'ssr', 'ao', 'motionBlur', 'traa', 'bloom']

/** Fixed poses for checking the model by eye (development only). */
export type PosePreview = 'glide' | 'flap' | 'tuck' | 'landing'

function previewPose(p: PosePreview, base: EaglePose, clock: number): EaglePose {
  switch (p) {
    case 'glide':
      return { ...base, flapPhase: null, wingFold: 0, landing: 0 }
    case 'flap':
      return { ...base, flapPhase: (clock % (FLAP_STROKE_S * 2)) / (FLAP_STROKE_S * 2) < 0.5 ? (clock % (FLAP_STROKE_S * 2)) / FLAP_STROKE_S : null, wingFold: 0, landing: 0 }
    case 'tuck':
      return { ...base, flapPhase: null, wingFold: 1, landing: 0 }
    case 'landing':
      return { ...base, flapPhase: null, wingFold: 0, landing: 0.8 }
  }
}

/** A camera orbiting the eagle in its own frame, for looking at the model (development only). */
export interface InspectView {
  yaw: number
  pitch: number
  dist: number
  /** Hold a flap stroke at this phase instead of animating it. */
  flapPhase?: number
}

interface Tile {
  mesh: Mesh
  segments: TileSegments
}

interface TileJob {
  key: TileKey
  segments: TileSegments
  steps: Generator<void, BufferGeometry>
}

/** Terrain tiles around the eagle: added, rebuilt at other detail, and dropped as it flies. */
class TerrainTiles {
  private readonly tiles = new Map<TileKey, Tile>()
  private jobs: TileJob[] = []
  private sinceCheck = Infinity
  /** Tiles whose ground changed under them (the canyon past the finish is regrown once). */
  private readonly stale = new Set<TileKey>()
  private groundVersion = 0

  constructor(
    private readonly scene: Scene,
    private readonly material: MeshStandardNodeMaterial,
    private world: World
  ) {}

  setWorld(world: World): void {
    this.world = world
    this.clear()
  }

  private checkGround(): void {
    if (this.world.groundVersion === this.groundVersion) return
    this.groundVersion = this.world.groundVersion
    const a = this.world.changedArea
    if (a) {
      for (const key of this.tiles.keys()) {
        const { ix, iz } = parseTileKey(key)
        if (ix * TILE_M <= a.maxX && (ix + 1) * TILE_M >= a.minX && iz * TILE_M <= a.maxZ && (iz + 1) * TILE_M >= a.minZ) this.stale.add(key)
      }
    }
    // Jobs already underway sampled the old ground.
    this.jobs = []
    this.sinceCheck = Infinity
  }

  /** Decide what to build; then build for at most budgetMs (Infinity builds everything now). */
  update(s: number, camX: number, camZ: number, dt: number, budgetMs: number, onProgress?: (f: number) => void): void {
    this.sinceCheck += dt
    this.checkGround()
    if (this.sinceCheck >= TILE_CHECK_S || budgetMs === Infinity) {
      this.sinceCheck = 0
      this.plan(s, camX, camZ)
    }
    const start = performance.now()
    const total = this.jobs.length
    while (this.jobs.length && performance.now() - start < budgetMs) {
      const job = this.jobs[0]
      const r = job.steps.next()
      if (!r.done) continue
      this.jobs.shift()
      this.install(job.key, job.segments, r.value)
      onProgress?.(1 - this.jobs.length / Math.max(1, total))
    }
  }

  private plan(s: number, camX: number, camZ: number): void {
    const needed = new Set(this.world.tilesNeeded(s))
    for (const [key, tile] of this.tiles) {
      if (needed.has(key)) continue
      this.scene.remove(tile.mesh)
      tile.mesh.geometry.dispose()
      this.tiles.delete(key)
      this.stale.delete(key)
    }
    const wanted: { key: TileKey; segments: TileSegments; d: number }[] = []
    for (const key of needed) {
      const { ix, iz } = parseTileKey(key)
      const d = Math.hypot((ix + 0.5) * TILE_M - camX, (iz + 0.5) * TILE_M - camZ)
      const segments = segmentsForDistance(d)
      if (this.tiles.get(key)?.segments !== segments || this.stale.has(key)) wanted.push({ key, segments, d })
    }
    wanted.sort((a, b) => a.d - b.d)
    // Keep a job that is already underway if it is still wanted at the same detail.
    const running = this.jobs[0]
    const keep = running && wanted.some((w) => w.key === running.key && w.segments === running.segments) ? running : null
    this.jobs = wanted
      .filter((w) => !(keep && w.key === keep.key))
      .map((w) => ({ key: w.key, segments: w.segments, steps: tileGeometrySteps(this.world, w.key, w.segments) }))
    if (keep) this.jobs.unshift(keep)
  }

  private install(key: TileKey, segments: TileSegments, geometry: BufferGeometry): void {
    this.stale.delete(key)
    const old = this.tiles.get(key)
    if (old) {
      old.mesh.geometry.dispose()
      old.mesh.geometry = geometry
      old.segments = segments
      return
    }
    const mesh = new Mesh(geometry, this.material)
    mesh.receiveShadow = true
    mesh.castShadow = true
    mesh.matrixAutoUpdate = false
    this.scene.add(mesh)
    this.tiles.set(key, { mesh, segments })
  }

  clear(): void {
    for (const tile of this.tiles.values()) {
      this.scene.remove(tile.mesh)
      tile.mesh.geometry.dispose()
    }
    this.tiles.clear()
    this.stale.clear()
    this.jobs = []
    this.sinceCheck = Infinity
    this.groundVersion = this.world.groundVersion
  }

  get count(): number {
    return this.tiles.size
  }
}

/** Everything drawn: terrain, sky, sun, clouds and the eagle. */
export class EagleScene {
  readonly backend: Backend
  private readonly renderer: WebGPURenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(72, 16 / 9, NEAR, FAR)
  private readonly sky: SkyLight
  private readonly clouds: CloudDeck
  private readonly tiles: TerrainTiles
  private readonly terrainMaterial: MeshStandardNodeMaterial
  private textures: TerrainTextures
  private readonly eagle: EagleModel
  private readonly trees: TreeLayer
  private readonly water: WaterLayer
  private readonly powerLines: PowerLineLayer
  private readonly rocks: RockLayer
  private readonly nest: NestLayer
  private world: World
  private preview: PosePreview | null = null
  private inspectView: InspectView | null = null
  private settings: Settings
  private view: 'eye' | 'chase'
  private chasePose: CamPose | null = null
  private quality: QualitySettings
  private readonly auto: AutoQuality
  private pipeline: Pipeline | null = null
  private readonly brokenEffects = new Set<Effect>()
  private allEffectsFailed = false
  private pendingQuality: QualitySettings | null = null
  private sinceRebuild = 0
  private textureRes: '1k' | '2k' = '1k'
  private frameMs = 16
  private size = { w: 1, h: 1, dpr: 1 }
  private lastFov = 0
  private clock = 0
  private disposed = false

  private constructor(
    renderer: WebGPURenderer,
    backend: Backend,
    room: number,
    run: EagleRun,
    settings: Settings,
    textures: TerrainTextures,
    level: QualityLevel
  ) {
    this.renderer = renderer
    this.backend = backend
    this.settings = settings
    this.view = settings.startView
    this.textures = textures
    this.auto = new AutoQuality(level)
    this.quality = applyReduceMotion(PRESETS[level], settings.reduceMotion)

    renderer.toneMapping = AgXToneMapping
    // The sun and sky are tuned for this exposure.
    renderer.toneMappingExposure = EXPOSURE
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap

    this.sky = new SkyLight(this.scene, renderer)
    this.sky.setShadows(this.camera, this.quality.shadowCascades, this.quality.shadowMapSize)
    this.clouds = new CloudDeck(this.scene)
    this.terrainMaterial = createTerrainMaterial(textures)
    this.tiles = new TerrainTiles(this.scene, this.terrainMaterial, run.world)
    this.world = run.world
    this.trees = new TreeLayer(this.scene, renderer, textures)
    this.water = new WaterLayer(this.scene)
    this.powerLines = new PowerLineLayer(this.scene)
    this.rocks = new RockLayer(this.scene, this.terrainMaterial)
    this.nest = new NestLayer(this.scene, this.terrainMaterial)
    for (const e of unsupportedEffects(backend, room)) this.brokenEffects.add(e)
    this.rebuildPipeline()

    this.eagle = createCodeEagle()
    this.eagle.object.rotation.order = 'YXZ'
    this.eagle.setFirstPerson(this.view === 'eye')
    this.scene.add(this.eagle.object)
  }

  static async create(
    canvas: HTMLCanvasElement,
    run: EagleRun,
    settings: Settings,
    opts: { forceWebGL: boolean; touch: boolean; onProgress: (f: number) => void }
  ): Promise<EagleScene> {
    const { renderer, backend, room } = await createRenderer(canvas, { forceWebGL: opts.forceWebGL })
    const level = settings.quality === 'auto' ? initialLevel({ touch: opts.touch, backend }) : settings.quality
    const textures = await loadTerrainTextures(renderer, '1k', (f) => opts.onProgress(f * 0.4))
    const t0 = performance.now()
    const scene = new EagleScene(renderer, backend, room, run, settings, textures, level)
    const st = run.getState()
    scene.tiles.update(st.s, st.eagle.pos.x, st.eagle.pos.z, 0, Infinity, (f) => opts.onProgress(0.4 + f * 0.55))
    const t1 = performance.now()
    // Compile the shaders before the first frame is shown.
    scene.place(st, 0)
    scene.trees.update(scene.world, st.s, scene.camera.position, scene.quality, 0)
    scene.syncLayers(st)
    await (scene.pipeline?.compile() ?? renderer.compileAsync(scene.scene, scene.camera))
    console.info(`TIMING tiles ${Math.round(t1 - t0)} ms, compile ${Math.round(performance.now() - t1)} ms`)
    opts.onProgress(1)
    if (scene.quality.textureRes === '2k') void scene.upgradeTextures()
    return scene
  }

  private async upgradeTextures(): Promise<void> {
    if (this.textureRes === '2k') return
    this.textureRes = '2k'
    try {
      const hi = await loadTerrainTextures(this.renderer, '2k', () => undefined, this.textures)
      if (this.disposed) return disposeTextures(hi, this.textures)
      setTerrainTextures(this.terrainMaterial, hi)
      this.trees.setTextures(hi)
      const old = this.textures
      this.textures = hi
      for (const m of Object.keys(old) as (keyof TerrainTextures)[]) if (old[m].color !== hi[m].color) old[m].color.dispose()
    } catch (err) {
      this.textureRes = '1k'
      console.warn('Eagle Canyon: 2k textures failed to load; keeping 1k.', err)
    }
  }

  setRun(run: EagleRun): void {
    this.chasePose = null
    this.tiles.setWorld(run.world)
    this.world = run.world
    const st = run.getState()
    this.tiles.update(st.s, st.eagle.pos.x, st.eagle.pos.z, 0, Infinity)
  }

  resize(w: number, h: number, dpr: number): void {
    this.size = { w, h, dpr }
    this.renderer.setPixelRatio(pixelRatio(dpr, this.quality.renderScale))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / Math.max(1, h)
    this.camera.updateProjectionMatrix()
    this.sky.updateFrustums()
  }

  setView(v: 'eye' | 'chase'): void {
    this.view = v
    this.chasePose = null
    this.eagle.setFirstPerson(v === 'eye' && !this.inspectView)
  }

  /** Development: hold the eagle in one pose (null to follow the run). */
  posePreview(p: PosePreview | null): void {
    this.preview = p
  }

  /** Development: orbit a camera around the eagle to look at the model (null to stop). */
  inspect(v: InspectView | null): void {
    this.inspectView = v
    this.eagle.setFirstPerson(this.view === 'eye' && !v)
  }

  setSettings(s: Settings): void {
    const was = this.settings
    this.settings = s
    if (s.quality !== was.quality || s.reduceMotion !== was.reduceMotion) {
      this.applyQuality(s.quality === 'auto' ? this.auto.current : PRESETS[s.quality])
    }
  }

  /** Change quality: resolution, shadows, effects, trees and (only upward) textures. */
  private applyQuality(next: QualitySettings): void {
    const prev = this.quality
    this.quality = applyReduceMotion(next, this.settings.reduceMotion)
    this.sinceRebuild = 0
    this.renderer.setPixelRatio(pixelRatio(this.size.dpr, this.quality.renderScale))
    this.renderer.setSize(this.size.w, this.size.h, false)
    if (prev.shadowCascades !== this.quality.shadowCascades || prev.shadowMapSize !== this.quality.shadowMapSize) {
      this.sky.setShadows(this.camera, this.quality.shadowCascades, this.quality.shadowMapSize)
    }
    if (prev.ao !== this.quality.ao || prev.ssr !== this.quality.ssr || prev.ssgi !== this.quality.ssgi || prev.motionBlur !== this.quality.motionBlur) {
      this.rebuildPipeline()
    }
    if (this.quality.textureRes === '2k') void this.upgradeTextures()
  }

  private rebuildPipeline(): void {
    this.pipeline?.dispose()
    this.pipeline = null
    try {
      this.pipeline = this.allEffectsFailed
        ? buildPlainPipeline(this.renderer, this.scene, this.camera)
        : buildPipeline(this.renderer, this.scene, this.camera, this.quality, this.brokenEffects)
    } catch (err) {
      this.giveUpEffect(err)
    }
  }

  /** An effect failed: drop the most demanding one still on, say so once, and build again. */
  private giveUpEffect(err: unknown): void {
    const on = this.pipeline?.effects ?? new Set<Effect>(GIVE_UP_ORDER.filter((e) => !this.brokenEffects.has(e)))
    const drop = GIVE_UP_ORDER.find((e) => on.has(e) && !this.brokenEffects.has(e))
    if (!drop) {
      console.error('Eagle Canyon: effects failed; drawing without them.', err)
      this.pipeline?.dispose()
      this.pipeline = null
      if (this.allEffectsFailed) return // the plain picture failed too, so draw() goes straight to the screen
      this.allEffectsFailed = true
      this.rebuildPipeline()
      return
    }
    console.warn(`Eagle Canyon: the ${drop} effect failed on this device and is now off.`, err)
    this.brokenEffects.add(drop)
    this.rebuildPipeline()
  }

  stats(): { frameMs: number; level: QualityLevel; renderScale: number; effects: Effect[] } {
    return { frameMs: this.frameMs, level: this.quality.level, renderScale: this.quality.renderScale, effects: [...(this.pipeline?.effects ?? [])] }
  }

  /** Put the camera, eagle, sky and clouds where this state says. */
  private place(st: Readonly<RunState>, dt: number): void {
    const e = st.eagle
    const reduce = this.settings.reduceMotion
    const pose = this.view === 'eye' ? eyeCamera(e, reduce) : (this.chasePose = chaseCamera(e, this.chasePose, dt, reduce))
    const shake = shakeOffset(this.clock, e.speed, reduce)
    this.camera.position.set(pose.position.x + shake.x, pose.position.y + shake.y, pose.position.z + shake.z)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(pose.target.x, pose.target.y, pose.target.z)
    this.camera.rotateZ(-pose.roll)
    if (Math.abs(pose.fov - this.lastFov) > 0.25) {
      this.lastFov = pose.fov
      this.camera.fov = pose.fov
      this.camera.updateProjectionMatrix()
      this.sky.updateFrustums()
    }

    const bird = this.eagle.object
    bird.position.set(e.pos.x, e.pos.y, e.pos.z)
    bird.rotation.set(e.pitch, e.heading, -e.bank)
    let ep = poseFromState(e, st.phase, st.landing, this.clock)
    if (this.preview) ep = previewPose(this.preview, ep, this.clock)
    if (this.inspectView?.flapPhase !== undefined) ep = { ...ep, flapPhase: this.inspectView.flapPhase }
    this.eagle.update(ep)
    if (this.inspectView) this.placeInspectCamera(this.inspectView)

    const cam = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z }
    this.clouds.update(ceilingAt(st.t).hard, cam, st.t)
    this.sky.fogBoost = this.clouds.fogBoost
    this.sky.update(st.t, cam)
  }

  /** Water, power lines, rocks and the nest follow the run's obstacles. */
  private syncLayers(st: Readonly<RunState>): void {
    for (const layer of [this.water, this.powerLines, this.rocks, this.nest]) {
      layer.sync(this.world, st.s)
      layer.update(st.t)
    }
  }

  private placeInspectCamera(v: InspectView): void {
    const bird = this.eagle.object
    bird.updateMatrixWorld()
    const local = new Vector3(Math.sin(v.yaw) * Math.cos(v.pitch), Math.sin(v.pitch), Math.cos(v.yaw) * Math.cos(v.pitch)).multiplyScalar(v.dist)
    const world = local.applyMatrix4(bird.matrixWorld)
    this.camera.position.copy(world)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(bird.position)
    this.camera.fov = 40
    this.lastFov = 0
    this.camera.updateProjectionMatrix()
  }

  render(state: Readonly<RunState>, dt: number): void {
    const t0 = performance.now()
    this.clock += dt
    this.place(state, dt)
    this.tiles.update(state.s, this.camera.position.x, this.camera.position.z, dt, TILE_BUDGET_MS)
    this.trees.update(this.world, state.s, this.camera.position, this.quality, dt)
    this.syncLayers(state)
    this.draw(state)
    const ms = performance.now() - t0
    this.frameMs += (ms - this.frameMs) * 0.05
    this.sinceRebuild += dt
    if (this.settings.quality === 'auto') {
      const next = this.auto.frame(Math.max(ms, dt * 1000))
      if (next) this.pendingQuality = next
      if (this.pendingQuality && this.sinceRebuild >= REBUILD_EVERY_S) {
        this.applyQuality(this.pendingQuality)
        this.pendingQuality = null
      }
    }
  }

  private draw(state: Readonly<RunState>): void {
    if (!this.pipeline) {
      this.renderer.render(this.scene, this.camera)
      return
    }
    this.pipeline.setSpeed(state.eagle.speed)
    try {
      this.pipeline.pipeline.render()
    } catch (err) {
      this.giveUpEffect(err)
    }
  }

  dispose(): void {
    this.disposed = true
    this.tiles.clear()
    this.sky.dispose()
    this.clouds.dispose()
    this.pipeline?.dispose()
    this.terrainMaterial.dispose()
    disposeTextures(this.textures)
    this.eagle.dispose()
    this.trees.dispose()
    for (const layer of [this.water, this.powerLines, this.rocks, this.nest]) layer.dispose()
    this.renderer.dispose()
  }

  /** For the dev console. */
  get treeCount(): { near: number; far: number } {
    return this.trees.counts
  }

  get layerCounts(): { river: number; waterfalls: number; spans: number; rocks: number; nest: boolean } {
    const w = this.water.counts
    return { river: w.riverChunks, waterfalls: w.waterfalls, spans: this.powerLines.count, rocks: this.rocks.count, nest: this.nest.placed }
  }

  get tileCount(): number {
    return this.tiles.count
  }

  get sizeInfo(): { w: number; h: number; dpr: number } {
    return this.size
  }
}
