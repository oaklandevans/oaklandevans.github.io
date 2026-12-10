import { useCallback, useEffect, useRef, useState, ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { SkyCorpEngine } from '../skycorp/engine/SkyCorpEngine'
import type { GamePhase, MissionDef, MissionSet } from '../skycorp/engine/types'
import { neutralInput } from '../skycorp/engine/types'
import { SHIP_MAX_HULL } from '../skycorp/engine/constants'
import { ACT_NAMES, CAMPAIGN, DISTRICT_NAMES, TRAINING, objectiveSummary, objectiveText } from '../skycorp/engine/missions'
import { actionForCode, keyboardInput, PAUSE_CODES } from '../skycorp/input/keymap'
import type { KeyAction } from '../skycorp/input/keymap'
import { BUTTON, firstGamepad, gamepadInput, mergeInputs, startPressed } from '../skycorp/input/gamepad'
import { neutralTouch, touchInput } from '../skycorp/input/touch'
import type { TouchState } from '../skycorp/input/touch'
import TouchControls from '../skycorp/TouchControls'
import { SceneRenderer } from '../skycorp/render/SceneRenderer'
import { drawOverlay } from '../skycorp/render/HudOverlay'
import { SoundFx } from '../skycorp/render/sound'
import { loadProgress, recordComplete, saveProgress } from '../skycorp/progress'
import type { Progress } from '../skycorp/progress'
import '../styles/SkyCorp.css'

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

function readHud(engine: SkyCorpEngine): Hud {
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

/** Phones and tablets: no hover, coarse pointer. Touch-screen laptops keep the desktop layout. */
const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'
const PORTRAIT_QUERY = '(orientation: portrait)'

function useMedia(query: string): boolean {
  const get = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [matches, setMatches] = useState(get)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(query)
    const onChange = (): void => setMatches(mql.matches)
    onChange()
    mql.addEventListener?.('change', onChange)
    return () => mql.removeEventListener?.('change', onChange)
  }, [query])
  return matches
}

const formatTime = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const ACTS = [1, 2, 3, 4, 5].map((act) => ({
  act,
  name: ACT_NAMES[act],
  missions: CAMPAIGN.map((def, index) => ({ def, index })).filter((m) => m.def.act === act)
}))

export default function SkyCorp(): ReactElement {
  const navigate = useNavigate()
  const wrapRef = useRef<HTMLDivElement>(null)
  const glRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<SkyCorpEngine | null>(null)
  const soundRef = useRef<SoundFx | null>(null)
  const heldRef = useRef<Set<KeyAction>>(new Set())
  const touchRef = useRef<TouchState>(neutralTouch())
  const touchModeRef = useRef(false)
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
  const touchMode = useMedia(TOUCH_QUERY)
  const portrait = useMedia(PORTRAIT_QUERY)
  touchModeRef.current = touchMode

  const refresh = (engine: SkyCorpEngine): void => setHud(readHud(engine))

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

    const engine = new SkyCorpEngine()
    engine.reset()
    engineRef.current = engine
    // Dev-only handle for poking at the simulation from the browser console.
    if (import.meta.env.DEV) (window as unknown as { skyCorp?: SkyCorpEngine }).skyCorp = engine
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
    const menuButtons = (): HTMLButtonElement[] => Array.from(wrap.querySelectorAll<HTMLButtonElement>('.sc-menu button:not(:disabled)'))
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
        const input = menuActive()
          ? neutralInput()
          : mergeInputs(mergeInputs(keyboardInput(heldRef.current), gamepadInput(pad)), touchInput(touchRef.current))
        engine.update(dtMs, input)
        sound.play(engine.getEvents())
      }
      const info = renderer.render(pausedRef.current ? 0 : dtMs / 1000)
      if (octx) drawOverlay(octx, wrap.clientWidth, wrap.clientHeight, engine.getState(), info, touchModeRef.current ? 'touch' : 'desktop')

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
    const preferred = wrap.querySelector<HTMLButtonElement>('.sc-menu button[data-default="true"]:not(:disabled)')
    const first = wrap.querySelector<HTMLButtonElement>('.sc-menu button:not(:disabled)')
    ;(preferred ?? first)?.focus()
  }, [menuKey, inMission, paused])

  // On phones the stage takes over the whole screen, so stop the page behind it scrolling or bouncing.
  useEffect(() => {
    if (!touchMode || !webglOk) return
    const root = document.documentElement
    root.classList.add('sc-lock')
    return () => root.classList.remove('sc-lock')
  }, [touchMode, webglOk])

  // Turning the phone upright mid-flight pauses, so you don't crash while the rotate prompt is up.
  const rotatePrompt = touchMode && portrait
  useEffect(() => {
    if (rotatePrompt && inMission && !pausedRef.current) togglePause()
  }, [rotatePrompt, inMission, togglePause])

  const toggleMute = (): void => {
    const s = soundRef.current
    if (!s) return
    s.muted = !s.muted
    setMuted(s.muted)
  }

  const canFullscreen = typeof document !== 'undefined' && !!document.fullscreenEnabled

  const toggleFullscreen = (): void => {
    const el = wrapRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen?.()
  }

  if (!webglOk) {
    return (
      <div className="sc-container">
        <p className="sc-error">Sky Corp needs WebGL, which this browser doesn't provide.</p>
        <button onClick={() => navigate('/')}>Back to Home</button>
      </div>
    )
  }

  const nextMission = progress.unlocked
  const canContinue = nextMission > 0 || progress.completed.includes(CAMPAIGN[0].code)
  const shown = preview ?? CAMPAIGN[nextMission]

  return (
    <div className={`sc-container${touchMode ? ' sc-touch' : ''}`}>
      <div className="sc-stage" ref={wrapRef} tabIndex={-1}>
        <canvas ref={glRef} className="sc-gl" />
        <canvas ref={overlayRef} className="sc-overlay" />

        {touchMode && hud && inMission && !paused && <TouchControls stateRef={touchRef} />}

        {/* Menus carry their own Back / Resume / Mute buttons, so the round toolbar only shows in flight and on the title. */}
        {touchMode && ((inMission && !paused) || (phase === 'ready' && menu === 'title')) && (
          <div className="sc-touch-bar">
            {inMission ? (
              <button onClick={togglePause} aria-label="Pause">
                Ⅱ
              </button>
            ) : (
              <button onClick={() => navigate('/')} aria-label="Back to Home">
                ⌂
              </button>
            )}
            <button onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
              {muted ? '♪̸' : '♪'}
            </button>
            {canFullscreen && (
              <button onClick={toggleFullscreen} aria-label="Fullscreen">
                ⛶
              </button>
            )}
          </div>
        )}

        {hud && inMission && (
          <>
            <div className="sc-hud sc-hud-left">
              <div className="sc-meter">
                <span>HULL</span>
                <div className="sc-bar">
                  <div className={`sc-bar-fill ${hullPct < 30 ? 'danger' : ''}`} style={{ width: `${hullPct}%` }} />
                </div>
              </div>
              <div>MSL {String(hud.missiles).padStart(2, '0')}</div>
              <div>ALT {hud.altitude}m</div>
              <div>SPD {hud.speed}km/h</div>
            </div>
            <div className="sc-hud sc-hud-right">
              <div>SCORE {hud.score}</div>
              <div>GUNSHIPS {'▮'.repeat(Math.max(0, hud.lives))}</div>
              <div className="sc-district">{DISTRICT_NAMES[hud.def.district]}</div>
            </div>
            <div className="sc-hud sc-hud-top">
              <div className="sc-mission">
                {hud.def.code} · {hud.def.name}
              </div>
              <div>
                {hud.objective}
                {hud.timeLeft !== null && <span className={hud.timeLeft < 20 ? 'danger' : ''}> · TIME {formatTime(hud.timeLeft)}</span>}
              </div>
            </div>
            {hud.message && <div className="sc-message">{hud.message}</div>}
          </>
        )}

        {hud && phase === 'briefing' && !paused && (
          <div className="sc-banner">
            <p className="sc-banner-kicker">
              {hud.set === 'training' ? 'TRAINING' : ACT_NAMES[hud.def.act].toUpperCase()} · {hud.def.code} · {DISTRICT_NAMES[hud.def.district].toUpperCase()}
            </p>
            <h2>{hud.def.name}</h2>
            <p>{hud.def.briefing}</p>
            <p className="sc-objective">OBJECTIVE · {objectiveText(hud.def)}</p>
            {touchMode && <p className="sc-hint">Left stick fly / strafe · Right stick turn / climb · FIRE cannon · MSL missile · TGT next target</p>}
          </div>
        )}
        {hud && phase === 'complete' && (
          <div className="sc-banner">
            <h2>MISSION COMPLETE</h2>
            <p>Score {hud.score}</p>
            {hud.set === 'campaign' && hud.index + 1 < CAMPAIGN.length && (
              <p className="sc-objective">
                NEXT · {CAMPAIGN[hud.index + 1].code} {CAMPAIGN[hud.index + 1].name}
              </p>
            )}
          </div>
        )}
        {hud && phase === 'failed' && (
          <div className="sc-banner danger">
            <h2>MISSION FAILED</h2>
            <p>{hud.failReason}</p>
          </div>
        )}

        {paused && hud && (
          <div className="sc-panel sc-menu" role="dialog" aria-label="Paused">
            <h2>PAUSED</h2>
            <p className="sc-panel-sub">
              {hud.def.code} · {hud.def.name}
            </p>
            <p className="sc-objective">{objectiveText(hud.def)}</p>
            <button onClick={togglePause} data-default="true">
              Resume
            </button>
            <button onClick={retry}>Restart Mission</button>
            <button onClick={() => openMenu(hud.set === 'training' ? 'training' : 'select')}>{hud.set === 'training' ? 'Training Menu' : 'Mission Select'}</button>
            <button onClick={() => openMenu('title')}>Main Menu</button>
            {touchMode && <button onClick={toggleMute}>{muted ? 'Unmute' : 'Mute'}</button>}
          </div>
        )}

        {phase === 'ready' && menu === 'title' && (
          <div className="sc-title">
            <h1>SKY CORP</h1>
            <p>Sky Corp patrol gunship · Halcyon Reach colony</p>
            <div className="sc-menu sc-title-menu">
              {canContinue && (
                <button onClick={() => launch('campaign', nextMission)} data-default="true">
                  Continue · {CAMPAIGN[nextMission].code} {CAMPAIGN[nextMission].name}
                </button>
              )}
              <button onClick={() => launch('campaign', 0)}>New Campaign</button>
              <button onClick={() => openMenu('select')}>Mission Select</button>
              <button onClick={() => openMenu('training')}>Training</button>
            </div>
            <p className="sc-hint">{touchMode ? 'Tap to choose' : 'Arrows / D-pad to choose · Enter / A to select'}{progress.best > 0 ? ` · Best score ${progress.best}` : ''}</p>
          </div>
        )}

        {phase === 'ready' && menu === 'select' && (
          <div className="sc-panel sc-panel-wide">
            <h2>MISSION SELECT</h2>
            <div className="sc-select">
              <div className="sc-menu sc-acts">
                {ACTS.map((act) => (
                  <section key={act.act}>
                    <h3>
                      {act.name} <span>{DISTRICT_NAMES[act.missions[0].def.district]}</span>
                    </h3>
                    <div className="sc-mission-grid">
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
                            <span className="sc-code">{def.code}</span>
                            <span className="sc-name">{locked ? 'LOCKED' : def.name}</span>
                          </button>
                        )
                      })}
                    </div>
                  </section>
                ))}
                <button className="sc-back" onClick={() => openMenu('title')}>
                  Back
                </button>
              </div>
              <MissionCard def={shown} locked={CAMPAIGN.indexOf(shown) > progress.unlocked} />
            </div>
          </div>
        )}

        {phase === 'ready' && menu === 'training' && (
          <div className="sc-panel sc-panel-wide">
            <h2>TRAINING</h2>
            <div className="sc-select">
              <div className="sc-menu sc-training">
                {TRAINING.map((def, index) => (
                  <button
                    key={def.code}
                    className={progress.completed.includes(def.code) ? 'done' : ''}
                    onClick={() => launch('training', index)}
                    onFocus={() => setPreview(def)}
                    onMouseEnter={() => setPreview(def)}
                  >
                    <span className="sc-code">{def.code}</span>
                    <span className="sc-name">{def.name}</span>
                  </button>
                ))}
                <button className="sc-back" onClick={() => openMenu('title')}>
                  Back
                </button>
              </div>
              <MissionCard def={preview && TRAINING.includes(preview) ? preview : TRAINING[0]} locked={false} />
            </div>
          </div>
        )}

        {phase === 'gameOver' && hud && (
          <div className="sc-panel sc-menu danger" role="dialog" aria-label="Mission failed">
            <h2>MISSION FAILED</h2>
            <p className="sc-panel-sub">
              {hud.def.code} · {hud.def.name}
            </p>
            <p className="sc-objective">{hud.failReason}</p>
            <button onClick={retry} data-default="true">
              Retry Mission
            </button>
            <button onClick={() => openMenu(hud.set === 'training' ? 'training' : 'select')}>{hud.set === 'training' ? 'Training Menu' : 'Mission Select'}</button>
            <button onClick={() => openMenu('title')}>Main Menu</button>
          </div>
        )}

        {phase === 'victory' && hud && (
          <div className="sc-panel sc-menu" role="dialog" aria-label="Victory">
            {hud.set === 'campaign' ? (
              <>
                <h2>CAMPAIGN COMPLETE</h2>
                <p className="sc-panel-sub">The Cinder syndicate is finished. Halcyon Reach sleeps easy.</p>
              </>
            ) : (
              <>
                <h2>TRAINING COMPLETE</h2>
                <p className="sc-panel-sub">{hud.def.name} passed.</p>
              </>
            )}
            <p className="sc-objective">Final score {hud.score}</p>
            <button onClick={() => openMenu(hud.set === 'training' ? 'training' : 'select')} data-default="true">
              {hud.set === 'training' ? 'Training Menu' : 'Mission Select'}
            </button>
            <button onClick={() => openMenu('title')}>Main Menu</button>
          </div>
        )}

        {rotatePrompt && (
          <div className="sc-rotate" role="dialog" aria-label="Rotate your device">
            <div className="sc-rotate-icon" aria-hidden="true" />
            <h2>ROTATE TO LANDSCAPE</h2>
            <p>Sky Corp flies sideways. Turn your phone to take the controls.</p>
          </div>
        )}
      </div>

      <div className="sc-buttons">
        {inMission && (
          <>
            <button id="skyCorpPauseBtn" onClick={togglePause}>
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button id="skyCorpStopBtn" onClick={() => openMenu('title')}>
              Quit Mission
            </button>
          </>
        )}
        <button onClick={toggleFullscreen}>Fullscreen</button>
        <button onClick={toggleMute}>{muted ? 'Unmute' : 'Mute'}</button>
        <button id="skyCorpBackBtn" onClick={() => navigate('/')}>
          Back to Home
        </button>
      </div>

      <div className="sc-controls">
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
          <h3>Controller {padName ? <span className="sc-pad-ok">● connected</span> : <span className="sc-pad-none">(press any button to connect)</span>}</h3>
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
    <aside className="sc-card">
      <p className="sc-banner-kicker">
        {def.act === 0 ? 'TRAINING' : ACT_NAMES[def.act].toUpperCase()} · {DISTRICT_NAMES[def.district].toUpperCase()}
      </p>
      <h3>
        {def.code} · {locked ? 'Classified' : def.name}
      </h3>
      <p>{locked ? 'Finish the missions before this one to unlock the briefing.' : def.briefing}</p>
      {!locked && <p className="sc-objective">OBJECTIVE · {objectiveText(def)}</p>}
    </aside>
  )
}
