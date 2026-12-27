import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { SkyCorpEngine } from '../engine/SkyCorpEngine'
import { BEACON_HEIGHT } from '../engine/SkyCorpEngine'
import type { City } from '../engine/city'
import type { Enemy, GameEvent, GameState, StrandedCrew } from '../engine/types'
import { CHECKPOINT_RADIUS, CITY_HALF, FLIGHT_CEILING, RESCUE_RADIUS, TOWER_WARNING } from '../engine/constants'
import { add, forwardFromYaw, scale, v3 } from '../engine/vec3'
import type { Vec3 } from '../engine/vec3'
import { buildBeacon, buildBlobShadow, buildCheckpoint, buildCrewMarker, buildEnemy, buildRepairCraft, buildPickup, buildProjectile } from './models'
import { PAINT } from './palette'
import { SkyAndSea, shadowMapSize, sunDirection } from './sky'
import { glowTexture } from './textures'
import { CityWorld, smokingStacks } from './world'
import type { WorldTheme } from './world'

interface Particle {
  sprite: THREE.Sprite
  vel: THREE.Vector3
  life: number
  maxLife: number
  grow: number
  fade: number // peak opacity
}

/** Where the HUD overlay should draw the current target, in CSS pixels. */
export interface TargetScreenInfo {
  x: number
  y: number
  onScreen: boolean
  distance: number
  hpFraction: number
  locked: boolean
}

/** Where to point the player next: the next checkpoint, the structure to defend, the convoy... */
export interface WaypointScreenInfo {
  x: number
  y: number
  onScreen: boolean
  distance: number
  label: string
}

export interface OverlayInfo {
  target: TargetScreenInfo | null
  waypoint: WaypointScreenInfo | null
}

const tmp = new THREE.Vector3()
const MAX_PARTICLES = 700
const BLOB_FADE = 150 // round shadows are gone this far above a surface
const BLOB_RADIUS: Partial<Record<Enemy['kind'], number>> = { drone: 6, courier: 6, lifter: 10, sprayer: 11, hauler: 6, crusher: 6, islander: 4.5, bus: 6.5 }

/** Three.js view of the engine state. Owns the WebGL context; call dispose() when done. */
export class SceneRenderer {
  readonly renderer: THREE.WebGLRenderer
  readonly camera: THREE.PerspectiveCamera
  private scene = new THREE.Scene()
  private composer: EffectComposer
  private bloom: UnrealBloomPass
  private fog: THREE.FogExp2
  private hemi: THREE.HemisphereLight
  private world: CityWorld | null = null
  private ship = buildRepairCraft()
  private enemyMeshes = new Map<number, THREE.Group>()
  private projectileMeshes = new Map<number, THREE.Mesh>()
  private pickupMeshes = new Map<number, THREE.Group>()
  private beacon = buildBeacon(BEACON_HEIGHT)
  private sky = new SkyAndSea()
  private sun = new THREE.DirectionalLight(0xffffff, 1)
  private blobs: ReturnType<typeof buildBlobShadow>[] = []
  private checkpointMeshes: THREE.Group[] = []
  private checkpointSource: Vec3[] | null = null
  private crewMarkers: ReturnType<typeof buildCrewMarker>[] = []
  private crewSource: StrandedCrew[] | null = null
  private particles: Particle[] = []
  private glow = glowTexture()
  private smokeTimer = 0
  // Adaptive quality: if frames stay slow, drop resolution, then the glow pass.
  private slowTime = 0
  private quality = 2
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private camInit = false
  private disposables: { dispose(): void }[] = []

  constructor(
    private canvas: HTMLCanvasElement,
    private engine: SkyCorpEngine
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.toneMapping = THREE.NeutralToneMapping // keeps painted colours true in bright light
    this.renderer.toneMappingExposure = 1.12
    this.camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.5, 3200)
    this.fog = new THREE.FogExp2(0x000000, 0.002)
    this.scene.fog = this.fog

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1)
    this.scene.add(this.hemi)
    // The sun's shadows are drawn once per area, because the buildings never move.
    const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false
    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(shadowMapSize(this.renderer.capabilities.maxTextureSize, touch))
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.7
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false
    this.scene.add(this.sun, this.sun.target, this.sky.group)
    this.scene.add(this.ship.group)
    this.beacon.group.visible = false
    this.scene.add(this.beacon.group)

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.25, 0.4, 1)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.syncWorld()
  }

  // ------------------------------------------------------------ static world

  /** Build (or rebuild, when the area changes) the scenery, sky and light. */
  private syncWorld(): void {
    const city: City = this.engine.city
    if (this.world?.city === city) return
    if (this.world) {
      this.scene.remove(this.world.group)
      this.world.dispose()
    }
    this.world = new CityWorld(city, this.glow)
    this.scene.add(this.world.group)
    const t = this.world.theme
    this.fog.color.setHex(t.fog)
    this.fog.density = t.fogDensity
    this.hemi.color.setHex(t.hemiSky)
    this.hemi.groundColor.setHex(t.hemiGround)
    this.hemi.intensity = t.hemiIntensity
    this.sky.setTheme(t)
    this.aimSun(t.sun)
  }

  /** Point the sun, and fit its shadow camera snugly around the whole block grid. */
  private aimSun(s: WorldTheme['sun']): void {
    this.sun.color.setHex(s.color)
    this.sun.intensity = s.intensity
    this.sun.position.copy(sunDirection(s.azimuth, s.elevation)).multiplyScalar(2000)
    const cam = this.sun.shadow.camera
    const view = new THREE.Matrix4().lookAt(this.sun.position, this.sun.target.position, cam.up).invert()
    const seen = new THREE.Box3()
    for (const x of [-CITY_HALF, CITY_HALF]) {
      for (const y of [0, FLIGHT_CEILING]) {
        for (const z of [-CITY_HALF, CITY_HALF]) seen.expandByPoint(tmp.set(x, y, z).applyMatrix4(view))
      }
    }
    cam.left = seen.min.x
    cam.right = seen.max.x
    cam.bottom = seen.min.y
    cam.top = seen.max.y
    cam.near = 2000 - seen.max.z - 10
    cam.far = 2000 - seen.min.z + 10
    cam.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
  }

  // ------------------------------------------------------------ per frame

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false)
    this.composer.setSize(width, height)
    this.bloom.resolution.set(width / 2, height / 2)
    this.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix()
  }

  render(dt: number): OverlayInfo {
    this.adaptQuality(dt)
    const state = this.engine.getState()
    this.syncWorld()
    this.spawnEffects(this.engine.getEvents())
    this.syncShip(state)
    this.syncEnemies(state)
    this.syncBlobs(state)
    this.syncProjectiles(state)
    this.syncPickups(state)
    this.syncBeacon(state)
    this.syncCheckpoints(state)
    this.syncCrews(state)
    this.emitSmoke(dt)
    this.updateParticles(dt)
    this.updateCamera(state, dt)
    this.world?.update(state.time)
    this.sky.update(state.time, this.camera.position)
    this.composer.render(dt)
    return { target: this.targetInfo(state), waypoint: this.waypointInfo(state) }
  }

  private adaptQuality(dt: number): void {
    if (this.quality === 0 || dt <= 0 || document.hidden) return
    this.slowTime = dt > 1 / 38 ? this.slowTime + dt : Math.max(0, this.slowTime - dt * 0.5)
    if (this.slowTime < 3) return
    this.slowTime = 0
    this.quality -= 1
    if (this.quality === 1) {
      this.renderer.setPixelRatio(1)
      const size = this.renderer.getSize(new THREE.Vector2())
      this.resize(size.x, size.y)
    } else {
      this.bloom.enabled = false
    }
  }

  private syncShip(state: GameState): void {
    const s = state.ship
    const g = this.ship.group
    g.visible = s.alive && state.phase !== 'ready' && state.phase !== 'gameOver'
    g.position.set(s.pos.x, s.pos.y, s.pos.z)
    g.rotation.set(s.pitch, s.yaw, s.bank, 'YXZ')
    this.ship.beacon.rotation.y = state.time * 7
    const flicker = 0.75 + Math.random() * 0.25
    for (const t of this.ship.thrusters) (t.material as THREE.MeshBasicMaterial).opacity = flicker
    for (const fan of this.ship.fans) fan.rotation.y += 0.9
  }

  private syncEnemies(state: GameState): void {
    const seen = new Set<number>()
    for (const e of state.enemies) {
      seen.add(e.id)
      let mesh = this.enemyMeshes.get(e.id)
      if (!mesh) {
        mesh = buildEnemy(e.kind, e.hue)
        this.enemyMeshes.set(e.id, mesh)
        this.scene.add(mesh)
      }
      mesh.position.set(e.pos.x, e.pos.y + (e.road ? 0.8 : 0), e.pos.z)
      if (e.kind === 'weldingArm') {
        const head = mesh.getObjectByName('head')
        if (head) head.rotation.y = e.yaw
      } else if (e.kind !== 'charger' && e.kind !== 'tower') {
        mesh.rotation.y = e.yaw
      }
      for (const part of mesh.children) if (part.name === 'rotor') part.rotation.y = state.time * 24 + part.position.x
      if (e.kind === 'crusher') {
        // The tracks follow the road; the rivet gun follows the player.
        const head = mesh.getObjectByName('head')
        const aim = Math.atan2(-(state.ship.pos.x - e.pos.x), -(state.ship.pos.z - e.pos.z))
        if (head) head.rotation.y = aim - e.yaw
      }
      if (e.kind === 'tower') {
        const lamp = mesh.getObjectByName('lamp')
        const dish = mesh.getObjectByName('dish')
        const waking = e.restartTimer < TOWER_WARNING && Math.sin(state.time * 23) + Math.sin(state.time * 9.1) > 0.4
        if (lamp) lamp.visible = e.status !== 'dark' || waking
        if (dish && e.status !== 'dark') dish.rotation.y = state.time * 0.7
      }
      const hazard = mesh.getObjectByName('hazard')
      if (hazard) hazard.visible = e.status === 'brokenDown' && state.time % 0.9 < 0.45
      if (e.kind === 'charger') {
        const lamp = mesh.getObjectByName('lamp')
        if (lamp) lamp.visible = (state.time + e.id * 0.37) % 1 < 0.5
      }
    }
    this.prune(this.enemyMeshes, seen)
  }

  /** Soft round shadows under everything that moves, which also show how high it is. */
  private syncBlobs(state: GameState): void {
    let used = 0
    const lay = (pos: Vec3, radius: number): void => {
      const ground = this.engine.index.heightBelow(pos)
      const height = pos.y - ground
      if (height > BLOB_FADE) return
      let blob = this.blobs[used]
      if (!blob) {
        blob = buildBlobShadow(1)
        this.blobs.push(blob)
        this.scene.add(blob)
      }
      used++
      blob.visible = true
      blob.position.set(pos.x, ground + 0.3, pos.z)
      blob.scale.setScalar(radius * (1 + height / BLOB_FADE))
      blob.material.opacity = 0.55 * (1 - height / BLOB_FADE)
    }
    if (this.ship.group.visible) lay(state.ship.pos, 7)
    for (const e of state.enemies) {
      const radius = BLOB_RADIUS[e.kind]
      if (radius) lay(e.pos, radius)
    }
    for (let i = used; i < this.blobs.length; i++) this.blobs[i].visible = false
  }

  private syncProjectiles(state: GameState): void {
    const seen = new Set<number>()
    for (const p of state.projectiles) {
      seen.add(p.id)
      let mesh = this.projectileMeshes.get(p.id)
      if (!mesh) {
        mesh = buildProjectile(p.kind)
        this.projectileMeshes.set(p.id, mesh)
        this.scene.add(mesh)
      }
      mesh.position.set(p.pos.x, p.pos.y, p.pos.z)
      tmp.set(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z)
      mesh.lookAt(tmp)
      if (p.kind === 'missile' && Math.random() < 0.8) this.addParticle(p.pos, 0xf2f2f2, 2.5, 0.6, new THREE.Vector3(), 2, 0.7)
      if (p.kind === 'rocket' && Math.random() < 0.8) this.addParticle(p.pos, 0x77777c, 3, 0.5, new THREE.Vector3(), 3, 0.6)
    }
    this.prune(this.projectileMeshes, seen, false)
  }

  private syncPickups(state: GameState): void {
    const seen = new Set<number>()
    for (const pk of state.pickups) {
      seen.add(pk.id)
      let mesh = this.pickupMeshes.get(pk.id)
      if (!mesh) {
        mesh = buildPickup(pk.kind)
        this.pickupMeshes.set(pk.id, mesh)
        this.scene.add(mesh)
      }
      mesh.position.set(pk.pos.x, pk.pos.y + Math.sin(state.time * 3 + pk.id) * 1.2, pk.pos.z)
      mesh.rotation.y = state.time * 2
      mesh.visible = pk.life > 4 || Math.floor(state.time * 8) % 2 === 0
    }
    this.prune(this.pickupMeshes, seen)
  }

  private syncBeacon(state: GameState): void {
    const b = state.beacon
    this.beacon.group.visible = !!b && b.hp > 0
    if (!b) return
    this.beacon.group.position.set(b.pos.x, 0, b.pos.z)
    this.beacon.top.rotation.z = state.time * 1.5
    const frac = b.hp / b.maxHp
    ;(this.beacon.top.material as THREE.MeshBasicMaterial).color.setHSL(0.33 * frac, 1, 0.55)
  }

  /** Survey rings: the next one bright and pulsing, the one after faint, the rest hidden. */
  private syncCheckpoints(state: GameState): void {
    const cps = state.mission.checkpoints
    if (cps !== this.checkpointSource) {
      for (const m of this.checkpointMeshes) {
        this.scene.remove(m)
        disposeObject(m, true)
      }
      this.checkpointMeshes = cps.map((cp, i) => {
        const g = buildCheckpoint(CHECKPOINT_RADIUS)
        g.position.set(cp.x, cp.y, cp.z)
        const next = cps[i + 1] ?? (i > 0 ? v3(cp.x * 2 - cps[i - 1].x, cp.y, cp.z * 2 - cps[i - 1].z) : v3(cp.x, cp.y, cp.z - 1))
        g.lookAt(next.x, next.y, next.z)
        this.scene.add(g)
        return g
      })
      this.checkpointSource = cps
    }
    const k = state.mission.checkpointIndex
    const playing = state.phase !== 'ready' && state.phase !== 'gameOver'
    this.checkpointMeshes.forEach((g, i) => {
      g.visible = playing && (i === k || i === k + 1)
      const pulse = i === k ? 1 + Math.sin(state.time * 5) * 0.06 : 0.85
      g.scale.setScalar(pulse)
      g.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
        if (m) m.opacity = (o.userData.baseOpacity ?? 1) * (i === k ? 1 : 0.3)
      })
    })
  }

  /** Crews wave from inside their ring until they're aboard. */
  private syncCrews(state: GameState): void {
    const crews = state.mission.crews
    if (crews !== this.crewSource) {
      for (const m of this.crewMarkers) {
        this.scene.remove(m.group)
        disposeObject(m.group)
      }
      this.crewMarkers = crews.map((c) => {
        const m = buildCrewMarker(RESCUE_RADIUS)
        m.group.position.set(c.pos.x, c.pos.y, c.pos.z)
        this.scene.add(m.group)
        return m
      })
      this.crewSource = crews
    }
    const playing = state.phase !== 'ready' && state.phase !== 'gameOver'
    this.crewMarkers.forEach((m, i) => {
      const c = crews[i]
      m.group.visible = playing && !c.aboard
      m.ring.scale.setScalar(c.progress > 0 ? 1 : 1 + Math.sin(state.time * 4 + i) * 0.03)
      m.figures.rotation.y = Math.atan2(state.ship.pos.x - c.pos.x, state.ship.pos.z - c.pos.z)
      m.figures.children.forEach((person, k) => {
        let side = 1
        for (const part of person.children) {
          if (part.name !== 'arm') continue
          part.rotation.z = side * (0.35 + Math.sin(state.time * 7 + k * 1.9) * 0.35)
          side = -side
        }
      })
    })
  }

  private prune<T extends THREE.Object3D>(map: Map<number, T>, seen: Set<number>, disposeGeometry = true): void {
    for (const [id, obj] of map) {
      if (seen.has(id)) continue
      this.scene.remove(obj)
      if (disposeGeometry) disposeObject(obj)
      map.delete(id)
    }
  }

  private spawnEffects(events: readonly GameEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'explosion') {
        const n = Math.round(6 + ev.size * 6)
        this.addParticle(ev.pos, 0xffffff, 6 * ev.size, 0.25, new THREE.Vector3(), 30 * ev.size)
        for (let i = 0; i < n; i++) {
          const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(40 * ev.size)
          const color = Math.random() < 0.5 ? 0xff8a2a : 0xffc23a
          this.addParticle(ev.pos, color, (3 + Math.random() * 4) * ev.size, 0.6 + Math.random() * 0.6, vel, 6, 0.95)
        }
        for (let i = 0; i < n / 3; i++) {
          const vel = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(18 * ev.size)
          this.addParticle(ev.pos, 0x4c4a4a, 5 * ev.size, 1.6, vel, 7 * ev.size, 0.5)
        }
      } else if (ev.type === 'breakdown') {
        for (let i = 0; i < 6; i++) {
          const vel = new THREE.Vector3(Math.random() - 0.5, 0.6 + Math.random(), Math.random() - 0.5).multiplyScalar(10)
          this.addParticle(ev.pos, 0xb9bcc0, 3, 1.4, vel, 5, 0.6)
        }
      } else if (ev.type === 'crewAboard') {
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2
          this.addParticle(ev.pos, PAINT.orange, 3, 0.8, new THREE.Vector3(Math.cos(a) * 24, 18, Math.sin(a) * 24), 3, 0.95)
        }
      } else if (ev.type === 'checkpoint') {
        const passed = this.engine.getState().mission
        const cp = passed.checkpoints[passed.checkpointIndex - 1]
        if (cp) {
          for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2
            this.addParticle(cp, PAINT.orange, 4, 0.7, new THREE.Vector3(Math.cos(a) * 40, Math.sin(a) * 40, 0), 4, 0.95)
          }
        }
      } else if (ev.type === 'spark') {
        for (let i = 0; i < 4; i++) {
          const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(60)
          this.addParticle(ev.pos, 0xfff0a0, 1.5, 0.25, vel, 0)
        }
      }
    }
  }

  /** A drifting puff. Give `cover` for smoke and paint-like colours; leave it out for light, which adds to what's behind it. */
  private addParticle(pos: Vec3, color: number, size: number, life: number, vel: THREE.Vector3, grow: number, cover?: number): void {
    if (this.particles.length > MAX_PARTICLES) return
    const mat = new THREE.SpriteMaterial({
      map: this.glow,
      color,
      transparent: true,
      blending: cover ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
      opacity: cover ?? 1
    })
    const sprite = new THREE.Sprite(mat)
    sprite.position.set(pos.x, pos.y, pos.z)
    sprite.scale.setScalar(size)
    this.scene.add(sprite)
    this.particles.push({ sprite, vel, life, maxLife: life, grow, fade: cover ?? 1 })
  }

  /** Smoke from the nearest smokestacks, broken-down vehicles and dark towers. */
  private emitSmoke(dt: number): void {
    this.smokeTimer -= dt
    if (this.smokeTimer > 0 || !this.world) return
    this.smokeTimer = 0.12
    for (const top of smokingStacks(this.world.stackTops, this.camera.position)) {
      const vel = new THREE.Vector3(6 + Math.random() * 4, 9 + Math.random() * 5, 2 + Math.random() * 3)
      this.addParticle(top, 0x8f8a84, 8, 5, vel, 9, 0.35)
    }
    for (const e of this.engine.getState().enemies) {
      if (e.status === 'active' || Math.random() < 0.4) continue
      const tower = e.kind === 'tower'
      const at = tower ? v3(e.pos.x, e.pos.y + 14, e.pos.z) : v3(e.pos.x, e.pos.y + 4, e.pos.z)
      const vel = new THREE.Vector3(2 + Math.random() * 2, 5 + Math.random() * 3, Math.random() * 2)
      this.addParticle(at, tower ? 0x55555a : 0x74777b, tower ? 7 : 4, tower ? 3.5 : 2.6, vel, tower ? 7 : 4, tower ? 0.45 : 0.7)
    }
  }

  private updateParticles(dt: number): void {
    this.particles = this.particles.filter((p) => {
      p.life -= dt
      if (p.life <= 0) {
        this.scene.remove(p.sprite)
        p.sprite.material.dispose()
        return false
      }
      p.sprite.position.addScaledVector(p.vel, dt)
      p.vel.multiplyScalar(Math.exp(-2 * dt))
      p.sprite.scale.addScalar(p.grow * dt)
      p.sprite.material.opacity = (p.life / p.maxLife) * p.fade
      return true
    })
  }

  /** Chase camera that eases behind the craft and pulls in rather than clip through towers. */
  private updateCamera(state: GameState, dt: number): void {
    const s = state.ship
    if (state.phase === 'ready' || state.phase === 'gameOver') {
      // Slow orbit over the skyline for the title screen.
      const a = state.time * 0.06
      this.camera.position.set(Math.cos(a) * 520, 260, Math.sin(a) * 520)
      this.camera.lookAt(0, 60, 0)
      this.camInit = false
      return
    }
    const fwd = forwardFromYaw(s.yaw)
    let back = 24
    const up = 8
    // Pull the camera in if a building sits between it and the ship.
    for (let d = 4; d <= 24; d += 4) {
      const p = add(add(s.pos, scale(fwd, -d)), v3(0, up * (d / 24), 0))
      if (this.engine.index.pointBlocked(p)) {
        back = Math.max(4, d - 4)
        break
      }
    }
    const want = add(add(s.pos, scale(fwd, -back)), v3(0, up * (back / 24) + 2, 0))
    const look = add(add(s.pos, scale(fwd, 30)), v3(0, 1, 0))
    if (!this.camInit) {
      this.camPos.set(want.x, want.y, want.z)
      this.camLook.set(look.x, look.y, look.z)
      this.camInit = true
    }
    const k = 1 - Math.exp(-8 * dt)
    this.camPos.lerp(tmp.set(want.x, want.y, want.z), k)
    this.camLook.lerp(tmp.set(look.x, look.y, look.z), k)
    this.camera.position.copy(this.camPos)
    this.camera.lookAt(this.camLook)
  }

  private targetInfo(state: GameState): TargetScreenInfo | null {
    const s = state.ship
    const target = state.enemies.find((e) => e.id === s.targetId)
    if (!target || !s.alive) return null
    tmp.set(target.pos.x, target.pos.y, target.pos.z).project(this.camera)
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    const onScreen = tmp.z < 1 && Math.abs(tmp.x) <= 1 && Math.abs(tmp.y) <= 1
    // For targets behind the camera, flip so the edge arrow points the right way.
    const sx = tmp.z < 1 ? tmp.x : -tmp.x
    const sy = tmp.z < 1 ? tmp.y : -tmp.y
    return {
      x: ((sx + 1) / 2) * w,
      y: ((1 - sy) / 2) * h,
      onScreen,
      distance: Math.round(Math.hypot(target.pos.x - s.pos.x, target.pos.y - s.pos.y, target.pos.z - s.pos.z)),
      hpFraction: Math.max(0, target.hp / target.maxHp),
      locked: s.locked
    }
  }

  private waypointInfo(state: GameState): WaypointScreenInfo | null {
    const s = state.ship
    if (!s.alive || state.phase === 'ready' || state.phase === 'gameOver') return null
    const m = state.mission
    let point: Vec3 | null = null
    let label = ''
    if (m.def.objective === 'survey' && m.checkpointIndex < m.checkpoints.length) {
      point = m.checkpoints[m.checkpointIndex]
      label = `CHECKPOINT ${m.checkpointIndex + 1}`
    } else if (m.def.objective === 'defend' && state.beacon) {
      point = v3(state.beacon.pos.x, BEACON_HEIGHT * 0.6, state.beacon.pos.z)
      label = state.beacon.name
    } else if (m.crews.some((c) => !c.aboard)) {
      const away = (p: Vec3): number => Math.hypot(p.x - s.pos.x, p.z - s.pos.z)
      point = m.crews.filter((c) => !c.aboard).map((c) => c.pos).reduce((a, b) => (away(b) < away(a) ? b : a))
      if (away(point) < RESCUE_RADIUS) return null // close enough to see them, so don't cover them up
      label = 'CREW'
    } else if (m.def.objective === 'escort') {
      const lead = state.enemies.find((e) => e.kind === 'bus' && e.hp > 0)
      if (lead) {
        point = lead.pos
        label = 'BUS'
      }
    }
    if (!point) {
      // Otherwise: the nearest objective hostile, unless it's already bracketed as the target.
      let best = Infinity
      for (const e of state.enemies) {
        if (!e.objective || e.hp <= 0 || e.id === s.targetId) continue
        const d = (e.pos.x - s.pos.x) ** 2 + (e.pos.z - s.pos.z) ** 2
        if (d < best) {
          best = d
          point = e.pos
          label = e.kind === 'charger' ? 'CHARGER' : e.kind === 'hauler' ? 'HAULER' : e.kind === 'tower' ? 'TOWER' : 'MACHINE'
        }
      }
    }
    if (!point) return null
    tmp.set(point.x, point.y, point.z).project(this.camera)
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    const onScreen = tmp.z < 1 && Math.abs(tmp.x) <= 0.95 && Math.abs(tmp.y) <= 0.95
    const sx = tmp.z < 1 ? tmp.x : -tmp.x
    const sy = tmp.z < 1 ? tmp.y : -tmp.y
    return {
      x: ((sx + 1) / 2) * w,
      y: ((1 - sy) / 2) * h,
      onScreen,
      distance: Math.round(Math.hypot(point.x - s.pos.x, point.y - s.pos.y, point.z - s.pos.z)),
      label
    }
  }

  dispose(): void {
    for (const m of this.checkpointMeshes) disposeObject(m, true)
    for (const p of this.particles) p.sprite.material.dispose()
    for (const b of this.blobs) b.material.dispose()
    this.scene.traverse((o) => disposeObject(o))
    for (const d of this.disposables) d.dispose()
    this.world?.dispose()
    this.sky.dispose()
    this.sun.dispose()
    this.glow.dispose()
    this.composer.dispose()
    this.renderer.dispose()
  }
}

function disposeObject(obj: THREE.Object3D, materials = false): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.geometry && !isShared(m.geometry)) m.geometry.dispose()
    if (materials && m.material) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose()
  })
}

// Projectile geometries are shared module-level singletons; everything else is per-object.
const isShared = (g: THREE.BufferGeometry): boolean => g.userData.shared === true
