import { useCallback, useEffect, useRef, useState, ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { SkyWardenEngine } from '../skywarden/engine/SkyWardenEngine'
import type { GamePhase, MissionDef, MissionSet } from '../skywarden/engine/types'
import { neutralInput } from '../skywarden/engine/types'
import { SHIP_MAX_HULL } from '../skywarden/engine/constants'
import { ACT_NAMES, CAMPAIGN, DISTRICT_NAMES, TRAINING, objectiveSummary, objectiveText } from '../skywarden/engine/missions'
import { actionForCode, keyboardInput, PAUSE_CODES } from '../skywarden/input/keymap'
import type { KeyAction } from '../skywarden/input/keymap'
import { BUTTON, firstGamepad, gamepadInput, mergeInputs, startPressed } from '../skywarden/input/gamepad'
import { SceneRenderer } from '../skywarden/render/SceneRenderer'
import { drawOverlay } from '../skywarden/render/HudOverlay'
import { SoundFx } from '../skywarden/render/sound'
import { loadProgress, recordComplete, saveProgress } from '../skywarden/progress'
import type { Progress } from '../skywarden/progress'
import '../styles/SkyWarden.css'

interface Hud {
  phase: GamePhase
  score: number
  lives: number
  hull: number
  missiles: number
  altitude: number
  speed: number
  set: MissionSet
  index: number
  def: MissionDef
  objective: string
  timeLeft: number | null
  message: string | null
  failReason: string | null
}

type Menu = 'title' | 'select' | 'training'

const MAX_FRAME_DT_MS = 50
const HUD_INTERVAL_MS = 100
const STICK_MENU = 0.6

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
    set: m.set,
    index: m.index,
    def: m.def,
    objective: objectiveSummary(s),
    timeLeft: m.timeLeft === null ? null : Math.ceil(m.timeLeft),
    message: s.message,
    failReason: m.failReason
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

const formatTime = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const ACTS = [1, 2, 3, 4, 5].map((act) => ({
  act,
  name: ACT_NAMES[act],
  missions: CAMPAIGN.map((def, index) => ({ def, index })).filter((m) => m.def.act === act)
}))

export default function SkyWarden(): ReactElement {
  const navigate = useNavigate()
  const wrapRef = useRef<HTMLDivElement>(null)
  const glRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<SkyWardenEngine | null>(null)
  const soundRef = useRef<SoundFx | null>(null)
  const heldRef = useRef<Set<KeyAction>>(new Set())
  const pausedRef = useRef(false)
  const progressRef = useRef<Progress>(loadProgress())
  const togglePauseRef = useRef<() => void>(() => {})
  const backRef = useRef<() => void>(() => {})

  const [hud, setHud] = useState<Hud | null>(null)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(false)
  const [padName, setPadName] = useState<string | null>(null)
  const [menu, setMenu] = useState<Menu>('title')
  const [progress, setProgress] = useState<Progress>(progressRef.current)
  const [preview, setPreview] = useState<MissionDef | null>(null)
  const [webglOk] = useState(hasWebGL)

  const refresh = (engine: SkyWardenEngine): void => setHud(readHud(engine))

  const launch = useCallback((set: MissionSet, index: number): void => {
    const engine = engineRef.current
    if (!engine) return
    soundRef.current?.unlock()
    heldRef.current.clear()
    engine.startMission(set, index)
    pausedRef.current = false
    setPaused(false)
    refresh(engine)
    wrapRef.current?.focus() // so Space fires the cannon instead of pressing a menu button
  }, [])

  const retry = useCallback((): void => {
    const engine = engineRef.current
    if (!engine) return
    soundRef.current?.unlock()
    heldRef.current.clear()
    engine.retry()
    pausedRef.current = false
    setPaused(false)
    refresh(engine)
    wrapRef.current?.focus()
  }, [])

  /** Leave the current mission for one of the menus. */
  const openMenu = useCallback((next: Menu): void => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.getState().phase !== 'ready') engine.reset()
    pausedRef.current = false
    setPaused(false)
    setPreview(null)
    setMenu(next)
    refresh(engine)
  }, [])

  const togglePause = useCallback((): void => {
    const phase = engineRef.current?.getState().phase
    if (!phase || phase === 'ready' || phase === 'gameOver' || phase === 'victory') return
    pausedRef.current = !pausedRef.current
    setPaused(pausedRef.current)
    heldRef.current.clear()
    if (!pausedRef.current) wrapRef.current?.focus()
  }, [])

  togglePauseRef.current = togglePause
  backRef.current = (): void => {
    if (pausedRef.current) togglePause()
    else if (engineRef.current?.getState().phase === 'ready' && menu !== 'title') openMenu('title')
  }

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

    const menuActive = (): boolean => {
      const phase = engine.getState().phase
      return pausedRef.current || phase === 'ready' || phase === 'gameOver' || phase === 'victory'
    }
    const menuButtons = (): HTMLButtonElement[] => Array.from(wrap.querySelectorAll<HTMLButtonElement>('.sw-menu button:not(:disabled)'))
    const moveFocus = (delta: number): void => {
      const buttons = menuButtons()
      if (buttons.length === 0) return
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const next = at < 0 ? 0 : (at + delta + buttons.length) % buttons.length
      buttons[next].focus()
    }
    const activate = (): void => {
      const focused = document.activeElement as HTMLButtonElement | null
      if (focused && menuButtons().includes(focused)) focused.click()
      else menuButtons()[0]?.focus()
    }

    const keydown = (event: KeyboardEvent): void => {
      if (event.code === 'KeyM') {
        sound.muted = !sound.muted
        setMuted(sound.muted)
        return
      }
      if (menuActive()) {
        // Menus: arrows move between buttons, Enter/Space press them natively, Esc goes back.
        if (event.code === 'ArrowUp' || event.code === 'ArrowLeft') {
          event.preventDefault()
          moveFocus(-1)
        } else if (event.code === 'ArrowDown' || event.code === 'ArrowRight') {
          event.preventDefault()
          moveFocus(1)
        } else if (event.code === 'Escape' || event.code === 'Backspace' || (pausedRef.current && PAUSE_CODES.has(event.code))) {
          event.preventDefault()
          backRef.current()
        }
        return
      }
      if (PAUSE_CODES.has(event.code)) {
        event.preventDefault()
        togglePauseRef.current()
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
    let lastPhase: GamePhase = engine.getState().phase
    const prevPad = { start: false, a: false, b: false, up: false, down: false }

    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame)
      const dtMs = Math.min(now - (last ?? now), MAX_FRAME_DT_MS)
      last = now

      // Controller: Start pauses in flight; in menus the d-pad / stick moves, A selects, B backs out.
      const pad = firstGamepad()
      const ly = pad?.axes[1] ?? 0
      const held = {
        start: startPressed(pad),
        a: !!pad?.buttons[BUTTON.A]?.pressed,
        b: !!pad?.buttons[BUTTON.B]?.pressed,
        up: !!pad?.buttons[BUTTON.DPAD_UP]?.pressed || !!pad?.buttons[BUTTON.DPAD_LEFT]?.pressed || ly < -STICK_MENU,
        down: !!pad?.buttons[BUTTON.DPAD_DOWN]?.pressed || !!pad?.buttons[BUTTON.DPAD_RIGHT]?.pressed || ly > STICK_MENU
      }
      const pressedNow = (k: keyof typeof prevPad): boolean => held[k] && !prevPad[k]
      if (menuActive()) {
        if (pressedNow('up')) moveFocus(-1)
        if (pressedNow('down')) moveFocus(1)
        if (pressedNow('a')) activate()
        if (pressedNow('b')) backRef.current()
        if (pressedNow('start')) {
          if (pausedRef.current) togglePauseRef.current()
          else activate()
        }
      } else if (pressedNow('start')) {
        togglePauseRef.current()
      }
      Object.assign(prevPad, held)

      if (!pausedRef.current) {
        const input = menuActive() ? neutralInput() : mergeInputs(keyboardInput(heldRef.current), gamepadInput(pad))
        engine.update(dtMs, input)
        sound.play(engine.getEvents())
      }
      const info = renderer.render(pausedRef.current ? 0 : dtMs / 1000)
      if (octx) drawOverlay(octx, wrap.clientWidth, wrap.clientHeight, engine.getState(), info)

      // Unlock the next mission the moment one is won.
      const state = engine.getState()
      if (state.phase === 'complete' && lastPhase !== 'complete') {
        const m = state.mission
        progressRef.current = recordComplete(progressRef.current, m.set, m.index, m.def.code, state.score, CAMPAIGN.length)
        saveProgress(progressRef.current)
        setProgress(progressRef.current)
      }
      if (state.phase !== lastPhase) {
        lastPhase = state.phase
        lastHud = now
        refresh(engine)
      } else if (now - lastHud > HUD_INTERVAL_MS) {
        lastHud = now
        refresh(engine)
      }
    }
    raf = requestAnimationFrame(frame)
    refresh(engine)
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

  const phase = hud?.phase ?? 'ready'
  const inMission = phase !== 'ready' && phase !== 'gameOver' && phase !== 'victory'
  const hullPct = hud ? (hud.hull / SHIP_MAX_HULL) * 100 : 100
  const menuKey = `${phase}:${menu}:${paused}`

  // Put keyboard / controller focus on the right button whenever a menu opens.
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || (inMission && !paused)) return
    const preferred = wrap.querySelector<HTMLButtonElement>('.sw-menu button[data-default="true"]:not(:disabled)')
    const first = wrap.querySelector<HTMLButtonElement>('.sw-menu button:not(:disabled)')
    ;(preferred ?? first)?.focus()
  }, [menuKey, inMission, paused])

  const toggleFullscreen = (): void => {
    const el = wrapRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen?.()
  }

  if (!webglOk) {
    return (
      <div className="sw-container">
        <p className="sw-error">Sky Warden needs WebGL, which this browser doesn't provide.</p>
        <button onClick={() => navigate('/')}>Back to Home</button>
      </div>
    )
  }

  const nextMission = progress.unlocked
  const canContinue = nextMission > 0 || progress.completed.includes(CAMPAIGN[0].code)
  const shown = preview ?? CAMPAIGN[nextMission]

  return (
    <div className="sw-container">
      <div className="sw-stage" ref={wrapRef} tabIndex={-1}>
        <canvas ref={glRef} className="sw-gl" />
        <canvas ref={overlayRef} className="sw-overlay" />

        {hud && inMission && (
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
              <div>GUNSHIPS {'▮'.repeat(Math.max(0, hud.lives))}</div>
              <div className="sw-district">{DISTRICT_NAMES[hud.def.district]}</div>
            </div>
            <div className="sw-hud sw-hud-top">
              <div className="sw-mission">
                {hud.def.code} · {hud.def.name}
              </div>
              <div>
                {hud.objective}
                {hud.timeLeft !== null && <span className={hud.timeLeft < 20 ? 'danger' : ''}> · TIME {formatTime(hud.timeLeft)}</span>}
              </div>
            </div>
            {hud.message && <div className="sw-message">{hud.message}</div>}
          </>
        )}

        {hud && phase === 'briefing' && !paused && (
          <div className="sw-banner">
            <p className="sw-banner-kicker">
              {hud.set === 'training' ? 'TRAINING' : ACT_NAMES[hud.def.act].toUpperCase()} · {hud.def.code} · {DISTRICT_NAMES[hud.def.district].toUpperCase()}
            </p>
            <h2>{hud.def.name}</h2>
            <p>{hud.def.briefing}</p>
            <p className="sw-objective">OBJECTIVE · {objectiveText(hud.def)}</p>
          </div>
        )}
        {hud && phase === 'complete' && (
          <div className="sw-banner">
            <h2>MISSION COMPLETE</h2>
            <p>Score {hud.score}</p>
            {hud.set === 'campaign' && hud.index + 1 < CAMPAIGN.length && (
              <p className="sw-objective">
                NEXT · {CAMPAIGN[hud.index + 1].code} {CAMPAIGN[hud.index + 1].name}
              </p>
            )}
          </div>
        )}
        {hud && phase === 'failed' && (
          <div className="sw-banner danger">
            <h2>MISSION FAILED</h2>
            <p>{hud.failReason}</p>
          </div>
        )}

        {paused && hud && (
          <div className="sw-panel sw-menu" role="dialog" aria-label="Paused">
            <h2>PAUSED</h2>
            <p className="sw-panel-sub">
              {hud.def.code} · {hud.def.name}
            </p>
            <p className="sw-objective">{objectiveText(hud.def)}</p>
            <button onClick={togglePause} data-default="true">
              Resume
            </button>
            <button onClick={retry}>Restart Mission</button>
            <button onClick={() => openMenu(hud.set === 'training' ? 'training' : 'select')}>{hud.set === 'training' ? 'Training Menu' : 'Mission Select'}</button>
            <button onClick={() => openMenu('title')}>Main Menu</button>
          </div>
        )}

        {phase === 'ready' && menu === 'title' && (
          <div className="sw-title">
            <h1>SKY WARDEN</h1>
            <p>Warden Corps patrol gunship · Halcyon Reach colony</p>
            <div className="sw-menu sw-title-menu">
              {canContinue && (
                <button onClick={() => launch('campaign', nextMission)} data-default="true">
                  Continue · {CAMPAIGN[nextMission].code} {CAMPAIGN[nextMission].name}
                </button>
              )}
              <button onClick={() => launch('campaign', 0)}>New Campaign</button>
              <button onClick={() => openMenu('select')}>Mission Select</button>
              <button onClick={() => openMenu('training')}>Training</button>
            </div>
            <p className="sw-hint">Arrows / D-pad to choose · Enter / A to select{progress.best > 0 ? ` · Best score ${progress.best}` : ''}</p>
          </div>
        )}

        {phase === 'ready' && menu === 'select' && (
          <div className="sw-panel sw-panel-wide">
            <h2>MISSION SELECT</h2>
            <div className="sw-select">
              <div className="sw-menu sw-acts">
                {ACTS.map((act) => (
                  <section key={act.act}>
                    <h3>
                      {act.name} <span>{DISTRICT_NAMES[act.missions[0].def.district]}</span>
                    </h3>
                    <div className="sw-mission-grid">
                      {act.missions.map(({ def, index }) => {
                        const locked = index > progress.unlocked
                        return (
                          <button
                            key={def.code}
                            disabled={locked}
                            data-default={index === nextMission ? 'true' : undefined}
                            className={progress.completed.includes(def.code) ? 'done' : ''}
                            onClick={() => launch('campaign', index)}
                            onFocus={() => setPreview(def)}
                            onMouseEnter={() => setPreview(def)}
                          >
                            <span className="sw-code">{def.code}</span>
                            <span className="sw-name">{locked ? 'LOCKED' : def.name}</span>
                          </button>
                        )
                      })}
                    </div>
                  </section>
                ))}
                <button className="sw-back" onClick={() => openMenu('title')}>
                  Back
                </button>
              </div>
              <MissionCard def={shown} locked={CAMPAIGN.indexOf(shown) > progress.unlocked} />
            </div>
          </div>
        )}

        {phase === 'ready' && menu === 'training' && (
          <div className="sw-panel sw-panel-wide">
            <h2>TRAINING</h2>
            <div className="sw-select">
              <div className="sw-menu sw-training">
                {TRAINING.map((def, index) => (
                  <button
                    key={def.code}
                    className={progress.completed.includes(def.code) ? 'done' : ''}
                    onClick={() => launch('training', index)}
                    onFocus={() => setPreview(def)}
                    onMouseEnter={() => setPreview(def)}
                  >
                    <span className="sw-code">{def.code}</span>
                    <span className="sw-name">{def.name}</span>
                  </button>
                ))}
                <button className="sw-back" onClick={() => openMenu('title')}>
                  Back
                </button>
              </div>
              <MissionCard def={preview && TRAINING.includes(preview) ? preview : TRAINING[0]} locked={false} />
            </div>
          </div>
        )}

        {phase === 'gameOver' && hud && (
          <div className="sw-panel sw-menu danger" role="dialog" aria-label="Mission failed">
            <h2>MISSION FAILED</h2>
            <p className="sw-panel-sub">
              {hud.def.code} · {hud.def.name}
            </p>
            <p className="sw-objective">{hud.failReason}</p>
            <button onClick={retry} data-default="true">
              Retry Mission
            </button>
            <button onClick={() => openMenu(hud.set === 'training' ? 'training' : 'select')}>{hud.set === 'training' ? 'Training Menu' : 'Mission Select'}</button>
            <button onClick={() => openMenu('title')}>Main Menu</button>
          </div>
        )}

        {phase === 'victory' && hud && (
          <div className="sw-panel sw-menu" role="dialog" aria-label="Victory">
            {hud.set === 'campaign' ? (
              <>
                <h2>CAMPAIGN COMPLETE</h2>
                <p className="sw-panel-sub">The Cinder syndicate is finished. Halcyon Reach sleeps easy.</p>
              </>
            ) : (
              <>
                <h2>TRAINING COMPLETE</h2>
                <p className="sw-panel-sub">{hud.def.name} passed.</p>
              </>
            )}
            <p className="sw-objective">Final score {hud.score}</p>
            <button onClick={() => openMenu(hud.set === 'training' ? 'training' : 'select')} data-default="true">
              {hud.set === 'training' ? 'Training Menu' : 'Mission Select'}
            </button>
            <button onClick={() => openMenu('title')}>Main Menu</button>
          </div>
        )}
      </div>

      <div className="sw-buttons">
        {inMission && (
          <>
            <button id="skyWardenPauseBtn" onClick={togglePause}>
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button id="skyWardenStopBtn" onClick={() => openMenu('title')}>
              Quit Mission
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
              <kbd>P</kbd> / <kbd>Esc</kbd> pause · <kbd>M</kbd> mute · menus: arrows, <kbd>Enter</kbd>, <kbd>Esc</kbd>
            </li>
          </ul>
        </div>
        <div>
          <h3>Controller {padName ? <span className="sw-pad-ok">● connected</span> : <span className="sw-pad-none">(press any button to connect)</span>}</h3>
          <ul>
            <li>Left stick: fly / strafe · Right stick: turn / climb</li>
            <li>RT or A: cannon · LT or B: missile · RB or Y: next target</li>
            <li>D-pad: turn / climb · Start: pause</li>
            <li>Menus: D-pad or stick to move · A select · B back</li>
          </ul>
        </div>
      </div>
    </div>
  )
}

function MissionCard({ def, locked }: { def: MissionDef; locked: boolean }): ReactElement {
  return (
    <aside className="sw-card">
      <p className="sw-banner-kicker">
        {def.act === 0 ? 'TRAINING' : ACT_NAMES[def.act].toUpperCase()} · {DISTRICT_NAMES[def.district].toUpperCase()}
      </p>
      <h3>
        {def.code} · {locked ? 'Classified' : def.name}
      </h3>
      <p>{locked ? 'Finish the missions before this one to unlock the briefing.' : def.briefing}</p>
      {!locked && <p className="sw-objective">OBJECTIVE · {objectiveText(def)}</p>}
    </aside>
  )
}
