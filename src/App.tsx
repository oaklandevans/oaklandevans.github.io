import { lazy, ReactElement, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import Home from './pages/Home'

// Every page but Home loads on demand, so the home page never downloads a game engine it isn't showing.
const KeyType = lazy(() => import('./pages/KeyType'))
const MarioOnline = lazy(() => import('./pages/MarioOnline'))
const Asteroids = lazy(() => import('./pages/Asteroids'))
const SkyCorp = lazy(() => import('./pages/SkyCorp'))
const EagleCanyon = lazy(() => import('./pages/EagleCanyon'))
const About = lazy(() => import('./pages/About'))

function App(): ReactElement {
  return (
    <Suspense fallback={<p className="route-loading">Loading…</p>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/keytype" element={<KeyType />} />
        <Route path="/mario-online" element={<MarioOnline />} />
        <Route path="/asteroids" element={<Asteroids />} />
        <Route path="/sky-corp" element={<SkyCorp />} />
        <Route path="/eagle-canyon" element={<EagleCanyon />} />
        <Route path="/about" element={<About />} />
      </Routes>
    </Suspense>
  )
}

export default App
