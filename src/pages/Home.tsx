import { Link } from 'react-router-dom'
import '../styles/Home.css'

export default function Home(): React.ReactElement {
  return (
    <>
      <header>
        <h1>Oakland Evans</h1>
        <p className="subtitle">Projects & Tools</p>
      </header>

      <main>
        <div className="project-grid">
          <Link to="/keytype" className="project-card">
            <div className="card-content">
              <h2>Key Type</h2>
              <p>Interactive typing trainer with on-screen keyboard and real-time finger positioning guides</p>
            </div>
          </Link>
          <Link to="/sky-corp" className="project-card">
            <div className="card-content">
              <h2>Sky Corp</h2>
              <p>3D flight action on a factory island where the machines have stopped taking orders — 30 missions, rooftop rescues, escorts and a four-tower finale; keyboard, Bluetooth controller or touch.</p>
            </div>
          </Link>
          <Link to="/eagle-canyon" className="project-card">
            <div className="card-content">
              <h2>Eagle Canyon</h2>
              <p>Fly a golden eagle through mountain canyons, forests, waterfalls and power lines. A 5-minute run that gets harder every minute; keyboard, controller or touch.</p>
            </div>
          </Link>
          <Link to="/about" className="project-card">
            <div className="card-content">
              <h2>About</h2>
              <p>Learn more about Oakland Evans and the technologies used in these projects</p>
            </div>
          </Link>
        </div>
      </main>
    </>
  )
}
