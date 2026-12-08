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
    expect(screen.getByRole('heading', { name: 'First Watch' })).toBeInTheDocument()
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
    expect(screen.getByRole('heading', { name: 'Hot Cargo' })).toBeInTheDocument()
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
