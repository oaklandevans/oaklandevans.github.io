import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import About from './About'

describe('About', () => {
  it('links to the third-party license notices', () => {
    render(
      <MemoryRouter>
        <About />
      </MemoryRouter>
    )
    expect(screen.getByRole('link', { name: 'Third-party licenses' })).toHaveAttribute('href', '/third-party-notices.txt')
  })
})
