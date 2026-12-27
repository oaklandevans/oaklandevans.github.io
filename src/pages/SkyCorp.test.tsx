import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// jsdom has no WebGL: stub the Three.js renderer and sound so the page mounts and we can test wiring.
vi.mock('../skycorp/render/SceneRenderer', () => ({
  SceneRenderer: class {
    resize = vi.fn()
    render = vi.fn().mockReturnValue(null)
    dispose = vi.fn()
  }
}))
vi.mock('../skycorp/render/sound', () => ({
  SoundFx: class {
    muted = false
    unlock = vi.fn()
    play = vi.fn()
    dispose = vi.fn()
  }
}))

import SkyCorp from './SkyCorp'

beforeEach(() => {
  localStorage.clear()
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
    setTransform: vi.fn(),
    clearRect: vi.fn()
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext
  vi.stubGlobal('requestAnimationFrame', vi.fn().mockReturnValue(1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderPage() {
  return render(
    <MemoryRouter>
      <SkyCorp />
    </MemoryRouter>
  )
}

describe('SkyCorp page', () => {
  it('shows the title menu and controls', () => {
    renderPage()
    expect(screen.getByText('SKY CORP')).toBeInTheDocument()
    for (const name of ['New Campaign', 'Mission Select', 'Training']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Continue/ })).not.toBeInTheDocument()
    expect(screen.getByText('Keyboard')).toBeInTheDocument()
  })

  it('starts the campaign with a briefing, pauses, and quits back to the menu', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'New Campaign' }))
    expect(screen.getByRole('heading', { name: 'First Round' })).toBeInTheDocument()
    expect(screen.getByText(/OBJECTIVE · Fly through 5 checkpoints/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    const pauseMenu = screen.getByRole('dialog', { name: 'Paused' })
    expect(pauseMenu).toBeInTheDocument()
    fireEvent.click(within(pauseMenu).getByRole('button', { name: 'Resume' }))
    expect(screen.queryByRole('dialog', { name: 'Paused' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Quit Mission' }))
    expect(screen.getByRole('button', { name: 'New Campaign' })).toBeInTheDocument()
  })

  it('locks missions that have not been reached', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Mission Select' }))
    expect(screen.getByText('MISSION SELECT')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /SC-01/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /SC-02/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /SC-30/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'New Campaign' })).toBeInTheDocument()
  })

  it('continues from saved progress', () => {
    localStorage.setItem('skyCorp.progress.v1', JSON.stringify({ unlocked: 3, completed: ['SC-01', 'SC-02', 'SC-03'], best: 9000 }))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Mission Select' }))
    expect(screen.getByRole('button', { name: /SC-04/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /SC-05/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: /Continue · SC-04/ }))
    expect(screen.getByRole('heading', { name: 'Early Bus' })).toBeInTheDocument()
  })

  it('keeps a finished campaign from before the island', () => {
    const completed = Array.from({ length: 30 }, (_, i) => `SC-${String(i + 1).padStart(2, '0')}`)
    localStorage.setItem('skyCorp.progress.v1', JSON.stringify({ unlocked: 29, completed: [...completed, 'TR-1'], best: 91000 }))
    renderPage()
    expect(screen.getByText(/Best score 91000/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mission Select' }))
    expect(screen.getByRole('button', { name: /SC-30/ })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(screen.getByRole('button', { name: 'Training' }))
    expect(screen.getByRole('button', { name: /TR-1/ })).toHaveClass('done')
    expect(screen.getByRole('button', { name: /TR-6/ })).not.toHaveClass('done')
  })

  it('runs training missions from their own menu', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Training' }))
    fireEvent.click(screen.getByRole('button', { name: /TR-1/ }))
    expect(screen.getByRole('heading', { name: 'Flight School' })).toBeInTheDocument()
  })

  it('shows a fallback without WebGL', () => {
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(null) as unknown as typeof HTMLCanvasElement.prototype.getContext
    renderPage()
    expect(screen.getByText(/needs WebGL/)).toBeInTheDocument()
  })
})

describe('SkyCorp page on a touch device', () => {
  function mockMedia(matching: string[]) {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: matching.includes(query),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }))
    )
  }

  it('shows on-screen controls in flight and hides them when paused', () => {
    mockMedia(['(hover: none) and (pointer: coarse)'])
    renderPage()
    expect(screen.getByText(/Tap to choose/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Back to Home' })).toHaveLength(2) // toolbar + page footer (hidden by CSS)
    fireEvent.click(screen.getByRole('button', { name: 'New Campaign' }))
    expect(screen.getByRole('button', { name: 'Fire cannon' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fire missile' })).toBeInTheDocument()
    expect(screen.getByLabelText('Fly and strafe stick')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Pause' })[0])
    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fire cannon' })).not.toBeInTheDocument()
  })

  it('asks for landscape and pauses when the phone is upright', () => {
    mockMedia(['(hover: none) and (pointer: coarse)', '(orientation: portrait)'])
    renderPage()
    expect(screen.getByRole('dialog', { name: 'Rotate your device' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New Campaign' }))
    expect(screen.getByRole('dialog', { name: 'Paused' })).toBeInTheDocument()
  })

  it('keeps the desktop layout without a touch screen', () => {
    mockMedia([])
    renderPage()
    expect(screen.queryByText(/Tap to choose/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New Campaign' }))
    expect(screen.queryByRole('button', { name: 'Fire cannon' })).not.toBeInTheDocument()
  })
})
