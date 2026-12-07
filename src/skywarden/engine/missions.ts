import type { EnemyKind, GameState, MissionDef, MissionSet } from './types'
import type { District } from './city'

/*
 * Story: the colony of Halcyon Reach lives in a ring of domes. A crime syndicate called Cinder
 * starts with street gangs in the Central Dome, takes over the foundries, starves the farm dome,
 * builds weapons in the mines, then makes a run for its carrier at the orbital shipyard. You fly
 * a Warden Corps patrol gunship through all of it.
 */

export const DISTRICT_NAMES: Record<District, string> = {
  core: 'Central Dome',
  industrial: 'Foundry Dome',
  agri: 'Greenbelt Dome',
  mining: 'Deepcut Mines',
  orbit: 'High Dock'
}

export const ACT_NAMES = ['Training', 'Act I · Street Level', 'Act II · Hard Labour', 'Act III · Scorched Earth', 'Act IV · Deep Cover', 'Act V · Escape Velocity']

export const CAMPAIGN: MissionDef[] = [
  // ------------------------------------------------------------ Act I: Central Dome
  {
    code: 'SW-01',
    name: 'First Watch',
    act: 1,
    district: 'core',
    objective: 'patrol',
    briefing: 'Welcome to the Corps, Warden. Fly the market patrol route and keep your eyes open. Cinder gangs have been testing our response times.',
    checkpoints: 5,
    spawns: [{ kind: 'drone', count: 3 }],
    civilians: 14
  },
  {
    code: 'SW-02',
    name: 'Night Shift',
    act: 1,
    district: 'core',
    objective: 'destroy',
    briefing: 'Someone has rewritten the firmware on a fleet of maintenance drones. They are shooting up the arcade district. Ground them.',
    spawns: [{ kind: 'drone', count: 6 }],
    civilians: 14
  },
  {
    code: 'SW-03',
    name: 'Smuggler Run',
    act: 1,
    district: 'core',
    objective: 'intercept',
    briefing: 'Armoured runners are moving Cinder contraband across town. Stop all three before they disappear into the tunnels. Mind the civilian traffic.',
    spawns: [{ kind: 'runner', count: 3 }],
    timeLimit: 110,
    civilians: 20
  },
  {
    code: 'SW-04',
    name: 'Hot Cargo',
    act: 1,
    district: 'core',
    objective: 'escort',
    briefing: 'Evidence trucks are hauling seized Cinder hardware to the precinct. Cinder wants it back. Get at least two of the three trucks through.',
    convoy: 3,
    convoyMinimum: 2,
    spawns: [],
    support: [{ kind: 'drone', count: 7 }],
    civilians: 12
  },
  {
    code: 'SW-05',
    name: 'Rooftop Nests',
    act: 1,
    district: 'core',
    objective: 'destroy',
    briefing: 'Cinder has bolted gun turrets onto downtown rooftops to cover their couriers. Clear the nests and the drones guarding them.',
    spawns: [
      { kind: 'turret', count: 5 },
      { kind: 'drone', count: 3 }
    ],
    civilians: 12
  },
  {
    code: 'SW-06',
    name: 'Relay Guard',
    act: 1,
    district: 'core',
    objective: 'defend',
    defendName: 'RELAY',
    briefing: 'Cinder is going after the district comms relay to blind the Corps. Hold off every wave. If the relay falls, so does the mission.',
    spawns: [
      { kind: 'drone', count: 8 },
      { kind: 'interceptor', count: 2 }
    ],
    civilians: 8
  },
  // ------------------------------------------------------------ Act II: Foundry Dome
  {
    code: 'SW-07',
    name: 'Hard Hats',
    act: 2,
    district: 'industrial',
    objective: 'destroy',
    briefing: 'The Foundry Dome has gone quiet. Cinder crews have seized the smelters and are rolling armour onto the streets. Break their tanks.',
    spawns: [
      { kind: 'tank', count: 3 },
      { kind: 'drone', count: 4 }
    ],
    civilians: 10
  },
  {
    code: 'SW-08',
    name: 'Slag Run',
    act: 2,
    district: 'industrial',
    objective: 'intercept',
    briefing: 'Runners loaded with stolen alloy are making for the freight locks. Stop all four before the locks cycle.',
    spawns: [{ kind: 'runner', count: 4 }],
    support: [{ kind: 'drone', count: 3 }],
    timeLimit: 130,
    civilians: 12
  },
  {
    code: 'SW-09',
    name: 'Pressure Point',
    act: 2,
    district: 'industrial',
    objective: 'bomb',
    briefing: 'Cinder is storing fuel on the refinery rooftops for something big. Missiles are your friend here. Destroy every depot.',
    spawns: [{ kind: 'depot', count: 5 }],
    support: [
      { kind: 'turret', count: 3 },
      { kind: 'drone', count: 2 }
    ],
    civilians: 8
  },
  {
    code: 'SW-10',
    name: 'Ore Train',
    act: 2,
    district: 'industrial',
    objective: 'escort',
    briefing: 'Loyal foundry workers are running ore out to the relief depot. Cinder has a new heavy gunship hunting them. Get three of four haulers through.',
    convoy: 4,
    convoyMinimum: 3,
    spawns: [],
    support: [
      { kind: 'drone', count: 6 },
      { kind: 'gunship', count: 1 }
    ],
    civilians: 8
  },
  {
    code: 'SW-11',
    name: 'Blackout',
    act: 2,
    district: 'industrial',
    objective: 'destroy',
    briefing: 'Power is down across the foundry and fast interceptors are using the dark to move cargo. Clean house before the backup grid fails.',
    spawns: [
      { kind: 'interceptor', count: 4 },
      { kind: 'turret', count: 3 },
      { kind: 'runner', count: 2 }
    ],
    timeLimit: 170,
    civilians: 10
  },
  {
    code: 'SW-12',
    name: 'Furnace Heart',
    act: 2,
    district: 'industrial',
    objective: 'defend',
    defendName: 'SMELTER CONTROL',
    briefing: 'Cinder means to overload the main smelter and take half the dome with it. Defend smelter control until the engineers can shut it down.',
    spawns: [
      { kind: 'drone', count: 6 },
      { kind: 'gunship', count: 2 },
      { kind: 'bomber', count: 2 }
    ],
    civilians: 6
  },
  // ------------------------------------------------------------ Act III: Greenbelt Dome
  {
    code: 'SW-13',
    name: 'Green Shift',
    act: 3,
    district: 'agri',
    objective: 'patrol',
    briefing: 'Farmers in the Greenbelt report strange aircraft over the fields. Fly the survey route and see what turns up.',
    checkpoints: 6,
    spawns: [{ kind: 'drone', count: 4 }],
    civilians: 10
  },
  {
    code: 'SW-14',
    name: 'Crop Dusters',
    act: 3,
    district: 'agri',
    objective: 'destroy',
    briefing: 'Cinder bombers are spraying blight over the crop fields. Every pass costs the colony a week of food. Shoot them down.',
    spawns: [
      { kind: 'bomber', count: 4 },
      { kind: 'drone', count: 4 }
    ],
    civilians: 10
  },
  {
    code: 'SW-15',
    name: 'Harvest Convoy',
    act: 3,
    district: 'agri',
    objective: 'escort',
    briefing: 'The harvest is all the colony has left. Escort the grain trucks to the dome locks. At least three of five must make it.',
    convoy: 5,
    convoyMinimum: 3,
    spawns: [],
    support: [
      { kind: 'drone', count: 6 },
      { kind: 'interceptor', count: 3 }
    ],
    civilians: 8
  },
  {
    code: 'SW-16',
    name: 'Silo Raid',
    act: 3,
    district: 'agri',
    objective: 'bomb',
    briefing: 'Cinder has hidden fuel caches among the grain silos. Destroy every cache without flattening the farms.',
    spawns: [{ kind: 'depot', count: 6 }],
    support: [
      { kind: 'turret', count: 2 },
      { kind: 'tank', count: 2 }
    ],
    civilians: 8
  },
  {
    code: 'SW-17',
    name: 'Dry Season',
    act: 3,
    district: 'agri',
    objective: 'defend',
    defendName: 'PUMP STATION',
    briefing: 'Without the pump station the Greenbelt dies in a week. Cinder knows it. Hold the station against everything they send.',
    spawns: [
      { kind: 'bomber', count: 4 },
      { kind: 'drone', count: 6 },
      { kind: 'gunship', count: 1 }
    ],
    civilians: 6
  },
  {
    code: 'SW-18',
    name: 'Scarecrow',
    act: 3,
    district: 'agri',
    objective: 'destroy',
    briefing: 'A Cinder gunship squadron is using the open fields as a staging ground. Show them the Greenbelt is defended.',
    spawns: [
      { kind: 'gunship', count: 3 },
      { kind: 'interceptor', count: 3 }
    ],
    civilians: 8
  },
  // ------------------------------------------------------------ Act IV: Deepcut Mines
  {
    code: 'SW-19',
    name: 'Into the Cut',
    act: 4,
    district: 'mining',
    objective: 'patrol',
    briefing: 'Intel puts a Cinder weapons works somewhere in the Deepcut. Fly the canyon route low and take out the gun positions on the way.',
    checkpoints: 7,
    spawns: [{ kind: 'turret', count: 3 }],
    civilians: 6
  },
  {
    code: 'SW-20',
    name: 'Tunnel Rats',
    act: 4,
    district: 'mining',
    objective: 'intercept',
    briefing: 'Cinder couriers are carrying the weapon plans through the haul tunnels. Stop all four before they reach the deep shafts.',
    spawns: [{ kind: 'runner', count: 4 }],
    timeLimit: 150,
    civilians: 6
  },
  {
    code: 'SW-21',
    name: 'Rock Breakers',
    act: 4,
    district: 'mining',
    objective: 'destroy',
    briefing: 'Cinder armour is dug in along the canyon floor with turret cover on the mesas. Clear the valley.',
    spawns: [
      { kind: 'tank', count: 4 },
      { kind: 'turret', count: 4 }
    ],
    civilians: 4
  },
  {
    code: 'SW-22',
    name: 'Blasting Caps',
    act: 4,
    district: 'mining',
    objective: 'bomb',
    briefing: 'We have found their explosives stores on the mesa tops. Destroy every depot before the stock is shipped out.',
    spawns: [{ kind: 'depot', count: 6 }],
    support: [
      { kind: 'gunship', count: 1 },
      { kind: 'drone', count: 4 }
    ],
    civilians: 4
  },
  {
    code: 'SW-23',
    name: 'Lift Shaft',
    act: 4,
    district: 'mining',
    objective: 'escort',
    briefing: 'Miners who saw the weapons works are being evacuated by road. Cinder wants no witnesses. Get two of the four trucks out.',
    convoy: 4,
    convoyMinimum: 2,
    spawns: [],
    support: [
      { kind: 'interceptor', count: 4 },
      { kind: 'tank', count: 2 },
      { kind: 'gunship', count: 1 }
    ],
    civilians: 4
  },
  {
    code: 'SW-24',
    name: 'Deep Signal',
    act: 4,
    district: 'mining',
    objective: 'defend',
    defendName: 'MINE RELAY',
    briefing: 'The mine relay is our only link out of the Deepcut. Cinder is throwing everything at it to cover their escape. Keep it standing.',
    spawns: [
      { kind: 'gunship', count: 3 },
      { kind: 'drone', count: 6 },
      { kind: 'bomber', count: 2 }
    ],
    civilians: 4
  },
  {
    code: 'SW-25',
    name: 'The Works',
    act: 4,
    district: 'mining',
    objective: 'destroy',
    briefing: 'This is the weapons works itself. Take apart its defences before Cinder finishes loading the shuttles.',
    spawns: [
      { kind: 'gunship', count: 4 },
      { kind: 'interceptor', count: 4 },
      { kind: 'turret', count: 4 }
    ],
    timeLimit: 240,
    civilians: 2
  },
  // ------------------------------------------------------------ Act V: High Dock
  {
    code: 'SW-26',
    name: 'Breakout',
    act: 5,
    district: 'orbit',
    objective: 'intercept',
    briefing: 'Cinder shuttles have reached the High Dock and are racing for their carrier. You are outside the domes now, Warden. Stop the shuttles.',
    spawns: [
      { kind: 'runner', count: 3 },
      { kind: 'interceptor', count: 3 }
    ],
    timeLimit: 150,
    civilians: 6
  },
  {
    code: 'SW-27',
    name: 'Dry Dock',
    act: 5,
    district: 'orbit',
    objective: 'bomb',
    briefing: 'The carrier is fuelling from depots on the docked hulls. Every depot you destroy is one less jump it can make.',
    spawns: [{ kind: 'depot', count: 6 }],
    support: [{ kind: 'turret', count: 4 }],
    civilians: 6
  },
  {
    code: 'SW-28',
    name: 'Gauntlet',
    act: 5,
    district: 'orbit',
    objective: 'destroy',
    briefing: 'The carrier has launched its escort wing to buy time. Break through it.',
    spawns: [
      { kind: 'gunship', count: 4 },
      { kind: 'interceptor', count: 6 }
    ],
    civilians: 4
  },
  {
    code: 'SW-29',
    name: 'Hold the Line',
    act: 5,
    district: 'orbit',
    objective: 'defend',
    defendName: 'DOCK CONTROL',
    briefing: 'If Cinder takes dock control they can release the clamps on the carrier. Hold the tower while our fleet moves in.',
    spawns: [
      { kind: 'gunship', count: 3 },
      { kind: 'bomber', count: 4 },
      { kind: 'interceptor', count: 6 }
    ],
    civilians: 4
  },
  {
    code: 'SW-30',
    name: 'Cinderfall',
    act: 5,
    district: 'orbit',
    objective: 'boss',
    briefing: 'The Cinder carrier is breaking its moorings. It launches drones and bristles with guns. Bring it down, Warden. End this.',
    spawns: [{ kind: 'carrier', count: 1 }],
    support: [{ kind: 'interceptor', count: 4 }],
    civilians: 2
  }
]

export const TRAINING: MissionDef[] = [
  {
    code: 'TR-1',
    name: 'Flight School',
    act: 0,
    district: 'core',
    objective: 'patrol',
    briefing: 'Fly through each ring in order. Climb and descend to match them, and strafe to line up.',
    checkpoints: 6,
    spawns: [],
    civilians: 10
  },
  {
    code: 'TR-2',
    name: 'Gunnery Range',
    act: 0,
    district: 'industrial',
    objective: 'bomb',
    briefing: 'Practice depots are set up on the rooftops. Hold the target lock and use both cannon and missiles.',
    spawns: [{ kind: 'depot', count: 4 }],
    civilians: 6
  },
  {
    code: 'TR-3',
    name: 'Lock and Launch',
    act: 0,
    district: 'core',
    objective: 'destroy',
    briefing: 'Target drones are loose. Cycle targets, wait for the lock, then launch missiles.',
    spawns: [{ kind: 'drone', count: 5 }],
    civilians: 8
  },
  {
    code: 'TR-4',
    name: 'Convoy Drill',
    act: 0,
    district: 'agri',
    objective: 'escort',
    briefing: 'Escort the practice convoy across the dome. Stay close and pick off the raiders before they reach the trucks.',
    convoy: 3,
    convoyMinimum: 3,
    spawns: [],
    support: [{ kind: 'drone', count: 3 }],
    civilians: 6
  },
  {
    code: 'TR-5',
    name: 'Canyon Run',
    act: 0,
    district: 'mining',
    objective: 'patrol',
    briefing: 'Fly the canyon course against the clock. The rings run low through the cuts and under the rock bridges.',
    checkpoints: 7,
    timeLimit: 150,
    spawns: [],
    civilians: 2
  }
]

export function missionList(set: MissionSet): MissionDef[] {
  return set === 'campaign' ? CAMPAIGN : TRAINING
}

/** Campaign missions get steadily harder; training is gentle. */
export function missionFor(set: MissionSet, index: number): { def: MissionDef; difficulty: number } {
  const list = missionList(set)
  const def = list[Math.max(0, Math.min(list.length - 1, index))]
  return { def, difficulty: set === 'training' ? 0.7 : 1 + index * 0.035 }
}

export interface EnemyStats {
  hp: number
  score: number
  speed: number
  fireInterval: number // seconds between shots
  range: number
}

export const ENEMY_STATS: Record<EnemyKind, EnemyStats> = {
  drone: { hp: 40, score: 150, speed: 70, fireInterval: 1.6, range: 380 },
  interceptor: { hp: 60, score: 250, speed: 130, fireInterval: 1.1, range: 420 },
  gunship: { hp: 170, score: 500, speed: 55, fireInterval: 0.9, range: 460 },
  bomber: { hp: 130, score: 400, speed: 42, fireInterval: 1.8, range: 300 },
  carrier: { hp: 2600, score: 6000, speed: 16, fireInterval: 0.7, range: 560 },
  turret: { hp: 80, score: 200, speed: 0, fireInterval: 1.3, range: 460 },
  depot: { hp: 130, score: 250, speed: 0, fireInterval: Infinity, range: 0 },
  runner: { hp: 70, score: 300, speed: 58, fireInterval: 2.5, range: 250 },
  tank: { hp: 160, score: 350, speed: 22, fireInterval: 1.9, range: 380 },
  civilian: { hp: 15, score: 0, speed: 38, fireInterval: Infinity, range: 0 },
  convoy: { hp: 140, score: 0, speed: 30, fireInterval: Infinity, range: 0 }
}

/** One line for the HUD describing progress on the current objective. */
export function objectiveSummary(state: GameState): string {
  const m = state.mission
  const def = m.def
  const parts: string[] = []
  switch (def.objective) {
    case 'patrol':
      parts.push(`CHECKPOINT ${Math.min(m.checkpointIndex + 1, m.checkpoints.length)}/${m.checkpoints.length}`)
      if (m.remaining > 0) parts.push(`HOSTILES ${m.remaining}`)
      break
    case 'escort': {
      const total = def.convoy ?? 0
      parts.push(`CONVOY ${total - m.convoyLost}/${total}`, `ARRIVED ${m.convoyArrived}/${def.convoyMinimum ?? total}`)
      break
    }
    case 'bomb':
      parts.push(`DEPOTS ${m.remaining}`)
      break
    case 'boss': {
      const carrier = state.enemies.find((e) => e.kind === 'carrier')
      parts.push(`CARRIER ${carrier ? Math.ceil((carrier.hp / carrier.maxHp) * 100) : 0}%`)
      break
    }
    default:
      parts.push(`HOSTILES ${m.remaining}`)
  }
  if (state.beacon) parts.push(`${state.beacon.name} ${Math.max(0, Math.round((state.beacon.hp / state.beacon.maxHp) * 100))}%`)
  return parts.join(' · ')
}

/** One-line statement of what wins the mission, for the briefing card and the mission list. */
export function objectiveText(def: MissionDef): string {
  const time = def.timeLimit ? ` within ${Math.floor(def.timeLimit / 60)}:${String(def.timeLimit % 60).padStart(2, '0')}` : ''
  const count = def.spawns.reduce((n, s) => n + s.count, 0)
  switch (def.objective) {
    case 'destroy':
      return `Destroy all ${count} hostiles${time}`
    case 'intercept':
      return `Stop all ${count} runners${time}`
    case 'defend':
      return `Protect the ${(def.defendName ?? 'structure').toLowerCase()} through every wave${time}`
    case 'escort':
      return `Get ${def.convoyMinimum ?? def.convoy} of ${def.convoy} convoy trucks across the district${time}`
    case 'bomb':
      return `Destroy all ${count} rooftop depots${time}`
    case 'patrol':
      return `Fly through ${def.checkpoints} checkpoints in order${count ? ' and clear the ambush' : ''}${time}`
    case 'boss':
      return `Bring down the carrier${time}`
  }
}
