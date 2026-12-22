import { describe, expect, it } from 'vitest'
import { PRESETS, applyReduceMotion } from './quality'
import { wantedEffects } from './effects'

describe('wantedEffects', () => {
  it('follows the quality table', () => {
    expect([...wantedEffects(PRESETS.low, new Set())].sort()).toEqual(['bloom', 'traa'])
    expect([...wantedEffects(PRESETS.medium, new Set())].sort()).toEqual(['ao', 'bloom', 'motionBlur', 'traa'])
    expect([...wantedEffects(PRESETS.high, new Set())].sort()).toEqual(['ao', 'bloom', 'motionBlur', 'ssr', 'traa'])
    expect([...wantedEffects(PRESETS.ultra, new Set())].sort()).toEqual(['ao', 'bloom', 'motionBlur', 'ssgi', 'ssr', 'traa'])
  })

  it('leaves out effects that failed on this device', () => {
    expect(wantedEffects(PRESETS.ultra, new Set(['ssr', 'ssgi'])).has('ssr')).toBe(false)
  })

  it('reduce motion removes the dive blur', () => {
    expect(wantedEffects(applyReduceMotion(PRESETS.high, true), new Set()).has('motionBlur')).toBe(false)
  })
})
