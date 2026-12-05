import * as THREE from 'three'
import type { Rng } from '../engine/rng'
import { BLOCK_SIZE, ROAD_WIDTH } from '../engine/constants'

/** A tileable facade: dark wall with a grid of windows, some lit. Row 0 (bottom of the image) stays dark for roofs. */
export function windowTexture(rng: Rng): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.fillStyle = '#05070d'
  ctx.fillRect(0, 0, size, size)
  const cols = 8
  const rows = 8
  const cw = size / cols
  const ch = size / rows
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = rng()
      if (lit < 0.42) {
        ctx.fillStyle = '#0d1220'
      } else {
        const warm = rng() < 0.7
        const b = 150 + Math.floor(rng() * 105)
        ctx.fillStyle = warm ? `rgb(${b},${Math.floor(b * 0.85)},${Math.floor(b * 0.55)})` : `rgb(${Math.floor(b * 0.6)},${Math.floor(b * 0.85)},${b})`
      }
      ctx.fillRect(c * cw + 3, r * ch + 4, cw - 6, ch - 7)
    }
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * One city block seen from above: pavement in the middle, half a road along each edge with
 * dashed centre lines where neighbouring tiles meet. Repeat it once per block.
 */
export function roadTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const roadPx = ((ROAD_WIDTH / 2) / BLOCK_SIZE) * size
  ctx.fillStyle = '#11131a'
  ctx.fillRect(0, 0, size, size)
  // pavement / lot
  ctx.fillStyle = '#1b1e28'
  ctx.fillRect(roadPx, roadPx, size - roadPx * 2, size - roadPx * 2)
  ctx.strokeStyle = '#2a3346'
  ctx.lineWidth = 2
  ctx.strokeRect(roadPx + 1, roadPx + 1, size - roadPx * 2 - 2, size - roadPx * 2 - 2)
  // dashed centre lines on the tile edges
  ctx.strokeStyle = '#c9a43a'
  ctx.lineWidth = 2
  ctx.setLineDash([10, 10])
  for (const edge of [1, size - 1]) {
    ctx.beginPath()
    ctx.moveTo(edge, 0)
    ctx.lineTo(edge, size)
    ctx.moveTo(0, edge)
    ctx.lineTo(size, edge)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** Soft round glow for explosions and lights. */
export function glowTexture(): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.8)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(canvas)
}
