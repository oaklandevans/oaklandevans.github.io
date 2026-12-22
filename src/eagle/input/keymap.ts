import type { FlightInput } from '../engine/types'

export type EagleKey = 'up' | 'down' | 'left' | 'right' | 'flap' | 'dive'

const KEYS: Readonly<Record<string, EagleKey>> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'flap',
  ShiftLeft: 'dive',
  ShiftRight: 'dive'
}

/** Keys that work the screens rather than the eagle. */
export const UI_CODES = { view: ['KeyV'], pause: ['KeyP', 'Escape'], mute: ['KeyM'] } as const

export const keyForCode = (code: string): EagleKey | null => KEYS[code] ?? null

export function keyboardFlight(held: ReadonlySet<EagleKey>, invertY: boolean): FlightInput {
  const axis = (neg: EagleKey, pos: EagleKey): number => (held.has(pos) ? 1 : 0) - (held.has(neg) ? 1 : 0)
  const pitch = axis('down', 'up')
  return { bank: axis('left', 'right'), pitch: invertY ? -pitch || 0 : pitch, flap: held.has('flap'), dive: held.has('dive') }
}
