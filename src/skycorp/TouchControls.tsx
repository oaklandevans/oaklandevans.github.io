import { useEffect, useRef, ReactElement, MutableRefObject, PointerEvent as ReactPointerEvent } from 'react'
import { STICK_RADIUS, knobOffset, neutralTouch, stickVector } from './input/touch'
import type { StickVector, TouchState } from './input/touch'

interface Props {
  /** Written on every touch; read by the game loop each frame. */
  stateRef: MutableRefObject<TouchState>
}

/**
 * On-screen twin-stick controls. Each stick is a zone: the ring jumps to wherever the thumb lands
 * (so you never have to find it), and the knob follows the thumb. Positions are written straight to
 * the DOM and the shared ref so dragging never re-renders React.
 */
export default function TouchControls({ stateRef }: Props): ReactElement {
  // Let go of everything when the controls disappear (pause, mission end), so nothing sticks on.
  useEffect(() => {
    stateRef.current = neutralTouch()
    return () => {
      stateRef.current = neutralTouch()
    }
  }, [stateRef])

  const setStick = (which: 'move' | 'look') => (v: StickVector) => {
    stateRef.current[which] = v
  }
  const setButton = (which: 'cannon' | 'missile' | 'cycle') => (down: boolean) => {
    stateRef.current[which] = down
  }

  return (
    <div className="sc-touch-layer" onContextMenu={(e) => e.preventDefault()}>
      <Stick side="left" label="Fly" onChange={setStick('move')} />
      <Stick side="right" label="Turn" onChange={setStick('look')} />
      <div className="sc-touch-buttons">
        <HoldButton className="sc-tb-tgt" label="TGT" ariaLabel="Next target" onChange={setButton('cycle')} />
        <HoldButton className="sc-tb-msl" label="MSL" ariaLabel="Fire missile" onChange={setButton('missile')} />
        <HoldButton className="sc-tb-fire" label="FIRE" ariaLabel="Fire cannon" onChange={setButton('cannon')} />
      </div>
    </div>
  )
}

/** Keep receiving a finger's moves after it slides off the control; harmless if the browser refuses. */
function capture(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture?.(pointerId)
  } catch {
    // Pointer already gone (or synthetic) — the control still works while the finger stays on it.
  }
}

function Stick({ side, label, onChange }: { side: 'left' | 'right'; label: string; onChange: (v: StickVector) => void }): ReactElement {
  const zoneRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLDivElement>(null)
  const active = useRef<{ id: number; ox: number; oy: number } | null>(null)

  const place = (ox: number | null, oy: number | null, kx: number, ky: number): void => {
    const ring = ringRef.current
    const knob = knobRef.current
    if (!ring || !knob) return
    if (ox === null || oy === null) {
      // Back to the resting spot set in CSS.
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
    if (active.current) return
    const zone = zoneRef.current
    if (!zone) return
    e.preventDefault()
    capture(zone, e.pointerId)
    const rect = zone.getBoundingClientRect()
    const ox = e.clientX - rect.left
    const oy = e.clientY - rect.top
    active.current = { id: e.pointerId, ox, oy }
    place(ox, oy, 0, 0)
    onChange({ x: 0, y: 0 })
  }

  const move = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const a = active.current
    const zone = zoneRef.current
    if (!a || a.id !== e.pointerId || !zone) return
    e.preventDefault()
    const rect = zone.getBoundingClientRect()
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
      className={`sc-stick-zone sc-stick-${side}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      aria-label={side === 'left' ? 'Fly and strafe stick' : 'Turn and climb stick'}
    >
      <div ref={ringRef} className="sc-stick-ring" style={{ width: STICK_RADIUS * 2, height: STICK_RADIUS * 2 }}>
        <div ref={knobRef} className="sc-stick-knob" />
        <span className="sc-stick-label">{label}</span>
      </div>
    </div>
  )
}

function HoldButton({ className, label, ariaLabel, onChange }: { className: string; label: string; ariaLabel: string; onChange: (down: boolean) => void }): ReactElement {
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
    <div
      ref={ref}
      role="button"
      aria-label={ariaLabel}
      className={`sc-touch-btn ${className}`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
    >
      {label}
    </div>
  )
}
