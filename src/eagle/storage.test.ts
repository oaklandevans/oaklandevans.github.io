import { describe, it, expect } from 'vitest'
import { BEST_KEY, SETTINGS_KEY, defaultSettings, loadBest, loadSettings, recordScore, saveSettings } from './storage'

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map<string, string>(Object.entries(seed))
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v)
  }
}

function throwingStorage(): Storage {
  const boom = (): never => {
    throw new Error('SecurityError')
  }
  return { length: 0, clear: boom, getItem: boom, key: boom, removeItem: boom, setItem: boom }
}

describe('Eagle Canyon storage', () => {
  it('uses the keys from the design', () => {
    expect(BEST_KEY).toBe('eagleCanyon.best.v1')
    expect(SETTINGS_KEY).toBe('eagleCanyon.settings.v1')
  })

  it('defaults to auto quality, eagle view, no invert, motion on and sound on', () => {
    expect(defaultSettings()).toEqual({ quality: 'auto', invertY: false, startView: 'eye', reduceMotion: false, muted: false })
  })

  it('falls back to defaults for missing or corrupt data', () => {
    expect(loadSettings(memoryStorage())).toEqual(defaultSettings())
    expect(loadBest(memoryStorage())).toBe(0)
    const corrupt = memoryStorage({ [SETTINGS_KEY]: '{nope', [BEST_KEY]: '"lots"' })
    expect(loadSettings(corrupt)).toEqual(defaultSettings())
    expect(loadBest(corrupt)).toBe(0)
    expect(loadSettings(memoryStorage({ [SETTINGS_KEY]: 'null' }))).toEqual(defaultSettings())
    expect(loadBest(memoryStorage({ [BEST_KEY]: '-5' }))).toBe(0)
  })

  it('falls back to defaults, without throwing, when storage throws', () => {
    const store = throwingStorage()
    expect(loadSettings(store)).toEqual(defaultSettings())
    expect(loadBest(store)).toBe(0)
    expect(() => saveSettings(defaultSettings(), store)).not.toThrow()
    expect(recordScore(500, store)).toEqual({ best: 500, isNew: true })
  })

  it('works with no storage at all', () => {
    expect(loadSettings(null)).toEqual(defaultSettings())
    expect(recordScore(10, null)).toEqual({ best: 10, isNew: true })
  })

  it('replaces only the invalid fields', () => {
    const store = memoryStorage({ [SETTINGS_KEY]: JSON.stringify({ quality: 'potato', invertY: true, startView: 'chase', muted: 'yes' }) })
    expect(loadSettings(store)).toEqual({ quality: 'auto', invertY: true, startView: 'chase', reduceMotion: false, muted: false })
  })

  it('saves and loads settings', () => {
    const store = memoryStorage()
    const s = { quality: 'high', invertY: true, startView: 'chase', reduceMotion: true, muted: true } as const
    saveSettings(s, store)
    expect(loadSettings(store)).toEqual(s)
  })

  it('keeps the best score: a new best is saved and reported, a lower score is not', () => {
    const store = memoryStorage()
    expect(recordScore(4200, store)).toEqual({ best: 4200, isNew: true })
    expect(loadBest(store)).toBe(4200)
    expect(recordScore(3000, store)).toEqual({ best: 4200, isNew: false })
    expect(recordScore(4200, store)).toEqual({ best: 4200, isNew: false })
    expect(loadBest(store)).toBe(4200)
  })
})
