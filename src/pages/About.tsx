import { Link } from 'react-router-dom'
import { ReactElement } from 'react'
import '../styles/Home.css'

/** Mirrors public/eagle/CREDITS.md. */
const EAGLE_CREDITS = [
  { name: 'Rock Face 03', url: 'https://polyhaven.com/a/rock_face_03', author: 'Dario Barresi (photography), Rico Cilliers (processing)', licence: 'CC0 1.0' },
  { name: 'Sparse Grass', url: 'https://polyhaven.com/a/sparse_grass', author: 'Amal Kumar', licence: 'CC0 1.0' },
  { name: 'Forest Ground 01', url: 'https://polyhaven.com/a/forrest_ground_01', author: 'Rob Tuytel', licence: 'CC0 1.0' },
  { name: 'Aerial Rocks 02', url: 'https://polyhaven.com/a/aerial_rocks_02', author: 'Rob Tuytel', licence: 'CC0 1.0' },
  { name: 'Snow 02', url: 'https://polyhaven.com/a/snow_02', author: 'Rob Tuytel', licence: 'CC0 1.0' },
  { name: 'Pine Bark', url: 'https://polyhaven.com/a/pine_bark', author: 'Dimitrios Savva', licence: 'CC0 1.0' }
] as const

export default function About(): ReactElement {
  return (
    <>
      <header>
        <h1>About Oakland Evans</h1>
        <p className="subtitle">Developer & Creator</p>
      </header>

      <main>
        <div className="about-content">
          <p>
            Welcome to my personal portfolio site. I'm Oakland Evans, a developer passionate about creating
            interactive tools and games using modern web technologies.
          </p>
          <p>
            This site showcases various projects including typing trainers, games, and other utilities.
            All projects are built with React, TypeScript, and Vite for optimal performance.
          </p>
          <p>
            Feel free to explore the projects and check out the source code on GitHub.
          </p>
          <h2>Eagle Canyon asset credits</h2>
          <p>
            Eagle Canyon’s ground textures are CC0 photo scans from{' '}
            <a href="https://polyhaven.com" target="_blank" rel="noopener noreferrer">
              Poly Haven
            </a>
            . CC0 needs no credit, but thank you to:
          </p>
          <ul className="credits">
            {EAGLE_CREDITS.map((c) => (
              <li key={c.url}>
                <a href={c.url} target="_blank" rel="noopener noreferrer">
                  {c.name}
                </a>{' '}
                — {c.author} — {c.licence}
              </li>
            ))}
          </ul>
          <p>The eagle, trees, sky, water and sounds are made in code. The KTX2 texture loader uses the Basis Universal transcoder shipped with three.js (MIT; transcoder by Binomial LLC, Apache-2.0).</p>
          <p>
            The site is built with open source software. See the{' '}
            <a href="/third-party-notices.txt">Third-party licenses</a>.
          </p>
          <div className="links">
            <a href="https://github.com/oaklandevans" target="_blank" rel="noopener noreferrer" className="link-button">
              GitHub Profile
            </a>
            <Link to="/" className="link-button">
              Back to Home
            </Link>
          </div>
        </div>
      </main>
    </>
  )
}
