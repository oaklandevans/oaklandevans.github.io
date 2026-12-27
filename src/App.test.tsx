import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'

describe('App routes', () => {
  it('shows the loading fallback first, then the lazily loaded page', async () => {
    render(
      <MemoryRouter initialEntries={['/about']}>
        <App />
      </MemoryRouter>
    )
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'About Oakland Evans' })).toBeInTheDocument()
  })

  it('renders Home without a loading step', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    )
    expect(screen.getByRole('heading', { name: 'Oakland Evans' })).toBeInTheDocument()
  })

  it('names the tab after the page being shown, also when moving between pages', async () => {
    render(
      <MemoryRouter initialEntries={['/about/']}>
        <App />
      </MemoryRouter>
    )
    expect(document.title).toBe('About - Oakland Evans')
    fireEvent.click(await screen.findByRole('link', { name: /home/i }))
    await waitFor(() => expect(document.title).toBe('Oakland Evans - Projects'))
  })
})
