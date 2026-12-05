import * as THREE from 'three'
import type { SkyWardenEngine } from '../engine/SkyWardenEngine'
import { BEACON_HEIGHT } from '../engine/SkyWardenEngine'
import { mulberry32 } from '../engine/rng'
import type { Building, City } from '../engine/city'
import type { GameEvent, GameState } from '../engine/types'
import { CITY_HALF, DOME_CEILING, GRID_BLOCKS } from '../engine/constants'
import { add, forwardFromYaw, scale, v3 } from '../engine/vec3'
import type { Vec3 } from '../engine/vec3'
import { buildBeacon, buildEnemy, buildGunship, buildPickup, buildProjectile } from './models'
import { glowTexture, roadTexture, windowTexture } from './textures'

interface Particle {
  sprite: THREE.Sprite
  vel: THREE.Vector3
  life: number
  maxLife: number
  grow: number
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

const FOG_COLOR = 0x070b18
const tmp = new THREE.Vector3()

/** Three.js view of the engine state. Owns the WebGL context; call dispose() when done. */
export class SceneRenderer {
  readonly renderer: THREE.WebGLRenderer
  readonly camera: THREE.PerspectiveCamera
  private scene = new THREE.Scene()
  private ship = buildGunship()
  private enemyMeshes = new Map<number, THREE.Group>()
  private projectileMeshes = new Map<number, THREE.Mesh>()
  private pickupMeshes = new Map<number, THREE.Group>()
  private beacon = buildBeacon(BEACON_HEIGHT)
  private particles: Particle[] = []
  private glow = glowTexture()
  private roofLights!: THREE.Points
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private camInit = false
  private disposables: { dispose(): void }[] = []

  constructor(
    private canvas: HTMLCanvasElement,
    private engine: SkyWardenEngine
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(FOG_COLOR)
    this.camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.5, 2600)
    this.scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0019)

    this.scene.add(new THREE.HemisphereLight(0x6f88c8, 0x10121a, 1.4))
    const moon = new THREE.DirectionalLight(0xa8c4ff, 1.1)
    moon.position.set(0.4, 1, 0.3)
    this.scene.add(moon)

    this.buildCity(engine.city)
    this.buildDome()
    this.scene.add(this.ship.group)
    this.beacon.group.visible = false
    this.scene.add(this.beacon.group)
  }

  // ------------------------------------------------------------ static world

  private buildCity(city: City): void {
    const rng = mulberry32(7)
    const tex = windowTexture(rng)
    const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true })
    const geo = cityGeometry(city.buildings)
    const mesh = new THREE.Mesh(geo, mat)
    this.scene.add(mesh)
    this.disposables.push(tex, mat, geo)

    // Ground: the road grid exactly covers the city; a plain apron surrounds it.
    const road = roadTexture()
    road.repeat.set(GRID_BLOCKS, GRID_BLOCKS)
    const groundGeo = new THREE.PlaneGeometry(CITY_HALF * 2, CITY_HALF * 2)
    const ground = new THREE.Mesh(groundGeo, new THREE.MeshBasicMaterial({ map: road }))
    ground.rotation.x = -Math.PI / 2
    this.scene.add(ground)
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(CITY_HALF * 5, CITY_HALF * 5), new THREE.MeshBasicMaterial({ color: 0x0b0d14 }))
    apron.rotation.x = -Math.PI / 2
    apron.position.y = -0.2
    this.scene.add(apron)
    this.disposables.push(road, groundGeo)

    // Blinking aviation lights on the tallest towers.
    const tall = city.buildings.filter((b) => b.height > 150)
    const pts = new Float32Array(tall.length * 3)
    tall.forEach((b, i) => {
      pts[i * 3] = (b.minX + b.maxX) / 2
      pts[i * 3 + 1] = b.height + 1.5
      pts[i * 3 + 2] = (b.minZ + b.maxZ) / 2
    })
    const lightGeo = new THREE.BufferGeometry()
    lightGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3))
    this.roofLights = new THREE.Points(
      lightGeo,
      new THREE.PointsMaterial({ color: 0xff3030, size: 6, map: this.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    )
    this.scene.add(this.roofLights)
    this.disposables.push(lightGeo)
  }

  private buildDome(): void {
    const r = CITY_HALF * 1.45
    const geo = new THREE.SphereGeometry(r, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2)
    const wire = new THREE.LineSegments(
      new THREE.WireframeGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x3ad0ff, transparent: true, opacity: 0.18, fog: false })
    )
    wire.scale.y = (DOME_CEILING + 120) / r
    this.scene.add(wire)
    this.disposables.push(geo)
  }

  // ------------------------------------------------------------ per frame

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix()
  }

  render(dt: number): TargetScreenInfo | null {
    const state = this.engine.getState()
    this.spawnEffects(this.engine.getEvents())
    this.syncShip(state)
    this.syncEnemies(state)
    this.syncProjectiles(state)
    this.syncPickups(state)
    this.syncBeacon(state)
    this.updateParticles(dt)
    this.updateCamera(state, dt)
    ;(this.roofLights.material as THREE.PointsMaterial).opacity = Math.sin(state.time * 3) > 0 ? 1 : 0.15
    this.renderer.render(this.scene, this.camera)
    return this.targetInfo(state)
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
    const flicker = 0.75 + Math.random() * 0.25
    for (const t of this.ship.thrusters) (t.material as THREE.MeshBasicMaterial).opacity = flicker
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
      } else {
        mesh.rotation.y = e.yaw
      }
      if (e.kind === 'drone') mesh.children[1].rotation.z = state.time * 4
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
      } else if (ev.type === 'spark') {
        for (let i = 0; i < 4; i++) {
          const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(60)
          this.addParticle(ev.pos, 0xfff0a0, 1.5, 0.25, vel, 0)
        }
      }
    }
  }

  private addParticle(pos: Vec3, color: number, size: number, life: number, vel: THREE.Vector3, grow: number): void {
    if (this.particles.length > 600) return
    const mat = new THREE.SpriteMaterial({ map: this.glow, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    const sprite = new THREE.Sprite(mat)
    sprite.position.set(pos.x, pos.y, pos.z)
    sprite.scale.setScalar(size)
    this.scene.add(sprite)
    this.particles.push({ sprite, vel, life, maxLife: life, grow })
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
      p.sprite.material.opacity = p.life / p.maxLife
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

  dispose(): void {
    for (const p of this.particles) p.sprite.material.dispose()
    this.scene.traverse((o) => disposeObject(o))
    for (const d of this.disposables) d.dispose()
    this.glow.dispose()
    this.renderer.dispose()
  }
}

function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.geometry && !isShared(m.geometry)) m.geometry.dispose()
  })
}

// Projectile geometries are shared module-level singletons; everything else is per-object.
const isShared = (g: THREE.BufferGeometry): boolean => g.userData.shared === true

/**
 * All buildings as one mesh. Side faces get UVs in window-units so the facade texture tiles at a
 * constant size whatever the tower's dimensions; roofs sample the dark bottom row.
 */
export function cityGeometry(buildings: Building[]): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const WIN = 4 // world units per window cell
  const color = new THREE.Color()

  const quad = (a: number[], b: number[], c: number[], d: number[], uv: number[][], shade: number): void => {
    for (const idx of [0, 1, 2, 0, 2, 3]) {
      const p = [a, b, c, d][idx]
      positions.push(p[0], p[1], p[2])
      uvs.push(uv[idx][0], uv[idx][1])
      colors.push(color.r * shade, color.g * shade, color.b * shade)
    }
  }

  for (const b of buildings) {
    color.setHSL(0.55 + b.hue * 0.5, 0.35, 0.72)
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, height: h } = b
    const u = (len: number): number => len / (WIN * 8)
    const vTop = h / (WIN * 8)
    const sides: [number[], number[], number[], number[], number, number][] = [
      [[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], u(x1 - x0), 1], // +z
      [[x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], u(x1 - x0), 0.75], // -z
      [[x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], u(z1 - z0), 0.9], // +x
      [[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], u(z1 - z0), 0.65] // -x
    ]
    for (const [a, bb, c, d, uLen, shade] of sides) {
      quad(a, bb, c, d, [[0, 0], [uLen, 0], [uLen, vTop], [0, vTop]], shade)
    }
    const roofUv = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]]
    quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], roofUv, 0.35)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geo
}
