import { describe, it, expect } from 'vitest'
import { newScore, stepScore, BONUS } from './scoring'
import type { ScoreState, ScoreWorld } from './scoring'
import { initialEagle } from './flight'
import type { EagleState } from './types'
import type { PowerSpan, Tree, Waterfall } from './obstacles'
import { v3 } from '../../shared/vec3'

const DT = 1 / 120

function fake(over: Partial<ScoreWorld> = {}): ScoreWorld {
  return {
    treesNear: () => [],
    spansNear: () => [],
    inWaterfallGap: () => null,
    faceDistance: () => Infinity,
    ...over
  }
}
const eagle = (y = 50): EagleState => ({ ...initialEagle(), pos: v3(0, y, 0) })

function run(sc: ScoreState, world: ScoreWorld, seconds: number, s = 0, e = eagle()): { sc: ScoreState; points: number[] } {
  const points: number[] = []
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    const r = stepScore(sc, e, world, s, DT)
    sc = r.score
    points.push(...r.bonuses.map((b) => b.points))
  }
  return { sc, points }
}

describe('scoring', () => {
  it('uses the bonus values from the design', () => {
    expect(BONUS).toEqual({ treetop: 50, cable: 150, waterfall: 250, cliff: 100, finish: 2000 })
  })

  it('counts a point per metre of forward progress only', () => {
    let sc = newScore()
    sc = stepScore(sc, eagle(), fake(), 100, DT).score
    expect(sc.total).toBe(100)
    sc = stepScore(sc, eagle(), fake(), 50, DT).score
    expect(sc.total).toBe(100)
    sc = stepScore(sc, eagle(), fake(), 150.7, DT).score
    expect(sc.total).toBe(150)
  })

  it('pays 50 for each full second skimming 0–4 m over the treetops', () => {
    const tree: Tree = { id: 1, s: 0, x: 2, z: 0, y: 0, height: 20, radius: 3, variant: 0 }
    const world = fake({ treesNear: () => [tree] })
    const { sc, points } = run(newScore(), world, 2.05, 0, eagle(22))
    expect(points).toEqual([50, 50])
    expect(sc.total).toBe(100)
    expect(run(newScore(), world, 2.05, 0, eagle(30)).points).toEqual([])
  })

  it('pays 150 once for passing within 6 m of a power line', () => {
    const span = { id: 9, s: 100, cables: [[v3(-50, 53, 0), v3(50, 53, 0)]] } as unknown as PowerSpan
    const world = fake({ spansNear: () => [span] })
    let sc = stepScore(newScore(), eagle(50), world, 99, DT).score
    const across = stepScore(sc, eagle(50), world, 101, DT)
    expect(across.bonuses).toEqual([{ kind: 'cable', points: 150 }])
    sc = across.score
    sc = stepScore(sc, eagle(50), world, 98, DT).score
    expect(stepScore(sc, eagle(50), world, 102, DT).bonuses).toEqual([])
  })

  it('pays nothing for passing a power line far away', () => {
    const span = { id: 9, s: 100, cables: [[v3(-50, 80, 0), v3(50, 80, 0)]] } as unknown as PowerSpan
    const world = fake({ spansNear: () => [span] })
    const sc = stepScore(newScore(), eagle(50), world, 99, DT).score
    expect(stepScore(sc, eagle(50), world, 101, DT).bonuses).toEqual([])
  })

  it('pays 250 once for flying through a waterfall gap', () => {
    const fall = { id: 4 } as unknown as Waterfall
    const { points } = run(newScore(), fake({ inWaterfallGap: () => fall }), 1)
    expect(points).toEqual([250])
  })

  it('pays 100 per second hugging a cliff, then waits 3 s', () => {
    const { points, sc } = run(newScore(), fake({ faceDistance: () => 4 }), 5.5)
    expect(points).toEqual([100, 100])
    expect(sc.total).toBe(200)
  })

  it('pays nothing for a cliff more than 6 m away', () => {
    expect(run(newScore(), fake({ faceDistance: () => 8 }), 3).points).toEqual([])
  })
})
