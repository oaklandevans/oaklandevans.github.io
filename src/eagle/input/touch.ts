import type { StickVector } from '../../shared/input/stick'
import { neutralFlight } from '../engine/types'
import type { FlightInput } from '../engine/types'

/** What the on-screen controls hold: a thumb stick plus FLAP and DIVE buttons. */
export interface EagleTouch {
  stick: StickVector
  flap: boolean
  dive: boolean
}

export const neutralEagleTouch = (): EagleTouch => ({ stick: { x: 0, y: 0 }, flap: false, dive: false })

export function touchFlight(t: EagleTouch, invertY: boolean): FlightInput {
  // Stick y is screen space (+ is down), so pushing up climbs. `|| 0` keeps −0 out.
  const pitch = -t.stick.y || 0
  return { bank: t.stick.x, pitch: invertY ? -pitch || 0 : pitch, flap: t.flap, dive: t.dive }
}

/** Merge every device: on each axis the input pushed furthest wins; buttons are ORed. */
export function mergeFlight(...inputs: FlightInput[]): FlightInput {
  const out = neutralFlight()
  for (const i of inputs) {
    if (Math.abs(i.bank) > Math.abs(out.bank)) out.bank = i.bank
    if (Math.abs(i.pitch) > Math.abs(out.pitch)) out.pitch = i.pitch
    out.flap ||= i.flap
    out.dive ||= i.dive
  }
  return out
}
