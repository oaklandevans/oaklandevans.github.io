import { describe, it, expect } from 'vitest'
import { PROGRESS_KEY, emptyProgress, loadProgress, recordComplete, saveProgress } from './progress'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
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

describe('progress', () => {
  it('starts with only mission 1 unlocked', () => {
    expect(loadProgress(memoryStorage())).toEqual(emptyProgress())
  })

  it('unlocks the next campaign mission and remembers the best score', () => {
    let p = recordComplete(emptyProgress(), 'campaign', 0, 'SC-01', 3000, 30)
    expect(p.unlocked).toBe(1)
    expect(p.completed).toEqual(['SC-01'])
    p = recordComplete(p, 'campaign', 0, 'SC-01', 1000, 30) // replaying an earlier mission
    expect(p.unlocked).toBe(1)
    expect(p.completed).toEqual(['SC-01'])
    expect(p.best).toBe(3000)
    p = recordComplete({ ...p, unlocked: 29 }, 'campaign', 29, 'SC-30', 90000, 30)
    expect(p.unlocked).toBe(29)
  })

  it('marks training as done without touching the campaign', () => {
    const p = recordComplete(emptyProgress(), 'training', 2, 'TR-3', 500, 30)
    expect(p.unlocked).toBe(0)
    expect(p.completed).toEqual(['TR-3'])
  })

  it('round-trips through storage and survives junk', () => {
    const store = memoryStorage()
    saveProgress({ unlocked: 7, completed: ['SC-01'], best: 4200 }, store)
    expect(loadProgress(store)).toEqual({ unlocked: 7, completed: ['SC-01'], best: 4200 })
    store.setItem(PROGRESS_KEY, '{not json')
    expect(loadProgress(store)).toEqual(emptyProgress())
    store.setItem(PROGRESS_KEY, JSON.stringify({ unlocked: -3, completed: 'x', best: 'lots' }))
    expect(loadProgress(store)).toEqual(emptyProgress())
  })
})
