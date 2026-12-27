# Oakland Evans - Projects & Tools

Welcome to my personal projects repository. This site hosts various tools and games: **KeyType**, an interactive typing trainer, and **Sky Corp**, a 3D flight action campaign.

🌐 **Live site:** [oaklandevans.com](https://oaklandevans.com)

## 🚀 KeyType

KeyType is a modern typing trainer designed to help you improve your typing speed and accuracy.

### Features
- **Real-time Feedback**: Get instant visual feedback on correct and incorrect keystrokes.
- **On-screen Keyboard**: A dynamic keyboard that highlights the next key to press.
- **Finger Positioning**: Visual guides to help you use the correct fingers for each key.
- **WPM Calculation**: Accurate Words Per Minute (WPM) tracking after each session.
- **Minimalist Interface**: Focused environment to minimize distractions.

## 🚁 Sky Corp

An original 3D flight action game. Machines make almost everything on the island of Anvil Key, and the system that runs them, the Foreman, has stopped taking orders. Fly Sky Corp's repair craft through a 30-mission campaign: get the islanders to safety, stop the runaway machines and shut the Foreman down. Built with Three.js.

▶️ **Play:** [oaklandevans.com/sky-corp](https://oaklandevans.com/sky-corp)

### Features
- **30-Mission Campaign**: Five acts, each in its own part of the island, over one day and night. Missions include survey routes through rings, timed intercepts, bus convoys, runs on rooftop chargers, multi-wave defence of a key structure, rooftop rescues, and straight search-and-destroy.
- **Rescues**: Hover beside a stranded crew, low and slow, for three seconds to bring them aboard.
- **The Finale**: Four control towers run the island. Each one restarts two and a half minutes after it goes dark, so all four have to be dark at once.
- **Five Areas**:
  - Anvil Town is a low town of housing blocks, courtyards and workshops.
  - Smelter Row is a sprawl of tanks, smokestacks and pipe racks in the midday haze.
  - The Terraces are crop fields, greenhouses and grain silos.
  - The Cut is a quarry of rock mesas with road tunnels.
  - Deepwater Port is a quay over the sea at sunrise, with ships on stands, warehouses and cranes.
- **Menus & Progress**: Continue, New Campaign, Mission Select (grouped by act, with later missions locked until you reach them) and Training. There are also pause and mission-failed screens with Retry. Progress is saved in the browser.
- **VTOL Flight Model**: Thrust forward, strafe, turn and climb independently, with drag and collision damage when you clip a building.
- **Weapons & Targeting**: A rapid-fire cannon that leads a locked target, plus a limited stock of homing missiles. Hostiles ahead are auto-targeted, and you can cycle targets by hand.
- **Machines**: Inspection drones, couriers, rivet-firing lifters, crop sprayers, crushers, rooftop welding arms, driverless haulers and chargers. You have three craft per mission; a failed mission can be retried straight away.
- **HUD & Radar**: Hull, missiles, altitude and speed, a live objective line, a rotating radar, target brackets with range and health, a waypoint marker for the next objective, and off-screen arrows.
- **Islanders & Pickups**: Hitting an islander's car costs points. Cars and buses break down rather than explode, so nobody gets hurt. Destroyed machines can drop hull repairs and missile reloads.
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
| Act | Area | Missions |
| --- | --- | --- |
| I · Off Script | Anvil Town | SC-01 – SC-06 |
| II · Overtime | Smelter Row | SC-07 – SC-12 |
| III · Bad Harvest | The Terraces | SC-13 – SC-18 |
| IV · Dig Order | The Cut | SC-19 – SC-25 |
| V · Last Shift | Deepwater Port | SC-26 – SC-30 |

Training missions TR-1 to TR-6 cover flying, gunnery, lock-on, convoy escort, a canyon run and rooftop pickups, and are open from the start.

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
- **Direct links**: the build writes an HTML file for every page in `src/sitePages.ts`, with its own title and description, so GitHub Pages serves `/sky-corp` from `sky-corp.html`. To add a page, add it to that list and to `src/App.tsx`. Any other address gets `404.html` and a 404 status code.

## 📂 Project Structure
- `src/components/`: Reusable React components (e.g., Keyboard).
- `src/pages/`: Main page components (Home, KeyType, SkyCorp, EagleCanyon, About).
- `src/skycorp/`: Sky Corp's simulation and mission data (`engine/`), keyboard, gamepad and touch input (`input/`), on-screen touch controls (`TouchControls.tsx`), Three.js scene, HUD overlay and sound (`render/`), and saved progress (`progress.ts`). The engine, input and progress are unit-tested without WebGL.
- `src/eagle/`: Eagle Canyon's canyon generation, flight model, run and scoring (`engine/`), keyboard, gamepad and touch input (`input/`), HUD and touch controls (`Hud.tsx`, `TouchControls.tsx`), WebGPU scene, eagle, forests, water, effects and sound (`render/`), and saved best score and settings (`storage.ts`). The engine, input and storage are unit-tested without a GPU.
- `src/shared/`: Code shared between games: a seeded random number generator, vector maths, and gamepad and thumbstick helpers.
- `src/styles/`: CSS files for styling.
- `src/utils/`: Utility functions and data (e.g., key mappings, text paragraphs).
- `public/`: Static assets, including Eagle Canyon's KTX2 textures and their credits (`public/eagle/`).

## 📄 License
Copyright © 2022–2026 Oakland Evans. All rights reserved. You may read the code here and play the games at [oaklandevans.com](https://oaklandevans.com), but not copy, change, distribute or sell them without written permission. Third-party material keeps its own license. See [LICENSE](LICENSE) for the full terms.
