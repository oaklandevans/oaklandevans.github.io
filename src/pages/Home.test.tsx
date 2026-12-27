import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Home from './Home'

describe('Home page', () => {
  it('Home links to /eagle-canyon with the Eagle Canyon title and card text', () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    )
    const card = screen.getByRole('link', { name: /Eagle Canyon/ })
    expect(card).toHaveAttribute('href', '/eagle-canyon')
    expect(card).toHaveTextContent(
      'Fly a golden eagle through mountain canyons, forests, waterfalls and power lines. A 5-minute run that gets harder every minute; keyboard, controller or touch.'
    )
  })
})
