import * as THREE from 'three'
import type { EnemyKind, PickupKind, ProjectileKind } from '../engine/types'
import { beamTexture } from './textures'

const basic = (color: number, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, ...extra })
const lambert = (color: number, emissive = 0x000000): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, emissive })

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}

export interface GunshipModel {
  group: THREE.Group
  lights: [THREE.Mesh, THREE.Mesh] // red/blue light bar, blinked by the renderer
  thrusters: THREE.Mesh[]
  fans: THREE.Object3D[]
  strobe: THREE.Mesh
}

/**
 * The player's patrol gunship: an armoured wedge hull with a wraparound canopy, two ducted lift
 * fans on stub wings, a police light bar and a nose searchlight that lights up the street. Faces -z.
 */
export function buildGunship(): GunshipModel {
  const g = new THREE.Group()
  const hullMat = lambert(0x26344a, 0x070c16)
  const darkMat = lambert(0x161b24)
  const trimMat = lambert(0xdfe5ee, 0x1c2026)
  const stripeMat = basic(0x2b7bff)

  // Hull: a tapered nose section and a deeper rear body.
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.8, 4.2, 6).rotateX(-Math.PI / 2), hullMat)
  nose.scale.set(1.25, 0.8, 1)
  nose.position.set(0, -0.1, -3.6)
  g.add(nose)
  g.add(box(3.4, 2.2, 5.2, hullMat, 0, 0, 0.4))
  g.add(box(3.5, 0.35, 5.3, trimMat, 0, -0.55, 0.4)) // white belly band
  g.add(box(3.52, 0.18, 5.32, stripeMat, 0, -0.3, 0.4)) // blue pinstripe
  g.add(box(2.2, 1.4, 3.6, hullMat, 0, 0.1, 4.4)) // tail boom
  g.add(box(1.4, 0.9, 1.6, darkMat, 0, -1.4, -1.2)) // chin sensor pod

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: 0x0d2a3a, emissive: 0x0b3a52, specular: 0x9fdcff, shininess: 90 })
  )
  canopy.scale.set(1, 0.75, 1.9)
  canopy.position.set(0, 0.95, -1.6)
  g.add(canopy)

  const thrusters: THREE.Mesh[] = []
  const fans: THREE.Object3D[] = []
  const bladeMat = lambert(0x3a404a)
  for (const side of [-1, 1]) {
    g.add(box(2.4, 0.35, 2.2, hullMat, side * 2.6, 0.2, 0.6)) // stub wing
    const duct = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.32, 8, 24).rotateX(Math.PI / 2), trimMat)
    duct.position.set(side * 4.1, 0.2, 0.6)
    g.add(duct)
    const fan = new THREE.Group()
    for (let k = 0; k < 5; k++) {
      const blade = box(0.25, 0.08, 1.4, bladeMat, 0, 0, 0.7)
      const arm = new THREE.Group()
      arm.rotation.y = (k / 5) * Math.PI * 2
      arm.add(blade)
      fan.add(arm)
    }
    fan.position.set(side * 4.1, 0.2, 0.6)
    g.add(fan)
    fans.push(fan)
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20), basic(0x7ad7ff, { transparent: true, opacity: 0.9, side: THREE.DoubleSide }))
    glow.rotation.x = Math.PI / 2
    glow.position.set(side * 4.1, -0.25, 0.6)
    g.add(glow)
    thrusters.push(glow)
    // tail fins
    const fin = box(0.22, 1.9, 1.7, hullMat, side * 0.85, 1.2, 5.6)
    fin.rotation.z = side * 0.4
    g.add(fin)
    // nav lights: red to port (left), green to starboard (right)
    g.add(box(0.35, 0.35, 0.35, basic(side < 0 ? 0xff2020 : 0x20ff60), side * 5.7, 0.2, 0.6))
  }

  g.add(box(2.4, 0.4, 0.6, basic(0x111111), 0, 1.35, 0.6))
  const red = box(1, 0.45, 0.55, basic(0xff2040), -0.65, 1.45, 0.6)
  const blue = box(1, 0.45, 0.55, basic(0x2060ff), 0.65, 1.45, 0.6)
  g.add(red, blue)
  const strobe = box(0.4, 0.4, 0.4, basic(0xffffff), 0, 0.9, 6.3)
  g.add(strobe)
  g.add(box(0.4, 0.4, 2.4, darkMat, 0, -1.1, -4.6)) // nose cannon

  // Searchlight: a real spotlight angled ahead and down, plus a faint visible beam.
  const lamp = box(0.7, 0.7, 0.5, basic(0xffffff), 0, -1.4, -2.1)
  g.add(lamp)
  const spot = new THREE.SpotLight(0xe6f0ff, 900, 520, 0.36, 0.55, 1)
  spot.position.set(0, -1.4, -2.2)
  const aim = new THREE.Object3D()
  aim.position.set(0, -60, -120)
  g.add(spot, aim)
  spot.target = aim
  const beamLength = 140
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(34, beamLength, 24, 1, true).translate(0, -beamLength / 2, 0),
    new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xdfeaff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  )
  beam.position.copy(spot.position)
  // lookAt aims +z at the target; tipping by -90° about x then lines the cone's -y up with it.
  beam.lookAt(aim.position.clone())
  beam.rotateX(-Math.PI / 2)
  g.add(beam)

  return { group: g, lights: [red, blue], thrusters, fans, strobe }
}

export function buildEnemy(kind: EnemyKind, hue: number): THREE.Group {
  const g = new THREE.Group()
  switch (kind) {
    case 'drone': {
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(3), lambert(0x3a1020, 0x5a0618))
      g.add(core)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.35, 6, 20), basic(0xff3355))
      ring.rotation.x = Math.PI / 2
      g.add(ring)
      g.add(box(0.8, 0.8, 0.8, basic(0xffee66), 0, 0, -2.6))
      break
    }
    case 'interceptor': {
      const body = new THREE.Mesh(new THREE.ConeGeometry(2.2, 9, 6), lambert(0x402010, 0x6a2a00))
      body.rotation.x = -Math.PI / 2
      g.add(body)
      const wing = box(10, 0.3, 2.6, lambert(0x2a1a10, 0x301000), 0, 0, 1.6)
      g.add(wing)
      for (const s of [-1, 1]) g.add(box(0.6, 0.6, 0.6, basic(0xff8a1a), s * 5, 0, 2.6))
      break
    }
    case 'turret': {
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.2, 2.5, 10), lambert(0x30343a, 0x101418)))
      const head = new THREE.Group()
      head.name = 'head'
      head.add(box(4, 2.4, 4, lambert(0x4a2030, 0x300010), 0, 2.2, 0))
      head.add(box(0.7, 0.7, 6, basic(0x111111), -0.9, 2.4, -4))
      head.add(box(0.7, 0.7, 6, basic(0x111111), 0.9, 2.4, -4))
      head.add(box(1.4, 0.5, 0.3, basic(0xff3355), 0, 3, -2.05))
      g.add(head)
      break
    }
    case 'runner': {
      g.add(box(4.2, 2.4, 9, lambert(0x2a1030, 0x1a0420), 0, 0, 0))
      g.add(box(3.8, 1.2, 4, lambert(0x150818), 0, 1.7, 0.8))
      g.add(box(4.4, 0.3, 0.3, basic(0xff2fd0), 0, 0.4, -4.6))
      g.add(box(4.4, 0.3, 0.3, basic(0xff2fd0), 0, 0.4, 4.6))
      break
    }
    case 'civilian': {
      const color = new THREE.Color().setHSL(hue, 0.45, 0.45)
      g.add(box(3.4, 1.6, 6.5, new THREE.MeshLambertMaterial({ color, emissive: color.clone().multiplyScalar(0.25) }), 0, 0, 0))
      g.add(box(3, 1, 3, lambert(0x0d1420, 0x050a10), 0, 1.2, 0.4))
      g.add(box(0.7, 0.4, 0.2, basic(0xfff6d0), -1.1, 0, -3.3))
      g.add(box(0.7, 0.4, 0.2, basic(0xfff6d0), 1.1, 0, -3.3))
      g.add(box(0.7, 0.4, 0.2, basic(0xff2020), -1.1, 0, 3.3))
      g.add(box(0.7, 0.4, 0.2, basic(0xff2020), 1.1, 0, 3.3))
      break
    }
  }
  return g
}

const projectileGeo = {
  cannon: new THREE.BoxGeometry(0.35, 0.35, 5),
  bolt: new THREE.SphereGeometry(1, 8, 6),
  missile: new THREE.CylinderGeometry(0.35, 0.35, 2.8, 6).rotateX(Math.PI / 2) // axis along z so lookAt() aims it
}
for (const g of Object.values(projectileGeo)) g.userData.shared = true

const projectileMat = {
  cannon: basic(0xffe680),
  bolt: basic(0xff4060),
  missile: basic(0xf0f0f0)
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

export function buildBeacon(height: number): { group: THREE.Group; top: THREE.Mesh; mast: THREE.Mesh } {
  const g = new THREE.Group()
  g.add(box(18, 4, 18, lambert(0x22303c, 0x0a1218), 0, 2, 0))
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 5, height, 8), lambert(0x34505e, 0x0c2028))
  mast.position.y = height / 2
  g.add(mast)
  const top = new THREE.Mesh(new THREE.TorusGeometry(7, 0.8, 6, 24), basic(0x3dff8a))
  top.position.y = height
  top.rotation.x = Math.PI / 2
  g.add(top)
  return { group: g, top, mast }
}
