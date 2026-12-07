import { useCallback, useEffect, useRef, useState, ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { SkyWardenEngine } from '../skywarden/engine/SkyWardenEngine'
import type { GamePhase } from '../skywarden/engine/types'
import { SHIP_MAX_HULL } from '../skywarden/engine/constants'
import { actionForCode, keyboardInput, PAUSE_CODES } from '../skywarden/input/keymap'
import type { KeyAction } from '../skywarden/input/keymap'
import { BUTTON, firstGamepad, gamepadInput, mergeInputs, startPressed } from '../skywarden/input/gamepad'
import { SceneRenderer } from '../skywarden/render/SceneRenderer'
import { drawOverlay } from '../skywarden/render/HudOverlay'
import { SoundFx } from '../skywarden/render/sound'
import '../styles/SkyWarden.css'

interface Hud {
  phase: GamePhase
  score: number
  lives: number
  hull: number
  missiles: number
  altitude: number
  speed: number
  missionCode: string
  missionName: string
  briefing: string
  remaining: number
  timeLeft: number | null
  relay: number | null
  message: string | null
}

const MAX_FRAME_DT_MS = 50
const HUD_INTERVAL_MS = 100

function readHud(engine: SkyWardenEngine): Hud {
  const s = engine.getState()
  const m = s.mission
  return {
    phase: s.phase,
    score: s.score,
    lives: s.lives,
    hull: Math.ceil(s.ship.hull),
    missiles: s.ship.missiles,
    altitude: Math.round(s.ship.pos.y),
    speed: Math.round(Math.hypot(s.ship.vel.x, s.ship.vel.y, s.ship.vel.z) * 3.6),
    missionCode: m.def.code,
    missionName: m.def.name,
    briefing: m.def.briefing,
    remaining: m.remaining,
    timeLeft: m.timeLeft === null ? null : Math.ceil(m.timeLeft),
    relay: s.beacon ? Math.round((s.beacon.hp / s.beacon.maxHp) * 100) : null,
    message: s.message
  }
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export default function SkyWarden(): ReactElement {
  const navigate = useNavigate()
  const wrapRef = useRef<HTMLDivElement>(null)
  const glRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<SkyWardenEngine | null>(null)
  const soundRef = useRef<SoundFx | null>(null)
  const heldRef = useRef<Set<KeyAction>>(new Set())
  const pausedRef = useRef(false)
  const startRef = useRef<() => void>(() => {})
  const togglePauseRef = useRef<() => void>(() => {})

  const [hud, setHud] = useState<Hud | null>(null)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(false)
  const [padName, setPadName] = useState<string | null>(null)
  const [webglOk] = useState(hasWebGL)

  const startGame = useCallback((): void => {
    const engine = engineRef.current
    if (!engine) return
    soundRef.current?.unlock()
    heldRef.current.clear()
    engine.start()
    pausedRef.current = false
    setPaused(false)
    setHud(readHud(engine))
    wrapRef.current?.focus()
  }, [])

  const stopGame = useCallback((): void => {
    const engine = engineRef.current
    if (!engine) return
    engine.reset()
    pausedRef.current = false
    setPaused(false)
    setHud(readHud(engine))
  }, [])

  const togglePause = useCallback((): void => {
    const phase = engineRef.current?.getState().phase
    if (!phase || phase === 'ready' || phase === 'gameOver') return
    pausedRef.current = !pausedRef.current
    setPaused(pausedRef.current)
    heldRef.current.clear()
  }, [])

  startRef.current = startGame
  togglePauseRef.current = togglePause

  useEffect(() => {
    if (!webglOk) return
    const gl = glRef.current
    const overlay = overlayRef.current
    const wrap = wrapRef.current
    if (!gl || !overlay || !wrap) return

    const engine = new SkyWardenEngine()
    engine.reset()
    engineRef.current = engine
    // Dev-only handle for poking at the simulation from the browser console.
    if (import.meta.env.DEV) (window as unknown as { skyWarden?: SkyWardenEngine }).skyWarden = engine
    const renderer = new SceneRenderer(gl, engine)
    const sound = new SoundFx()
    soundRef.current = sound
    const octx = overlay.getContext('2d')

    const resize = (): void => {
      const w = wrap.clientWidth
      const h = wrap.clientHeight
      renderer.resize(w, h)
      const dpr = Math.min(window.devicePixelRatio, 2)
      overlay.width = w * dpr
      overlay.height = h * dpr
      octx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    ro?.observe(wrap)

    const keydown = (event: KeyboardEvent): void => {
      if (PAUSE_CODES.has(event.code)) {
        event.preventDefault()
        togglePauseRef.current()
        return
      }
      if (event.code === 'KeyM') {
        sound.muted = !sound.muted
        setMuted(sound.muted)
        return
      }
      const action = actionForCode(event.code)
      if (!action) return
      event.preventDefault()
      heldRef.current.add(action)
    }
    const keyup = (event: KeyboardEvent): void => {
      const action = actionForCode(event.code)
      if (action) heldRef.current.delete(action)
    }
    const blur = (): void => heldRef.current.clear()
    const padConnect = (): void => setPadName(firstGamepad()?.id ?? null)
    document.addEventListener('keydown', keydown)
    document.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    window.addEventListener('gamepadconnected', padConnect)
    window.addEventListener('gamepaddisconnected', padConnect)

    let raf = 0
    let last: number | null = null
    let lastHud = 0
    let prevStart = false
    let prevA = false

    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame)
      const dtMs = Math.min(now - (last ?? now), MAX_FRAME_DT_MS)
      last = now

      const pad = firstGamepad()
      const startDown = startPressed(pad)
      const aDown = !!pad?.buttons[BUTTON.A]?.pressed
      const phase = engine.getState().phase
      if (startDown && !prevStart) {
        if (phase === 'ready' || phase === 'gameOver') startRef.current()
        else togglePauseRef.current()
      } else if (aDown && !prevA && (phase === 'ready' || phase === 'gameOver')) {
        startRef.current()
      }
      prevStart = startDown
      prevA = aDown

      if (!pausedRef.current) {
        const input = mergeInputs(keyboardInput(heldRef.current), gamepadInput(pad))
        engine.update(dtMs, input)
        sound.play(engine.getEvents())
      }
      const target = renderer.render(pausedRef.current ? 0 : dtMs / 1000)
      if (octx) drawOverlay(octx, wrap.clientWidth, wrap.clientHeight, engine.getState(), target)

      if (now - lastHud > HUD_INTERVAL_MS) {
        lastHud = now
        setHud(readHud(engine))
      }
    }
    raf = requestAnimationFrame(frame)
    setHud(readHud(engine))
    padConnect()

    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      document.removeEventListener('keydown', keydown)
      document.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', blur)
      window.removeEventListener('gamepadconnected', padConnect)
      window.removeEventListener('gamepaddisconnected', padConnect)
      renderer.dispose()
      sound.dispose()
      engineRef.current = null
    }
  }, [webglOk])

  const toggleFullscreen = (): void => {
    const el = wrapRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen?.()
  }

  const phase = hud?.phase ?? 'ready'
  const inGame = phase !== 'ready' && phase !== 'gameOver'
  const hullPct = hud ? (hud.hull / SHIP_MAX_HULL) * 100 : 100

  if (!webglOk) {
    return (
      <div className="sw-container">
        <p className="sw-error">Sky Warden needs WebGL, which this browser doesn't provide.</p>
        <button onClick={() => navigate('/')}>Back to Home</button>
      </div>
    )
  }

  return (
    <div className="sw-container">
      <div className="sw-stage" ref={wrapRef} tabIndex={-1}>
        <canvas ref={glRef} className="sw-gl" />
        <canvas ref={overlayRef} className="sw-overlay" />

        {hud && inGame && (
          <>
            <div className="sw-hud sw-hud-left">
              <div className="sw-meter">
                <span>HULL</span>
                <div className="sw-bar">
                  <div className={`sw-bar-fill ${hullPct < 30 ? 'danger' : ''}`} style={{ width: `${hullPct}%` }} />
                </div>
              </div>
              <div>MSL {String(hud.missiles).padStart(2, '0')}</div>
              <div>ALT {hud.altitude}m</div>
              <div>SPD {hud.speed}km/h</div>
            </div>
            <div className="sw-hud sw-hud-right">
              <div>SCORE {hud.score}</div>
              <div>LIVES {hud.lives}</div>
            </div>
            <div className="sw-hud sw-hud-top">
              <div className="sw-mission">
                {hud.missionCode} · {hud.missionName}
              </div>
              <div>
                HOSTILES {hud.remaining}
                {hud.timeLeft !== null && <span className={hud.timeLeft < 20 ? 'danger' : ''}> · TIME {hud.timeLeft}s</span>}
                {hud.relay !== null && <span className={hud.relay < 35 ? 'danger' : ''}> · RELAY {hud.relay}%</span>}
              </div>
            </div>
            {hud.message && <div className="sw-message">{hud.message}</div>}
          </>
        )}

        {hud && phase === 'briefing' && (
          <div className="sw-banner">
            <p className="sw-banner-kicker">MISSION {hud.missionCode}</p>
            <h2>{hud.missionName}</h2>
            <p>{hud.briefing}</p>
          </div>
        )}
        {hud && phase === 'complete' && (
          <div className="sw-banner">
            <h2>MISSION COMPLETE</h2>
            <p>Score {hud.score}</p>
          </div>
        )}
        {hud && phase === 'failed' && (
          <div className="sw-banner danger">
            <h2>MISSION FAILED</h2>
            <p>{hud.lives > 0 ? 'Regroup and try again.' : ''}</p>
          </div>
        )}
        {paused && (
          <div className="sw-banner">
            <h2>PAUSED</h2>
            <p>Press P / Esc / Start to resume</p>
          </div>
        )}
        {phase === 'ready' && (
          <div className="sw-title">
            <h1>SKY WARDEN</h1>
            <p>Patrol gunship · Dome District</p>
            <p className="sw-blink">Press Start Game, or A / Start on your controller</p>
          </div>
        )}
        {phase === 'gameOver' && hud && (
          <div className="sw-title">
            <h1>GAME OVER</h1>
            <p>Final score {hud.score}</p>
            <p>Reached mission {hud.missionCode}</p>
          </div>
        )}
      </div>

      <div className="sw-buttons">
        {!inGame && (
          <button id="skyWardenStartBtn" onClick={startGame}>
            {phase === 'gameOver' ? 'Play Again' : 'Start Game'}
          </button>
        )}
        {inGame && (
          <>
            <button id="skyWardenPauseBtn" onClick={togglePause}>
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button id="skyWardenStopBtn" onClick={stopGame}>
              Stop Game
            </button>
          </>
        )}
        <button onClick={toggleFullscreen}>Fullscreen</button>
        <button
          onClick={() => {
            const s = soundRef.current
            if (!s) return
            s.muted = !s.muted
            setMuted(s.muted)
          }}
        >
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button id="skyWardenBackBtn" onClick={() => navigate('/')}>
          Back to Home
        </button>
      </div>

      <div className="sw-controls">
        <div>
          <h3>Keyboard</h3>
          <ul>
            <li>
              <kbd>W</kbd>
              <kbd>S</kbd> forward / back · <kbd>A</kbd>
              <kbd>D</kbd> strafe
            </li>
            <li>
              <kbd>←</kbd>
              <kbd>→</kbd> turn · <kbd>↑</kbd>
              <kbd>↓</kbd> climb / descend
            </li>
            <li>
              <kbd>Space</kbd> cannon · <kbd>Shift</kbd> missile · <kbd>Tab</kbd> next target
            </li>
            <li>
              <kbd>P</kbd> pause · <kbd>M</kbd> mute
            </li>
          </ul>
        </div>
        <div>
          <h3>Controller {padName ? <span className="sw-pad-ok">● connected</span> : <span className="sw-pad-none">(press any button to connect)</span>}</h3>
          <ul>
            <li>Left stick: fly / strafe · Right stick: turn / climb</li>
            <li>RT or A: cannon · LT or B: missile · RB or Y: next target</li>
            <li>D-pad: turn / climb · Start: pause</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
