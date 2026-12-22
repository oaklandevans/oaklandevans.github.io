import { useEffect, useRef } from 'react'
import type { MutableRefObject, PointerEvent as ReactPointerEvent, ReactElement } from 'react'
import { STICK_RADIUS, knobOffset, stickVector } from '../shared/input/stick'
import type { StickVector } from '../shared/input/stick'
import { neutralEagleTouch } from './input/touch'
import type { EagleTouch } from './input/touch'

interface Props {
  /** Written on every touch; read by the game loop each frame. */
  stateRef: MutableRefObject<EagleTouch>
}

/**
 * On-screen controls: a floating stick on the left half (the ring jumps to wherever the thumb lands),
 * and FLAP and DIVE hold buttons on the right. Positions go straight to the DOM and the shared ref,
 * so dragging never re-renders React.
 */
export default function TouchControls({ stateRef }: Props): ReactElement {
  // Let go of everything when the controls appear or disappear (pause, run over, rotation), so
  // nothing stays held.
  useEffect(() => {
    stateRef.current = neutralEagleTouch()
    return () => {
      stateRef.current = neutralEagleTouch()
    }
  }, [stateRef])

  return (
    <div className="ec-touch-layer" onContextMenu={(e) => e.preventDefault()}>
      <Stick
        onChange={(v) => {
          stateRef.current.stick = v
        }}
      />
      <div className="ec-touch-buttons">
        <HoldButton className="ec-tb-dive" label="DIVE" onChange={(d) => void (stateRef.current.dive = d)} />
        <HoldButton className="ec-tb-flap" label="FLAP" onChange={(d) => void (stateRef.current.flap = d)} />
      </div>
    </div>
  )
}

/** Keep receiving a finger's moves after it slides off the control; harmless if the browser refuses. */
function capture(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture?.(pointerId)
  } catch {
    // Pointer already gone (or synthetic): the control still works while the finger stays on it.
  }
}

function Stick({ onChange }: { onChange: (v: StickVector) => void }): ReactElement {
  const zoneRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLDivElement>(null)
  const active = useRef<{ id: number; ox: number; oy: number } | null>(null)

  const place = (ox: number | null, oy: number | null, kx: number, ky: number): void => {
    const ring = ringRef.current
    const knob = knobRef.current
    if (!ring || !knob) return
    if (ox === null || oy === null) {
      ring.style.left = ''
      ring.style.top = ''
      ring.classList.remove('active')
    } else {
      ring.style.left = `${ox}px`
      ring.style.top = `${oy}px`
      ring.classList.add('active')
    }
    knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`
  }

  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (active.current || !zoneRef.current) return
    e.preventDefault()
    capture(zoneRef.current, e.pointerId)
    const rect = zoneRef.current.getBoundingClientRect()
    const ox = e.clientX - rect.left
    const oy = e.clientY - rect.top
    active.current = { id: e.pointerId, ox, oy }
    place(ox, oy, 0, 0)
    onChange({ x: 0, y: 0 })
  }

  const move = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const a = active.current
    if (!a || a.id !== e.pointerId || !zoneRef.current) return
    e.preventDefault()
    const rect = zoneRef.current.getBoundingClientRect()
    const dx = e.clientX - rect.left - a.ox
    const dy = e.clientY - rect.top - a.oy
    const k = knobOffset(dx, dy)
    place(a.ox, a.oy, k.x, k.y)
    onChange(stickVector(dx, dy))
  }

  const up = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const a = active.current
    if (!a || a.id !== e.pointerId) return
    active.current = null
    place(null, null, 0, 0)
    onChange({ x: 0, y: 0 })
  }

  return (
    <div
      ref={zoneRef}
      className="ec-stick-zone"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      aria-label="Steering stick"
    >
      <div ref={ringRef} className="ec-stick-ring" style={{ width: STICK_RADIUS * 2, height: STICK_RADIUS * 2 }}>
        <div ref={knobRef} className="ec-stick-knob" />
      </div>
    </div>
  )
}

function HoldButton({ className, label, onChange }: { className: string; label: string; onChange: (down: boolean) => void }): ReactElement {
  const pointer = useRef<number | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const set = (down: boolean): void => {
    ref.current?.classList.toggle('pressed', down)
    onChange(down)
  }
  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (pointer.current !== null) return
    e.preventDefault()
    if (ref.current) capture(ref.current, e.pointerId)
    pointer.current = e.pointerId
    set(true)
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (pointer.current !== e.pointerId) return
    pointer.current = null
    set(false)
  }
  return (
    <div ref={ref} role="button" aria-label={label} className={`ec-touch-btn ${className}`} onPointerDown={down} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      {label}
    </div>
  )
}
