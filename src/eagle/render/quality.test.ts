import { describe, it, expect } from 'vitest'
import { AutoQuality, PRESETS, applyReduceMotion, initialLevel, pixelRatio } from './quality'
import type { QualitySettings } from './quality'

const r2 = (v: number): number => Math.round(v * 100) / 100
const tag = (q: QualitySettings): string => `${q.level}@${r2(q.renderScale)}`

/** Feed frames of `ms` for `seconds` of frame time; collect every change. */
function feed(auto: AutoQuality, ms: number, seconds: number): string[] {
  const changes: string[] = []
  for (let t = 0; t < seconds * 1000; t += ms) {
    const q = auto.frame(ms)
    if (q) changes.push(tag(q))
  }
  return changes
}

describe('quality presets', () => {
  it('match the design table', () => {
    expect(PRESETS.low).toEqual({ level: 'low', renderScale: 0.75, shadowCascades: 2, shadowMapSize: 1024, ao: false, ssr: false, ssgi: false, motionBlur: false, treeDrawM: 500, textureRes: '1k' })
    expect(PRESETS.medium).toEqual({ level: 'medium', renderScale: 0.85, shadowCascades: 3, shadowMapSize: 2048, ao: true, ssr: false, ssgi: false, motionBlur: true, treeDrawM: 900, textureRes: '2k' })
    expect(PRESETS.high).toEqual({ level: 'high', renderScale: 1, shadowCascades: 4, shadowMapSize: 2048, ao: true, ssr: true, ssgi: false, motionBlur: true, treeDrawM: 1200, textureRes: '2k' })
    expect(PRESETS.ultra).toEqual({ level: 'ultra', renderScale: 1, shadowCascades: 4, shadowMapSize: 4096, ao: true, ssr: true, ssgi: true, motionBlur: true, treeDrawM: 1200, textureRes: '2k' })
  })

  it('start low on touch, medium on WebGL 2 and high on WebGPU', () => {
    expect(initialLevel({ touch: true, backend: 'webgpu' })).toBe('low')
    expect(initialLevel({ touch: false, backend: 'webgl2' })).toBe('medium')
    expect(initialLevel({ touch: false, backend: 'webgpu' })).toBe('high')
  })

  it('cap the device pixel ratio at 2 before the render scale', () => {
    expect(pixelRatio(3, 1)).toBe(2)
    expect(pixelRatio(3, 0.75)).toBe(1.5)
    expect(pixelRatio(1, 0.85)).toBeCloseTo(0.85)
  })

  it('turn motion blur off for reduce motion', () => {
    expect(applyReduceMotion(PRESETS.high, true).motionBlur).toBe(false)
    expect(applyReduceMotion(PRESETS.high, false)).toEqual(PRESETS.high)
    expect(PRESETS.high.motionBlur).toBe(true)
  })
})

describe('AutoQuality', () => {
  it('lowers the scale first, then the level, and never goes below low at 0.6', () => {
    const auto = new AutoQuality('high')
    expect(tag(auto.current)).toBe('high@1')
    expect(feed(auto, 30, 120)).toEqual([
      'high@0.9', 'high@0.8', 'high@0.7', 'high@0.6',
      'medium@0.85', 'medium@0.75', 'medium@0.65', 'medium@0.6',
      'low@0.75', 'low@0.65', 'low@0.6'
    ])
    expect(tag(auto.current)).toBe('low@0.6')
  })

  it('recovers after 5 s under 12 ms, but never above the starting level', () => {
    const auto = new AutoQuality('medium')
    feed(auto, 30, 120)
    expect(tag(auto.current)).toBe('low@0.6')
    const up = feed(auto, 8, 300)
    expect(up.length).toBeGreaterThan(0)
    expect(up.some((c) => c.startsWith('high'))).toBe(false)
    expect(tag(auto.current)).toBe('medium@0.85')
  })

  it('waits for 5 s of fast frames before raising', () => {
    const auto = new AutoQuality('high')
    feed(auto, 30, 2.5)
    expect(tag(auto.current)).toBe('high@0.9')
    expect(feed(auto, 8, 4.5)).toEqual([])
    expect(feed(auto, 8, 4)).toEqual(['high@1'])
  })

  it('ignores frames for 2 s after a change', () => {
    const auto = new AutoQuality('high')
    expect(feed(auto, 30, 1.8)).toEqual(['high@0.9'])
    expect(feed(auto, 30, 1.95)).toEqual([])
    expect(feed(auto, 30, 1.9)).toEqual(['high@0.8'])
  })

  it('keeps steady frame times as they are', () => {
    const auto = new AutoQuality('high')
    expect(feed(auto, 15, 30)).toEqual([])
  })
})
