/** The high score and settings, kept in localStorage between visits. Every storage error is swallowed. */

export const BEST_KEY = 'eagleCanyon.best.v1'
export const SETTINGS_KEY = 'eagleCanyon.settings.v1'

export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra'
export type QualityChoice = QualityLevel | 'auto'

export interface Settings {
  quality: QualityChoice
  invertY: boolean
  startView: 'eye' | 'chase'
  reduceMotion: boolean
  muted: boolean
}

const QUALITY_CHOICES: readonly QualityChoice[] = ['auto', 'low', 'medium', 'high', 'ultra']

export const defaultSettings = (): Settings => ({ quality: 'auto', invertY: false, startView: 'eye', reduceMotion: false, muted: false })

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null // storage disabled (e.g. some private-browsing modes)
  }
}

function read(store: Storage | null, key: string): unknown {
  try {
    const raw = store?.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

function write(store: Storage | null, key: string, value: unknown): void {
  try {
    store?.setItem(key, JSON.stringify(value))
  } catch {
    // quota or disabled storage: it just won't persist
  }
}

export function loadBest(store: Storage | null = storage()): number {
  const v = read(store, BEST_KEY)
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
}

/** Save the score if it beats the best. */
export function recordScore(score: number, store: Storage | null = storage()): { best: number; isNew: boolean } {
  const best = loadBest(store)
  if (score <= best) return { best, isNew: false }
  write(store, BEST_KEY, score)
  return { best: score, isNew: true }
}

export function loadSettings(store: Storage | null = storage()): Settings {
  const d = defaultSettings()
  const v = read(store, SETTINGS_KEY)
  if (typeof v !== 'object' || v === null) return d
  const p = v as Partial<Record<keyof Settings, unknown>>
  const bool = (x: unknown, fallback: boolean): boolean => (typeof x === 'boolean' ? x : fallback)
  return {
    quality: QUALITY_CHOICES.includes(p.quality as QualityChoice) ? (p.quality as QualityChoice) : d.quality,
    invertY: bool(p.invertY, d.invertY),
    startView: p.startView === 'eye' || p.startView === 'chase' ? p.startView : d.startView,
    reduceMotion: bool(p.reduceMotion, d.reduceMotion),
    muted: bool(p.muted, d.muted)
  }
}

export function saveSettings(s: Settings, store: Storage | null = storage()): void {
  write(store, SETTINGS_KEY, s)
}
