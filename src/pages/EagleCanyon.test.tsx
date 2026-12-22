import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// jsdom has no GPU: stub the scene, sound and run so the page's wiring can be tested.
const h = vi.hoisted(() => ({
  canRender: true,
  createFails: false,
  events: [] as unknown[],
  score: 0,
  scenes: [] as { setSettings: ReturnType<typeof vi.fn> }[]
}))

vi.mock('../eagle/render/createRenderer', () => ({ canRender: () => h.canRender }))
vi.mock('../eagle/render/EagleScene', () => ({
  EagleScene: class {
    static create = vi.fn(async () => {
      if (h.createFails) throw new Error('no adapter')
      const s = new this()
      h.scenes.push(s)
      return s
    })
    setRun = vi.fn()
    setView = vi.fn()
    setSettings = vi.fn()
    resize = vi.fn()
    render = vi.fn()
    dispose = vi.fn()
    posePreview = vi.fn()
    stats = vi.fn()
  }
}))
vi.mock('../eagle/render/sound', () => ({
  EagleSound: class {
    muted = false
    unlock = vi.fn()
    update = vi.fn()
    play = vi.fn()
    cry = vi.fn()
    dispose = vi.fn()
  }
}))
vi.mock('../eagle/engine/run', () => ({
  EagleRun: class {
    world = {}
    getState = () => ({ phase: 'flying', t: 72, timeLeft: 300, score: h.score, s: 2345, eagle: { stamina: 1 } })
    step = () => h.events.splice(0)
  }
}))

import EagleCanyon from './EagleCanyon'

let frames: FrameRequestCallback[] = []
let now = 0
async function tick(n = 1): Promise<void> {
  for (let i = 0; i < n; i++) {
    now += 16
    const due = frames
    frames = []
    await act(async () => due.forEach((f) => f(now)))
  }
}

function setMedia(matches: (q: string) => boolean): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: matches(query), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList
  )
}

async function renderPage() {
  const r = render(
    <MemoryRouter>
      <EagleCanyon />
    </MemoryRouter>
  )
  await act(async () => undefined)
  return r
}

beforeEach(() => {
  localStorage.clear()
  h.canRender = true
  h.createFails = false
  h.events = []
  h.score = 0
  h.scenes = []
  frames = []
  now = 0
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    frames.push(f)
    return frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Eagle Canyon page', () => {
  it('shows the title with the saved best', async () => {
    localStorage.setItem('eagleCanyon.best.v1', '1234')
    await renderPage()
    expect(screen.getByRole('heading', { name: 'Eagle Canyon' })).toBeInTheDocument()
    expect(screen.getByText('Best: 1,234')).toBeInTheDocument()
  })

  it('plays: creates the scene and shows a 5:00 clock', async () => {
    await renderPage()
    expect(h.scenes).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await tick(2)
    expect(screen.getByLabelText('Time left')).toHaveTextContent('5:00')
  })

  it('pauses on P and resumes', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    fireEvent.keyDown(window, { code: 'KeyP' })
    const menu = screen.getByRole('dialog', { name: 'Paused' })
    fireEvent.click(within(menu).getByRole('button', { name: 'Resume' }))
    expect(screen.queryByRole('dialog', { name: 'Paused' })).not.toBeInTheDocument()
  })

  it('pauses when the tab is hidden', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    fireEvent(document, new Event('visibilitychange'))
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument()
  })

  it('saves a settings change at once', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'High' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Invert up/down' }))
    const saved = JSON.parse(localStorage.getItem('eagleCanyon.settings.v1') ?? '{}')
    expect(saved).toMatchObject({ quality: 'high', invertY: true })
    expect(h.scenes[0].setSettings).toHaveBeenLastCalledWith(expect.objectContaining({ quality: 'high', invertY: true }))
  })

  it('shows Crashed with a new best, and Retry starts again', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    h.score = 950
    h.events = [{ type: 'crash', cause: 'cliff' }]
    await tick(2)
    const over = screen.getByRole('dialog', { name: 'Crashed' })
    expect(within(over).getByText('950')).toBeInTheDocument()
    expect(within(over).getByText('New best!')).toBeInTheDocument()
    expect(within(over).getByText('2.3 km · 1:12')).toBeInTheDocument()
    expect(localStorage.getItem('eagleCanyon.best.v1')).toBe('950')
    fireEvent.click(within(over).getByRole('button', { name: 'Retry' }))
    expect(screen.queryByRole('dialog', { name: 'Crashed' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Time left')).toBeInTheDocument()
  })

  it('shows a bonus popup', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    h.events = [{ type: 'bonus', kind: 'cable', points: 150 }]
    await tick(2)
    expect(screen.getByText('+150 Cable')).toBeInTheDocument()
  })

  it('tells the player when the browser has no renderer', async () => {
    h.canRender = false
    await renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent(/can’t run Eagle Canyon/)
    expect(screen.getByRole('link', { name: 'Back to home' })).toBeInTheDocument()
  })

  it('tells the player when the scene fails to start', async () => {
    h.createFails = true
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent(/can’t run Eagle Canyon/)
  })

  it('pauses a phone held upright and asks to rotate', async () => {
    setMedia(() => true)
    await renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    await act(async () => undefined)
    expect(screen.getByText('Rotate your phone to landscape')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument()
  })
})
