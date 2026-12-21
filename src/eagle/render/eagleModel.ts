import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  SphereGeometry
} from 'three/webgpu'
import type { CanvasTexture, Material } from 'three/webgpu'
import { float, mx_noise_float, positionLocal, vec3, vertexColor } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { EaglePose } from './eaglePose'
import { FEATHER_UV, createFeatherAtlas } from './featherTextures'
import { keepSurfaceTargets } from './mrt'
import type { FeatherKind } from './featherTextures'

/**
 * The eagle as the scene sees it. This is the swap point for a bought glTF model later:
 * anything with these four members can replace the code-built bird.
 */
export interface EagleModel {
  /** Placed and turned by the scene; the model poses its own parts inside it. Forward is −z. */
  readonly object: Object3D
  update(pose: EaglePose): void
  setFirstPerson(on: boolean): void
  dispose(): void
}

// ── sizes (metres) ──────────────────────────────────────────────────────────
const SHOULDER = { x: 0.085, y: 0.045, z: -0.07 }
const ARM_M = 0.27
const FOREARM_M = 0.28
const HAND_M = 0.15
const DIHEDRAL = (6 * Math.PI) / 180
const PRIMARY_LEN = [0.36, 0.38, 0.4, 0.43, 0.46, 0.48, 0.48, 0.46, 0.42, 0.36]
const PRIMARY_WIDTH = [0.075, 0.072, 0.07, 0.066, 0.062, 0.056, 0.052, 0.05, 0.048, 0.046]
/** Fan angles (rotation about y; 0 points straight out, −π/2 straight back). */
const FAN_OPEN = { inner: -Math.PI / 2 + 0.6, outer: 0.06 }
const FAN_SHUT = { inner: -Math.PI / 2 + 0.25, outer: -0.7 }
const TAIL_FEATHERS = 12
/** How far the wings move forward and down in the eagle's-eye view, so the primaries show at the screen edges from above. */
const FIRST_PERSON_WING_SHIFT = { z: 0.95, y: 0.14 }
/** Where the beak tip sits in the eagle's-eye view, in model space (the camera is at 0, 0.12, −0.45). */
const FIRST_PERSON_BEAK_TIP = { y: -0.1, z: -0.86 }
const FIRST_PERSON_PRIMARY_OPACITY = 0.55

// ── colours (sRGB) ──────────────────────────────────────────────────────────
const BROWN: [number, number, number] = [0.2, 0.13, 0.08]
const BROWN_DARK: [number, number, number] = [0.13, 0.085, 0.055]
const GOLD: [number, number, number] = [0.74, 0.53, 0.24]
const YELLOW: [number, number, number] = [0.93, 0.74, 0.22]
const HORN_DARK: [number, number, number] = [0.16, 0.15, 0.16]
const EYE: [number, number, number] = [0.22, 0.12, 0.05]

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const ease = (t: number): number => t * t * (3 - 2 * t)

/** Colour every vertex of a geometry from its position. */
function paint(geo: BufferGeometry, colorAt: (x: number, y: number, z: number) => [number, number, number]): BufferGeometry {
  const pos = geo.getAttribute('position')
  const out = new Float32Array(pos.count * 3)
  const c = new Color()
  for (let i = 0; i < pos.count; i++) {
    const [r, g, b] = colorAt(pos.getX(i), pos.getY(i), pos.getZ(i))
    c.setRGB(r, g, b, SRGBColorSpace)
    out[i * 3] = c.r
    out[i * 3 + 1] = c.g
    out[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new Float32BufferAttribute(out, 3))
  return geo
}

const mix3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

/** An ellipsoid: a sphere scaled and moved. */
function blob(rx: number, ry: number, rz: number, x: number, y: number, z: number, w = 20, h = 14): BufferGeometry {
  const g = new SphereGeometry(1, w, h)
  g.scale(rx, ry, rz)
  g.translate(x, y, z)
  // Merging needs matching attributes; the UVs aren't used.
  g.deleteAttribute('uv')
  return g
}

/** A feather card lying flat (normal +y), quill at the origin, pointing along +x, then placed by `m`. */
function card(kind: FeatherKind, length: number, width: number, m: Matrix4): BufferGeometry {
  const g = new PlaneGeometry(length, width, 3, 1)
  const [u0, v0, u1, v1] = FEATHER_UV[kind]
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0))
  g.translate(length / 2, 0, 0)
  // A little camber: the middle of the vane higher than its edges.
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) pos.setZ(i, -Math.abs(pos.getY(i)) * 0.12)
  g.rotateX(-Math.PI / 2)
  g.applyMatrix4(m)
  return g
}

/** Placement for a card: at (x, y, z), turned `yaw` about y (0 = pointing out along +x). */
const at = (x: number, y: number, z: number, yaw: number, lift = 0): Matrix4 =>
  new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeRotationY(yaw)).multiply(new Matrix4().makeRotationZ(lift))

interface WingRig {
  root: Group
  shoulder: Object3D
  elbow: Object3D
  wrist: Object3D
  primaries: Mesh[]
  /** Meshes hidden in the eagle's-eye view. */
  inner: Mesh[]
}

interface WingGeometry {
  arm: BufferGeometry
  forearm: BufferGeometry
  hand: BufferGeometry
  armFlesh: BufferGeometry
  forearmFlesh: BufferGeometry
  handFlesh: BufferGeometry
  primaries: BufferGeometry[]
}

/** Feather and flesh geometry for a right wing; the left wing reuses it mirrored. */
function buildWingGeometry(): WingGeometry {
  const span = ARM_M + FOREARM_M
  const arm: BufferGeometry[] = []
  const forearm: BufferGeometry[] = []
  // Secondaries and tertials along the arm and forearm, pointing back and a little out.
  const SEC = 15
  for (let i = 0; i < SEC; i++) {
    const t = i / (SEC - 1)
    const x = 0.01 + t * (span - 0.03)
    const onArm = x < ARM_M
    const lx = onArm ? x : x - ARM_M
    const yaw = -Math.PI / 2 + 0.04 + t * 0.3
    const len = lerp(0.34, 0.41, smooth(0, 0.35, t)) - 0.03 * smooth(0.8, 1, t)
    const list = onArm ? arm : forearm
    list.push(card('secondary', len, 0.09, at(lx, -0.004 + (i % 2) * 0.002, -0.025, yaw)))
    // Greater coverts over their bases.
    list.push(card('covert', 0.19, 0.085, at(lx, 0.01 + (i % 2) * 0.002, -0.06, yaw + 0.05)))
  }
  // Lesser coverts along the leading edge: gold near the shoulder.
  for (let i = 0; i < 12; i++) {
    const x = 0.0 + (i / 11) * (span - 0.02)
    const onArm = x < ARM_M
    const lx = onArm ? x : x - ARM_M
    const kind: FeatherKind = x < 0.16 ? 'covertGold' : 'covert'
    ;(onArm ? arm : forearm).push(card(kind, 0.12, 0.075, at(lx, 0.022, -0.085, -Math.PI / 2 + 0.25)))
  }
  // Primary coverts on the hand.
  const hand: BufferGeometry[] = []
  for (let i = 0; i < 6; i++) {
    const t = i / 5
    hand.push(card('covert', 0.15, 0.07, at(0.005 + t * (HAND_M - 0.03), 0.014, -0.05, -Math.PI / 2 + 0.45 + t * 0.7)))
  }
  hand.push(card('covertGold', 0.1, 0.06, at(0.0, 0.024, -0.07, -Math.PI / 2 + 0.5)))
  // Leading-edge flesh, so the wing has thickness at the front.
  const flesh = (len: number) => {
    const g = blob(len / 2 + 0.02, 0.018, 0.04, len / 2, 0.004, -0.06, 12, 8)
    return paint(g, () => BROWN)
  }
  const primaries = PRIMARY_LEN.map((len, i) => card('primary', len, PRIMARY_WIDTH[i], new Matrix4()))
  return {
    arm: mergeGeometries(arm) as BufferGeometry,
    forearm: mergeGeometries(forearm) as BufferGeometry,
    hand: mergeGeometries(hand) as BufferGeometry,
    armFlesh: flesh(ARM_M),
    forearmFlesh: flesh(FOREARM_M),
    handFlesh: paint(blob(HAND_M / 2 + 0.02, 0.014, 0.03, HAND_M / 2, 0.004, -0.05, 12, 8), () => BROWN),
    primaries
  }
}

function buildWing(geo: WingGeometry, feather: Material, flesh: Material, mirror: boolean): WingRig {
  const root = new Group()
  if (mirror) root.scale.x = -1
  const shoulder = new Object3D()
  shoulder.position.set(SHOULDER.x, SHOULDER.y, SHOULDER.z)
  const elbow = new Object3D()
  elbow.position.x = ARM_M
  const wrist = new Object3D()
  wrist.position.x = FOREARM_M
  root.add(shoulder)
  shoulder.add(elbow)
  elbow.add(wrist)
  const mesh = (g: BufferGeometry, m: Material): Mesh => {
    const me = new Mesh(g, m)
    me.castShadow = true
    return me
  }
  const inner = [mesh(geo.arm, feather), mesh(geo.armFlesh, flesh), mesh(geo.forearm, feather), mesh(geo.forearmFlesh, flesh)]
  shoulder.add(inner[0], inner[1])
  elbow.add(inner[2], inner[3])
  wrist.add(mesh(geo.hand, feather), mesh(geo.handFlesh, flesh))
  const primaries = geo.primaries.map((g, i) => {
    const p = mesh(g, feather)
    p.position.set(0.01 + i * 0.015, -0.002 + (i % 2) * 0.003, -0.015 - i * 0.002)
    wrist.add(p)
    return p
  })
  return { root, shoulder, elbow, wrist, primaries, inner }
}

/** Body, head, rump and legs share a vertex-coloured material; beak, eyes and feet another. */
function buildBody(): { body: BufferGeometry; horn: BufferGeometry } {
  const parts = [
    blob(0.12, 0.11, 0.24, 0, 0, 0.03),
    blob(0.095, 0.095, 0.13, 0, 0.03, -0.18),
    blob(0.064, 0.066, 0.078, 0, 0.065, -0.3),
    // Heavy brow over the eyes.
    blob(0.05, 0.02, 0.04, 0, 0.098, -0.325, 12, 8),
    blob(0.085, 0.05, 0.15, 0, 0.025, 0.22)
  ]
  const body = paint(mergeGeometries(parts) as BufferGeometry, (x, y, z) => {
    // Golden crown and nape; dark brown elsewhere, darker underneath.
    const nape = smooth(-0.08, -0.2, z) * smooth(0.04, 0.1, y) * (1 - smooth(-0.3, -0.35, z))
    const under = smooth(0.0, -0.09, y)
    const base = mix3(BROWN, BROWN_DARK, under)
    return mix3(base, GOLD, nape * (1 - 0.4 * Math.abs(x) / 0.1))
  })

  // Beak: a cone pointing forward and down, yellow at the base, dark at the hooked tip.
  const beak = new ConeGeometry(0.024, 0.075, 12)
  beak.rotateX(-Math.PI / 2)
  beak.translate(0, 0, -0.0375)
  beak.rotateX(-0.32)
  beak.translate(0, 0.055, -0.345)
  beak.deleteAttribute('uv')
  const hook = new ConeGeometry(0.009, 0.03, 8)
  hook.rotateX(Math.PI)
  hook.translate(0, 0.03 - 0.015, -0.415)
  hook.deleteAttribute('uv')
  const eyes = [blob(0.011, 0.011, 0.011, 0.045, 0.08, -0.33, 10, 8), blob(0.011, 0.011, 0.011, -0.045, 0.08, -0.33, 10, 8)]
  const beakPart = paint(mergeGeometries([beak, hook]) as BufferGeometry, (_x, _y, z) => mix3(YELLOW, HORN_DARK, smooth(-0.37, -0.405, z)))
  const eyePart = paint(mergeGeometries(eyes) as BufferGeometry, () => EYE)
  for (const g of [beakPart, eyePart]) if (g.getAttribute('normal') === undefined) g.computeVertexNormals()
  return { body, horn: mergeGeometries([beakPart, eyePart]) as BufferGeometry }
}

/**
 * Just the beak, for the eagle's-eye view, with its tip at the origin. It's long, nearly level and open
 * at the base, so from the eye you see its top run forward to the hooked tip, and the base stays off-screen.
 */
function buildBeak(): BufferGeometry {
  const len = 0.16
  const beak = new ConeGeometry(0.03, len, 14, 1, true)
  beak.rotateX(-Math.PI / 2) // tip toward −z
  beak.translate(0, 0, len / 2)
  beak.scale(1, 0.8, 1)
  beak.rotateX(-0.12)
  beak.deleteAttribute('uv')
  const hook = new ConeGeometry(0.009, 0.03, 8)
  hook.rotateX(Math.PI)
  hook.translate(0, -0.012, 0.004)
  hook.deleteAttribute('uv')
  return paint(mergeGeometries([beak, hook]) as BufferGeometry, (_x, _y, z) => mix3(HORN_DARK, YELLOW, smooth(0.01, 0.05, z)))
}

/** Feathered legs with yellow feet and dark talons, hanging from a hip pivot. */
function buildLegs(): { legs: BufferGeometry; feet: BufferGeometry } {
  const legs: BufferGeometry[] = []
  const feet: BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const x = side * 0.045
    legs.push(blob(0.035, 0.07, 0.04, x, -0.05, 0, 12, 8))
    const tarsus = new CylinderGeometry(0.016, 0.014, 0.09, 8)
    tarsus.translate(x, -0.14, 0)
    tarsus.deleteAttribute('uv')
    feet.push(tarsus)
    // Three toes forward, one back.
    for (const [yaw, len] of [[-0.35, 0.06], [0, 0.07], [0.35, 0.06], [Math.PI, 0.045]] as const) {
      const toe = new ConeGeometry(0.01, len, 6)
      toe.rotateX(-Math.PI / 2) // tip toward −z
      toe.translate(0, 0, -len / 2)
      toe.rotateX(-0.5) // curled down
      toe.rotateY(yaw)
      toe.translate(x, -0.185, 0)
      toe.deleteAttribute('uv')
      feet.push(toe)
    }
  }
  const legGeo = paint(mergeGeometries(legs) as BufferGeometry, () => BROWN)
  // The talon is the last 30% of each toe: dark where the toe reaches furthest from the foot.
  const footGeo = paint(mergeGeometries(feet) as BufferGeometry, (x, y, z) => {
    const fx = x - Math.sign(x) * 0.045
    const r = Math.hypot(fx, z)
    return y < -0.17 && r > 0.04 ? HORN_DARK : YELLOW
  })
  return { legs: legGeo, feet: footGeo }
}

/** The golden eagle, built from code: about 0.85 m long and 2.1 m across the wings. */
export function createCodeEagle(): EagleModel {
  const atlas: CanvasTexture = createFeatherAtlas()
  const feather = new MeshStandardNodeMaterial({ map: atlas, alphaTest: 0.5, side: DoubleSide, roughness: 0.85, metalness: 0 })
  const fade = new MeshStandardNodeMaterial({
    map: atlas,
    alphaTest: 0.5,
    side: DoubleSide,
    roughness: 0.85,
    metalness: 0,
    transparent: true,
    opacity: FIRST_PERSON_PRIMARY_OPACITY,
    depthWrite: false
  })
  fade.mrtNode = keepSurfaceTargets()
  // Body: vertex colours with a fine feathery mottle.
  const bodyMat = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: DoubleSide })
  const mottle = mx_noise_float(positionLocal.mul(vec3(90, 140, 45))).mul(0.18).add(float(0.92))
  bodyMat.colorNode = vertexColor().mul(mottle)
  const hornMat = new MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0 })
  hornMat.colorNode = vertexColor()

  const root = new Group()
  root.name = 'eagle'
  const { body, horn } = buildBody()
  const bodyMesh = new Mesh(body, bodyMat)
  const hornMesh = new Mesh(horn, hornMat)
  const fpBeak = new Mesh(buildBeak(), hornMat)
  fpBeak.position.set(0, FIRST_PERSON_BEAK_TIP.y, FIRST_PERSON_BEAK_TIP.z)
  fpBeak.visible = false
  for (const m of [bodyMesh, hornMesh]) m.castShadow = true
  root.add(bodyMesh, hornMesh, fpBeak)

  const hips = new Object3D()
  hips.position.set(0, -0.03, 0.1)
  const legGeo = buildLegs()
  const legMesh = new Mesh(legGeo.legs, bodyMat)
  const footMesh = new Mesh(legGeo.feet, hornMat)
  legMesh.castShadow = footMesh.castShadow = true
  hips.add(legMesh, footMesh)
  root.add(hips)

  const tail = new Object3D()
  tail.position.set(0, 0.02, 0.3)
  const tailGeo = card('tail', 0.3, 0.08, new Matrix4())
  const tailFeathers: Mesh[] = []
  for (let i = 0; i < TAIL_FEATHERS; i++) {
    const f = new Mesh(tailGeo, feather)
    f.castShadow = true
    f.position.set(((i / (TAIL_FEATHERS - 1)) * 2 - 1) * 0.04, (i % 2) * 0.003 - Math.abs(i - 5.5) * -0.0015, -0.04)
    tail.add(f)
    tailFeathers.push(f)
  }
  root.add(tail)

  const wingGeo = buildWingGeometry()
  const wings = new Group()
  const right = buildWing(wingGeo, feather, bodyMat, false)
  const left = buildWing(wingGeo, feather, bodyMat, true)
  wings.add(right.root, left.root)
  root.add(wings)

  let firstPerson = false

  const poseWing = (w: WingRig, p: EaglePose): void => {
    const fold = p.wingFold
    const land = p.landing
    // Stroke: down over the first 55%, then up with the hand folded, then settle.
    let lift = DIHEDRAL
    let handFold = 0
    let downness = 0
    if (p.flapPhase !== null) {
      const ph = p.flapPhase
      if (ph < 0.55) {
        const u = ease(ph / 0.55)
        lift = lerp(DIHEDRAL, -0.62, u)
        downness = Math.sin(Math.PI * (ph / 0.55))
      } else if (ph < 0.9) {
        const u = ease((ph - 0.55) / 0.35)
        lift = lerp(-0.62, 0.78, u)
        handFold = Math.sin(Math.PI * u)
      } else {
        lift = lerp(0.78, DIHEDRAL, ease((ph - 0.9) / 0.1))
      }
    }
    // Landing: wings raised and cupped, beating gently against the air.
    lift += land * (0.45 + 0.22 * Math.sin(p.time * 9))
    lift = lerp(lift, -0.04, fold * 0.85)
    lift += Math.sin(p.time * 1.7) * 0.008
    w.shoulder.rotation.set(land * 0.55 + downness * -0.08, -0.55 * fold, lift)
    w.elbow.rotation.set(0, -0.5 * fold + 0.35 * handFold, 0)
    w.wrist.rotation.set(0, -0.55 * fold - 1.05 * handFold, -0.1 * handFold)

    // Primaries: fanned out, bent up more with speed and on the downstroke, closed when tucked.
    const k = Math.max(0, Math.min(1, (p.speed - 15) / 35))
    const shut = Math.max(fold, handFold * 0.8)
    const spread = 1 + land * 0.25
    for (let i = 0; i < w.primaries.length; i++) {
      const t = i / (w.primaries.length - 1)
      const open = lerp(FAN_OPEN.inner, FAN_OPEN.outer, t)
      const centre = (FAN_OPEN.inner + FAN_OPEN.outer) / 2
      const yaw = lerp(centre + (open - centre) * spread, lerp(FAN_SHUT.inner, FAN_SHUT.outer, t), shut)
      const bend = t * (0.05 + 0.12 * k + 0.22 * downness - 0.1 * handFold)
      w.primaries[i].rotation.set(0, yaw, bend)
    }
  }

  return {
    object: root,
    update(p: EaglePose): void {
      poseWing(right, p)
      poseWing(left, p)
      const tailSpread = Math.max(0.08, 0.32 + 0.5 * p.landing - 0.22 * p.wingFold)
      for (let i = 0; i < TAIL_FEATHERS; i++) {
        const t = (i / (TAIL_FEATHERS - 1)) * 2 - 1
        tailFeathers[i].rotation.set(0, -Math.PI / 2 - t * tailSpread, 0)
      }
      tail.rotation.set(0.5 * p.landing + 0.05, 0, -0.35 * p.bank)
      hips.rotation.x = lerp(-1.5, 0.35, ease(p.landing))
      // In flight the feet are tucked into the belly feathers; they come out to land.
      hips.visible = !firstPerson && p.landing > 0.02
    },
    setFirstPerson(on: boolean): void {
      firstPerson = on
      bodyMesh.visible = hornMesh.visible = !on
      hips.visible = tail.visible = !on
      fpBeak.visible = on
      wings.position.set(0, on ? -FIRST_PERSON_WING_SHIFT.y : 0, on ? -FIRST_PERSON_WING_SHIFT.z : 0)
      for (const w of [right, left]) {
        for (const m of w.inner) m.visible = !on
        for (const m of w.primaries) m.material = on ? fade : feather
      }
    },
    dispose(): void {
      const geos = new Set<BufferGeometry>()
      root.traverse((o) => {
        if (o instanceof Mesh) geos.add(o.geometry)
      })
      for (const g of geos) g.dispose()
      for (const m of [feather, fade, bodyMat, hornMat]) m.dispose()
      atlas.dispose()
    }
  }
}

