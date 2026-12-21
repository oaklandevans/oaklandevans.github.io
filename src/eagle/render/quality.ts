import type { QualityLevel } from '../storage'
import type { Backend } from './backend'

export interface QualitySettings {
  level: QualityLevel
  renderScale: number
  shadowCascades: 2 | 3 | 4
  shadowMapSize: 1024 | 2048 | 4096
  ao: boolean
  ssr: boolean
  ssgi: boolean
  motionBlur: boolean
  /** Trees further than this aren't drawn. */
  treeDrawM: number
  textureRes: '1k' | '2k'
}

export const LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra']

export const PRESETS: Readonly<Record<QualityLevel, QualitySettings>> = {
  low: { level: 'low', renderScale: 0.75, shadowCascades: 2, shadowMapSize: 1024, ao: false, ssr: false, ssgi: false, motionBlur: false, treeDrawM: 500, textureRes: '1k' },
  medium: { level: 'medium', renderScale: 0.85, shadowCascades: 3, shadowMapSize: 2048, ao: true, ssr: false, ssgi: false, motionBlur: true, treeDrawM: 900, textureRes: '2k' },
  high: { level: 'high', renderScale: 1, shadowCascades: 4, shadowMapSize: 2048, ao: true, ssr: true, ssgi: false, motionBlur: true, treeDrawM: 1200, textureRes: '2k' },
  ultra: { level: 'ultra', renderScale: 1, shadowCascades: 4, shadowMapSize: 4096, ao: true, ssr: true, ssgi: true, motionBlur: true, treeDrawM: 1200, textureRes: '2k' }
}

export function initialLevel(o: { touch: boolean; backend: Backend }): QualityLevel {
  if (o.touch) return 'low'
  return o.backend === 'webgl2' ? 'medium' : 'high'
}

/** Screens denser than 2× aren't worth the pixels; the render scale applies on top. */
export const pixelRatio = (deviceRatio: number, renderScale: number): number => Math.min(deviceRatio, 2) * renderScale

export const applyReduceMotion = (q: QualitySettings, reduce: boolean): QualitySettings => (reduce ? { ...q, motionBlur: false } : q)

const WINDOW = 60
const SLOW_MS = 18
const FAST_MS = 12
const FAST_HOLD_MS = 5000
const COOLDOWN_MS = 2000
const MIN_SCALE = 0.6
const STEP = 0.1
const round2 = (v: number): number => Math.round(v * 100) / 100

/**
 * Watches frame times and trades resolution, then quality level, for a steady frame rate. It never
 * climbs above the level it started at.
 */
export class AutoQuality {
  private level: number
  private scale: number
  private readonly maxLevel: number
  private samples: number[] = []
  private cooldown = 0
  private fastFor = 0

  constructor(start: QualityLevel) {
    this.level = LEVELS.indexOf(start)
    this.maxLevel = this.level
    this.scale = PRESETS[start].renderScale
  }

  get current(): QualitySettings {
    return { ...PRESETS[LEVELS[this.level]], renderScale: this.scale }
  }

  /** Report one frame's duration; returns the new settings when they change. */
  frame(ms: number): QualitySettings | null {
    if (this.cooldown > 0) {
      this.cooldown -= ms
      return null
    }
    this.samples.push(ms)
    if (this.samples.length > WINDOW) this.samples.shift()
    if (this.samples.length < WINDOW) return null
    const mean = this.samples.reduce((a, b) => a + b, 0) / WINDOW
    if (mean > SLOW_MS) {
      this.fastFor = 0
      return this.lower() ? this.changed() : null
    }
    if (mean < FAST_MS) {
      this.fastFor += ms
      if (this.fastFor >= FAST_HOLD_MS) {
        this.fastFor = 0
        return this.raise() ? this.changed() : null
      }
      return null
    }
    this.fastFor = 0
    return null
  }

  private changed(): QualitySettings {
    this.samples = []
    this.cooldown = COOLDOWN_MS
    return this.current
  }

  private lower(): boolean {
    if (this.scale > MIN_SCALE + 1e-6) {
      this.scale = round2(Math.max(MIN_SCALE, this.scale - STEP))
      return true
    }
    if (this.level === 0) return false
    this.level--
    this.scale = PRESETS[LEVELS[this.level]].renderScale
    return true
  }

  private raise(): boolean {
    const preset = PRESETS[LEVELS[this.level]].renderScale
    if (this.scale < preset - 1e-6) {
      this.scale = round2(Math.min(preset, this.scale + STEP))
      return true
    }
    if (this.level >= this.maxLevel) return false
    this.level++
    this.scale = MIN_SCALE
    return true
  }
}
