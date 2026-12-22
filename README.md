# Oakland Evans - Projects & Tools

Welcome to my personal projects repository. This site hosts various tools and games: **KeyType**, an interactive typing trainer, Mario Online, Asteroids, and **Sky Corp**, a 3D gunship campaign.

🌐 **Live site:** [oaklandevans.com](https://oaklandevans.com)

## 🚀 KeyType

KeyType is a modern typing trainer designed to help you improve your typing speed and accuracy.

### Features
- **Real-time Feedback**: Get instant visual feedback on correct and incorrect keystrokes.
- **On-screen Keyboard**: A dynamic keyboard that highlights the next key to press.
- **Finger Positioning**: Visual guides to help you use the correct fingers for each key.
- **WPM Calculation**: Accurate Words Per Minute (WPM) tracking after each session.
- **Minimalist Interface**: Focused environment to minimize distractions.

## 🪨 Asteroids

A faithful clone of the 1979 arcade classic — rotate and thrust your ship with frictionless inertial physics, blast asteroids that split into smaller pieces, dodge (or destroy) large and small UFO saucers, and make an emergency hyperspace jump when things get hairy. Rendered as classic white-on-black vector graphics.

### Features
- **Authentic Physics**: No speed cap, no drag — momentum persists exactly like the original cabinet.
- **Asteroid Splitting**: Large asteroids break into mediums, mediums into smalls, each worth more points.
- **Flying Saucers**: Large saucers fire randomly; small saucers aim at you with limited accuracy.
- **Hyperspace**: Panic-teleport across the field, with a small risk of not surviving the jump.
- **Waves, Lives & Extra Lives**: Clear the field to advance waves; earn a bonus life every 10,000 points.

## 🚁 Sky Corp

An original 3D flight shooter: pilot a Sky Corp VTOL gunship through the domed colony of Halcyon Reach and take apart the Cinder syndicate over a 30-mission campaign. Hover, strafe and climb between the towers, lock on to drones, gunships, bombers and rooftop turrets, and keep your fire off the civilian traffic below. Built with Three.js, with a bloom pass for the neon and lighting.

▶️ **Play:** [oaklandevans.com/sky-corp](https://oaklandevans.com/sky-corp)

### Features
- **30-Mission Campaign**: Five acts, each in its own district, ending in a fight with the syndicate's carrier. Missions include patrol routes through checkpoint rings, timed intercepts, convoy escorts, rooftop bombing runs, multi-wave defence of a key structure, and straight search-and-destroy.
- **Five Districts**:
  - The smoggy Central Dome is a canyon of stepped skyscrapers, skybridges, neon signs, searchlights and airborne traffic lanes.
  - The Foundry Dome is a sprawl of tanks, flaring smokestacks and pipe racks under orange haze.
  - The Greenbelt Dome is crop fields, glowing greenhouses and grain silos.
  - Deepcut Mines is a canyon of rock mesas with road tunnels.
  - High Dock is an open shipyard deck over an ocean planet, with docked ships, hangars and cranes.
- **Menus & Progress**: Continue, New Campaign, Mission Select (grouped by act, with later missions locked until you reach them) and Training. There are also pause and mission-failed screens with Retry. Progress is saved in the browser.
- **VTOL Flight Model**: Thrust forward, strafe, turn and climb independently, with drag and collision damage when you clip a building.
- **Weapons & Targeting**: A rapid-fire cannon that leads a locked target, plus a limited stock of homing missiles. Hostiles ahead are auto-targeted, and you can cycle targets by hand.
- **Enemies**: Drones, interceptors, rocket-firing gunships, bombers, hover tanks, rooftop turrets, getaway runners and fuel depots. Three gunships per mission; a failed mission can be retried straight away.
- **HUD & Radar**: Hull, missiles, altitude and speed, a live objective line, a rotating radar, target brackets with range and health, a waypoint marker for the next objective, and off-screen arrows.
- **Civilians & Pickups**: Shooting civilian cars costs points; destroyed hostiles can drop hull repairs and missile reloads.
- **Keyboard or Controller**: Plays with keyboard or any Bluetooth gamepad (Xbox, PlayStation, Switch Pro, 8BitDo) through the browser Gamepad API.

### Controls
| Action | Keyboard | Controller |
| --- | --- | --- |
| Fly forward / back, strafe | `W` `S`, `A` `D` | Left stick |
| Turn | `←` `→` | Right stick (x), D-pad left/right |
| Climb / descend | `↑` `↓` | Right stick (y), D-pad up/down |
| Cannon | `Space` | RT or A |
| Missile | `Shift` | LT or B |
| Next target | `Tab` | RB or Y |
| Pause | `P` / `Esc` | Start |
| Mute | `M` | — |
| Menus | Arrows, `Enter`, `Esc` | D-pad or stick, A, B |

### Phones and tablets
On a touch screen the game fills the display and shows twin thumbsticks: the left stick flies and strafes, and the right stick turns and climbs. **FIRE**, **MSL** and **TGT** buttons sit just inboard of the right stick, and a round toolbar at the top left pauses and mutes. Each stick appears wherever your thumb lands. Hold the phone sideways: turning it upright pauses the mission and asks you to rotate. Graphics are the same as on desktop.

### Campaign
| Act | District | Missions |
| --- | --- | --- |
| I · Street Level | Central Dome | SC-01 – SC-06 |
| II · Hard Labour | Foundry Dome | SC-07 – SC-12 |
| III · Scorched Earth | Greenbelt Dome | SC-13 – SC-18 |
| IV · Deep Cover | Deepcut Mines | SC-19 – SC-25 |
| V · Escape Velocity | High Dock | SC-26 – SC-30 |

Training missions TR-1 to TR-5 cover flying, gunnery, lock-on, convoy escort and a canyon run, and are open from the start.

### Developer notes
- Progress is stored in `localStorage` under `skyCorp.progress.v1`. Delete that key to start over with only SC-01 unlocked.
- In development builds (`npm run dev`), the engine is exposed as `window.skyCorp`. For example, `skyCorp.startMission('campaign', 29)` jumps straight to the final mission, and `skyCorp.startMission('training', 0)` starts the first training mission.

## 🦅 Eagle Canyon

Fly a golden eagle down a mountain canyon in a 5-minute run. The canyon gets narrower, faster and busier every minute: cliffs, pine forests, waterfalls, rock arches and power lines strung across the gorge. Reach the finish line, then glide down to the nest. Built with the Three.js WebGPU renderer, with an automatic WebGL 2 fallback.

▶️ **Play:** [oaklandevans.com/eagle-canyon](https://oaklandevans.com/eagle-canyon)

### Features
- **A 5-Minute Run**: Five one-minute stages, each faster and tighter than the last. Every run uses a new random canyon. A finish line at 5:00 is followed by a landing at the nest.
- **Scoring**: 1 point per metre flown. Close calls earn 50–250 points: skimming treetops, threading under power cables, flying through waterfall spray, and hugging cliff faces. Finishing earns 2,000. Your best score is saved in the browser.
- **Bird Flight**: Glide at 60–80 km/h, flap to climb (each flap uses stamina, which refills while you glide), and tuck into a dive at up to about 200 km/h.
- **Realistic Look**:
  - Photo-scanned rock, grass, forest floor and snow textures.
  - Thousands of wind-swayed pines, with distant ones drawn as baked impostors.
  - A river, waterfalls with spray and mist, and a sky and clouds lit by a sun that sinks toward evening as the run goes on.
  - A code-built golden eagle with a jointed wing rig.
  - Ambient occlusion, bloom, motion blur and anti-aliasing that scale with the quality setting.
- **Two Views**: Eagle's eye (first person) or a chase camera.
- **Quality Settings**: Auto (adjusts to your device as you fly), Low, Medium, High and Ultra.
- **Synthesized Sound**: Wind that rises with speed, the river below, wing beats and a cry at the finish, all made with the Web Audio API.

### Controls
| Action | Keyboard | Controller |
| --- | --- | --- |
| Bank left / right | `A` `D` or `←` `→` | Left stick (x) |
| Climb / descend | `W` `S` or `↑` `↓` | Left stick (y) |
| Flap | `Space` | A or RT |
| Dive (tuck) | `Shift` | B or LT |
| Change view | `V` | Y |
| Pause | `P` / `Esc` | Start |
| Mute | `M` | — |
| Menus | Arrows, `Enter`, `Esc` | D-pad or stick, A, B |

Up and down can be inverted in Settings.

### Phones and tablets
On a touch screen the left half of the screen is a floating steering stick that appears wherever your thumb lands. **FLAP** and **DIVE** buttons sit at the bottom right, and a round toolbar at the top left pauses, mutes and changes the view. Pressing Play goes full screen. Hold the phone sideways: turning it upright pauses the run and asks you to rotate. Auto quality picks lighter effects on phones.

### Developer notes
- The best score is stored in `localStorage` under `eagleCanyon.best.v1`, and settings under `eagleCanyon.settings.v1`.
- In development builds (`npm run dev`), the game is exposed as `window.eagleCanyon`:
  - `eagleCanyon.startRun(seed, startTime)` starts a run. For example, `eagleCanyon.startRun(1, 285)` starts 15 seconds before the finish line.
  - `eagleCanyon.scene.stats()` reports frame time, quality level and active effects.
  - `eagleCanyon.freeze(true)` stops the clock, and `eagleCanyon.posePreview('flap')` holds the eagle in a pose.
- Add `?renderer=webgl` to the URL to force the WebGL 2 fallback.
- Texture credits are in `public/eagle/CREDITS.md` and on the About page. `scripts/eagle-textures.sh` rebuilds the KTX2 textures.

## 🛠️ Technologies Used
- **React**: Frontend framework for building the user interface.
- **Vite**: Modern build tool for fast development and optimized production builds.
- **React Router**: For seamless navigation between different projects.
- **Three.js**: 3D rendering — WebGL for Sky Corp, and the WebGPU renderer (with a WebGL 2 fallback) and TSL node materials for Eagle Canyon.
- **Web Audio API**: Synthesized sound for Sky Corp and Eagle Canyon.
- **CSS3**: Custom styling for a clean and responsive design.

## 💻 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (latest LTS version recommended)
- npm (comes with Node.js)

### Installation
1. Clone the repository:
   ```bash
   git clone https://github.com/oaklandevans/oaklandevans.github.io.git
   cd oaklandevans.github.io
   ```
2. Install dependencies:
   ```bash
   npm install
   ```

### Development
Start the local development server:
```bash
npm run dev
```
The application will be available at `http://localhost:5173`.

### Production Build
Build the project for production:
```bash
npm run build
```
The output will be in the `dist/` directory.

### Testing
Run the unit test suite (Vitest + React Testing Library):
```bash
npm test
```
Or watch mode while developing:
```bash
npm run test:watch
```

## 🚢 Deployment

This project is automatically deployed to GitHub Pages via GitHub Actions whenever changes are pushed to the `main` branch, and is served at **[oaklandevans.com](https://oaklandevans.com)**.

- **Custom domain**: registered with Cloudflare, with DNS in Cloudflare set to "DNS only" (not proxied) and pointing at GitHub Pages. The domain is configured in the repo's **Settings → Pages**, not with a `CNAME` file, because the site deploys through Actions.
- **HTTPS**: enforced, using a certificate that GitHub Pages issues and renews automatically.
- **Redirects**: `www.oaklandevans.com`, `oaklandevans.github.io` and all `http://` URLs redirect to `https://oaklandevans.com`.
- **Direct links**: the build copies `index.html` to `404.html`, so opening a route such as `/sky-corp` directly loads the app. GitHub Pages still returns those pages with a 404 status code, which can keep them out of search results.

## 📂 Project Structure
- `src/components/`: Reusable React components (e.g., Keyboard).
- `src/pages/`: Main page components (Home, KeyType, MarioOnline, Asteroids, SkyCorp, EagleCanyon, About).
- `src/game/`: Mario Online's game engine (model/view/controller + sprites).
- `src/asteroids/`: Asteroids' game engine (`engine/`), canvas renderer (`render/`), and input mapping (`input/`) — deterministic and unit-tested independently of React/canvas.
- `src/skycorp/`: Sky Corp's simulation and mission data (`engine/`), keyboard, gamepad and touch input (`input/`), on-screen touch controls (`TouchControls.tsx`), Three.js scene, HUD overlay and sound (`render/`), and saved progress (`progress.ts`). The engine, input and progress are unit-tested without WebGL.
- `src/eagle/`: Eagle Canyon's canyon generation, flight model, run and scoring (`engine/`), keyboard, gamepad and touch input (`input/`), HUD and touch controls (`Hud.tsx`, `TouchControls.tsx`), WebGPU scene, eagle, forests, water, effects and sound (`render/`), and saved best score and settings (`storage.ts`). The engine, input and storage are unit-tested without a GPU.
- `src/shared/`: Code shared between games: a seeded random number generator, vector maths, and gamepad and thumbstick helpers.
- `src/styles/`: CSS files for styling.
- `src/utils/`: Utility functions and data (e.g., key mappings, text paragraphs).
- `public/`: Static assets, including Eagle Canyon's KTX2 textures and their credits (`public/eagle/`).

## 📄 License
This project is licensed under the ISC License.
