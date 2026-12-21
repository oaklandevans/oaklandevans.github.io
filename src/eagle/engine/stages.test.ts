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

  it('estimates arrival from the average speed so far', () => {
    expect(arrivalEstimate(2000, 1000, 50)).toBeCloseTo(50 + 1000 / 20)
  })

  it('clamps the average speed to the dive maximum', () => {
    expect(arrivalEstimate(2000, 1000, 50, 30)).toBeCloseTo(50 + 1000 / 50)
    expect(arrivalEstimate(2000, 1000, 50, 44)).toBeCloseTo(50 + 1000 / 56)
  })
})
