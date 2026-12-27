import type { InputState } from '../engine/types'

/** Keyboard controls, keyed by KeyboardEvent.code so they work on any layout. */
export type KeyAction =
  | 'forward'
  | 'back'
  | 'strafeLeft'
  | 'strafeRight'
  | 'turnLeft'
  | 'turnRight'
  | 'climb'
  | 'descend'
  | 'cannon'
  | 'missile'
  | 'cycle'

const CODE_TO_ACTION: Record<string, KeyAction> = {
  KeyW: 'forward',
  KeyS: 'back',
  KeyA: 'strafeLeft',
  KeyD: 'strafeRight',
  ArrowLeft: 'turnLeft',
  ArrowRight: 'turnRight',
  ArrowUp: 'climb',
  ArrowDown: 'descend',
  KeyQ: 'turnLeft',
  KeyE: 'turnRight',
  KeyR: 'climb',
  KeyF: 'descend',
  Space: 'cannon',
  KeyJ: 'cannon',
  ShiftLeft: 'missile',
  ShiftRight: 'missile',
  KeyK: 'missile',
  Tab: 'cycle',
  KeyT: 'cycle'
}

export const PAUSE_CODES = new Set(['KeyP', 'Escape'])

export function actionForCode(code: string): KeyAction | null {
  return CODE_TO_ACTION[code] ?? null
}

/** Convert the set of held keyboard actions into an InputState. */
export function keyboardInput(held: ReadonlySet<KeyAction>): InputState {
  const axis = (pos: KeyAction, neg: KeyAction): number => (held.has(pos) ? 1 : 0) - (held.has(neg) ? 1 : 0)
  return {
    forward: axis('forward', 'back'),
    strafe: axis('strafeRight', 'strafeLeft'),
    yaw: axis('turnLeft', 'turnRight'),
    lift: axis('climb', 'descend'),
    fireCannon: held.has('cannon'),
    fireMissile: held.has('missile'),
    cycleTarget: held.has('cycle')
  }
}
