import { BUTTON, applyDeadzone, buttonPressed, buttonValue } from '../../shared/input/pad'
import type { PadLike } from '../../shared/input/pad'
import { neutralFlight } from '../engine/types'
import type { FlightInput } from '../engine/types'

const TRIGGER = 0.3
const MENU_STICK = 0.6

export function gamepadFlight(pad: PadLike | null, invertY: boolean): FlightInput {
  if (!pad || !pad.connected) return neutralFlight()
  const pitch = -applyDeadzone(pad.axes[1] ?? 0) || 0 // `|| 0` keeps −0 out
  return {
    bank: applyDeadzone(pad.axes[0] ?? 0),
    pitch: invertY ? -pitch || 0 : pitch,
    flap: buttonPressed(pad, BUTTON.A) || buttonValue(pad, BUTTON.RT) > TRIGGER,
    dive: buttonPressed(pad, BUTTON.B) || buttonValue(pad, BUTTON.LT) > TRIGGER
  }
}

/** Buttons for the screens: view toggle, pause, and menu navigation. */
export function padButtons(pad: PadLike | null): { view: boolean; pause: boolean; confirm: boolean; back: boolean; up: boolean; down: boolean } {
  if (!pad || !pad.connected) return { view: false, pause: false, confirm: false, back: false, up: false, down: false }
  const y = pad.axes[1] ?? 0
  return {
    view: buttonPressed(pad, BUTTON.Y),
    pause: buttonPressed(pad, BUTTON.START),
    confirm: buttonPressed(pad, BUTTON.A),
    back: buttonPressed(pad, BUTTON.B),
    up: buttonPressed(pad, BUTTON.DPAD_UP) || y < -MENU_STICK,
    down: buttonPressed(pad, BUTTON.DPAD_DOWN) || y > MENU_STICK
  }
}
