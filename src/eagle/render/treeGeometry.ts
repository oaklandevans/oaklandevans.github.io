import { BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Matrix4, PlaneGeometry, SRGBColorSpace } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../../shared/rng'

/**
 * Conifers are built at unit size: 1 tall, with a crown radius of 1 a quarter of the way up, which is
 * where the engine's collision radius is measured. Instances scale them by (radius, height, radius).
 */
export const CROWN_BASE_Y = 0.1
const CROWN_TOP_Y = 1
/** Crown radius at height y (unit tree): a straight cone through radius 1 at y = 0.25. */
export const crownRadiusAt = (y: number): number => Math.max(0, ((CROWN_TOP_Y - y) / (CROWN_TOP_Y - 0.25)))

/** Needle atlas regions (u0, u1): a branch card with gaps, and a dense opaque fill for the crown core. */
const BRANCH_U: [number, number] = [0, 0.75]
const CORE_U: [number, number] = [0.75, 1]

const VARIANTS = [
  { whorls: 12, cards: 7, droop: 0.42, seed: 11, coreScale: 0.42 },
  { whorls: 14, cards: 6, droop: 0.55, seed: 23, coreScale: 0.38 },
  { whorls: 10, cards: 8, droop: 0.32, seed: 37, coreScale: 0.45 }
] as const

/** Remap a geometry's UVs into an atlas column. */
function remapU(g: BufferGeometry, [u0, u1]: [number, number]): void {
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0))
}

/** A float per vertex: 0 at the trunk, 1 at a branch tip. Branches sway more at their tips. */
function setTip(g: BufferGeometry, tip: (x: number, y: number, z: number) => number): void {
  const pos = g.getAttribute('position')
  const out = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) out[i] = tip(pos.getX(i), pos.getY(i), pos.getZ(i))
  g.setAttribute('tip', new Float32BufferAttribute(out, 1))
}

/**
 * The needles of one conifer variant: a dense inner cone, then 9–14 whorls of drooping branch cards
 * fanned around the trunk, and a spire at the top.
 */
export function buildConifer(variant: 0 | 1 | 2): BufferGeometry {
  const v = VARIANTS[variant]
  const rand = mulberry32(v.seed)
  const parts: BufferGeometry[] = []

  // Core: keeps the crown from looking see-through between the cards.
  const core = new CylinderGeometry(0, v.coreScale * crownRadiusAt(CROWN_BASE_Y), CROWN_TOP_Y - CROWN_BASE_Y, 10, 4, true)
  core.translate(0, (CROWN_TOP_Y + CROWN_BASE_Y) / 2, 0)
  remapU(core, CORE_U)
  setTip(core, () => 0)
  parts.push(core)

  for (let w = 0; w < v.whorls; w++) {
    const t = w / (v.whorls - 1)
    // Whorls bunch slightly toward the top, like real conifers.
    const y = CROWN_BASE_Y + (CROWN_TOP_Y - 0.06 - CROWN_BASE_Y) * Math.pow(t, 0.92)
    const reach = crownRadiusAt(y) * (1.05 + (rand() - 0.5) * 0.15)
    if (reach < 0.04) continue
    const spin = rand() * Math.PI * 2
    const cards = Math.max(4, Math.round(v.cards * (0.6 + 0.4 * (1 - t))))
    for (let c = 0; c < cards; c++) {
      const len = reach
      const width = Math.max(0.12, len * 0.8)
      const droop = v.droop * (0.8 + rand() * 0.4)
      const turn = spin + (c / cards) * Math.PI * 2 + (rand() - 0.5) * 0.3
      // Each branch is two crossed cards, flat and upright, so it shows from the side as well as from above.
      for (const roll of [-Math.PI / 2 + (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.3]) {
        const g = new PlaneGeometry(len, roll < -1 ? width : width * 0.7, 2, 1)
        remapU(g, BRANCH_U)
        g.translate(len / 2, 0, 0)
        const m = new Matrix4()
          .makeTranslation(0, y + 0.02, 0)
          .multiply(new Matrix4().makeRotationY(turn))
          .multiply(new Matrix4().makeRotationZ(-droop))
          .multiply(new Matrix4().makeRotationX(roll))
        g.applyMatrix4(m)
        setTip(g, (x, _y, z) => Math.min(1, Math.hypot(x, z) / Math.max(0.05, reach)))
        parts.push(g)
      }
    }
  }

  // Spire: two crossed cards at the top.
  for (const yaw of [0, Math.PI / 2]) {
    const g = new PlaneGeometry(0.1, 0.12, 1, 1)
    remapU(g, BRANCH_U)
    g.rotateZ(Math.PI / 2)
    g.translate(0, CROWN_TOP_Y - 0.04, 0)
    g.rotateY(yaw)
    setTip(g, () => 0.5)
    parts.push(g)
  }

  const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()))
  if (!merged) throw new Error('Eagle Canyon: conifer geometry failed to merge')
  merged.computeBoundingSphere()
  return merged
}

/** The trunk, at unit size like the needles. */
export function buildTrunk(): BufferGeometry {
  const g = new CylinderGeometry(0.035, 0.075, 0.97, 7, 1, true)
  g.translate(0, 0.97 / 2 - 0.02, 0)
  return g
}

/** Needle textures drawn on a canvas: branch sprays with gaps on the left, a dense fill on the right. */
export function createNeedleAtlas(): CanvasTexture {
  const W = 512
  const H = 256
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) throw new Error('Eagle Canyon: no 2D canvas for the needle textures')
  const rand = mulberry32(5)
  g.clearRect(0, 0, W, H)
  const bw = W * BRANCH_U[1]
  const green = (k: number): string => {
    const r = 22 + k * 30
    const gg = 44 + k * 46
    const b = 26 + k * 22
    return `rgb(${r | 0},${gg | 0},${b | 0})`
  }

  // Branch spray: a twig along the middle (x is along the branch), side shoots, needles everywhere.
  const cy = H / 2
  g.lineCap = 'round'
  g.strokeStyle = 'rgb(60,44,30)'
  g.lineWidth = 5
  g.beginPath()
  g.moveTo(0, cy)
  g.lineTo(bw * 0.97, cy)
  g.stroke()
  const shoots: [number, number, number, number][] = []
  for (let i = 0; i < 16; i++) {
    const x = (i / 16) * bw * 0.9 + rand() * 10
    const side = i % 2 ? -1 : 1
    // Shoots get shorter toward the tip, giving the spray a pointed outline.
    const len = (1 - x / bw) * cy * 0.95 + 12
    const ex = x + len * 0.45
    const ey = cy + side * len
    shoots.push([x, cy, ex, ey])
    g.lineWidth = 2.5
    g.beginPath()
    g.moveTo(x, cy)
    g.lineTo(ex, ey)
    g.stroke()
  }
  g.lineWidth = 2
  const needleLine = (x0: number, y0: number, x1: number, y1: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      const t = rand()
      const px = x0 + (x1 - x0) * t
      const py = y0 + (y1 - y0) * t
      const a = rand() * Math.PI * 2
      const l = 7 + rand() * 9
      g.strokeStyle = green(rand())
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l)
      g.stroke()
    }
  }
  needleLine(0, cy, bw * 0.97, cy, 500)
  for (const [x0, y0, x1, y1] of shoots) needleLine(x0, y0, x1, y1, 160)

  // Dense fill: needles over a dark base, fully opaque.
  const cx0 = W * CORE_U[0]
  g.fillStyle = 'rgb(16,30,18)'
  g.fillRect(cx0, 0, W - cx0, H)
  for (let i = 0; i < 1400; i++) {
    const px = cx0 + rand() * (W - cx0)
    const py = rand() * H
    const a = rand() * Math.PI * 2
    const l = 5 + rand() * 7
    g.strokeStyle = green(rand() * 0.9)
    g.beginPath()
    g.moveTo(px, py)
    g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l)
    g.stroke()
  }

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
