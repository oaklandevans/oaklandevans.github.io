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

/** Walls are drawn close to white, so each building can be painted its own colour. */
export interface Facade {
  map: THREE.CanvasTexture
}

/** A daytime window: blue-grey glass that catches a little more sky toward the top. */
function glass(m: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, light = 0): void {
  const g = m.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, `hsl(204, 26%, ${62 + light}%)`)
  g.addColorStop(1, `hsl(206, 28%, ${42 + light}%)`)
  m.fillStyle = g
  m.fillRect(x, y, w, h)
}

/** Faint blotches and streaks, so big painted walls don't look like plastic. */
function weather(m: CanvasRenderingContext2D, rng: Rng, count: number, strength: number): void {
  for (let i = 0; i < count; i++) {
    m.fillStyle = `rgba(${rng() < 0.7 ? '70, 60, 50' : '255, 255, 255'}, ${rng() * strength})`
    m.fillRect(rng() * SIZE, rng() * SIZE, 2 + rng() * 10, 8 + rng() * 50)
  }
}

/** Housing: painted plaster with a grid of windows, some with shutters, blinds or a balcony. */
export function officeFacade(rng: Rng): Facade {
  const [c, m] = canvas(SIZE, SIZE)
  m.fillStyle = '#f7f4ee'
  m.fillRect(0, 0, SIZE, SIZE)
  weather(m, rng, 60, 0.06)
  for (let r = 0; r < CELLS; r++) {
    m.fillStyle = 'rgba(60, 50, 40, 0.12)'
    m.fillRect(0, r * CELL + CELL - 2, SIZE, 2) // floor line
    for (let col = 0; col < CELLS; col++) {
      const x = col * CELL + 9
      const y = r * CELL + 6
      const w = CELL - 18
      const h = CELL - 13
      if (rng() < 0.3) {
        m.fillStyle = 'rgba(50, 70, 70, 0.45)' // shutters
        m.fillRect(x - 5, y, 4, h)
        m.fillRect(x + w + 1, y, 4, h)
      }
      m.fillStyle = '#ffffff'
      m.fillRect(x - 1, y - 1, w + 2, h + 3)
      glass(m, x, y, w, h, rng() * 8 - 4)
      if (rng() < 0.3) {
        m.fillStyle = 'rgba(255, 250, 235, 0.75)' // blinds
        m.fillRect(x, y, w, h * (0.25 + rng() * 0.5))
      }
      if (rng() < 0.2) {
        m.fillStyle = 'rgba(70, 70, 75, 0.75)' // balcony rail
        m.fillRect(x - 5, y + h - 5, w + 10, 1.5)
        for (let k = 0; k <= 6; k++) m.fillRect(x - 5 + ((w + 9) * k) / 6, y + h - 5, 1, 7)
      }
      m.fillStyle = 'rgba(60, 50, 40, 0.22)'
      m.fillRect(x - 1, y + h + 2, w + 2, 2) // shade under the sill
    }
  }
  return { map: tileable(c) }
}

/** Flats and offices: long bands of glass between pale concrete floors. */
export function ribbonFacade(rng: Rng): Facade {
  const [c, m] = canvas(SIZE, SIZE)
  m.fillStyle = '#f2f1ec'
  m.fillRect(0, 0, SIZE, SIZE)
  weather(m, rng, 40, 0.05)
  for (let r = 0; r < CELLS; r++) {
    const y = r * CELL + 6
    const h = CELL - 15
    for (let x = 0; x < SIZE; x += 16) {
      glass(m, x, y, 16, h, rng() * 10 - 5)
      if (rng() < 0.18) {
        m.fillStyle = 'rgba(255, 252, 240, 0.7)'
        m.fillRect(x, y, 16, h * (0.3 + rng() * 0.6))
      }
      m.fillStyle = '#e6e6e2'
      m.fillRect(x, y, 2, h)
    }
    m.fillStyle = 'rgba(40, 40, 50, 0.22)'
    m.fillRect(0, y, SIZE, 2) // shade from the slab above
  }
  return { map: tileable(c) }
}

/** Workshops and sheds: ribbed panels faded by the sun, streaks of rust, a few high windows. */
export function industrialFacade(rng: Rng): Facade {
  const [c, m] = canvas(SIZE, SIZE)
  m.fillStyle = '#e4e1da'
  m.fillRect(0, 0, SIZE, SIZE)
  for (let x = 0; x < SIZE; x += 8) {
    m.fillStyle = x % 16 === 0 ? '#d2cfc7' : '#f0eee8'
    m.fillRect(x, 0, 4, SIZE)
  }
  // panels repainted at different times
  for (let i = 0; i < 9; i++) {
    m.fillStyle = `rgba(${rng() < 0.5 ? '255, 250, 235' : '110, 105, 95'}, ${0.1 + rng() * 0.12})`
    m.fillRect(Math.floor(rng() * 8) * 32, Math.floor(rng() * 4) * 64, 32, 64)
  }
  for (let i = 0; i < 16; i++) {
    m.fillStyle = `rgba(150, 84, 44, ${0.12 + rng() * 0.2})`
    m.fillRect(rng() * SIZE, rng() * SIZE, 2 + rng() * 3, 16 + rng() * 50)
  }
  m.fillStyle = '#b5b1a8'
  m.fillRect(0, SIZE / 2 - 2, SIZE, 4)
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 6; col++) {
      if (rng() > 0.35) continue
      const x = col * (SIZE / 6) + 10
      const y = r * (SIZE / 4) + 14
      m.fillStyle = '#f7f5f0'
      m.fillRect(x - 1, y - 1, 24, 12)
      glass(m, x, y, 22, 10)
    }
  }
  return { map: tileable(c) }
}

/** Surface palettes for the ground under each district. */
export type GroundKind = 'asphalt' | 'farm' | 'dirt' | 'deck'

const GROUND: Record<GroundKind, { road: string; grain: [number, number]; lot: string; kerb: string; dash: string; edge: string; zebra: string }> = {
  asphalt: { road: '#7c7e82', grain: [116, 22], lot: '#c3bcab', kerb: '#dcd7ca', dash: '#f6f3ea', edge: '#a9aaab', zebra: '#f2f0e8' },
  farm: { road: '#a3957c', grain: [140, 34], lot: '#8fa85a', kerb: '#7f9650', dash: '#c9bd9f', edge: '#93866d', zebra: '#cfc4a8' },
  dirt: { road: '#d0a975', grain: [178, 38], lot: '#bd9160', kerb: '#a97f50', dash: '#ecd6ac', edge: '#b48a5b', zebra: '#e8d0a2' },
  deck: { road: '#b4b0a7', grain: [166, 20], lot: '#cbc7bc', kerb: '#9c988f', dash: '#e9b625', edge: '#e2b53a', zebra: '#e9b625' }
}

/** Greenhouse: white glazing bars over clear glass, with rows of green inside. */
export function greenhouseFacade(rng: Rng): Facade {
  const [c, m] = canvas(SIZE, SIZE)
  const pane = SIZE / 8
  for (let r = 0; r < 8; r++) {
    for (let col = 0; col < 8; col++) {
      const x = col * pane
      const y = r * pane
      const g = m.createLinearGradient(0, y, 0, y + pane)
      g.addColorStop(0, `hsl(168, 34%, ${84 + rng() * 6}%)`)
      g.addColorStop(1, `hsl(150, 30%, ${68 + rng() * 8}%)`)
      m.fillStyle = g
      m.fillRect(x, y, pane, pane)
      for (let k = 0; k < 5; k++) {
        m.fillStyle = `hsla(${95 + rng() * 30}, 42%, ${36 + rng() * 14}%, 0.6)`
        const h = pane * (0.25 + rng() * 0.3)
        m.fillRect(x + rng() * (pane - 8), y + pane - h, 4 + rng() * 6, h)
      }
    }
  }
  m.fillStyle = '#fbfdfb'
  for (let i = 0; i <= 8; i++) {
    m.fillRect(i * pane - 1.5, 0, 3, SIZE)
    m.fillRect(0, i * pane - 1.5, SIZE, 3)
  }
  return { map: tileable(c) }
}

/** Quarry rock: soft bands of sandstone, with grit and a few cracks. */
export function rockFacade(rng: Rng): Facade {
  const [c, m] = canvas(SIZE, SIZE)
  let y = 0
  while (y < SIZE) {
    const h = 6 + rng() * 22
    m.fillStyle = `hsl(${26 + rng() * 12}, ${34 + rng() * 18}%, ${64 + rng() * 18}%)`
    m.fillRect(0, y, SIZE, h)
    m.fillStyle = 'rgba(110, 70, 40, 0.25)'
    m.fillRect(0, y, SIZE, 1.5)
    y += h
  }
  for (let i = 0; i < 2600; i++) {
    m.fillStyle = `rgba(${rng() < 0.5 ? '110, 70, 45' : '255, 235, 205'}, ${0.06 + rng() * 0.16})`
    m.fillRect(rng() * SIZE, rng() * SIZE, 1 + rng() * 3, 1 + rng() * 3)
  }
  m.strokeStyle = 'rgba(100, 62, 38, 0.4)'
  for (let i = 0; i < 9; i++) {
    m.lineWidth = 1 + rng() * 1.5
    let x = rng() * SIZE
    let cy = rng() * SIZE
    m.beginPath()
    m.moveTo(x, cy)
    for (let k = 0; k < 4; k++) {
      x += (rng() - 0.5) * 30
      cy += 8 + rng() * 18
      m.lineTo(x, cy)
    }
    m.stroke()
  }
  return { map: tileable(c) }
}

/** Dockside warehouse: corrugated walls, hazard stripes along the base and a band of high windows. */
export function warehouseFacade(rng: Rng): Facade {
  const [c, m] = canvas(SIZE, SIZE)
  m.fillStyle = '#ece9e2'
  m.fillRect(0, 0, SIZE, SIZE)
  for (let x = 0; x < SIZE; x += 6) {
    m.fillStyle = 'rgba(60, 65, 75, 0.14)'
    m.fillRect(x, 0, 2.5, SIZE)
  }
  weather(m, rng, 40, 0.1)
  for (let x = 4; x < SIZE; x += 16) glass(m, x, 58, 12, 12, rng() * 8 - 4)
  // hazard stripes along the floor line (v = 0 is the bottom of the canvas)
  m.fillStyle = '#5b5e63'
  m.fillRect(0, SIZE - 14, SIZE, 14)
  m.fillStyle = '#f0bd2c'
  for (let x = -32; x < SIZE; x += 32) {
    m.beginPath()
    m.moveTo(x, SIZE)
    m.lineTo(x + 16, SIZE)
    m.lineTo(x + 30, SIZE - 14)
    m.lineTo(x + 14, SIZE - 14)
    m.fill()
  }
  return { map: tileable(c) }
}

/** Ship's side, one repeat from keel to rail: dark below the waterline, painted plates and portholes above. */
export function hullFacade(rng: Rng): Facade {
  const [c, m] = canvas(SIZE, SIZE)
  m.fillStyle = '#f0f0ee'
  m.fillRect(0, 0, SIZE, SIZE)
  m.fillStyle = 'rgba(60, 70, 85, 0.16)'
  for (let r = 0; r < 8; r++) {
    m.fillRect(0, r * 32, SIZE, 1.5)
    for (let x = (r % 2) * 24; x < SIZE; x += 48) m.fillRect(x, r * 32, 1.5, 32)
  }
  for (let i = 0; i < 26; i++) {
    m.fillStyle = `rgba(150, 90, 55, ${0.06 + rng() * 0.16})`
    m.fillRect(rng() * SIZE, rng() * SIZE, 2 + rng() * 4, 10 + rng() * 34)
  }
  for (const row of [52, 104]) {
    for (let x = 14; x < SIZE; x += 32) {
      m.fillStyle = '#ffffff'
      m.beginPath()
      m.arc(x, row, 6, 0, Math.PI * 2)
      m.fill()
      m.fillStyle = '#4f6b7e'
      m.beginPath()
      m.arc(x, row, 4, 0, Math.PI * 2)
      m.fill()
    }
  }
  m.fillStyle = '#ffffff'
  m.fillRect(0, 178, SIZE, 6)
  m.fillStyle = '#3d444d'
  m.fillRect(0, 184, SIZE, SIZE - 184)
  return { map: tileable(c) }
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
    // joints between the concrete slabs
    ctx.strokeStyle = 'rgba(90, 86, 78, 0.35)'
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
  // crosswalks (yellow on the quay) at each corner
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

// ---------------------------------------------------------------- signage

// Plain words, not brand names, so no sign matches a real company.
const SHOPS: [name: string, line: string][] = [
  ['HOT SOUP', 'OPEN ALL NIGHT'],
  ['ROOF BAR', 'LEVEL 3, EAST SIDE'],
  ['TAXI RANK', 'OPEN ALL NIGHT'],
  ['BATHS', 'WALK RIGHT IN'],
  ['DRY CLEAN', 'READY BY FIVE'],
  ['TEA HOUSE', 'WALK RIGHT IN'],
  ['TOOL HIRE', 'BY THE DAY'],
  ['MARKET', 'FRESH EVERY MORNING'],
  ['HAIRCUTS', 'WALK RIGHT IN'],
  ['KARAOKE', 'LEVEL 3, EAST SIDE'],
  ['BIKE SHOP', 'REPAIRS WHILE YOU WAIT'],
  ['BAKERY', 'FRESH EVERY MORNING']
]
const PAINTS = ['#b8452f', '#1f6f78', '#e2a02c', '#2f5d8c', '#5d7f3a', '#8a4a6b']

/** Atlas layout: 12 shop boards in the top three rows, then wayfinding boards numbered 1 to 12. */
export const SIGNS = 12
const SIGN_COLS = 4
const SIGN_ROWS = 6

export function signAtlas(): THREE.CanvasTexture {
  const w = 256
  const h = 128
  const [c, ctx] = canvas(w * SIGN_COLS, h * SIGN_ROWS)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  const board = (slot: number, back: string, edge: string): [number, number] => {
    const x = (slot % SIGN_COLS) * w
    const y = Math.floor(slot / SIGN_COLS) * h
    ctx.fillStyle = edge
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = back
    ctx.fillRect(x + 7, y + 7, w - 14, h - 14)
    return [x + w / 2, y]
  }
  SHOPS.forEach(([name, line], i) => {
    const paint = PAINTS[i % PAINTS.length]
    const dark = i % 2 === 0
    const [cx, y] = board(i, dark ? paint : '#f6efdd', dark ? '#f6efdd' : paint)
    ctx.fillStyle = dark ? '#fdf8ea' : paint
    ctx.font = 'bold 42px sans-serif'
    ctx.fillText(name, cx, y + 52, w - 34)
    ctx.font = 'bold 17px sans-serif'
    ctx.fillText(line, cx, y + 93, w - 34)
  })
  for (let i = 0; i < SIGNS; i++) {
    const [cx, y] = board(SIGNS + i, '#f7f5ee', '#27506b')
    ctx.fillStyle = '#27506b'
    ctx.font = 'bold 100px sans-serif'
    ctx.fillText(String(i + 1), cx, y + h / 2 + 6)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** UV rectangle [u0, v0, u1, v1] of a shop board or a numbered board in the atlas (v measured from the bottom). */
export function signUv(kind: 'board' | 'number', i: number): [number, number, number, number] {
  const slot = (kind === 'number' ? SIGNS : 0) + (i % SIGNS)
  const col = slot % SIGN_COLS
  const row = Math.floor(slot / SIGN_COLS)
  return [col / SIGN_COLS, 1 - (row + 1) / SIGN_ROWS, (col + 1) / SIGN_COLS, 1 - row / SIGN_ROWS]
}
