import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { EagleRun } from '../eagle/engine/run'
import type { RunEvent } from '../eagle/engine/run'
import type { BonusKind } from '../eagle/engine/scoring'
import { EagleScene } from '../eagle/render/EagleScene'
import type { PosePreview } from '../eagle/render/EagleScene'
import { canRender } from '../eagle/render/createRenderer'
import { EagleSound } from '../eagle/render/sound'
import { UI_CODES, keyForCode, keyboardFlight } from '../eagle/input/keymap'
import type { EagleKey } from '../eagle/input/keymap'
import { gamepadFlight, padButtons } from '../eagle/input/gamepad'
import { mergeFlight, neutralEagleTouch, touchFlight } from '../eagle/input/touch'
import type { EagleTouch } from '../eagle/input/touch'
import { loadBest, loadSettings, recordScore, saveSettings } from '../eagle/storage'
import type { QualityChoice, Settings } from '../eagle/storage'
import Hud, { formatClock } from '../eagle/Hud'
import type { HudData, Popup } from '../eagle/Hud'
import TouchControls from '../eagle/TouchControls'
import '../styles/EagleCanyon.css'

type Screen = 'loading' | 'title' | 'settings' | 'playing' | 'paused' | 'over' | 'unsupported'

interface Result {
  heading: 'Crashed' | 'Finished'
  score: number
  best: number
  isNew: boolean
  km: number
  seconds: number
}

const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'
const PORTRAIT_QUERY = '(orientation: portrait)'
const MAX_DT = 0.05
const HUD_EVERY_MS = 100
const POPUP_MS = 1200
const QUALITIES: readonly QualityChoice[] = ['auto', 'low', 'medium', 'high', 'ultra']
const BONUS_LABEL: Record<BonusKind, string> = { treetop: 'Treetop', cable: 'Cable', waterfall: 'Waterfall', cliff: 'Cliff', finish: 'Finish' }
const UNSUPPORTED = 'Your browser can’t run Eagle Canyon. Try a recent Chrome, Edge, Safari or Firefox.'

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31)
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1)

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

function firstPad(): Gamepad | null {
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []
  for (const p of pads) if (p && p.connected) return p
  return null
}

export default function EagleCanyon(): ReactElement {
  const navigate = useNavigate()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<EagleScene | null>(null)
  const runRef = useRef<EagleRun>(new EagleRun({ seed: newSeed() }))
  const soundRef = useRef<EagleSound>(new EagleSound())
  const touchRef = useRef<EagleTouch>(neutralEagleTouch())
  const heldRef = useRef(new Set<EagleKey>())
  const viewRef = useRef<'eye' | 'chase'>('eye')

  const [screen, setScreenState] = useState<Screen>('loading')
  const screenRef = useRef<Screen>('loading')
  const [settingsFrom, setSettingsFrom] = useState<'title' | 'paused'>('title')
  const [progress, setProgress] = useState(0)
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings())
  const settingsRef = useRef(settings)
  const [best, setBest] = useState(() => loadBest())
  const [hud, setHud] = useState<HudData>({ timeLeft: 300, score: 0, stamina: 1 })
  const [popups, setPopups] = useState<Popup[]>([])
  const [result, setResult] = useState<Result | null>(null)
  const [muted, setMuted] = useState(settings.muted)
  const popupId = useRef(0)

  const touchMode = useMedia(TOUCH_QUERY)
  const portrait = useMedia(PORTRAIT_QUERY)
  const rotatePrompt = touchMode && portrait

  const setScreen = useCallback((s: Screen): void => {
    screenRef.current = s
    setScreenState(s)
    // Only the run makes sound; menus are quiet.
    soundRef.current.muted = s !== 'playing' || settingsRef.current.muted
    if (s !== 'playing') {
      heldRef.current.clear()
      touchRef.current = neutralEagleTouch()
    }
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>): void => {
    const next = { ...settingsRef.current, ...patch }
    settingsRef.current = next
    setSettingsState(next)
    saveSettings(next)
    sceneRef.current?.setSettings(next)
    if (patch.muted !== undefined) setMuted(next.muted)
    soundRef.current.muted = screenRef.current !== 'playing' || next.muted
  }, [])

  const pushPopup = useCallback((text: string): void => {
    const id = ++popupId.current
    setPopups((p) => [...p, { id, text }])
    setTimeout(() => setPopups((p) => p.filter((x) => x.id !== id)), POPUP_MS)
  }, [])

  const readHud = useCallback((): void => {
    const st = runRef.current.getState()
    setHud({ timeLeft: st.timeLeft, score: st.score, stamina: st.eagle.stamina })
  }, [])

  const startRun = useCallback(
    (seed = newSeed(), startTime = 0): void => {
      const run = new EagleRun({ seed, startTime })
      runRef.current = run
      sceneRef.current?.setRun(run)
      viewRef.current = settingsRef.current.startView
      sceneRef.current?.setView(viewRef.current)
      setPopups([])
      setResult(null)
      readHud()
      setScreen('playing')
    },
    [readHud, setScreen]
  )

  const play = useCallback((): void => {
    const sound = soundRef.current
    sound.unlock()
    if (touchMode && document.fullscreenEnabled && !document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined)
    }
    startRun()
    sound.cry()
  }, [startRun, touchMode])

  const endRun = useCallback(
    (heading: Result['heading']): void => {
      const st = runRef.current.getState()
      const { best: b, isNew } = recordScore(st.score)
      setBest(b)
      setResult({ heading, score: st.score, best: b, isNew, km: st.s / 1000, seconds: Math.max(0, Math.floor(st.t)) })
      readHud()
      setScreen('over')
    },
    [readHud, setScreen]
  )

  const handleEvents = useCallback(
    (events: readonly RunEvent[]): void => {
      for (const ev of events) {
        if (ev.type === 'bonus') pushPopup(`+${ev.points} ${BONUS_LABEL[ev.kind]}`)
        else if (ev.type === 'stage') pushPopup(`Stage ${ev.n}`)
        else if (ev.type === 'crash') endRun('Crashed')
        else if (ev.type === 'landed') endRun('Finished')
      }
    },
    [endRun, pushPopup]
  )

  const pause = useCallback((): void => {
    if (screenRef.current === 'playing') setScreen('paused')
  }, [setScreen])

  const resume = useCallback((): void => {
    if (screenRef.current === 'paused') setScreen('playing')
  }, [setScreen])

  const toggleView = useCallback((): void => {
    viewRef.current = viewRef.current === 'eye' ? 'chase' : 'eye'
    sceneRef.current?.setView(viewRef.current)
  }, [])

  const toggleMute = useCallback((): void => {
    updateSettings({ muted: !settingsRef.current.muted })
  }, [updateSettings])

  const openSettings = useCallback(
    (from: 'title' | 'paused'): void => {
      setSettingsFrom(from)
      setScreen('settings')
    },
    [setScreen]
  )

  const back = useCallback((): void => {
    const s = screenRef.current
    if (s === 'settings') setScreen(settingsFrom)
    else if (s === 'paused') resume()
    else if (s === 'over') setScreen('title')
  }, [resume, setScreen, settingsFrom])

  /** Move focus up or down the current menu's buttons. */
  const moveFocus = useCallback((delta: number): void => {
    const menu = menuRef.current
    if (!menu) return
    const items = Array.from(menu.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]'))
    if (!items.length) return
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = i < 0 ? 0 : (i + delta + items.length) % items.length
    items[next].focus()
  }, [])

  // Focus the first item of each menu, so keyboard and pad work straight away.
  useEffect(() => {
    if (screen === 'playing' || screen === 'loading') return
    menuRef.current?.querySelector<HTMLElement>('button, a[href]')?.focus()
  }, [screen])

  // ── renderer, loop and input ────────────────────────────────────────────
  const backRef = useRef(back)
  backRef.current = back
  const handleEventsRef = useRef(handleEvents)
  handleEventsRef.current = handleEvents
  const handlersRef = useRef({ pause, resume, toggleView, toggleMute, moveFocus })
  handlersRef.current = { pause, resume, toggleView, toggleMute, moveFocus }
  const startRunRef = useRef(startRun)
  startRunRef.current = startRun

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!canRender()) {
      setScreen('unsupported')
      return
    }
    let disposed = false
    let raf = 0
    let frozen = false
    const sound = soundRef.current
    const held = heldRef.current

    const isUi = (codes: readonly string[], code: string): boolean => codes.includes(code)
    const keyDown = (ev: KeyboardEvent): void => {
      const s = screenRef.current
      const h = handlersRef.current
      if (isUi(UI_CODES.mute, ev.code)) return h.toggleMute()
      if (s === 'playing') {
        if (isUi(UI_CODES.pause, ev.code)) {
          ev.preventDefault()
          return h.pause()
        }
        if (isUi(UI_CODES.view, ev.code)) return h.toggleView()
        const k = keyForCode(ev.code)
        if (!k) return
        ev.preventDefault()
        held.add(k)
        return
      }
      if (s === 'loading' || s === 'unsupported') return
      if (ev.code === 'ArrowDown' || ev.code === 'ArrowUp') {
        ev.preventDefault()
        h.moveFocus(ev.code === 'ArrowDown' ? 1 : -1)
      } else if (ev.code === 'Escape' || (s === 'paused' && ev.code === 'KeyP')) {
        ev.preventDefault()
        backRef.current()
      }
    }
    const keyUp = (ev: KeyboardEvent): void => {
      const k = keyForCode(ev.code)
      if (k) held.delete(k)
    }
    const blur = (): void => held.clear()
    const visibility = (): void => {
      if (document.hidden) handlersRef.current.pause()
    }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)

    const resize = (): void => sceneRef.current?.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1)
    window.addEventListener('resize', resize)

    // Pad buttons act once per press.
    let padPrev = padButtons(null)
    const pollPad = (): Gamepad | null => {
      const pad = firstPad()
      const b = padButtons(pad)
      const pressed = (k: keyof typeof b): boolean => b[k] && !padPrev[k]
      const s = screenRef.current
      const h = handlersRef.current
      if (s === 'playing') {
        if (pressed('pause')) h.pause()
        if (pressed('view')) h.toggleView()
      } else if (s !== 'loading' && s !== 'unsupported') {
        if (pressed('up')) h.moveFocus(-1)
        if (pressed('down')) h.moveFocus(1)
        if (pressed('confirm')) (document.activeElement as HTMLElement | null)?.click()
        if (pressed('back') || (s === 'paused' && pressed('pause'))) backRef.current()
      }
      padPrev = b
      return pad
    }

    let last = performance.now()
    let sinceHud = 0
    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(MAX_DT, Math.max(0, (now - last) / 1000))
      last = now
      const scene = sceneRef.current
      if (!scene) return
      const pad = pollPad()
      const run = runRef.current
      if (screenRef.current === 'playing' && !frozen) {
        const inv = settingsRef.current.invertY
        const input = mergeFlight(keyboardFlight(held, inv), gamepadFlight(pad, inv), touchFlight(touchRef.current, inv))
        const events = run.step(input, dt)
        sound.play(events)
        sound.update(run.getState(), run.world)
        handleEventsRef.current(events)
        sinceHud += dt * 1000
        if (sinceHud >= HUD_EVERY_MS) {
          sinceHud = 0
          const st = run.getState()
          setHud({ timeLeft: st.timeLeft, score: st.score, stamina: st.eagle.stamina })
        }
      }
      scene.render(run.getState(), dt)
    }

    const expose = (): void => {
      if (!import.meta.env.DEV) return
      ;(window as unknown as { eagleCanyon: unknown }).eagleCanyon = {
        get run() {
          return runRef.current
        },
        get scene() {
          return sceneRef.current
        },
        startRun: (seed?: number, startTime?: number) => startRunRef.current(seed, startTime),
        posePreview: (p: PosePreview | null) => sceneRef.current?.posePreview(p),
        stats: () => sceneRef.current?.stats(),
        /** Stop the run's clock, to hold still for screenshots. */
        freeze: (on: boolean) => {
          frozen = on
        }
      }
    }

    const forceWebGL = new URLSearchParams(window.location.search).get('renderer') === 'webgl'
    const touch = typeof window.matchMedia === 'function' && window.matchMedia(TOUCH_QUERY).matches
    EagleScene.create(canvas, runRef.current, settingsRef.current, { forceWebGL, touch, onProgress: setProgress })
      .then((s) => {
        if (disposed) return s.dispose()
        sceneRef.current = s
        viewRef.current = settingsRef.current.startView
        s.setView(viewRef.current)
        resize()
        expose()
        setScreen('title')
        last = performance.now()
        raf = requestAnimationFrame(frame)
      })
      .catch((err: unknown) => {
        console.error('Eagle Canyon could not start the renderer', err)
        if (!disposed) setScreen('unsupported')
      })

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', blur)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', visibility)
      sceneRef.current?.dispose()
      sceneRef.current = null
      sound.dispose()
    }
  }, [setScreen])

  // On a phone held upright the run pauses until it's turned sideways.
  useEffect(() => {
    if (rotatePrompt && screen === 'playing') pause()
  }, [rotatePrompt, screen, pause])

  // ── screens ───────────────────────────────────────────────────────────────
  const playing = screen === 'playing'
  const inRun = playing || screen === 'paused'

  return (
    <div className={`ec-root ${touchMode ? 'ec-touch' : ''}`}>
      <canvas ref={canvasRef} className="ec-canvas" />

      {inRun && <Hud data={hud} popups={popups} />}

      {inRun && (
        <div className="ec-toolbar">
          <button type="button" className="ec-tool" aria-label="Pause" onClick={pause}>
            <Icon d="M7 5h3v14H7zM14 5h3v14h-3z" />
          </button>
          <button type="button" className="ec-tool" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={toggleMute}>
            <Icon d={muted ? 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6' : 'M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12'} />
          </button>
          <button type="button" className="ec-tool" aria-label="Change view" onClick={toggleView}>
            <Icon d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z" />
          </button>
        </div>
      )}

      {playing && touchMode && !rotatePrompt && <TouchControls stateRef={touchRef} />}

      {screen === 'loading' && (
        <div className="ec-panel ec-loading" role="status">
          <h1 className="ec-title">Eagle Canyon</h1>
          <div className="ec-bar" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="ec-bar-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="ec-sub">Loading the canyon…</p>
        </div>
      )}

      {screen === 'unsupported' && (
        <div className="ec-panel" role="alert">
          <h1 className="ec-title">Eagle Canyon</h1>
          <p>{UNSUPPORTED}</p>
          <Link className="ec-link" to="/">
            Back to home
          </Link>
        </div>
      )}

      {screen === 'title' && (
        <div className="ec-panel ec-menu" ref={menuRef} role="dialog" aria-label="Eagle Canyon">
          <h1 className="ec-title">Eagle Canyon</h1>
          <p className="ec-sub">Best: {best.toLocaleString('en-US')}</p>
          <button type="button" className="ec-btn ec-btn-main" onClick={play}>
            Play
          </button>
          <button type="button" className="ec-btn" onClick={() => openSettings('title')}>
            Settings
          </button>
          <Link className="ec-link" to="/">
            Back to home
          </Link>
          <p className="ec-help">
            {touchMode
              ? 'Left thumb steers · FLAP to climb · DIVE to tuck and speed up'
              : 'Arrows or WASD steer · Space flaps · Shift dives · V view · P pause · M sound'}
          </p>
        </div>
      )}

      {screen === 'settings' && (
        <div className="ec-panel ec-menu" ref={menuRef} role="dialog" aria-label="Settings">
          <h2 className="ec-heading">Settings</h2>
          <div className="ec-setting">
            <span id="ec-q">Quality</span>
            <div className="ec-seg" role="group" aria-labelledby="ec-q">
              {QUALITIES.map((q) => (
                <button key={q} type="button" className="ec-seg-btn" aria-pressed={settings.quality === q} onClick={() => updateSettings({ quality: q })}>
                  {cap(q)}
                </button>
              ))}
            </div>
          </div>
          <Toggle label="Invert up/down" on={settings.invertY} onChange={(v) => updateSettings({ invertY: v })} />
          <div className="ec-setting">
            <span id="ec-v">Starting view</span>
            <div className="ec-seg" role="group" aria-labelledby="ec-v">
              <button type="button" className="ec-seg-btn" aria-pressed={settings.startView === 'eye'} onClick={() => updateSettings({ startView: 'eye' })}>
                Eagle’s eye
              </button>
              <button type="button" className="ec-seg-btn" aria-pressed={settings.startView === 'chase'} onClick={() => updateSettings({ startView: 'chase' })}>
                Chase
              </button>
            </div>
          </div>
          <Toggle label="Reduce motion" on={settings.reduceMotion} onChange={(v) => updateSettings({ reduceMotion: v })} />
          <Toggle label="Sound" on={!settings.muted} onChange={(v) => updateSettings({ muted: !v })} />
          <button type="button" className="ec-btn" onClick={back}>
            Back
          </button>
        </div>
      )}

      {screen === 'paused' && (
        <div className="ec-panel ec-menu" ref={menuRef} role="dialog" aria-label="Paused">
          <h2 className="ec-heading">Paused</h2>
          <button type="button" className="ec-btn ec-btn-main" onClick={resume}>
            Resume
          </button>
          <button type="button" className="ec-btn" onClick={() => startRun()}>
            Restart
          </button>
          <button type="button" className="ec-btn" onClick={() => openSettings('paused')}>
            Settings
          </button>
          <button type="button" className="ec-btn" onClick={() => navigate('/')}>
            Quit to home
          </button>
        </div>
      )}

      {screen === 'over' && result && (
        <div className="ec-panel ec-menu" ref={menuRef} role="dialog" aria-label={result.heading}>
          <h2 className="ec-heading">{result.heading}</h2>
          <p className="ec-score">{result.score.toLocaleString('en-US')}</p>
          {result.isNew && <p className="ec-badge">New best!</p>}
          <p className="ec-sub">Best: {result.best.toLocaleString('en-US')}</p>
          <p className="ec-sub">
            {result.km.toFixed(1)} km · {formatClock(result.seconds)}
          </p>
          <button type="button" className="ec-btn ec-btn-main" onClick={() => startRun()}>
            Retry
          </button>
          <button type="button" className="ec-btn" onClick={() => setScreen('title')}>
            Menu
          </button>
        </div>
      )}

      {rotatePrompt && inRun && (
        <div className="ec-panel ec-rotate" role="alert">
          Rotate your phone to landscape
        </div>
      )}
    </div>
  )
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }): ReactElement {
  return (
    <div className="ec-setting">
      <span>{label}</span>
      <button type="button" className="ec-seg-btn" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
        {on ? 'On' : 'Off'}
      </button>
    </div>
  )
}

function Icon({ d }: { d: string }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
      <path d={d} />
    </svg>
  )
}
