import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { EnemyKind, PickupKind, ProjectileKind } from '../engine/types'
import { TOWER_CORE_Y, TOWER_HEIGHT, TOWER_ROOM_BASE } from '../engine/constants'
import { PAINT } from './palette'
import { glowTexture } from './textures'

const basic = (color: number, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, ...extra })
const lambert = (color: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color })

// Shared by every model, so they're never disposed with one.
const WHITE = lambert(PAINT.white)
const ORANGE = lambert(PAINT.orange)
const MACHINE = lambert(PAINT.machine)
const HAZARD = lambert(PAINT.hazard)
const ALERT = basic(PAINT.alert)
const AMBER = basic(PAINT.amber)
const RUBBER = lambert(0x24272b)
const STEEL = lambert(0x8b9298)
const GLASS = new THREE.MeshPhongMaterial({ color: 0x27475c, specular: 0xbfe0f0, shininess: 80 })
const CARTON = lambert(0xc89a62)
const COPPER = lambert(0xc07a3e)
const HEADLAMP = basic(0xfff6d0)
const TAIL_LAMP = basic(0xc01f28)
const JET = basic(0xffb066)
const NAV_GREEN = basic(0x20d060)
const DENIM = lambert(0x3c5a7a)
const SKIN_LIGHT = lambert(0xe6b896)
const SKIN_MID = lambert(0xb07a52)
const SKIN_DARK = lambert(0x6e4a34)
const TANK = lambert(0x9fb56a)
const TEAL = lambert(0x4f8f8a)
const SHAFT = lambert(0x7d8388)
const DISH = new THREE.MeshLambertMaterial({ color: 0xc9cdd0, side: THREE.DoubleSide })

/** Collects simple shapes and joins the ones that share a paint, so a model is only a few draw calls. */
class Kit {
  readonly group = new THREE.Group()
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>()

  add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): this {
    const flat = geo.index ? geo.toNonIndexed() : geo
    if (flat !== geo) geo.dispose()
    const list = this.parts.get(mat) ?? []
    list.push(flat.translate(x, y, z))
    this.parts.set(mat, list)
    return this
  }

  box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z)
  }

  /** A band of slanted yellow stripes across a face that looks along z. */
  stripes(w: number, h: number, x: number, y: number, z: number, count: number): this {
    const step = w / count
    for (let i = 0; i < count; i++) {
      const slab = new THREE.BoxGeometry(step * 0.5, h, 0.12)
      slab.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, (step * 0.4) / h, 0, 0, 0))
      this.add(slab, HAZARD, x - w / 2 + step * (i + 0.5), y, z)
    }
    return this
  }

  wheels(xs: number[], y: number, zs: number[], r: number): this {
    for (const x of xs) for (const z of zs) this.add(new THREE.CylinderGeometry(r, r, 0.7, 10).rotateZ(Math.PI / 2), RUBBER, x, y, z)
    return this
  }

  /** Join the shapes. Give parts that move, blink or hide a name the renderer can look up. */
  build(name = ''): THREE.Group {
    for (const [mat, geos] of this.parts) {
      this.group.add(new THREE.Mesh(mergeGeometries(geos), mat))
      for (const g of geos) g.dispose()
    }
    this.parts.clear()
    this.group.name = name
    return this.group
  }
}

/** Flat spinning blades. The renderer turns every part called "rotor". */
function rotor(radius: number, blades: number): THREE.Group {
  const kit = new Kit()
  for (let k = 0; k < blades; k++) {
    kit.add(new THREE.BoxGeometry(radius, 0.1, 0.45).translate(radius / 2, 0, 0).rotateY((k / blades) * Math.PI * 2), STEEL)
  }
  return kit.add(new THREE.CylinderGeometry(0.35, 0.35, 0.5, 8), RUBBER).build('rotor')
}

/** Amber lamps at a vehicle's corners, hidden until it breaks down. */
function hazardLights(x: number, y: number, z: number): THREE.Group {
  const kit = new Kit()
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.9, 0.9, 0.5, AMBER, sx * x, y, sz * z)
  const g = kit.build('hazard')
  g.visible = false
  return g
}

export interface RepairCraftModel {
  group: THREE.Group
  beacon: THREE.Object3D // the amber light on the roof, turned by the renderer
  thrusters: THREE.Mesh[]
  fans: THREE.Object3D[]
}

/**
 * The player's repair craft: a stubby white hull with orange stripes, a wraparound canopy, two
 * ducted lift fans on stub wings and a turning amber beacon. Faces -z.
 */
export function buildRepairCraft(): RepairCraftModel {
  const kit = new Kit()
  // Hull: a tapered nose section and a deeper rear body.
  kit.add(new THREE.CylinderGeometry(0.9, 1.8, 4.2, 6).rotateX(-Math.PI / 2).scale(1.25, 0.8, 1), WHITE, 0, -0.1, -3.6)
  kit.box(3.4, 2.2, 5.2, WHITE, 0, 0, 0.4)
  kit.box(3.5, 0.45, 5.3, ORANGE, 0, -0.45, 0.4) // belly stripe
  kit.box(1, 0.1, 3, ORANGE, 0, 1.12, 1.9) // roof stripe
  kit.box(2.2, 1.4, 3.6, WHITE, 0, 0.1, 4.4) // tail boom
  kit.box(2.26, 0.4, 1, ORANGE, 0, 0.3, 5.3)
  kit.box(1.4, 0.9, 1.6, RUBBER, 0, -1.4, -1.2) // tool pod
  kit.box(0.4, 0.4, 2.4, RUBBER, 0, -1.1, -4.6) // rivet gun
  kit.add(new THREE.SphereGeometry(1.55, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1.9), GLASS, 0, 0.95, -1.6)
  const thrusters: THREE.Mesh[] = []
  const fans: THREE.Object3D[] = []
  for (const side of [-1, 1]) {
    kit.box(2.4, 0.35, 2.2, WHITE, side * 2.6, 0.2, 0.6) // stub wing
    kit.box(0.6, 0.4, 2.3, ORANGE, side * 2.2, 0.2, 0.6)
    kit.add(new THREE.TorusGeometry(1.55, 0.32, 8, 24).rotateX(Math.PI / 2), WHITE, side * 4.1, 0.2, 0.6)
    kit.add(new THREE.BoxGeometry(0.22, 1.9, 1.7).rotateZ(side * 0.4), ORANGE, side * 0.85, 1.2, 5.6) // tail fins
    // nav lights: red to port (left), green to starboard (right)
    kit.box(0.35, 0.35, 0.35, side < 0 ? TAIL_LAMP : NAV_GREEN, side * 5.95, 0.2, 0.6)
    const fan = rotor(1.4, 5)
    fan.position.set(side * 4.1, 0.2, 0.6)
    fans.push(fan)
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20), basic(0x7ad7ff, { transparent: true, opacity: 0.9, side: THREE.DoubleSide }))
    glow.rotation.x = Math.PI / 2
    glow.position.set(side * 4.1, -0.25, 0.6)
    thrusters.push(glow)
  }
  const group = kit.build()
  // A shutter on one side makes the lamp seem to sweep round.
  const beacon = new Kit().add(new THREE.CylinderGeometry(0.26, 0.32, 0.45, 10), AMBER).box(0.6, 0.46, 0.12, RUBBER, 0, 0, 0.28).build('beacon')
  beacon.position.set(0, 1.35, 2.2)
  group.add(beacon, ...fans, ...thrusters)
  return { group, beacon, thrusters, fans }
}

const MODELS: Record<EnemyKind, (hue: number) => THREE.Group> = {
  /** Inspection drone: a camera ball slung inside a rotor ring. */
  drone: () => {
    const kit = new Kit()
    kit.add(new THREE.SphereGeometry(2.3, 14, 10), MACHINE)
    kit.add(new THREE.CylinderGeometry(1.3, 1.5, 1, 14).rotateX(Math.PI / 2), RUBBER, 0, 0, -2)
    kit.add(new THREE.SphereGeometry(0.95, 10, 8), ALERT, 0, 0, -2.3)
    kit.add(new THREE.TorusGeometry(4.6, 0.45, 6, 28).rotateX(Math.PI / 2), MACHINE, 0, 0.6, 0)
    for (let k = 0; k < 8; k++) kit.add(new THREE.BoxGeometry(1.3, 1, 1).translate(0, 0, 4.6).rotateY((k / 8) * Math.PI * 2), HAZARD, 0, 0.6, 0)
    const g = kit.build()
    const blades = rotor(4.2, 4)
    blades.position.y = 2.6
    g.add(blades)
    return g
  },

  /** Courier: a slim delivery wedge with a parcel strapped underneath. */
  courier: () => {
    const kit = new Kit()
    kit.add(new THREE.ConeGeometry(2.3, 9.5, 4).rotateY(Math.PI / 4).rotateX(-Math.PI / 2).scale(1, 0.55, 1), MACHINE)
    kit.box(10, 0.3, 2.4, MACHINE, 0, 0.1, 2)
    for (const s of [-1, 1]) {
      kit.box(1.4, 0.4, 2.5, HAZARD, s * 4.4, 0.1, 2)
      kit.box(0.3, 1.6, 1.6, MACHINE, s * 1.2, 0.9, 4)
      kit.box(0.8, 0.5, 0.3, JET, s * 0.9, 0, 4.85)
    }
    kit.box(2.6, 1.6, 3.2, CARTON, 0, -1.4, 1.4).box(0.5, 1.7, 3.3, HAZARD, 0, -1.4, 1.4)
    kit.box(1, 0.7, 0.8, ALERT, 0, 0.3, -3.6)
    return kit.build()
  },

  /** Lifter: a flying crane with a rotor on each side, a hook below and rivet rockets. */
  lifter: () => {
    const kit = new Kit()
    kit.box(4.6, 3, 11, MACHINE)
    kit.box(3.8, 1.6, 3.4, RUBBER, 0, 1.9, -3)
    kit.box(4.2, 0.7, 0.4, ALERT, 0, 0.6, -5.6) // the eye
    kit.stripes(4.6, 1.1, 0, -0.8, -5.56, 5).stripes(4.6, 1.1, 0, -0.8, 5.56, 5)
    kit.box(0.25, 4.4, 0.25, STEEL, 0, -3.4, 0.5)
    kit.add(new THREE.TorusGeometry(0.9, 0.26, 6, 14, Math.PI * 1.5), HAZARD, 0, -6.4, 0.5)
    const g = kit.group
    for (const s of [-1, 1]) {
      kit.box(5, 0.7, 1.6, MACHINE, s * 4, 1, 0.5).box(1, 0.8, 1.7, HAZARD, s * 3.4, 1, 0.5)
      kit.add(new THREE.TorusGeometry(2.7, 0.35, 6, 20).rotateX(Math.PI / 2), MACHINE, s * 6.6, 1.2, 0.5)
      kit.box(1.2, 1.2, 3.4, RUBBER, s * 3.1, -1.4, -2.4)
      for (const dx of [-0.3, 0.3]) kit.box(0.4, 0.4, 0.2, HAZARD, s * 3.1 + dx, -1.4, -4.2)
      const blades = rotor(2.6, 4)
      blades.position.set(s * 6.6, 1.3, 0.5)
      g.add(blades)
    }
    return kit.build()
  },

  /** Sprayer: a crop-dusting wing with a tank on its back and a row of nozzles behind. */
  sprayer: () => {
    const kit = new Kit()
    kit.add(new THREE.CylinderGeometry(0.5, 9.5, 1.6, 3, 1).rotateY(Math.PI).scale(1, 1, 1.15), MACHINE, 0, 0, 1)
    kit.box(3, 2.2, 8.4, MACHINE, 0, 0.6, 0.6)
    kit.add(new THREE.CylinderGeometry(1.5, 1.5, 5.4, 12).rotateX(Math.PI / 2), TANK, 0, 2, 2)
    for (const z of [0.6, 3.4]) kit.add(new THREE.CylinderGeometry(1.58, 1.58, 0.5, 12).rotateX(Math.PI / 2), HAZARD, 0, 2, z)
    kit.box(18.6, 0.3, 0.3, STEEL, 0, -0.6, 7)
    for (let i = -4; i <= 4; i++) kit.add(new THREE.ConeGeometry(0.42, 1, 6), HAZARD, i * 2.2, -1.2, 7)
    kit.box(1.8, 0.7, 0.8, ALERT, 0, 1, -3.8)
    return kit.build()
  },

  /** Welding arm: a jointed arm on a plate bolted to the roof. The whole arm turns to face you. */
  weldingArm: () => {
    const base = new Kit()
    base.add(new THREE.CylinderGeometry(4, 4.4, 1, 12), STEEL, 0, -0.8, 0).add(new THREE.CylinderGeometry(3, 3.5, 1.6, 12), MACHINE)
    for (let k = 0; k < 6; k++) base.add(new THREE.BoxGeometry(0.7, 0.6, 0.7).translate(0, 0, 3.7).rotateY((k / 6) * Math.PI * 2), HAZARD)
    const arm = new Kit()
    arm.add(new THREE.CylinderGeometry(1.9, 2.2, 2, 10), MACHINE, 0, 1.6, 0)
    arm.add(new THREE.BoxGeometry(1.5, 6, 1.7).translate(0, 3, 0).rotateX(0.5), MACHINE, 0, 2, 0.4)
    arm.add(new THREE.SphereGeometry(1.3, 10, 8), HAZARD, 0, 7.2, 3.2)
    arm.add(new THREE.BoxGeometry(1.2, 1.2, 7.4).translate(0, 0, -3.7).rotateX(-0.42), MACHINE, 0, 7.2, 3.2)
    arm.add(new THREE.BoxGeometry(1.35, 1.35, 1).translate(0, 0, -3).rotateX(-0.42), HAZARD, 0, 7.2, 3.2)
    arm.add(new THREE.BoxGeometry(1.35, 1.35, 1).translate(0, 0, -5).rotateX(-0.42), HAZARD, 0, 7.2, 3.2)
    arm.box(1, 1, 1.4, STEEL, 0, 4.1, -4).box(0.8, 0.8, 0.9, ALERT, 0, 4.1, -5)
    const g = base.build()
    g.add(arm.build('head'))
    return g
  },

  /** Hauler: a driverless flatbed. There's a sensor block where the cab should be, and crates behind. */
  hauler: () => {
    const kit = new Kit()
    kit.box(4, 1, 9.4, MACHINE, 0, -0.5, 0).box(3.8, 1.5, 1.8, MACHINE, 0, 0.7, -3.6)
    kit.box(3.2, 0.5, 0.3, ALERT, 0, 1, -4.6)
    kit.stripes(4, 0.8, 0, -0.5, -4.76, 5).stripes(4, 0.8, 0, -0.5, 4.76, 5)
    kit.box(3.4, 2.4, 2.8, CARTON, 0, 1.2, -0.9).box(3.4, 1.9, 2.6, TEAL, 0, 0.95, 2.6)
    kit.wheels([-2, 2], -1.1, [-3.2, 1.6, 3.6], 0.9)
    return kit.build()
  },

  /** Crusher: a driverless bulldozer with a wide blade. Its rivet gun follows you. */
  crusher: () => {
    const kit = new Kit()
    kit.box(3.6, 2, 7, MACHINE, 0, 0.6, 0.6).box(3, 1, 3, RUBBER, 0, 2, 2)
    for (const s of [-1, 1]) kit.box(1.4, 1.8, 7.6, RUBBER, s * 2.5, -0.3, 0.6)
    kit.box(7.4, 2.8, 0.7, STEEL, 0, 0.1, -4.4).stripes(7.2, 1.2, 0, 0.8, -4.8, 7)
    for (const s of [-1, 1]) kit.box(0.5, 0.5, 2.4, HAZARD, s * 2, 0, -3.2)
    const g = kit.build()
    g.add(new Kit().box(2.2, 1.2, 2.2, MACHINE, 0, 2.2, -0.4).box(0.5, 0.5, 3.4, RUBBER, 0, 2.3, -2.8).box(1.5, 0.45, 0.2, ALERT, 0, 2.6, -1.6).build('head'))
    return g
  },

  /** Charger: a bank of batteries round a copper coil. The lamp on top blinks. */
  charger: () => {
    const kit = new Kit()
    kit.box(13, 1, 13, STEEL, 0, -3.5, 0)
    for (const x of [-4.4, 4.4]) {
      for (const z of [-4, 0, 4]) kit.box(3.2, 4.4, 3, MACHINE, x, -0.8, z).box(3.3, 0.5, 3.1, HAZARD, x, 1, z)
    }
    kit.add(new THREE.CylinderGeometry(1.1, 1.3, 6.4, 10), MACHINE, 0, -0.2, 0)
    for (let k = 0; k < 5; k++) kit.add(new THREE.TorusGeometry(1.8, 0.34, 6, 18).rotateX(Math.PI / 2), COPPER, 0, -2 + k * 1.05, 0)
    const g = kit.build()
    g.add(new Kit().add(new THREE.SphereGeometry(1.2, 10, 8), ALERT, 0, 3.9, 0).build('lamp'))
    return g
  },

  /** The working parts of a control tower. The tower itself is scenery: see buildTowerBody. */
  tower: () => {
    const at = (y: number): number => y - TOWER_CORE_Y
    const g = new THREE.Group()
    const lamp = new Kit().box(20.5, 7, 20.5, ALERT).add(new THREE.SphereGeometry(1.4, 10, 8), ALERT, -6, at(TOWER_HEIGHT + 9.8), -6)
    const dish = new Kit().add(new THREE.SphereGeometry(6, 16, 8, 0, Math.PI * 2, 0, 0.9).rotateX(1.2), DISH, 0, 1.4, -5).box(1, 4, 1, STEEL, 0, -1, 0)
    const top = dish.build('dish')
    top.position.y = at(TOWER_HEIGHT + 3)
    g.add(lamp.build('lamp'), top)
    return g
  },

  /** An islander's car, in the owner's choice of colour. */
  islander: (hue) => {
    const paint = new THREE.MeshLambertMaterial({ color: new THREE.Color().setHSL(hue, 0.5, 0.6) })
    const kit = new Kit()
    kit.box(3.4, 1.3, 6.5, paint, 0, -0.1, 0).box(2.8, 0.9, 3.4, GLASS, 0, 1, 0.4).box(2.9, 0.2, 2.8, paint, 0, 1.5, 0.4)
    for (const s of [-1, 1]) kit.box(0.7, 0.4, 0.2, HEADLAMP, s * 1.1, 0, -3.3).box(0.7, 0.4, 0.2, TAIL_LAMP, s * 1.1, 0, 3.3)
    kit.wheels([-1.6, 1.6], -0.9, [-2, 2], 0.75)
    const g = kit.build()
    g.add(hazardLights(1.5, 0.5, 3.4))
    return g
  },

  /** Evacuation bus: white with orange stripes, and one down the roof so you can pick it out from above. */
  bus: () => {
    const kit = new Kit()
    kit.box(4, 2.8, 10.4, WHITE, 0, 0.7, 0).box(4.06, 0.6, 10.46, ORANGE, 0, -0.1, 0).box(1.4, 0.12, 10.4, ORANGE, 0, 2.14, 0)
    kit.box(4.08, 0.9, 8, GLASS, 0, 1.2, 0.6).box(3.4, 1.2, 0.2, GLASS, 0, 1, -5.2)
    for (const s of [-1, 1]) kit.box(0.7, 0.4, 0.2, HEADLAMP, s * 1.3, -0.1, -5.3).box(0.7, 0.4, 0.2, TAIL_LAMP, s * 1.3, -0.1, 5.3)
    kit.wheels([-1.9, 1.9], -1, [-3.2, 3.2], 0.9)
    const g = kit.build()
    g.add(hazardLights(1.7, 1.9, 5.3))
    return g
  }
}

export function buildEnemy(kind: EnemyKind, hue: number): THREE.Group {
  return MODELS[kind](hue)
}

let blobTexture: THREE.Texture | null = null

/** A soft round shadow to lay on whatever is below a craft or vehicle. */
export function buildBlobShadow(radius: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  blobTexture ??= glowTexture()
  const mat = new THREE.MeshBasicMaterial({ map: blobTexture, color: 0x101418, transparent: true, depthWrite: false })
  return new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2), mat)
}

/** A survey checkpoint: a hoop the craft flies through. Faces +z (aim it with lookAt). */
export function buildCheckpoint(radius: number): THREE.Group {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 1.1, 8, 48), basic(PAINT.orange, { transparent: true, opacity: 0.95 })))
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    const tick = new THREE.Mesh(new THREE.BoxGeometry(1.8, 6, 2.6), basic(0xffffff, { transparent: true, opacity: 1 }))
    tick.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0)
    tick.rotation.z = a
    g.add(tick)
  }
  // Remember each part's full opacity so the renderer can dim rings that aren't next.
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
    if (m) o.userData.baseOpacity = m.opacity
  })
  return g
}

const projectileGeo = {
  cannon: new THREE.BoxGeometry(0.35, 0.35, 5),
  bolt: new THREE.SphereGeometry(1, 8, 6),
  missile: new THREE.CylinderGeometry(0.35, 0.35, 2.8, 6).rotateX(Math.PI / 2), // axis along z so lookAt() aims it
  rocket: new THREE.CylinderGeometry(0.55, 0.55, 3.6, 6).rotateX(Math.PI / 2)
}
for (const g of Object.values(projectileGeo)) g.userData.shared = true

const projectileMat = {
  cannon: basic(0xffe680),
  bolt: basic(0xff4060),
  missile: basic(0xf0f0f0),
  rocket: basic(0xff8a3a)
}

export function buildProjectile(kind: ProjectileKind): THREE.Mesh {
  return new THREE.Mesh(projectileGeo[kind], projectileMat[kind])
}

export function buildPickup(kind: PickupKind): THREE.Group {
  const g = new THREE.Group()
  const color = kind === 'hull' ? 0x3dff8a : 0x4aa8ff
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(3), basic(color, { wireframe: true })))
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(1.6), basic(color)))
  return g
}

/** The structure you defend: a white mast with orange bands, and a ring that shows its health. */
export function buildBeacon(height: number): { group: THREE.Group; top: THREE.Mesh } {
  const kit = new Kit()
  kit.box(18, 4, 18, WHITE, 0, 2, 0).box(18.2, 1, 18.2, ORANGE, 0, 3, 0).box(7, 6, 6, WHITE, 0, 7, 0)
  const radiusAt = (y: number): number => 5 - 2.5 * (y / height)
  const bands = 7
  for (let k = 0; k < bands; k++) {
    const y0 = (k / bands) * height
    const y1 = ((k + 1) / bands) * height
    kit.add(new THREE.CylinderGeometry(radiusAt(y1), radiusAt(y0), y1 - y0, 10), k % 2 ? ORANGE : WHITE, 0, (y0 + y1) / 2, 0)
  }
  const group = kit.build()
  const top = new THREE.Mesh(new THREE.TorusGeometry(7, 0.8, 6, 24), basic(0x3dff8a))
  top.position.y = height
  top.rotation.x = Math.PI / 2
  group.add(top)
  return { group, top }
}

/** A crew waiting on a roof: a flat ring showing where to hover, and three people waving inside it. */
export function buildCrewMarker(radius: number): { group: THREE.Group; ring: THREE.Mesh; figures: THREE.Object3D } {
  const group = new THREE.Group()
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 1.6, radius, 48).rotateX(-Math.PI / 2), basic(PAINT.orange, { side: THREE.DoubleSide }))
  ring.position.y = 0.4
  const figures = new THREE.Group()
  const looks = [
    [SKIN_LIGHT, -2.6, 0.6],
    [SKIN_DARK, 0.2, -1.4],
    [SKIN_MID, 2.8, 0.9]
  ] as const
  for (const [skin, x, z] of looks) {
    const person = new Kit()
    for (const s of [-1, 1]) person.box(0.5, 1.4, 0.55, DENIM, s * 0.35, 0.7, 0)
    person.box(1.3, 1.5, 0.75, ORANGE, 0, 2.1, 0).box(1.34, 0.25, 0.79, WHITE, 0, 2, 0)
    person.add(new THREE.SphereGeometry(0.48, 10, 8), skin, 0, 3.3, 0)
    person.add(new THREE.SphereGeometry(0.54, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), WHITE, 0, 3.4, 0) // helmet
    const g = person.build()
    for (const s of [-1, 1]) {
      const arm = new Kit().box(0.35, 1.5, 0.35, ORANGE, 0, 0.75, 0).box(0.36, 0.35, 0.36, skin, 0, 1.6, 0).build('arm')
      arm.position.set(s * 0.8, 2.7, 0)
      g.add(arm)
    }
    g.position.set(x, 0, z)
    figures.add(g)
  }
  group.add(ring, figures)
  return { group, ring, figures }
}

/** A control tower without its lights and dish. It stands at the port in every mission there; the origin is on the ground. */
export function buildTowerBody(): THREE.Group {
  const kit = new Kit()
  kit.box(16, TOWER_ROOM_BASE, 16, SHAFT, 0, TOWER_ROOM_BASE / 2, 0)
  kit.box(20, TOWER_HEIGHT - TOWER_ROOM_BASE, 20, MACHINE, 0, (TOWER_HEIGHT + TOWER_ROOM_BASE) / 2, 0)
  for (const y of [30, 70, 110]) kit.box(16.4, 5, 16.4, MACHINE, 0, y, 0)
  kit.box(1, 9, 1, STEEL, -6, TOWER_HEIGHT + 4.5, -6)
  for (const y of [TOWER_ROOM_BASE + 2.4, TOWER_HEIGHT - 2]) {
    for (let k = 0; k < 4; k++) {
      const band = new Kit().stripes(20, 2.6, 0, y, 10.1, 9).build()
      band.rotation.y = (k * Math.PI) / 2
      kit.group.add(band)
    }
  }
  return kit.build()
}
