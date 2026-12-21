import { describe, it, expect } from 'vitest'
import { EagleRun } from './run'
import type { RunEvent } from './run'
import { neutralFlight } from './types'
import type { FlightInput } from './types'
import { rightFromYaw, v3, wrapAngle } from '../../shared/vec3'
import type { Tree } from './obstacles'
import { halfSpan } from './flight'

const DEG = Math.PI / 180
const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v))

/** Banks toward the canyon's centre line and holds 60 m. */
function followPath(run: EagleRun): FlightInput {
  const st = run.getState()
  const { pos, heading, pitch } = st.eagle
  const path = run.world.path
  const near = path.nearest(pos.x, pos.z, st.s)
  const want = path.sample(near.s).heading + Math.max(-0.5, Math.min(0.5, near.lateral * 0.02))
  const bank = clamp1(-3 * wrapAngle(want - heading))
  const climb = clamp1((60 - pos.y) / 15 - pitch * 2)
  return { ...neutralFlight(), bank, pitch: climb }
}

function fly(run: EagleRun, seconds: number, dt: number, input: (r: EagleRun) => FlightInput = followPath): RunEvent[] {
  const events: RunEvent[] = []
  const end = run.getState().t + seconds
  while (run.getState().t < end - 1e-9 && run.getState().phase !== 'finished' && run.getState().phase !== 'crashed') {
    events.push(...run.step(input(run), dt))
  }
  return events
}

describe('EagleRun', () => {
  it('fires stage events at 60, 120, 180 and 240 s', () => {
    const run = new EagleRun({ seed: 3, collisions: false })
    const at: [number, number][] = []
    while (run.getState().t < 245) {
      for (const ev of run.step(followPath(run), 1 / 60)) if (ev.type === 'stage') at.push([ev.n, run.getState().t])
    }
    expect(at.map(([n]) => n)).toEqual([2, 3, 4, 5])
    at.forEach(([, t], i) => expect(Math.abs(t - 60 * (i + 1))).toBeLessThan(0.05))
  }, 60_000)

  it('crosses the finish line between 295 and 305 s at cruise, then lands for +2000', () => {
    for (const seed of [1, 2, 3]) {
      const run = new EagleRun({ seed, collisions: false })
      let crossedAt = -1
      while (crossedAt < 0 && run.getState().t < 400) {
        for (const ev of run.step(followPath(run), 1 / 60)) if (ev.type === 'finishLine') crossedAt = run.getState().t
      }
      expect(crossedAt).toBeGreaterThan(295)
      expect(crossedAt).toBeLessThan(305)
      expect(run.getState().phase).toBe('landing')
      const before = run.getState().score
      const events = fly(run, 8, 1 / 60)
      expect(events.filter((e) => e.type === 'landed')).toHaveLength(1)
      expect(events).toContainEqual({ type: 'bonus', kind: 'finish', points: 2000 })
      expect(run.getState().phase).toBe('finished')
      expect(run.getState().score).toBe(before + 2000)
      const nest = run.world.nest
      expect(nest).not.toBeNull()
      const p = run.getState().eagle.pos
      expect(Math.hypot(p.x - nest!.x, p.z - nest!.z)).toBeLessThan(2)
    }
  }, 120_000)

  it('crashes once into the ground and then freezes', () => {
    const run = new EagleRun({ seed: 5 })
    const dive = (): FlightInput => ({ ...neutralFlight(), dive: true, pitch: -1 })
    const events = fly(run, 30, 1 / 60, dive)
    expect(events.filter((e) => e.type === 'crash')).toHaveLength(1)
    const frozen = structuredClone(run.getState())
    expect(frozen.phase).toBe('crashed')
    expect(run.step(dive(), 1 / 60)).toEqual([])
    expect(run.getState()).toEqual(frozen)
  })

  it('a wingtip glance kicks the bank at least 20°, slows to 0.85× and is immune for 0.5 s', () => {
    const run = new EagleRun({ seed: 2 })
    // A thin trunk just outside the left wingtip, wherever the eagle is: only the tip can touch it.
    run.world.treesNear = (): Tree[] => {
      const e = run.getState().eagle
      const r = rightFromYaw(e.heading)
      const d = halfSpan(e) * Math.cos(e.bank) + 0.45
      const tipY = e.pos.y + Math.sin(e.bank) * halfSpan(e)
      return [{ id: 1, s: 0, x: e.pos.x - r.x * d, z: e.pos.z - r.z * d, y: tipY - 1, height: 2, radius: 0.01, variant: 0 }]
    }
    const speed0 = run.getState().eagle.speed
    const first = run.step(neutralFlight(), 1 / 120)
    expect(first).toContainEqual({ type: 'glance', side: -1 })
    expect(run.getState().eagle.bank).toBeGreaterThanOrEqual(20 * DEG)
    expect(run.getState().eagle.speed / speed0).toBeCloseTo(0.85, 1)
    const during = fly(run, 0.45, 1 / 120, () => neutralFlight())
    expect(during.filter((e) => e.type === 'glance')).toHaveLength(0)
    const after = fly(run, 0.15, 1 / 120, () => neutralFlight())
    expect(after.filter((e) => e.type === 'glance')).toHaveLength(1)
  })

  it('is frame-rate independent', () => {
    const slow = new EagleRun({ seed: 4, collisions: false })
    const fast = new EagleRun({ seed: 4, collisions: false })
    fly(slow, 10, 1 / 30)
    fly(fast, 10, 1 / 144)
    const a = slow.getState().eagle.pos
    const b = fast.getState().eagle.pos
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(1)
  })

  it('clamps a huge dt', () => {
    const run = new EagleRun({ seed: 1 })
    run.step(neutralFlight(), 5)
    expect(run.getState().t).toBeLessThanOrEqual(0.05 + 1e-9)
  })

  it('can start later in the run', () => {
    const run = new EagleRun({ seed: 1, startTime: 180 })
    expect(run.getState().stage.n).toBe(4)
    expect(run.getState().timeLeft).toBe(120)
    expect(run.getState().eagle.pos.y).toBeLessThanOrEqual(180)
  })

  it('is deterministic for a seed and the same inputs', () => {
    const a = new EagleRun({ seed: 9 })
    const b = new EagleRun({ seed: 9 })
    fly(a, 8, 1 / 60)
    fly(b, 8, 1 / 60)
    expect(a.getState()).toEqual(b.getState())
  })

  it('starts flying over the valley with nothing scored', () => {
    const st = new EagleRun({ seed: 1 }).getState()
    expect(st.phase).toBe('flying')
    expect(st.score).toBe(0)
    expect(st.timeLeft).toBe(300)
    expect(st.eagle.pos).toEqual(v3(0, 260, 0))
  })
})
