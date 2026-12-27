import { lazy, ReactElement, Suspense, useEffect } from 'react'
import { matchPath, Routes, Route, useLocation } from 'react-router-dom'
import Home from './pages/Home'
import { SITE_PAGES } from './sitePages'
import type { SitePath } from './sitePages'

// Every page but Home loads on demand, so the home page never downloads a game engine it isn't showing.
const KeyType = lazy(() => import('./pages/KeyType'))
const SkyCorp = lazy(() => import('./pages/SkyCorp'))
const EagleCanyon = lazy(() => import('./pages/EagleCanyon'))
const About = lazy(() => import('./pages/About'))

const ELEMENTS: Record<SitePath, ReactElement> = {
  '/': <Home />,
  '/keytype': <KeyType />,
  '/sky-corp': <SkyCorp />,
  '/eagle-canyon': <EagleCanyon />,
  '/about': <About />
}

function App(): ReactElement {
  const { pathname } = useLocation()
  const title = SITE_PAGES.find((page) => matchPath(page.path, pathname))?.title
  useEffect(() => {
    if (title) document.title = title
  }, [title])

  return (
    <Suspense fallback={<p className="route-loading">Loading…</p>}>
      <Routes>
        {SITE_PAGES.map(({ path }) => (
          <Route key={path} path={path} element={ELEMENTS[path]} />
        ))}
      </Routes>
    </Suspense>
  )
}

export default App
