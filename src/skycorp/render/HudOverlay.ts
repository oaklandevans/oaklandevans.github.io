import type { GameState } from '../engine/types'
import { ENEMY_RADIUS } from '../engine/SkyCorpEngine'
import { HUD } from './palette'
import type { OverlayInfo, TargetScreenInfo, WaypointScreenInfo } from './SceneRenderer'

const RADAR_RANGE = 700
const BACKING = 'rgba(10, 18, 30, 0.82)' // HUD.backing at HUD.backingAlpha
const OFF = '#8e99a8' // dark towers and broken-down buses on the radar
const TOUCH_RADAR_TOP = 104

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
  drawBoarding(ctx, w / 2, h / 2 + h * 0.03, state)
  if (info?.waypoint) drawWaypoint(ctx, w, h, info.waypoint)
  if (info?.target) drawTarget(ctx, w, h, info.target)
  drawRadar(ctx, w, h, state, layout)
}

/** Trace the current path twice, dark then bright, so it shows against sky and shadow alike. */
function outline(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.lineWidth = 4
  ctx.strokeStyle = BACKING
  ctx.stroke()
  ctx.lineWidth = 2
  ctx.strokeStyle = color
  ctx.stroke()
}

/** Text centred on x, on its own dark backing. */
function label(ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, color: string): void {
  const w = ctx.measureText(text).width + 12
  ctx.fillStyle = BACKING
  ctx.beginPath()
  if (ctx.roundRect) ctx.roundRect(x - w / 2, baseline - 12, w, 17, 4)
  else ctx.rect(x - w / 2, baseline - 12, w, 17)
  ctx.fill()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.fillText(text, x, baseline)
}

/** Fills up under the crosshair while a crew climbs aboard. */
function drawBoarding(ctx: CanvasRenderingContext2D, cx: number, cy: number, state: GameState): void {
  const progress = Math.max(0, ...state.mission.crews.map((c) => (c.aboard ? 0 : c.progress)))
  if (progress <= 0) return
  const w = 120
  label(ctx, 'BOARDING', cx, cy + 42, HUD.text)
  ctx.fillStyle = BACKING
  ctx.fillRect(cx - w / 2 - 2, cy + 50, w + 4, 12)
  ctx.fillStyle = HUD.accent
  ctx.fillRect(cx - w / 2, cy + 52, w * progress, 8)
}

function drawCrosshair(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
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
  outline(ctx, HUD.good)
}

function drawTarget(ctx: CanvasRenderingContext2D, w: number, h: number, t: TargetScreenInfo): void {
  const color = t.locked ? HUD.danger : HUD.warn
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
    outline(ctx, color)
    if (t.locked) {
      ctx.beginPath()
      ctx.arc(t.x, t.y, r * 0.35, 0, Math.PI * 2)
      outline(ctx, color)
    }
    // health bar + range
    ctx.fillStyle = BACKING
    ctx.fillRect(t.x - r - 2, t.y + r + 5, r * 2 + 4, 7)
    ctx.fillStyle = color
    ctx.fillRect(t.x - r, t.y + r + 7, r * 2 * t.hpFraction, 3)
    label(ctx, `${t.distance}m${t.locked ? '  LOCK' : ''}`, t.x, t.y - r - 8, color)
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
    outline(ctx, color)
    ctx.fillStyle = color
    ctx.fill()
    ctx.restore()
  }
}

function drawWaypoint(ctx: CanvasRenderingContext2D, w: number, h: number, p: WaypointScreenInfo): void {
  if (p.onScreen) {
    const r = 9
    ctx.beginPath()
    ctx.moveTo(p.x, p.y - r)
    ctx.lineTo(p.x + r, p.y)
    ctx.lineTo(p.x, p.y + r)
    ctx.lineTo(p.x - r, p.y)
    ctx.closePath()
    outline(ctx, HUD.info)
    label(ctx, p.label, p.x, p.y - r - 8, HUD.info)
    label(ctx, `${p.distance}m`, p.x, p.y + r + 17, HUD.info)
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
  outline(ctx, HUD.info)
  ctx.restore()
  label(ctx, `${p.label} ${p.distance}m`, ex, ey + (Math.sin(ang) > 0 ? -18 : 26), HUD.info)
}

function drawRadar(ctx: CanvasRenderingContext2D, w: number, h: number, state: GameState, layout: OverlayLayout): void {
  const r = Math.min(90, Math.min(w, h) * 0.15)
  const cx = w - r - 16
  // On touch screens the bottom corners belong to the thumbsticks, so the radar sits under the score instead.
  const cy = layout === 'touch' ? TOUCH_RADAR_TOP + r : h - r - 16
  const s = state.ship
  ctx.save()
  ctx.fillStyle = BACKING
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
  ctx.lineWidth = 2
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
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'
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
    ctx.strokeStyle = HUD.info
    ctx.globalAlpha = i === next ? 1 : 0.4
    ctx.beginPath()
    ctx.arc(qx, qy, 5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  for (const c of state.mission.crews) {
    if (c.aboard) continue
    const [qx, qy] = toRadar(c.pos.x, c.pos.z)
    ctx.strokeStyle = HUD.accent
    ctx.beginPath()
    ctx.arc(qx, qy, 5, 0, Math.PI * 2)
    ctx.stroke()
  }
  if (state.beacon && state.beacon.hp > 0) {
    const [bx, by] = toRadar(state.beacon.pos.x, state.beacon.pos.z)
    ctx.fillStyle = HUD.good
    ctx.fillRect(bx - 4, by - 4, 8, 8)
  }
  for (const pk of state.pickups) {
    const [px, py] = toRadar(pk.pos.x, pk.pos.z)
    ctx.fillStyle = pk.kind === 'hull' ? HUD.good : HUD.info
    ctx.fillRect(px - 2, py - 2, 4, 4)
  }
  for (const e of state.enemies) {
    const [ex, ey] = toRadar(e.pos.x, e.pos.z)
    if (e.kind === 'islander') {
      ctx.fillStyle = 'rgba(200, 220, 255, 0.45)'
      ctx.fillRect(ex - 1, ey - 1, 2, 2)
      continue
    }
    if (e.kind === 'bus') {
      ctx.fillStyle = e.hp > 0 ? HUD.accent : OFF
      ctx.fillRect(ex - 3, ey - 3, 6, 6)
      continue
    }
    if (e.kind === 'charger') {
      ctx.fillStyle = e.id === s.targetId ? HUD.text : HUD.danger
      ctx.fillRect(ex - 3, ey - 3, 6, 6)
      continue
    }
    ctx.fillStyle = e.status === 'dark' ? OFF : e.id === s.targetId ? HUD.text : e.objective ? HUD.danger : HUD.warn
    const size = e.kind === 'tower' ? 7 : ENEMY_RADIUS[e.kind] > 6 ? 4 : 3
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
  ctx.fillStyle = HUD.good
  ctx.beginPath()
  ctx.moveTo(cx, cy - 7)
  ctx.lineTo(cx - 5, cy + 5)
  ctx.lineTo(cx + 5, cy + 5)
  ctx.closePath()
  ctx.fill()
}
