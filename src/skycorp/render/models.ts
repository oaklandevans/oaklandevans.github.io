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
    case 'gunship': {
      // Syndicate heavy: a slab-sided hover hull with two rotor pods and rocket racks.
      const hull = lambert(0x3a1418, 0x200408)
      g.add(box(6, 3, 11, hull, 0, 0, 0))
      g.add(box(4.6, 1.6, 4, lambert(0x14080a, 0x0a0204), 0, 2, -2.4)) // cockpit hump
      g.add(box(4.8, 0.3, 0.4, basic(0xff3b2a), 0, 1.2, -5.6)) // visor slit
      for (const s of [-1, 1]) {
        g.add(box(3, 0.6, 2.4, hull, s * 4.2, 0.4, 0.5))
        const pod = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.5, 6, 18).rotateX(Math.PI / 2), lambert(0x2a2a30))
        pod.position.set(s * 6.4, 0.4, 0.5)
        g.add(pod)
        const glow = new THREE.Mesh(new THREE.CircleGeometry(1.8, 16), basic(0xff7a2a, { transparent: true, opacity: 0.85, side: THREE.DoubleSide }))
        glow.rotation.x = Math.PI / 2
        glow.position.set(s * 6.4, 0, 0.5)
        g.add(glow)
        g.add(box(1.2, 1.2, 3.4, lambert(0x202024), s * 3.4, -1.6, -2)) // rocket rack
        for (const dx of [-0.3, 0.3]) g.add(box(0.35, 0.35, 0.2, basic(0xffb040), s * 3.4 + dx, -1.6, -3.75))
      }
      g.add(box(0.5, 0.5, 0.5, basic(0xff2020), 0, 2.9, 4.8))
      break
    }
    case 'bomber': {
      // Flying wing with glowing engine slots and a lit bomb bay.
      const skin = lambert(0x2a2620, 0x120e08)
      const wing = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 9.5, 2, 3, 1).rotateY(Math.PI).scale(1, 1, 1.15), skin)
      wing.position.set(0, 0, 1)
      g.add(wing)
      g.add(box(4, 2.6, 9, skin, 0, 0.5, 0.5))
      g.add(box(3, 1, 2.4, lambert(0x0d0a08, 0x200c02), 0, 1.6, -2.8))
      for (const x of [-4, -1.4, 1.4, 4]) g.add(box(1.6, 0.6, 0.3, basic(0xffa040), x, 0.1, 7.3))
      g.add(box(2.4, 0.2, 3.5, basic(0xff5020), 0, -1, 1))
      for (const s of [-1, 1]) g.add(box(0.5, 0.5, 0.5, basic(s < 0 ? 0xff2020 : 0x20ff60), s * 9.2, 0, 6.8))
      break
    }
    case 'carrier': {
      // The syndicate flagship: a long armoured hull with a launch deck, a bridge tower and a bank of engines.
      const armour = lambert(0x2c2e36, 0x0a0a10)
      const dark = lambert(0x16161c, 0x060608)
      g.add(box(26, 9, 62, armour, 0, 0, 0))
      const prow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 13, 18, 4, 1).rotateX(-Math.PI / 2).rotateZ(Math.PI / 4), armour)
      prow.scale.set(1, 0.5, 1)
      prow.position.set(0, -0.5, -39.5)
      g.add(prow)
      g.add(box(30, 1.2, 50, dark, 0, 5, 4)) // flight deck
      g.add(box(16, 0.2, 40, basic(0x3a1010), 0, 5.7, 4)) // deck markings
      for (let z = -14; z <= 22; z += 6) g.add(box(0.6, 0.25, 2.5, basic(0xff4030), 0, 5.8, z)) // launch strip lights
      g.add(box(7, 9, 10, armour, 10, 10, 18)) // bridge tower
      g.add(box(7.2, 1.2, 10.2, basic(0xffc070), 10, 12.5, 18)) // bridge windows
      g.add(box(0.6, 8, 0.6, dark, 10, 18.5, 18)) // mast
      g.add(box(1, 1, 1, basic(0xff2020), 10, 23, 18))
      g.add(box(18, 6, 4, dark, 0, -2, -27)) // launch bay mouth
      g.add(box(16, 4, 0.4, basic(0xff6a2a), 0, -2, -29.2))
      for (const x of [-9, -3, 3, 9]) {
        const bell = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3, 4, 12).rotateX(Math.PI / 2), dark)
        bell.position.set(x, -1, 33)
        g.add(bell)
        const glow = new THREE.Mesh(new THREE.CircleGeometry(2.3, 16), basic(0xff8a3a, { side: THREE.DoubleSide }))
        glow.position.set(x, -1, 35.1)
        g.add(glow)
      }
      for (const s of [-1, 1]) {
        g.add(box(4, 4, 30, armour, s * 15, -3, 4)) // side sponsons
        for (let z = -8; z <= 16; z += 8) g.add(box(0.3, 1, 3, basic(0xff3355), s * 17.2, -3, z))
        const turret = box(3, 2, 3, dark, s * 9, 6.6, -16)
        turret.add(box(0.5, 0.5, 4, basic(0x111111), 0, 0.2, -2.5))
        g.add(turret)
      }
      break
    }
    case 'tank': {
      // Hover tank: wedge hull on a glowing skirt, turret and long gun.
      const armour = lambert(0x3a3020, 0x140e04)
      g.add(box(5.6, 1.8, 8, armour, 0, 0, 0))
      g.add(box(6, 0.4, 8.4, basic(0xff6a2a), 0, -1, 0)) // lift skirt glow
      const head = new THREE.Group()
      head.name = 'head'
      head.add(box(3.4, 1.4, 3.6, lambert(0x2a2216, 0x0c0802), 0, 1.6, 0.4))
      head.add(box(0.6, 0.6, 5, basic(0x111111), 0, 1.7, -3.6))
      head.add(box(1.4, 0.3, 0.2, basic(0xff3355), 0, 2, -1.45))
      g.add(head)
      break
    }
    case 'depot': {
      // Syndicate fuel dump: a pad of drums and a pressure sphere, with a blinking hazard lamp.
      const pad = lambert(0x2a2a2e, 0x0a0a0c)
      g.add(box(13, 1, 13, pad, 0, -3.5, 0))
      const drum = lambert(0x8a2a18, 0x2a0800)
      for (const [x, z] of [
        [-3.5, -3],
        [0, -3.5],
        [3.5, -3]
      ]) {
        const d = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 4.5, 12), drum)
        d.position.set(x, -0.75, z)
        g.add(d)
        g.add(box(3.3, 0.4, 0.2, basic(0xffcc20), x, 0.6, z - 1.6))
      }
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 12), lambert(0x9a9aa0, 0x18181c))
      sphere.position.set(0, 0.4, 2.8)
      g.add(sphere)
      const lamp = box(0.9, 0.9, 0.9, basic(0xff2020), 0, 4, 2.8)
      lamp.name = 'lamp'
      g.add(lamp)
      break
    }
    case 'convoy': {
      // Sky Corp armoured transport: blue-and-white with an amber light bar.
      const shell = lambert(0xdfe5ee, 0x1a1e24)
      g.add(box(4, 2.2, 10, shell, 0, 0, 0))
      g.add(box(4.05, 0.5, 10.05, basic(0x2b7bff), 0, -0.4, 0))
      g.add(box(3.6, 1.4, 3, lambert(0x0d1a2a, 0x061424), 0, 1.6, -3))
      g.add(box(2.6, 0.4, 0.6, basic(0xffa020), 0, 2.5, -3))
      g.add(box(0.7, 0.4, 0.2, basic(0xfff6d0), -1.3, 0, -5.05))
      g.add(box(0.7, 0.4, 0.2, basic(0xfff6d0), 1.3, 0, -5.05))
      g.add(box(3.8, 0.3, 0.2, basic(0xff2020), 0, 0.3, 5.05))
      break
    }
  }
  return g
}

/** A patrol checkpoint: a glowing hoop the gunship flies through. Faces +z (aim it with lookAt). */
export function buildCheckpoint(radius: number): THREE.Group {
  const g = new THREE.Group()
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.9, 8, 48), basic(0x38e8ff, { transparent: true, opacity: 0.95 }))
  g.add(ring)
  const halo = new THREE.Mesh(new THREE.TorusGeometry(radius, 2.6, 6, 48), basic(0x38e8ff, { transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }))
  g.add(halo)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    const tick = box(1.4, 3.4, 1.4, basic(0xffffff, { transparent: true, opacity: 1 }), Math.cos(a) * radius, Math.sin(a) * radius, 0)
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
