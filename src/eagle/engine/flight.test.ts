import { describe, it, expect } from 'vitest'
import { halfSpan, initialEagle, stepFlight } from './flight'
import type { FlightEnv } from './flight'
import { neutralFlight } from './types'
import type { EagleState, FlightInput } from './types'
import { CRUISE_MS, DIVE_MAX_MS, FLAP_COST, FLAP_VY } from './constants'

const DT = 1 / 120
const DEG = Math.PI / 180
const env = (over: Partial<FlightEnv> = {}): FlightEnv => ({
  cruise: CRUISE_MS[0],
  ceiling: { soft: 150, hard: 180 },
  pathHeading: 0,
  updraft: 0,
  inWaterfall: false,
  ...over
})
const input = (over: Partial<FlightInput> = {}): FlightInput => ({ ...neutralFlight(), ...over })

function fly(e: EagleState, seconds: number, inp: FlightInput, en: FlightEnv = env()): EagleState {
  let s = e
  for (let t = 0; t < seconds - 1e-9; t += DT) s = stepFlight(s, inp, en, DT)
  return s
}

const at = (over: Partial<EagleState>): EagleState => ({ ...initialEagle(), pos: { x: 0, y: 100, z: 0 }, ...over })

describe('flight', () => {
  it('starts high over the valley at cruise speed with full stamina', () => {
    const e = initialEagle()
    expect(e.pos).toEqual({ x: 0, y: 260, z: 0 })
    expect(e.speed).toBe(CRUISE_MS[0])
    expect(e.stamina).toBe(1)
  })

  it('settles to cruise speed in a level glide', () => {
    const e = fly(at({ speed: 30 }), 20, input())
    expect(Math.abs(e.speed - CRUISE_MS[0])).toBeLessThan(1)
  })

  it('pays for a climb with speed', () => {
    const start = at({})
    const e = fly(start, 3, input({ pitch: 1 }))
    expect(e.pos.y).toBeGreaterThan(start.pos.y)
    expect(e.speed).toBeLessThan(start.speed)
  })

  it('gains speed and loses height in a dive', () => {
    const start = at({ pos: { x: 0, y: 170, z: 0 } })
    const e = fly(start, 4, input({ dive: true }))
    expect(e.speed).toBeGreaterThan(40)
    expect(e.pos.y).toBeLessThan(start.pos.y)
  })

  it('never goes faster than the dive maximum', () => {
    const e = fly(at({ pos: { x: 0, y: 5000, z: 0 }, speed: 50 }), 30, input({ dive: true, pitch: -1 }), env({ ceiling: { soft: 9000, hard: 9999 } }))
    expect(e.speed).toBeLessThanOrEqual(DIVE_MAX_MS)
  })

  it('drops the nose in a stall and recovers speed', () => {
    const slow = at({ speed: 8 })
    const early = fly(slow, 0.3, input({ pitch: 1 }))
    expect(early.stalled).toBe(true)
    expect(early.pitch).toBeLessThan(0)
    const later = fly(early, 2, input({ pitch: 1 }))
    expect(later.speed).toBeGreaterThan(9)
  })

  it('levels its wings when the stick is let go', () => {
    const e = fly(at({ bank: 50 * DEG }), 2, input())
    expect(Math.abs(e.bank)).toBeLessThan(3 * DEG)
  })

  it('flaps once per press and spends stamina', () => {
    const first = stepFlight(at({}), input({ flap: true }), env(), DT)
    expect(first.stamina).toBeCloseTo(1 - FLAP_COST)
    expect(first.liftVy).toBeGreaterThan(FLAP_VY * 0.95)
    expect(first.flapTimer).toBeLessThan(DT * 1.5)
    const held = fly(first, 0.9, input({ flap: true }))
    expect(held.stamina).toBeCloseTo(1 - FLAP_COST)
  })

  it('cannot flap without stamina, and refills after a second without flapping', () => {
    const tired = at({ stamina: 0.1 })
    const tried = stepFlight(tired, input({ flap: true }), env(), DT)
    expect(tried.stamina).toBeCloseTo(0.1)
    expect(tried.liftVy).toBeLessThan(1)
    const rested = fly(at({ stamina: 0.1 }), 2, input())
    expect(rested.stamina).toBeCloseTo(0.1 + 0.08 * 2, 2)
    const justFlapped = fly(at({ stamina: 0.5, flapTimer: 0 }), 0.9, input())
    expect(justFlapped.stamina).toBeCloseTo(0.5)
  })

  it('narrows its wings in a dive', () => {
    expect(halfSpan(at({}))).toBeCloseTo(1.05)
    expect(halfSpan(fly(at({}), 1, input({ dive: true })))).toBeLessThanOrEqual(0.5)
  })

  it('never climbs above the hard ceiling', () => {
    let e = at({ pos: { x: 0, y: 170, z: 0 }, speed: 40 })
    let maxY = 0
    for (let t = 0; t < 30; t += DT) {
      e = stepFlight(e, input({ pitch: 1, flap: Math.floor(t * 2) % 2 === 0 }), env(), DT)
      maxY = Math.max(maxY, e.pos.y)
    }
    expect(maxY).toBeLessThanOrEqual(180)
  })

  it('cannot turn back down the canyon', () => {
    let e = at({})
    let lowest = 0
    for (let t = 0; t < 30; t += DT) {
      e = stepFlight(e, input({ bank: 1 }), env(), DT)
      lowest = Math.min(lowest, e.heading)
    }
    expect(lowest).toBeGreaterThanOrEqual(-75 * DEG)
  })

  it('is pushed down and slowed by a waterfall', () => {
    const start = at({})
    const dry = fly(start, 1, input())
    const wet = fly(start, 1, input(), env({ inWaterfall: true }))
    expect(wet.speed).toBeLessThanOrEqual(dry.speed * 0.7)
    expect(wet.pos.y).toBeLessThan(dry.pos.y)
  })

  it('rises in an updraft', () => {
    const start = at({})
    const still = fly(start, 2, input())
    const lifted = fly(start, 2, input(), env({ updraft: 2.5 }))
    expect(lifted.pos.y).toBeGreaterThan(still.pos.y + 3)
  })

  it('turns right when banked right', () => {
    const e = fly(at({}), 1, input({ bank: 1 }))
    expect(e.heading).toBeLessThan(0)
    expect(e.bank).toBeGreaterThan(0)
  })

  it('moves along its heading (heading 0 flies toward −z)', () => {
    const e = fly(at({}), 1, input())
    expect(e.pos.z).toBeLessThan(-10)
    expect(Math.abs(e.pos.x)).toBeLessThan(0.01)
  })
})
