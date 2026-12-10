import type { GameState } from '../engine/types'
import { ENEMY_RADIUS } from '../engine/SkyCorpEngine'
import type { OverlayInfo, TargetScreenInfo, WaypointScreenInfo } from './SceneRenderer'

const RADAR_RANGE = 700
const HUD_GREEN = '#7dffb0'
const HUD_AMBER = '#ffcf5a'
const HUD_RED = '#ff4d6a'
const HUD_CYAN = '#5ae8ff'
const HUD_BLUE = '#4a9cff'
const TOUCH_RADAR_TOP = 96

/** 'touch' moves the radar up under the score readout, out from under the right thumbstick. */
export type OverlayLayout = 'desktop' | 'touch'

/** 2D layer over the 3D view: crosshair, target bracket, waypoint marker, off-screen arrows and radar. */
export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: GameState,
  info: OverlayInfo | null,
  layout: OverlayLayout = 'desktop'
): void {
  ctx.clearRect(0, 0, w, h)
  const s = state.ship
  if (state.phase === 'ready' || state.phase === 'gameOver') return

  if (s.hitFlash > 0) {
    ctx.fillStyle = `rgba(255, 30, 50, ${s.hitFlash * 0.9})`
    ctx.fillRect(0, 0, w, h)
  }
  if (!s.alive) return

  ctx.lineWidth = 2
  ctx.font = '12px monospace'
  drawCrosshair(ctx, w / 2, h / 2 + h * 0.03)
  if (info?.waypoint) drawWaypoint(ctx, w, h, info.waypoint)
  if (info?.target) drawTarget(ctx, w, h, info.target)
  drawRadar(ctx, w, h, state, layout)
}

function drawCrosshair(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.strokeStyle = HUD_GREEN
  ctx.beginPath()
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ]) {
    ctx.moveTo(cx + dx * 6, cy + dy * 6)
    ctx.lineTo(cx + dx * 16, cy + dy * 16)
  }
  ctx.stroke()
}

function drawTarget(ctx: CanvasRenderingContext2D, w: number, h: number, t: TargetScreenInfo): void {
  const color = t.locked ? HUD_RED : HUD_AMBER
  ctx.strokeStyle = color
  ctx.fillStyle = color
  if (t.onScreen) {
    const r = Math.max(14, Math.min(40, 3000 / Math.max(1, t.distance)))
    const c = r * 0.45
    ctx.beginPath()
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ]) {
      ctx.moveTo(t.x + sx * r, t.y + sy * (r - c))
      ctx.lineTo(t.x + sx * r, t.y + sy * r)
      ctx.lineTo(t.x + sx * (r - c), t.y + sy * r)
    }
    ctx.stroke()
    if (t.locked) {
      ctx.beginPath()
      ctx.arc(t.x, t.y, r * 0.35, 0, Math.PI * 2)
      ctx.stroke()
    }
    // health bar + range
    ctx.fillRect(t.x - r, t.y + r + 5, r * 2 * t.hpFraction, 3)
    ctx.strokeRect(t.x - r, t.y + r + 5, r * 2, 3)
    ctx.textAlign = 'center'
    ctx.fillText(`${t.distance}m${t.locked ? '  LOCK' : ''}`, t.x, t.y - r - 6)
  } else {
    // Arrow on the screen edge pointing toward the target.
    const cx = w / 2
    const cy = h / 2
    const ang = Math.atan2(t.y - cy, t.x - cx)
    const ex = cx + Math.cos(ang) * (Math.min(w, h) * 0.42)
    const ey = cy + Math.sin(ang) * (Math.min(w, h) * 0.42)
    ctx.save()
    ctx.translate(ex, ey)
    ctx.rotate(ang)
    ctx.beginPath()
    ctx.moveTo(14, 0)
    ctx.lineTo(-6, -9)
    ctx.lineTo(-6, 9)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
}

function drawWaypoint(ctx: CanvasRenderingContext2D, w: number, h: number, p: WaypointScreenInfo): void {
  ctx.strokeStyle = HUD_CYAN
  ctx.fillStyle = HUD_CYAN
  ctx.textAlign = 'center'
  if (p.onScreen) {
    const r = 9
    ctx.beginPath()
    ctx.moveTo(p.x, p.y - r)
    ctx.lineTo(p.x + r, p.y)
    ctx.lineTo(p.x, p.y + r)
    ctx.lineTo(p.x - r, p.y)
    ctx.closePath()
    ctx.stroke()
    ctx.fillText(p.label, p.x, p.y - r - 6)
    ctx.fillText(`${p.distance}m`, p.x, p.y + r + 14)
    return
  }
  // Hollow chevron on the screen edge (the target's arrow is solid).
  const cx = w / 2
  const cy = h / 2
  const ang = Math.atan2(p.y - cy, p.x - cx)
  const reach = Math.min(w, h) * 0.38
  const ex = cx + Math.cos(ang) * reach
  const ey = cy + Math.sin(ang) * reach
  ctx.save()
  ctx.translate(ex, ey)
  ctx.rotate(ang)
  ctx.beginPath()
  ctx.moveTo(-4, -10)
  ctx.lineTo(8, 0)
  ctx.lineTo(-4, 10)
  ctx.stroke()
  ctx.restore()
  ctx.fillText(`${p.label} ${p.distance}m`, ex, ey + (Math.sin(ang) > 0 ? -16 : 22))
}

function drawRadar(ctx: CanvasRenderingContext2D, w: number, h: number, state: GameState, layout: OverlayLayout): void {
  const r = Math.min(90, Math.min(w, h) * 0.15)
  const cx = w - r - 16
  // On touch screens the bottom corners belong to the thumbsticks, so the radar sits under the score instead.
  const cy = layout === 'touch' ? TOUCH_RADAR_TOP + r : h - r - 16
  const s = state.ship
  ctx.save()
  ctx.fillStyle = 'rgba(5, 20, 18, 0.65)'
  ctx.strokeStyle = 'rgba(125, 255, 176, 0.6)'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, r / 2, 0, Math.PI * 2)
  ctx.moveTo(cx - r, cy)
  ctx.lineTo(cx + r, cy)
  ctx.moveTo(cx, cy - r)
  ctx.lineTo(cx, cy + r)
  ctx.strokeStyle = 'rgba(125, 255, 176, 0.2)'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.clip()

  // Rotate so the ship's nose is always "up" on the radar.
  const cos = Math.cos(s.yaw)
  const sin = Math.sin(s.yaw)
  const toRadar = (x: number, z: number): [number, number] => {
    const dx = x - s.pos.x
    const dz = z - s.pos.z
    // ship-local: right = (cos, -sin), forward = (-sin, -cos)
    const lr = dx * cos - dz * sin
    const lf = -dx * sin - dz * cos
    return [cx + (lr / RADAR_RANGE) * r, cy - (lf / RADAR_RANGE) * r]
  }

  const cps = state.mission.checkpoints
  const next = state.mission.checkpointIndex
  for (let i = next; i < Math.min(cps.length, next + 2); i++) {
    const [qx, qy] = toRadar(cps[i].x, cps[i].z)
    ctx.strokeStyle = HUD_CYAN
    ctx.globalAlpha = i === next ? 1 : 0.4
    ctx.beginPath()
    ctx.arc(qx, qy, 5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (state.beacon && state.beacon.hp > 0) {
    const [bx, by] = toRadar(state.beacon.pos.x, state.beacon.pos.z)
    ctx.fillStyle = '#3dff8a'
    ctx.fillRect(bx - 4, by - 4, 8, 8)
  }
  for (const pk of state.pickups) {
    const [px, py] = toRadar(pk.pos.x, pk.pos.z)
    ctx.fillStyle = pk.kind === 'hull' ? '#3dff8a' : '#4aa8ff'
    ctx.fillRect(px - 2, py - 2, 4, 4)
  }
  for (const e of state.enemies) {
    const [ex, ey] = toRadar(e.pos.x, e.pos.z)
    if (e.kind === 'civilian') {
      ctx.fillStyle = 'rgba(200, 220, 255, 0.45)'
      ctx.fillRect(ex - 1, ey - 1, 2, 2)
      continue
    }
    if (e.kind === 'convoy') {
      ctx.fillStyle = HUD_BLUE
      ctx.fillRect(ex - 3, ey - 3, 6, 6)
      continue
    }
    if (e.kind === 'depot') {
      ctx.fillStyle = e.id === s.targetId ? '#ffffff' : HUD_RED
      ctx.fillRect(ex - 3, ey - 3, 6, 6)
      continue
    }
    ctx.fillStyle = e.id === s.targetId ? '#ffffff' : e.objective ? HUD_RED : HUD_AMBER
    const size = e.kind === 'carrier' ? 7 : ENEMY_RADIUS[e.kind] > 6 ? 4 : 3
    ctx.beginPath()
    ctx.arc(ex, ey, size, 0, Math.PI * 2)
    ctx.fill()
    // tick showing whether it's above or below us
    const dy = e.pos.y - s.pos.y
    if (Math.abs(dy) > 25) {
      ctx.fillRect(ex - 3, dy > 0 ? ey - 7 : ey + 5, 6, 2)
    }
  }
  ctx.restore()
  // own ship
  ctx.fillStyle = HUD_GREEN
  ctx.beginPath()
  ctx.moveTo(cx, cy - 7)
  ctx.lineTo(cx - 5, cy + 5)
  ctx.lineTo(cx + 5, cy + 5)
  ctx.closePath()
  ctx.fill()
}
