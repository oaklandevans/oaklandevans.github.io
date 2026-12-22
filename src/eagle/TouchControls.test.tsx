import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { MutableRefObject } from 'react'
import TouchControls from './TouchControls'
import { neutralEagleTouch } from './input/touch'
import type { EagleTouch } from './input/touch'

describe('TouchControls', () => {
  it('holds FLAP while pressed and resets to neutral on unmount', () => {
    const ref: MutableRefObject<EagleTouch> = { current: neutralEagleTouch() }
    const { unmount } = render(<TouchControls stateRef={ref} />)
    fireEvent.pointerDown(screen.getByRole('button', { name: 'FLAP' }), { pointerId: 3 })
    expect(ref.current.flap).toBe(true)
    unmount()
    expect(ref.current).toEqual(neutralEagleTouch())
  })
})
