import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { SkyWardenEngine } from '../engine/SkyWardenEngine'
import { BEACON_HEIGHT } from '../engine/SkyWardenEngine'
import type { City } from '../engine/city'
import type { GameEvent, GameState } from '../engine/types'
import { CHECKPOINT_RADIUS, CITY_HALF, DOME_CEILING } from '../engine/constants'
import { add, forwardFromYaw, scale, v3 } from '../engine/vec3'
import type { Vec3 } from '../engine/vec3'
import { mulberry32 } from '../engine/rng'
import { buildBeacon, buildCheckpoint, buildEnemy, buildGunship, buildPickup, buildProjectile } from './models'
import { glowTexture, planetTexture } from './textures'
import { CityWorld } from './world'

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
  private ship = buildGunship()
  private enemyMeshes = new Map<number, THREE.Group>()
  private projectileMeshes = new Map<number, THREE.Mesh>()
  private pickupMeshes = new Map<number, THREE.Group>()
  private beacon = buildBeacon(BEACON_HEIGHT)
  private dome = new THREE.Group()
  private space = new THREE.Group() // planet and the stars below the horizon, for the open shipyard
  private checkpointMeshes: THREE.Group[] = []
  private checkpointSource: Vec3[] | null = null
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
    private engine: SkyWardenEngine
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    this.camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.5, 3200)
    this.fog = new THREE.FogExp2(0x000000, 0.002)
    this.scene.fog = this.fog

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1)
    this.scene.add(this.hemi)
    const moon = new THREE.DirectionalLight(0x9fb4ff, 0.45)
    moon.position.set(0.4, 1, 0.3)
    this.scene.add(moon)

    this.buildDome()
    this.buildStars()
    this.buildSpace()
    this.scene.add(this.ship.group)
    this.beacon.group.visible = false
    this.scene.add(this.beacon.group)

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.55, 0.78)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.syncWorld()
  }

  // ------------------------------------------------------------ static world

  /** Build (or rebuild, after a district change) the city scenery and its lighting mood. */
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
    this.scene.background = new THREE.Color(t.fog)
    this.hemi.color.setHex(t.hemiSky)
    this.hemi.groundColor.setHex(t.hemiGround)
    this.hemi.intensity = t.hemiIntensity
    this.dome.visible = t.dome
    this.space.visible = !t.dome
  }

  /** The dome: a lattice of steel ribs and rings, with lamps along the lowest ring. */
  private buildDome(): void {
    const r = CITY_HALF * 1.45
    const squash = (DOME_CEILING + 120) / r
    const ribs: THREE.BufferGeometry[] = []
    const ribCount = 28
    for (let i = 0; i < ribCount; i++) {
      const a = (i / ribCount) * Math.PI * 2
      const pts: THREE.Vector3[] = []
      for (let k = 0; k <= 24; k++) {
        const t = (k / 24) * (Math.PI / 2)
        pts.push(new THREE.Vector3(Math.cos(a) * Math.cos(t) * r, Math.sin(t) * r * squash, Math.sin(a) * Math.cos(t) * r))
      }
      ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 3.2, 5, false))
    }
    for (const lat of [0.12, 0.32, 0.55, 0.8]) {
      const rr = Math.cos(lat * (Math.PI / 2)) * r
      const y = Math.sin(lat * (Math.PI / 2)) * r * squash
      ribs.push(new THREE.TorusGeometry(rr, 2.6, 5, 96).rotateX(Math.PI / 2).translate(0, y, 0))
    }
    const geos = ribs
    const frame = new THREE.Group()
    const mat = new THREE.MeshLambertMaterial({ color: 0x3c4250, emissive: 0x0c1018 })
    for (const g of geos) frame.add(new THREE.Mesh(g, mat))
    this.disposables.push(mat, ...geos)
    this.dome.add(frame)
    this.scene.add(this.dome)

    // Faint glass skin so the dome reads as a surface, not just a cage.
    const glassGeo = new THREE.SphereGeometry(r, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, squash, 1)
    const glassMat = new THREE.MeshBasicMaterial({ color: 0x6fa8d8, transparent: true, opacity: 0.05, side: THREE.BackSide, depthWrite: false })
    this.dome.add(new THREE.Mesh(glassGeo, glassMat))
    this.disposables.push(glassGeo, glassMat)

    // Ring of lamps around the base of the dome.
    const lamps: number[] = []
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2
      const lat = 0.12 * (Math.PI / 2)
      lamps.push(Math.cos(a) * Math.cos(lat) * r, Math.sin(lat) * r * squash - 4, Math.sin(a) * Math.cos(lat) * r)
    }
    const lampGeo = new THREE.BufferGeometry()
    lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3))
    const lampMat = new THREE.PointsMaterial({ color: new THREE.Color(0xbfe6ff).multiplyScalar(1.8), size: 9, map: this.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    this.dome.add(new THREE.Points(lampGeo, lampMat))
    this.disposables.push(lampGeo, lampMat)
  }

  /** The shipyard hangs in open space over an ocean planet; stars fill the sky below the deck too. */
  private buildSpace(): void {
    const rng = mulberry32(7)
    const radius = 1300
    const tex = planetTexture(rng)
    const geo = new THREE.SphereGeometry(radius, 64, 32)
    const mat = new THREE.MeshLambertMaterial({ map: tex, fog: false, emissive: 0x050a14 })
    const planet = new THREE.Mesh(geo, mat)
    planet.position.set(-1500, -900, -2400)
    planet.rotation.set(0.35, 0.8, 0.15)
    this.space.add(planet)
    const haloMat = new THREE.SpriteMaterial({ map: this.glow, color: 0x4aa0ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    const halo = new THREE.Sprite(haloMat)
    halo.position.copy(planet.position)
    halo.scale.setScalar(radius * 2.5)
    this.space.add(halo)
    const pos: number[] = []
    for (let i = 0; i < 1400; i++) {
      const a = rng() * Math.PI * 2
      const elev = Math.asin(-1 + rng() * 1.2)
      const d = 2900
      pos.push(Math.cos(a) * Math.cos(elev) * d, Math.sin(elev) * d, Math.sin(a) * Math.cos(elev) * d)
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })
    this.space.add(new THREE.Points(starGeo, starMat))
    this.disposables.push(tex, geo, mat, haloMat, starGeo, starMat)
    this.space.visible = false
    this.scene.add(this.space)
  }

  /** Stars beyond the dome; unfogged so they show through the smog straight overhead. */
  private buildStars(): void {
    const pos: number[] = []
    for (let i = 0; i < 1800; i++) {
      const u = Math.random()
      const a = Math.random() * Math.PI * 2
      const elev = Math.asin(0.15 + u * 0.85)
      const d = 2900
      pos.push(Math.cos(a) * Math.cos(elev) * d, Math.sin(elev) * d, Math.sin(a) * Math.cos(elev) * d)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })
    this.scene.add(new THREE.Points(geo, mat))
    this.disposables.push(geo, mat)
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
    this.syncProjectiles(state)
    this.syncPickups(state)
    this.syncBeacon(state)
    this.syncCheckpoints(state)
    this.emitSmoke(dt)
    this.updateParticles(dt)
    this.updateCamera(state, dt)
    this.world?.update(state.time)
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
    const blink = Math.floor(state.time * 6) % 2 === 0
    this.ship.lights[0].visible = blink
    this.ship.lights[1].visible = !blink
    this.ship.strobe.visible = state.time % 1.2 < 0.08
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
      if (e.kind === 'turret') {
        const head = mesh.getObjectByName('head')
        if (head) head.rotation.y = e.yaw
      } else if (e.kind !== 'depot') {
        mesh.rotation.y = e.yaw
      }
      if (e.kind === 'drone') mesh.children[1].rotation.z = state.time * 4
      if (e.kind === 'tank') {
        // The hull follows the road; the turret tracks the gunship.
        const head = mesh.getObjectByName('head')
        const aim = Math.atan2(-(state.ship.pos.x - e.pos.x), -(state.ship.pos.z - e.pos.z))
        if (head) head.rotation.y = aim - e.yaw
      }
      if (e.kind === 'depot') {
        const lamp = mesh.getObjectByName('lamp')
        if (lamp) lamp.visible = (state.time + e.id * 0.37) % 1 < 0.5
      }
    }
    this.prune(this.enemyMeshes, seen)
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
      if (p.kind === 'missile' && Math.random() < 0.8) this.addParticle(p.pos, 0xbfc8d8, 2.5, 0.6, new THREE.Vector3(), 2)
      if (p.kind === 'rocket' && Math.random() < 0.8) this.addParticle(p.pos, 0xff9a50, 3, 0.5, new THREE.Vector3(), 3)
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

  /** Patrol rings: the next one bright and pulsing, the one after faint, the rest hidden. */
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
          const color = Math.random() < 0.5 ? 0xff9a3a : 0xffd060
          this.addParticle(ev.pos, color, (3 + Math.random() * 4) * ev.size, 0.6 + Math.random() * 0.6, vel, 6)
        }
      } else if (ev.type === 'checkpoint') {
        const passed = this.engine.getState().mission
        const cp = passed.checkpoints[passed.checkpointIndex - 1]
        if (cp) {
          for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2
            this.addParticle(cp, 0x6af0ff, 4, 0.7, new THREE.Vector3(Math.cos(a) * 40, Math.sin(a) * 40, 0), 4)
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

  private addParticle(pos: Vec3, color: number, size: number, life: number, vel: THREE.Vector3, grow: number, smoke = false): void {
    if (this.particles.length > MAX_PARTICLES) return
    const mat = new THREE.SpriteMaterial({
      map: this.glow,
      color,
      transparent: true,
      blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
      opacity: smoke ? 0.35 : 1
    })
    const sprite = new THREE.Sprite(mat)
    sprite.position.set(pos.x, pos.y, pos.z)
    sprite.scale.setScalar(size)
    this.scene.add(sprite)
    this.particles.push({ sprite, vel, life, maxLife: life, grow, fade: smoke ? 0.35 : 1 })
  }

  /** Smoke drifting up from smokestacks near the camera, plus a trail behind burning wrecks. */
  private emitSmoke(dt: number): void {
    this.smokeTimer -= dt
    if (this.smokeTimer > 0 || !this.world) return
    this.smokeTimer = 0.12
    for (const top of this.world.stackTops) {
      if (top.distanceTo(this.camera.position) > 900) continue
      const vel = new THREE.Vector3(6 + Math.random() * 4, 9 + Math.random() * 5, 2 + Math.random() * 3)
      this.addParticle(top, 0x4a4038, 8, 5, vel, 9, true)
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

  /** Chase camera that eases behind the gunship and pulls in rather than clip through towers. */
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
    if (m.def.objective === 'patrol' && m.checkpointIndex < m.checkpoints.length) {
      point = m.checkpoints[m.checkpointIndex]
      label = `CHECKPOINT ${m.checkpointIndex + 1}`
    } else if (m.def.objective === 'defend' && state.beacon) {
      point = v3(state.beacon.pos.x, BEACON_HEIGHT * 0.6, state.beacon.pos.z)
      label = state.beacon.name
    } else if (m.def.objective === 'escort') {
      const lead = state.enemies.find((e) => e.kind === 'convoy')
      if (lead) {
        point = lead.pos
        label = 'CONVOY'
      }
    }
    if (!point) {
      // Otherwise: the nearest objective hostile, unless it's already bracketed as the target.
      let best = Infinity
      for (const e of state.enemies) {
        if (!e.objective || e.id === s.targetId) continue
        const d = (e.pos.x - s.pos.x) ** 2 + (e.pos.z - s.pos.z) ** 2
        if (d < best) {
          best = d
          point = e.pos
          label = e.kind === 'depot' ? 'DEPOT' : e.kind === 'runner' ? 'RUNNER' : e.kind === 'carrier' ? 'CARRIER' : 'HOSTILE'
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
    this.scene.traverse((o) => disposeObject(o))
    for (const d of this.disposables) d.dispose()
    this.world?.dispose()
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
