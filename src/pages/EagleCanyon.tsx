import { useEffect, useRef, useState, ReactElement } from 'react'
import { EagleRun } from '../eagle/engine/run'
import { EagleScene } from '../eagle/render/EagleScene'
import type { PosePreview } from '../eagle/render/EagleScene'
import { canRender } from '../eagle/render/createRenderer'
import { EagleSound } from '../eagle/render/sound'
import { keyForCode, keyboardFlight } from '../eagle/input/keymap'
import type { EagleKey } from '../eagle/input/keymap'
import { loadSettings } from '../eagle/storage'
import '../styles/EagleCanyon.css'

type Status = 'loading' | 'flying' | 'error'

const newSeed = (): number => Math.floor(Math.random() * 2 ** 31)

/** Minimal page for now: the canyon, keyboard flight and a loading readout. */
export default function EagleCanyon(): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!canRender()) {
      setStatus('error')
      setError('This browser can’t run WebGPU or WebGL 2, which Eagle Canyon needs.')
      return
    }
    let disposed = false
    let raf = 0
    let scene: EagleScene | null = null
    const settings = loadSettings()
    let run = new EagleRun({ seed: newSeed() })
    const held = new Set<EagleKey>()
    const sound = new EagleSound()
    sound.muted = settings.muted
    let heardYet = false
    // Browsers only allow audio after a key press or tap; the first one also brings the start cry.
    const unlockSound = (): void => {
      sound.unlock()
      if (!heardYet) {
        heardYet = true
        sound.cry()
      }
    }
    let frozen = false

    const onKey = (down: boolean) => (ev: KeyboardEvent): void => {
      if (down) unlockSound()
      const k = keyForCode(ev.code)
      if (!k) return
      ev.preventDefault()
      if (down) held.add(k)
      else held.delete(k)
    }
    const keyDown = onKey(true)
    const keyUp = onKey(false)
    const blur = (): void => held.clear()
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', blur)
    window.addEventListener('pointerdown', unlockSound)

    const resize = (): void => scene?.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1)
    window.addEventListener('resize', resize)

    const startRun = (seed = newSeed(), startTime = 0): void => {
      run = new EagleRun({ seed, startTime })
      scene?.setRun(run)
      expose()
    }
    const expose = (): void => {
      if (import.meta.env.DEV) {
        ;(window as unknown as { eagleCanyon: unknown }).eagleCanyon = {
          run,
          scene,
          startRun,
          posePreview: (p: PosePreview | null) => scene?.posePreview(p),
          /** Stop the run's clock, to hold still for screenshots. */
          freeze: (on: boolean) => {
            frozen = on
          }
        }
      }
    }

    let last = performance.now()
    const frame = (now: number): void => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!scene) return
      const events = frozen ? [] : run.step(keyboardFlight(held, settings.invertY), dt)
      for (const ev of events) {
        if (ev.type === 'crash') console.info(`Eagle Canyon: crashed into ${ev.what} at ${run.getState().t.toFixed(1)} s`)
      }
      sound.play(events)
      sound.update(run.getState(), run.world)
      scene.render(run.getState(), dt)
    }

    const forceWebGL = new URLSearchParams(window.location.search).get('renderer') === 'webgl'
    const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false
    EagleScene.create(canvas, run, settings, { forceWebGL, touch, onProgress: setProgress })
      .then((s) => {
        if (disposed) return s.dispose()
        scene = s
        resize()
        expose()
        setStatus('flying')
        last = performance.now()
        raf = requestAnimationFrame(frame)
      })
      .catch((err: unknown) => {
        console.error('Eagle Canyon could not start the renderer', err)
        setStatus('error')
        setError('The 3D renderer couldn’t start in this browser.')
      })

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', blur)
      window.removeEventListener('pointerdown', unlockSound)
      sound.dispose()
      window.removeEventListener('resize', resize)
      scene?.dispose()
    }
  }, [])

  return (
    <div className="ec-root">
      <canvas ref={canvasRef} className="ec-canvas" />
      {status === 'loading' && <p className="ec-loading">Loading the canyon… {Math.round(progress * 100)}%</p>}
      {status === 'error' && <p className="ec-error">{error}</p>}
    </div>
  )
}
