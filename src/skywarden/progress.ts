import type { MissionSet } from './engine/types'

/** What the player has unlocked, kept in localStorage between visits. */
export interface Progress {
  unlocked: number // highest campaign mission index the player may start
  completed: string[] // mission codes finished at least once (campaign and training)
  best: number // best score reached on a campaign run
}

export const PROGRESS_KEY = 'skyWarden.progress.v1'

export const emptyProgress = (): Progress => ({ unlocked: 0, completed: [], best: 0 })

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null // storage disabled (e.g. some private-browsing modes)
  }
}

export function loadProgress(store: Storage | null = storage()): Progress {
  try {
    const raw = store?.getItem(PROGRESS_KEY)
    if (!raw) return emptyProgress()
    const p = JSON.parse(raw) as Partial<Progress>
    return {
      unlocked: Number.isInteger(p.unlocked) && (p.unlocked as number) >= 0 ? (p.unlocked as number) : 0,
      completed: Array.isArray(p.completed) ? p.completed.filter((c): c is string => typeof c === 'string') : [],
      best: typeof p.best === 'number' && p.best > 0 ? p.best : 0
    }
  } catch {
    return emptyProgress()
  }
}

export function saveProgress(p: Progress, store: Storage | null = storage()): void {
  try {
    store?.setItem(PROGRESS_KEY, JSON.stringify(p))
  } catch {
    // quota or disabled storage: progress just won't persist
  }
}

/** Progress after finishing a mission: mark it done and, in the campaign, unlock the next one. */
export function recordComplete(p: Progress, set: MissionSet, index: number, code: string, score: number, campaignLength: number): Progress {
  const completed = p.completed.includes(code) ? p.completed : [...p.completed, code]
  if (set === 'training') return { ...p, completed }
  return {
    unlocked: Math.min(campaignLength - 1, Math.max(p.unlocked, index + 1)),
    completed,
    best: Math.max(p.best, score)
  }
}
