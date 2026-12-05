import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// jsdom has no WebGL: stub the Three.js renderer and sound so the page mounts and we can test wiring.
vi.mock('../skywarden/render/SceneRenderer', () => ({
  SceneRenderer: class {
    resize = vi.fn()
    render = vi.fn().mockReturnValue(null)
    dispose = vi.fn()
  }
}))
vi.mock('../skywarden/render/sound', () => ({
  SoundFx: class {
    muted = false
    unlock = vi.fn()
    play = vi.fn()
    dispose = vi.fn()
  }
}))

import SkyWarden from './SkyWarden'

beforeEach(() => {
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
      <SkyWarden />
    </MemoryRouter>
  )
}

describe('SkyWarden page', () => {
  it('shows the title screen and controls', () => {
    renderPage()
    expect(screen.getByText('SKY WARDEN')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeInTheDocument()
    expect(screen.getByText('Keyboard')).toBeInTheDocument()
  })

  it('starts a mission and shows the briefing, then stops back to the title', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Start Game' }))
    expect(screen.getByText('Night Shift')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByText('PAUSED')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Stop Game' }))
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeInTheDocument()
  })

  it('shows a fallback without WebGL', () => {
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(null) as unknown as typeof HTMLCanvasElement.prototype.getContext
    renderPage()
    expect(screen.getByText(/needs WebGL/)).toBeInTheDocument()
  })
})
