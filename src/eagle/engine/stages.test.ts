import { describe, it, expect } from 'vitest'
import { arrivalEstimate, ceilingAt, stageAtTime, STAGES } from './stages'

describe('stages', () => {
  it('switches stage every minute and stays on 5 after the clock runs out', () => {
    expect(stageAtTime(0).n).toBe(1)
    expect(stageAtTime(59.9).n).toBe(1)
    expect(stageAtTime(60).n).toBe(2)
    expect(stageAtTime(239.9).n).toBe(4)
    expect(stageAtTime(240).n).toBe(5)
    expect(stageAtTime(400).n).toBe(5)
  })

  it('has the five stages from the design', () => {
    expect(STAGES.map((s) => s.name)).toEqual(['Open valley', 'Forest', 'Power lines', 'Waterfalls', 'The gorge'])
    expect(STAGES[4].halfWidth).toEqual([35, 60])
    expect(STAGES[4].minHazardSpacingM).toBe(150)
  })

  it('lowers the ceiling through stage 1, then holds it', () => {
    expect(ceilingAt(0)).toEqual({ soft: 270, hard: 300 })
    expect(ceilingAt(30)).toEqual({ soft: 210, hard: 240 })
    expect(ceilingAt(60)).toEqual({ soft: 150, hard: 180 })
    expect(ceilingAt(200)).toEqual({ soft: 150, hard: 180 })
  })

  it('estimates arrival at cruise speed before 5 s have passed', () => {
    expect(arrivalEstimate(1000, 0, 0)).toBeCloseTo(1000 / 17)
  })

  it('projects a cruise-speed pace through the faster stages ahead', () => {
    // At cruise for 200 s: 60·17 + 60·18 + 60·19.5 + 20·21 = 3690 m. The rest of the 5 minutes covers 40·21 + 60·22.
    expect(arrivalEstimate(3690 + 40 * 21 + 60 * 22, 3690, 200)).toBeCloseTo(300)
  })

  it('scales the stage speeds by the pace so far', () => {
    const sNow = 1.1 * (60 * 17 + 40 * 18)
    expect(arrivalEstimate(sNow + 1.1 * (20 * 18 + 60 * 19.5), sNow, 100)).toBeCloseTo(180)
  })

  it('measures the pace from the start time', () => {
    // Started at 180 s and flew 21 m/s for 20 s: on pace, so the next 40 s are at 21 and then 22.
    expect(arrivalEstimate(420 + 40 * 21 + 10 * 22, 420, 200, 180)).toBeCloseTo(250)
  })

  it('never projects faster than the dive maximum or slower than 60% of cruise', () => {
    expect(arrivalEstimate(2000, 1000, 50, 44)).toBeCloseTo(50 + 1000 / 56)
    expect(arrivalEstimate(100 + 0.6 * 17 * 30, 100, 30)).toBeCloseTo(60)
  })
})
