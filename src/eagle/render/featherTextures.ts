import { CanvasTexture, SRGBColorSpace } from 'three/webgpu'
import { mulberry32 } from '../../shared/rng'

/** The kinds of feather in the atlas. */
export type FeatherKind = 'primary' | 'secondary' | 'tail' | 'covert' | 'covertGold'

/** Where each feather sits in the atlas, in UV space: u0, v0, u1, v1 (v up). Quill at u0, tip at u1. */
export const FEATHER_UV: Record<FeatherKind, readonly [number, number, number, number]> = {
  primary: [0, 0.75, 1, 1],
  secondary: [0, 0.5, 1, 0.75],
  tail: [0, 0.25, 1, 0.5],
  covert: [0, 0, 0.5, 0.25],
  covertGold: [0.5, 0, 1, 0.25]
}

const W = 1024
const H = 512

interface Shape {
  /** Half-width of the vane, 0…1 of the row's half-height, at t along the feather. */
  width: (t: number) => number
  /** Leading vane narrower than the trailing one. */
  asym: number
  base: [number, number, number]
  tip: [number, number, number]
  bars: number
  /** Pale area at the quill end (tail feathers of young birds). */
  paleBase: number
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** A rounded tip: full width until `from`, then an ellipse down to 0 at t = 1. */
const rounded = (from: number, max = 1) => (t: number): number =>
  t < 0.04 ? (max * t) / 0.04 * 0.6 : t < from ? max * (0.6 + 0.4 * smooth(0.04, 0.25, t)) : max * Math.sqrt(Math.max(0, 1 - ((t - from) / (1 - from)) ** 2))

const SHAPES: Record<FeatherKind, Shape> = {
  primary: { width: rounded(0.7, 0.62), asym: 0.55, base: [58, 40, 28], tip: [30, 22, 17], bars: 7, paleBase: 0 },
  secondary: { width: rounded(0.8, 0.95), asym: 0.8, base: [74, 52, 34], tip: [44, 32, 23], bars: 6, paleBase: 0 },
  tail: { width: rounded(0.82, 0.92), asym: 0.95, base: [92, 76, 60], tip: [40, 30, 22], bars: 5, paleBase: 0.25 },
  covert: { width: rounded(0.55, 0.95), asym: 0.9, base: [88, 60, 36], tip: [60, 41, 27], bars: 0, paleBase: 0 },
  covertGold: { width: rounded(0.55, 0.95), asym: 0.9, base: [168, 124, 64], tip: [120, 84, 44], bars: 0, paleBase: 0 }
}

const rgb = (c: readonly number[], k = 1, a = 1): string =>
  `rgba(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))},${a})`

function drawFeather(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, s: Shape, seed: number): void {
  const rand = mulberry32(seed)
  const cy = y0 + h / 2
  const half = h / 2 - 3
  const pad = 6
  const len = w - pad * 2
  const steps = 64
  // Outline: trailing vane above the shaft, leading vane (narrower) below.
  const path = new Path2D()
  path.moveTo(x0 + pad, cy)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    path.lineTo(x0 + pad + t * len, cy - s.width(t) * half)
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps
    path.lineTo(x0 + pad + t * len, cy + s.width(t) * half * s.asym)
  }
  path.closePath()

  g.save()
  g.clip(path)
  // Base colour, darker toward the tip.
  const grad = g.createLinearGradient(x0 + pad, 0, x0 + pad + len, 0)
  grad.addColorStop(0, rgb(s.base))
  grad.addColorStop(0.75, rgb(s.base, 0.92))
  grad.addColorStop(1, rgb(s.tip))
  g.fillStyle = grad
  g.fillRect(x0, y0, w, h)
  if (s.paleBase > 0) {
    const pale = g.createLinearGradient(x0 + pad, 0, x0 + pad + len * (s.paleBase + 0.15), 0)
    pale.addColorStop(0, 'rgba(225,215,195,0.85)')
    pale.addColorStop(s.paleBase / (s.paleBase + 0.15), 'rgba(225,215,195,0.6)')
    pale.addColorStop(1, 'rgba(225,215,195,0)')
    g.fillStyle = pale
    g.fillRect(x0, y0, w, h)
  }
  // Faint grey-brown barring, as on adult golden eagle flight feathers.
  for (let b = 0; b < s.bars; b++) {
    const t = 0.2 + (b / Math.max(1, s.bars)) * 0.65 + (rand() - 0.5) * 0.03
    const bx = x0 + pad + t * len
    g.fillStyle = 'rgba(120,108,96,0.22)'
    g.beginPath()
    g.ellipse(bx, cy, len * 0.022, half * 1.1, -0.25, 0, Math.PI * 2)
    g.fill()
  }
  // Mottling.
  for (let i = 0; i < 90; i++) {
    const t = rand()
    const r = 2 + rand() * 7
    g.fillStyle = rand() < 0.5 ? 'rgba(20,12,6,0.14)' : 'rgba(190,150,100,0.08)'
    g.beginPath()
    g.ellipse(x0 + pad + t * len, cy + (rand() - 0.5) * 2 * half, r * 1.8, r, 0.3, 0, Math.PI * 2)
    g.fill()
  }
  // Barbs: fine diagonal lines raking toward the tip.
  g.lineWidth = 1
  for (let i = 0; i < 160; i++) {
    const t = rand()
    const bx = x0 + pad + t * len
    const up = rand() < 0.5 ? -1 : 1
    g.strokeStyle = rand() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,240,210,0.06)'
    g.beginPath()
    g.moveTo(bx, cy)
    g.lineTo(bx + half * 0.9, cy + up * half)
    g.stroke()
  }
  // Lighter, worn tip.
  const tipGrad = g.createLinearGradient(x0 + pad + len * 0.86, 0, x0 + pad + len, 0)
  tipGrad.addColorStop(0, 'rgba(170,150,125,0)')
  tipGrad.addColorStop(1, 'rgba(170,150,125,0.45)')
  g.fillStyle = tipGrad
  g.fillRect(x0, y0, w, h)
  g.restore()

  // Shaft.
  g.strokeStyle = 'rgba(205,190,165,0.85)'
  g.lineWidth = 2.5
  g.beginPath()
  g.moveTo(x0 + pad, cy)
  g.lineTo(x0 + pad + len * 0.97, cy - 1)
  g.stroke()
}

/** One canvas with every feather kind, drawn once. Alpha 0 outside the vanes, for alpha testing. */
export function createFeatherAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) throw new Error('Eagle Canyon: no 2D canvas for the feather textures')
  g.clearRect(0, 0, W, H)
  let seed = 7
  for (const kind of Object.keys(FEATHER_UV) as FeatherKind[]) {
    const [u0, v0, u1, v1] = FEATHER_UV[kind]
    // Canvas y runs down, UV v runs up.
    drawFeather(g, u0 * W, (1 - v1) * H, (u1 - u0) * W, (v1 - v0) * H, SHAPES[kind], seed++)
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
