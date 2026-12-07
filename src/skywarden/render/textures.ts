import * as THREE from 'three'
import type { Rng } from '../engine/rng'
import { BLOCK_SIZE, ROAD_WIDTH } from '../engine/constants'

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d') as CanvasRenderingContext2D]
}

function tileable(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** World units covered by one repeat of a facade texture (8 × 8 window cells of about 3.25 m). */
export const FACADE_TILE = 26
const SIZE = 256
const CELLS = 8
const CELL = SIZE / CELLS

export interface Facade {
  map: THREE.CanvasTexture // wall colour: panels, mullions, dark glass
  emissive: THREE.CanvasTexture // only the lit windows
}

function litColor(rng: Rng): string {
  const r = rng()
  const b = 0.35 + rng() * 0.45
  const c = (x: number): number => Math.round(Math.min(255, x * 255 * b))
  if (r < 0.66) return `rgb(${c(1)},${c(0.74)},${c(0.42)})` // tungsten
  if (r < 0.92) return `rgb(${c(0.7)},${c(0.84)},${c(1)})` // fluorescent
  if (r < 0.97) return `rgb(${c(0.45)},${c(0.95)},${c(0.85)})` // teal screens
  return `rgb(${c(1)},${c(0.4)},${c(0.65)})` // pink
}

/** Office tower: a grid of separate windows in concrete panels; about half are lit. */
export function officeFacade(rng: Rng): Facade {
  const [mc, m] = canvas(SIZE, SIZE)
  const [ec, e] = canvas(SIZE, SIZE)
  m.fillStyle = '#5d6270'
  m.fillRect(0, 0, SIZE, SIZE)
  e.fillStyle = '#000'
  e.fillRect(0, 0, SIZE, SIZE)
  for (let r = 0; r < CELLS; r++) {
    // spandrel band between floors
    m.fillStyle = '#4c505c'
    m.fillRect(0, r * CELL + CELL - 6, SIZE, 6)
    for (let c = 0; c < CELLS; c++) {
      const x = c * CELL + 7
      const y = r * CELL + 6
      const w = CELL - 14
      const h = CELL - 15
      m.fillStyle = '#141a24'
      m.fillRect(x, y, w, h)
      if (rng() < 0.4) {
        e.fillStyle = litColor(rng)
        e.fillRect(x, y, w, h)
        // blinds / silhouettes break up the glow
        if (rng() < 0.35) {
          e.fillStyle = 'rgba(0,0,0,0.55)'
          e.fillRect(x, y, w, h * rng())
        }
      }
    }
  }
  return { map: tileable(mc), emissive: tileable(ec) }
}

/** Glass slab: continuous ribbon windows with runs of lit floor. */
export function ribbonFacade(rng: Rng): Facade {
  const [mc, m] = canvas(SIZE, SIZE)
  const [ec, e] = canvas(SIZE, SIZE)
  m.fillStyle = '#3e4656'
  m.fillRect(0, 0, SIZE, SIZE)
  e.fillStyle = '#000'
  e.fillRect(0, 0, SIZE, SIZE)
  for (let r = 0; r < CELLS; r++) {
    const y = r * CELL + 4
    const h = CELL - 11
    m.fillStyle = '#0f1520'
    m.fillRect(0, y, SIZE, h)
    // mullions
    m.fillStyle = '#2a3140'
    for (let x = 0; x < SIZE; x += 16) m.fillRect(x, y, 2, h)
    let x = 0
    while (x < SIZE) {
      const run = 16 * (1 + Math.floor(rng() * 6))
      if (rng() < 0.4) {
        e.fillStyle = litColor(rng)
        e.fillRect(x, y, Math.min(run, SIZE - x), h)
        e.fillStyle = '#000'
        for (let mx = x; mx < x + run; mx += 16) e.fillRect(mx, y, 2, h)
      }
      x += run
    }
  }
  return { map: tileable(mc), emissive: tileable(ec) }
}

/** Industrial cladding: ribbed metal panels, a few small lit windows, warning lamps. */
export function industrialFacade(rng: Rng): Facade {
  const [mc, m] = canvas(SIZE, SIZE)
  const [ec, e] = canvas(SIZE, SIZE)
  m.fillStyle = '#5a554e'
  m.fillRect(0, 0, SIZE, SIZE)
  for (let x = 0; x < SIZE; x += 8) {
    m.fillStyle = x % 16 === 0 ? '#4b4741' : '#625d55'
    m.fillRect(x, 0, 4, SIZE)
  }
  // rust streaks
  for (let i = 0; i < 18; i++) {
    m.fillStyle = `rgba(110, 60, 30, ${0.15 + rng() * 0.25})`
    m.fillRect(rng() * SIZE, rng() * SIZE, 2 + rng() * 4, 20 + rng() * 60)
  }
  m.fillStyle = '#3f3b36'
  m.fillRect(0, SIZE / 2 - 3, SIZE, 6)
  e.fillStyle = '#000'
  e.fillRect(0, 0, SIZE, SIZE)
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      if (rng() > 0.35) continue
      const x = c * (SIZE / 6) + 10
      const y = r * (SIZE / 4) + 14
      m.fillStyle = '#1a1a1a'
      m.fillRect(x, y, 22, 10)
      e.fillStyle = rng() < 0.7 ? '#e8b060' : '#b0e0ff'
      e.fillRect(x, y, 22, 10)
    }
  }
  return { map: tileable(mc), emissive: tileable(ec) }
}

/** One city block seen from above: wet asphalt half-roads round the edges, a lot in the middle. */
export function roadTexture(): THREE.CanvasTexture {
  const size = 512
  const [c, ctx] = canvas(size, size)
  const roadPx = (ROAD_WIDTH / 2 / BLOCK_SIZE) * size
  ctx.fillStyle = '#16171c'
  ctx.fillRect(0, 0, size, size)
  // asphalt grain
  for (let i = 0; i < 4000; i++) {
    const v = 18 + Math.random() * 14
    ctx.fillStyle = `rgb(${v},${v},${v + 3})`
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2)
  }
  // pavement
  ctx.fillStyle = '#25262c'
  ctx.fillRect(roadPx, roadPx, size - roadPx * 2, size - roadPx * 2)
  ctx.strokeStyle = '#3a3c44'
  ctx.lineWidth = 6
  ctx.strokeRect(roadPx + 3, roadPx + 3, size - roadPx * 2 - 6, size - roadPx * 2 - 6)
  // lane dashes on the tile edges (centre of the road) and edge lines
  ctx.setLineDash([22, 18])
  ctx.strokeStyle = '#b89a48'
  ctx.lineWidth = 3
  for (const edge of [1.5, size - 1.5]) {
    ctx.beginPath()
    ctx.moveTo(edge, roadPx)
    ctx.lineTo(edge, size - roadPx)
    ctx.moveTo(roadPx, edge)
    ctx.lineTo(size - roadPx, edge)
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.strokeStyle = '#6a6c72'
  ctx.lineWidth = 2
  ctx.strokeRect(roadPx - 8, roadPx - 8, size - (roadPx - 8) * 2, size - (roadPx - 8) * 2)
  // crosswalks at each corner
  ctx.fillStyle = '#8a8c92'
  for (const [cx, cy] of [
    [0, 0],
    [size, 0],
    [0, size],
    [size, size]
  ]) {
    for (let i = 0; i < 6; i++) {
      const o = roadPx + 6 + i * 6
      ctx.fillRect(cx === 0 ? 0 : size - roadPx + 4, cy === 0 ? o - roadPx - 2 : size - o + roadPx - 2, roadPx - 4, 3)
    }
  }
  return tileable(c)
}

/** Soft round glow for lights, explosions and smoke. */
export function glowTexture(): THREE.CanvasTexture {
  const size = 64
  const [c, ctx] = canvas(size, size)
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.75)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(c)
}

/** Vertical fade for light beams: bright at the source (v = 1), gone at the far end. */
export function beamTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(4, 128)
  const g = ctx.createLinearGradient(0, 0, 0, 128)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 128)
  return new THREE.CanvasTexture(c)
}

// ---------------------------------------------------------------- signage

// All invented text. Vertical blade signs on the left, wide billboards on the right.
const BLADE_WORDS = ['HOTEL', 'NOODLE', 'BAR', '24H', '酒場', '電気', '薬局', '夜市', 'CLINIC', 'ARCADE', '未来', 'SUSHI']
const BOARD_WORDS = ['NEOVA', 'KAIRO TEC', 'ZENITH', 'HELIX', 'OMNI-7', 'PARALLAX', 'SYNTHA', '未来 FOODS', 'ORBITA', 'MERIDIAN', 'LUMEN', 'VOLTA']
const NEON = ['#ff2f8f', '#24e5ff', '#ffd23a', '#9b5cff', '#3dff8a', '#ff6a2a']

/** Atlas layout: 12 blade signs (64 × 256) across the top half, 12 billboards (256 × 128) below. */
export const SIGN_ATLAS = { blades: 12, boards: 12, bladeCols: 12, boardCols: 4 }

export function signAtlas(rng: Rng): THREE.CanvasTexture {
  const W = 1024
  const [c, ctx] = canvas(W, 1024)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, 1024)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const bladeW = W / SIGN_ATLAS.bladeCols
  BLADE_WORDS.forEach((word, i) => {
    const color = NEON[i % NEON.length]
    const x = i * bladeW
    ctx.fillStyle = '#07070c'
    ctx.fillRect(x + 4, 6, bladeW - 8, 500)
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.shadowColor = color
    ctx.shadowBlur = 12
    ctx.strokeRect(x + 7, 9, bladeW - 14, 494)
    ctx.fillStyle = color
    const chars = [...word]
    const step = Math.min(70, 470 / chars.length)
    ctx.font = `bold ${Math.min(52, step * 0.85)}px sans-serif`
    chars.forEach((ch, k) => ctx.fillText(ch, x + bladeW / 2, 30 + step * (k + 0.5)))
    ctx.shadowBlur = 0
  })
  const boardW = W / SIGN_ATLAS.boardCols
  const boardH = 128
  BOARD_WORDS.forEach((word, i) => {
    const x = (i % SIGN_ATLAS.boardCols) * boardW
    const y = 512 + Math.floor(i / SIGN_ATLAS.boardCols) * boardH
    const a = NEON[i % NEON.length]
    const b = NEON[(i + 2 + Math.floor(rng() * 3)) % NEON.length]
    const g = ctx.createLinearGradient(x, y, x + boardW, y + boardH)
    g.addColorStop(0, shade(a, 0.35))
    g.addColorStop(1, shade(b, 0.25))
    ctx.fillStyle = g
    ctx.fillRect(x + 3, y + 3, boardW - 6, boardH - 6)
    // abstract product art
    ctx.fillStyle = shade(b, 0.8)
    ctx.beginPath()
    ctx.arc(x + boardW * 0.8, y + boardH * 0.5, 34 + rng() * 10, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.shadowColor = a
    ctx.shadowBlur = 10
    ctx.font = 'bold 34px sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(word, x + 16, y + boardH * 0.42)
    ctx.font = '16px sans-serif'
    ctx.fillStyle = shade(a, 1)
    ctx.fillText(['TOMORROW, TODAY', 'LIVE BRIGHTER', 'NOW IN EVERY DOME', 'FEEL THE CURRENT'][i % 4], x + 16, y + boardH * 0.75)
    ctx.shadowBlur = 0
    ctx.textAlign = 'center'
  })
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** UV rectangle [u0, v0, u1, v1] of a blade sign or billboard in the atlas (v measured from the bottom). */
export function signUv(kind: 'blade' | 'board', i: number): [number, number, number, number] {
  if (kind === 'blade') {
    const w = 1 / SIGN_ATLAS.bladeCols
    return [i * w, 0.5, (i + 1) * w, 1]
  }
  const w = 1 / SIGN_ATLAS.boardCols
  const col = i % SIGN_ATLAS.boardCols
  const row = Math.floor(i / SIGN_ATLAS.boardCols)
  const h = 0.125
  return [col * w, 0.5 - (row + 1) * h, (col + 1) * w, 0.5 - row * h]
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const r = Math.round(((n >> 16) & 255) * k)
  const g = Math.round(((n >> 8) & 255) * k)
  const b = Math.round((n & 255) * k)
  return `rgb(${r},${g},${b})`
}
