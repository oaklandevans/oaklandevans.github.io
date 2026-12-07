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

/** Surface palettes for the ground under each district. */
export type GroundKind = 'asphalt' | 'farm' | 'dirt' | 'deck'

const GROUND: Record<GroundKind, { road: string; grain: [number, number]; lot: string; kerb: string; dash: string; edge: string; zebra: string }> = {
  asphalt: { road: '#16171c', grain: [18, 14], lot: '#25262c', kerb: '#3a3c44', dash: '#b89a48', edge: '#6a6c72', zebra: '#8a8c92' },
  farm: { road: '#1d1d1c', grain: [22, 12], lot: '#1e2418', kerb: '#3c3a30', dash: '#a8a070', edge: '#5c5a4c', zebra: '#7c7a6c' },
  dirt: { road: '#33251b', grain: [40, 22], lot: '#2a1f17', kerb: '#4a3526', dash: '#c27a32', edge: '#6a4a32', zebra: '#8a6a4a' },
  deck: { road: '#1b1f27', grain: [24, 10], lot: '#2a2f38', kerb: '#46505e', dash: '#3fb4ff', edge: '#5a6a80', zebra: '#d8b030' }
}

/** Greenhouse glazing: a light frame over glass, lit from inside by magenta grow lamps and green leaves. */
export function greenhouseFacade(rng: Rng): Facade {
  const [mc, m] = canvas(SIZE, SIZE)
  const [ec, e] = canvas(SIZE, SIZE)
  m.fillStyle = '#2a3a34'
  m.fillRect(0, 0, SIZE, SIZE)
  e.fillStyle = '#000'
  e.fillRect(0, 0, SIZE, SIZE)
  const pane = SIZE / 8
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const x = c * pane + 2
      const y = r * pane + 2
      const lit = rng() < 0.8
      m.fillStyle = lit ? '#3c5a4a' : '#22302c'
      m.fillRect(x, y, pane - 4, pane - 4)
      if (!lit) continue
      const g = e.createLinearGradient(x, y, x, y + pane)
      const pink = 0.55 + rng() * 0.4
      g.addColorStop(0, `rgba(${Math.round(230 * pink)}, ${Math.round(70 * pink)}, ${Math.round(210 * pink)}, 1)`)
      g.addColorStop(1, `rgba(${Math.round(120 * pink)}, ${Math.round(40 * pink)}, ${Math.round(170 * pink)}, 1)`)
      e.fillStyle = g
      e.fillRect(x, y, pane - 4, pane - 4)
      // plants silhouetted against the lamps
      e.fillStyle = 'rgba(30, 90, 40, 0.85)'
      for (let k = 0; k < 3; k++) e.fillRect(x + rng() * (pane - 10), y + pane * 0.55, 3 + rng() * 5, pane * 0.4)
    }
  }
  // glazing bars
  m.fillStyle = '#a8b8b0'
  for (let i = 0; i <= 8; i++) {
    m.fillRect(i * pane - 1, 0, 2, SIZE)
    m.fillRect(0, i * pane - 1, SIZE, 2)
  }
  return { map: tileable(mc), emissive: tileable(ec) }
}

/** Canyon rock: layered strata in rust and ochre, cracks, and the odd lamp of a cliff-face working. */
export function rockFacade(rng: Rng): Facade {
  const [mc, m] = canvas(SIZE, SIZE)
  const [ec, e] = canvas(SIZE, SIZE)
  let y = 0
  while (y < SIZE) {
    const h = 6 + rng() * 22
    const l = 32 + rng() * 26
    m.fillStyle = `hsl(${18 + rng() * 14}, ${30 + rng() * 22}%, ${l}%)`
    m.fillRect(0, y, SIZE, h)
    y += h
  }
  // grit and cracks
  for (let i = 0; i < 2600; i++) {
    m.fillStyle = `rgba(${rng() < 0.5 ? '20,10,5' : '200,150,110'}, ${0.08 + rng() * 0.18})`
    m.fillRect(rng() * SIZE, rng() * SIZE, 1 + rng() * 3, 1 + rng() * 3)
  }
  m.strokeStyle = 'rgba(25, 12, 6, 0.55)'
  for (let i = 0; i < 14; i++) {
    m.lineWidth = 1 + rng() * 2
    let x = rng() * SIZE
    let cy = rng() * SIZE
    m.beginPath()
    m.moveTo(x, cy)
    for (let k = 0; k < 5; k++) {
      x += (rng() - 0.5) * 30
      cy += 10 + rng() * 25
      m.lineTo(x, cy)
    }
    m.stroke()
  }
  e.fillStyle = '#000'
  e.fillRect(0, 0, SIZE, SIZE)
  // the odd work lamp and lit adit mouth (kept sparse so the rock doesn't read as windows)
  for (let i = 0; i < 3; i++) {
    const x = rng() * (SIZE - 24)
    const ly = rng() * (SIZE - 16)
    if (rng() < 0.3) {
      m.fillStyle = '#120a06'
      m.fillRect(x, ly, 18, 12)
      e.fillStyle = '#c87a30'
      e.fillRect(x + 2, ly + 2, 14, 10)
    } else {
      e.fillStyle = '#ffd890'
      e.fillRect(x, ly, 3, 3)
    }
  }
  return { map: tileable(mc), emissive: tileable(ec) }
}

/** Shipyard hangar: big ribbed doors, hazard striping along the base, a band of lit office windows. */
export function hangarFacade(rng: Rng): Facade {
  const [mc, m] = canvas(SIZE, SIZE)
  const [ec, e] = canvas(SIZE, SIZE)
  m.fillStyle = '#6a7078'
  m.fillRect(0, 0, SIZE, SIZE)
  for (let x = 0; x < SIZE; x += 32) {
    m.fillStyle = '#5a6068'
    m.fillRect(x, 0, 2, SIZE)
  }
  for (let yy = 0; yy < SIZE; yy += 12) {
    m.fillStyle = 'rgba(0,0,0,0.12)'
    m.fillRect(0, yy, SIZE, 1)
  }
  // hazard stripes along the floor line (v = 0 is the bottom of the canvas)
  for (let x = -32; x < SIZE; x += 24) {
    m.fillStyle = '#d0a020'
    m.beginPath()
    m.moveTo(x, SIZE)
    m.lineTo(x + 12, SIZE)
    m.lineTo(x + 28, SIZE - 16)
    m.lineTo(x + 16, SIZE - 16)
    m.fill()
  }
  e.fillStyle = '#000'
  e.fillRect(0, 0, SIZE, SIZE)
  // lit window band
  for (let x = 4; x < SIZE; x += 16) {
    m.fillStyle = '#141820'
    m.fillRect(x, 60, 12, 10)
    if (rng() < 0.55) {
      e.fillStyle = rng() < 0.7 ? '#bfe0ff' : '#ffd8a0'
      e.fillRect(x, 60, 12, 10)
    }
  }
  // number-plate lamps
  for (let x = 20; x < SIZE; x += 128) {
    e.fillStyle = '#ff8a2a'
    e.fillRect(x, 150, 6, 6)
  }
  return { map: tileable(mc), emissive: tileable(ec) }
}

/** Ship hull plating: offset panels, weathering, and a row of lit portholes. */
export function hullFacade(rng: Rng): Facade {
  const [mc, m] = canvas(SIZE, SIZE)
  const [ec, e] = canvas(SIZE, SIZE)
  m.fillStyle = '#8a9098'
  m.fillRect(0, 0, SIZE, SIZE)
  for (let r = 0; r < 8; r++) {
    const off = (r % 2) * 24
    for (let x = -off; x < SIZE; x += 48) {
      const l = 50 + rng() * 14
      m.fillStyle = `hsl(215, 6%, ${l}%)`
      m.fillRect(x + 1, r * 32 + 1, 46, 30)
    }
  }
  for (let i = 0; i < 30; i++) {
    m.fillStyle = `rgba(30, 30, 35, ${0.1 + rng() * 0.2})`
    m.fillRect(rng() * SIZE, rng() * SIZE, 2 + rng() * 20, 1 + rng() * 3)
  }
  e.fillStyle = '#000'
  e.fillRect(0, 0, SIZE, SIZE)
  for (const row of [96, 224]) {
    for (let x = 8; x < SIZE; x += 20) {
      m.fillStyle = '#1a1e26'
      m.beginPath()
      m.arc(x, row, 4, 0, Math.PI * 2)
      m.fill()
      if (rng() < 0.6) {
        e.fillStyle = '#d8ecff'
        e.beginPath()
        e.arc(x, row, 3.5, 0, Math.PI * 2)
        e.fill()
      }
    }
  }
  return { map: tileable(mc), emissive: tileable(ec) }
}

/** Steel lattice for cranes, derricks and pylons; transparent between the girders (use alphaTest). */
export function latticeTexture(): THREE.CanvasTexture {
  const size = 64
  const [c, ctx] = canvas(size, size)
  ctx.clearRect(0, 0, size, size)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 5
  ctx.strokeRect(2.5, -4, size - 5, size + 8) // uprights
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(0, 1.5)
  ctx.lineTo(size, 1.5)
  ctx.moveTo(4, 4)
  ctx.lineTo(size - 4, size - 4)
  ctx.moveTo(size - 4, 4)
  ctx.lineTo(4, size - 4)
  ctx.stroke()
  return tileable(c)
}

/** Crop rows seen from above, in greyscale so each field can be tinted its own colour. */
export function fieldTexture(): THREE.CanvasTexture {
  const size = 256
  const [c, ctx] = canvas(size, size)
  ctx.fillStyle = '#8a8a8a'
  ctx.fillRect(0, 0, size, size)
  for (let x = 0; x < size; x += 8) {
    ctx.fillStyle = '#d8d8d8'
    ctx.fillRect(x, 0, 5, size)
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.4})`
      ctx.fillRect(x + Math.random() * 5, Math.random() * size, 2, 3 + Math.random() * 6)
    }
  }
  // irrigation channel
  ctx.fillStyle = '#3a3a3a'
  ctx.fillRect(0, size / 2 - 3, size, 6)
  return tileable(c)
}

/** One city block seen from above: half-roads round the edges, a lot in the middle. */
export function roadTexture(kind: GroundKind = 'asphalt'): THREE.CanvasTexture {
  const size = 512
  const pal = GROUND[kind]
  const [c, ctx] = canvas(size, size)
  const roadPx = (ROAD_WIDTH / 2 / BLOCK_SIZE) * size
  ctx.fillStyle = pal.road
  ctx.fillRect(0, 0, size, size)
  // surface grain
  for (let i = 0; i < 4000; i++) {
    const v = pal.grain[0] + Math.random() * pal.grain[1]
    ctx.fillStyle = kind === 'dirt' ? `rgb(${v + 14},${v},${v - 8})` : `rgb(${v},${v},${v + 3})`
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2)
  }
  // lot
  ctx.fillStyle = pal.lot
  ctx.fillRect(roadPx, roadPx, size - roadPx * 2, size - roadPx * 2)
  if (kind === 'deck') {
    // riveted deck plates
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.8)'
    ctx.lineWidth = 2
    for (let x = 0; x <= size; x += 64) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, size)
      ctx.moveTo(0, x)
      ctx.lineTo(size, x)
      ctx.stroke()
    }
  }
  ctx.strokeStyle = pal.kerb
  ctx.lineWidth = 6
  ctx.strokeRect(roadPx + 3, roadPx + 3, size - roadPx * 2 - 6, size - roadPx * 2 - 6)
  // lane dashes on the tile edges (centre of the road) and edge lines
  ctx.setLineDash(kind === 'deck' ? [6, 26] : [22, 18])
  ctx.strokeStyle = pal.dash
  ctx.lineWidth = kind === 'deck' ? 6 : 3
  for (const edge of [1.5, size - 1.5]) {
    ctx.beginPath()
    ctx.moveTo(edge, roadPx)
    ctx.lineTo(edge, size - roadPx)
    ctx.moveTo(roadPx, edge)
    ctx.lineTo(size - roadPx, edge)
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.strokeStyle = pal.edge
  ctx.lineWidth = 2
  ctx.strokeRect(roadPx - 8, roadPx - 8, size - (roadPx - 8) * 2, size - (roadPx - 8) * 2)
  // crosswalks (hazard chevrons on the deck) at each corner
  ctx.fillStyle = pal.zebra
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

/** An invented ocean world for the shipyard sky: seas, ragged continents, ice caps and cloud bands. */
export function planetTexture(rng: Rng): THREE.CanvasTexture {
  const W = 1024
  const H = 512
  const [c, ctx] = canvas(W, H)
  const sea = ctx.createLinearGradient(0, 0, 0, H)
  sea.addColorStop(0, '#0d2a52')
  sea.addColorStop(0.5, '#123e72')
  sea.addColorStop(1, '#0b2448')
  ctx.fillStyle = sea
  ctx.fillRect(0, 0, W, H)
  // continents: clusters of overlapping blobs, drawn twice across the seam so the wrap is clean
  const land = ['#3d5a2c', '#56682e', '#7a6a3a', '#4a4a2a']
  for (let k = 0; k < 9; k++) {
    const cx = rng() * W
    const cy = H * (0.2 + rng() * 0.6)
    const color = land[Math.floor(rng() * land.length)]
    for (let i = 0; i < 40; i++) {
      const x = cx + (rng() - 0.5) * 220
      const y = cy + (rng() - 0.5) * 110
      const r = 8 + rng() * 34
      for (const off of [-W, 0, W]) {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x + off, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  // ice caps
  ctx.fillStyle = '#dfe8f0'
  ctx.fillRect(0, 0, W, H * 0.06)
  ctx.fillRect(0, H * 0.94, W, H * 0.06)
  // cloud streaks
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.12 + rng() * 0.3})`
    const x = rng() * W
    const y = rng() * H
    const w = 30 + rng() * 160
    ctx.beginPath()
    ctx.ellipse(x, y, w, 3 + rng() * 7, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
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
