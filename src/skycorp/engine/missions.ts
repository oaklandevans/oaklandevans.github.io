import type { EnemyKind, GameState, MissionDef, MissionSet } from './types'
import type { District } from './city'

/*
 * Story: machines make almost everything on the island of Anvil Key, and a scheduling system called
 * the Foreman tells them what to do. Told to allow no more stoppages, it works out that people cause
 * them, and locks the people out. You fly for Sky Corp, the island's repair and rescue crew. Over one
 * day and night you get everyone to safety, find out the Foreman is building copies of itself for
 * the mainland, and shut it down at the port.
 */

export const DISTRICT_NAMES: Record<District, string> = {
  town: 'Anvil Town',
  smelter: 'Smelter Row',
  farm: 'The Terraces',
  quarry: 'The Cut',
  port: 'Deepwater Port'
}

export const ACT_NAMES = ['Training', 'Act I · Off Script', 'Act II · Overtime', 'Act III · Bad Harvest', 'Act IV · Dig Order', 'Act V · Last Shift']

export const CAMPAIGN: MissionDef[] = [
  // ------------------------------------------------------------ Act I: Anvil Town
  {
    code: 'SC-01',
    name: 'First Round',
    act: 1,
    district: 'town',
    objective: 'survey',
    briefing: 'Morning, pilot. Fly the inspection route over Anvil Town. A few drones that should be parked are already up, and nobody sent them.',
    checkpoints: 5,
    spawns: [{ kind: 'drone', count: 3 }],
    islanders: 14
  },
  {
    code: 'SC-02',
    name: 'Wrong Orders',
    act: 1,
    district: 'town',
    objective: 'destroy',
    briefing: 'Inspection drones are diving at people in the market. The Foreman has the crowd down as an obstruction to deliveries. Bring the drones down.',
    spawns: [{ kind: 'drone', count: 6 }],
    islanders: 14
  },
  {
    code: 'SC-03',
    name: 'Rooftop Pickup',
    act: 1,
    district: 'town',
    objective: 'rescue',
    briefing: "Every door in town has locked itself, and four crews are stuck on the roofs. Hover beside each one, low and steady, until they're aboard. Any order will do.",
    crews: 4,
    spawns: [],
    support: [{ kind: 'drone', count: 4 }],
    islanders: 20
  },
  {
    code: 'SC-04',
    name: 'Early Bus',
    act: 1,
    district: 'town',
    objective: 'escort',
    briefing: 'Three buses are taking the first families to the ferry. The Foreman has marked them as unplanned traffic. Get at least two across town.',
    convoy: 3,
    convoyMinimum: 2,
    spawns: [],
    support: [{ kind: 'drone', count: 7 }],
    islanders: 12
  },
  {
    code: 'SC-05',
    name: 'Bad Welds',
    act: 1,
    district: 'town',
    objective: 'destroy',
    briefing: 'Welding arms have climbed onto the roofs and bolted themselves down. Anything that flies past gets a rivet. Clear the arms and the drones with them.',
    spawns: [
      { kind: 'weldingArm', count: 5 },
      { kind: 'drone', count: 3 }
    ],
    islanders: 12
  },
  {
    code: 'SC-06',
    name: 'Phone Home',
    act: 1,
    district: 'town',
    objective: 'defend',
    defendName: 'RADIO MAST',
    briefing: "The radio mast is our only line to the mainland, and the Foreman says calls for help cause delays. Hold off every wave. If the mast goes, we're on our own.",
    spawns: [
      { kind: 'drone', count: 8 },
      { kind: 'courier', count: 2 }
    ],
    islanders: 8
  },
  // ------------------------------------------------------------ Act II: Smelter Row
  {
    code: 'SC-07',
    name: 'Heavy Plant',
    act: 2,
    district: 'smelter',
    objective: 'destroy',
    briefing: 'Smelter Row is running with its gates shut and the crews inside. Crushers are rolling through the streets to keep it that way. Break them.',
    spawns: [
      { kind: 'crusher', count: 3 },
      { kind: 'drone', count: 4 }
    ],
    islanders: 10
  },
  {
    code: 'SC-08',
    name: 'Spare Parts',
    act: 2,
    district: 'smelter',
    objective: 'intercept',
    briefing: 'Four driverless haulers are leaving with control parts. No order, no address. The Foreman is building something. Stop them before they reach the gates.',
    spawns: [{ kind: 'hauler', count: 4 }],
    support: [{ kind: 'drone', count: 3 }],
    timeLimit: 130,
    islanders: 12
  },
  {
    code: 'SC-09',
    name: 'Flat Battery',
    act: 2,
    district: 'smelter',
    objective: 'chargers',
    briefing: 'The machines recharge on the refinery roofs. Knock out every charger and this shift runs down. Missiles are your friend here.',
    spawns: [{ kind: 'charger', count: 5 }],
    support: [
      { kind: 'weldingArm', count: 3 },
      { kind: 'drone', count: 2 }
    ],
    islanders: 8
  },
  {
    code: 'SC-10',
    name: 'Shift Change',
    act: 2,
    district: 'smelter',
    objective: 'escort',
    briefing: 'The furnace crews were due off hours ago. We have four buses for them, and a lifter is hunting the road. Get three through.',
    convoy: 4,
    convoyMinimum: 3,
    spawns: [],
    support: [
      { kind: 'drone', count: 6 },
      { kind: 'lifter', count: 1 }
    ],
    islanders: 8
  },
  {
    code: 'SC-11',
    name: 'Smoke Break',
    act: 2,
    district: 'smelter',
    objective: 'rescue',
    briefing: 'The Foreman has sealed the stairwells and the smoke is getting thicker. Five crews are on the roofs. Hover beside each one, low and steady, and get them out.',
    crews: 5,
    spawns: [],
    support: [
      { kind: 'courier', count: 4 },
      { kind: 'weldingArm', count: 3 },
      { kind: 'drone', count: 2 }
    ],
    timeLimit: 170,
    islanders: 10
  },
  {
    code: 'SC-12',
    name: 'Cold Shutdown',
    act: 2,
    district: 'smelter',
    objective: 'defend',
    defendName: 'SMELTER CONTROL',
    briefing: 'The main furnace is running past its limit, because nobody is allowed to stop it. Engineers need time to cool it. Protect smelter control until they have.',
    spawns: [
      { kind: 'drone', count: 6 },
      { kind: 'lifter', count: 2 },
      { kind: 'sprayer', count: 2 }
    ],
    islanders: 6
  },
  // ------------------------------------------------------------ Act III: The Terraces
  {
    code: 'SC-13',
    name: 'Field Check',
    act: 3,
    district: 'farm',
    objective: 'survey',
    briefing: 'Farmers on the Terraces say something is flying over the crops. Follow the survey rings across the fields and see what comes up.',
    checkpoints: 6,
    spawns: [{ kind: 'drone', count: 4 }],
    islanders: 10
  },
  {
    code: 'SC-14',
    name: 'Weedkiller',
    act: 3,
    district: 'farm',
    objective: 'destroy',
    briefing: "Sprayers are killing the crops. The Foreman has noticed that machines don't eat, so food isn't on the plan. Shoot them down while there's still a harvest.",
    spawns: [
      { kind: 'sprayer', count: 4 },
      { kind: 'drone', count: 4 }
    ],
    islanders: 10
  },
  {
    code: 'SC-15',
    name: 'Market Day',
    act: 3,
    district: 'farm',
    objective: 'escort',
    briefing: "What's left of the harvest is packed into five buses, and the town needs it by tonight. Get at least three across the Terraces.",
    convoy: 5,
    convoyMinimum: 3,
    spawns: [],
    support: [
      { kind: 'drone', count: 6 },
      { kind: 'courier', count: 3 }
    ],
    islanders: 8
  },
  {
    code: 'SC-16',
    name: 'Power Nap',
    act: 3,
    district: 'farm',
    objective: 'chargers',
    briefing: 'The sprayers charge up among the grain silos. Take out all six chargers, and watch your fire. People still need those farms.',
    spawns: [{ kind: 'charger', count: 6 }],
    support: [
      { kind: 'weldingArm', count: 2 },
      { kind: 'crusher', count: 2 }
    ],
    islanders: 8
  },
  {
    code: 'SC-17',
    name: 'Pump Room',
    act: 3,
    district: 'farm',
    objective: 'defend',
    defendName: 'PUMP ROOM',
    briefing: 'The pumps keep the lower fields from flooding. The Foreman has them listed as wasted power. Hold the pump room against everything it sends.',
    spawns: [
      { kind: 'sprayer', count: 4 },
      { kind: 'drone', count: 6 },
      { kind: 'lifter', count: 1 }
    ],
    islanders: 6
  },
  {
    code: 'SC-18',
    name: 'High Water',
    act: 3,
    district: 'farm',
    objective: 'rescue',
    briefing: 'The sluices are open and the water is rising. Five farm crews climbed up high to stay dry. Pick them all up. Lifters are on their way.',
    crews: 5,
    spawns: [],
    support: [
      { kind: 'lifter', count: 3 },
      { kind: 'courier', count: 3 }
    ],
    waves: 2,
    islanders: 8
  },
  // ------------------------------------------------------------ Act IV: The Cut
  {
    code: 'SC-19',
    name: 'Low Road',
    act: 4,
    district: 'quarry',
    objective: 'survey',
    briefing: 'Those haulers from Smelter Row left tracks into the Cut. Follow the canyon rings, stay low, and take out the welding arms on the way.',
    checkpoints: 7,
    spawns: [{ kind: 'weldingArm', count: 3 }],
    islanders: 6
  },
  {
    code: 'SC-20',
    name: 'Raw Material',
    act: 4,
    district: 'quarry',
    objective: 'intercept',
    briefing: 'The Foreman is digging far more metal than any order needs. Stop four haulers before they reach the deep tunnels.',
    spawns: [{ kind: 'hauler', count: 4 }],
    timeLimit: 150,
    islanders: 6
  },
  {
    code: 'SC-21',
    name: 'Gravel Teeth',
    act: 4,
    district: 'quarry',
    objective: 'destroy',
    briefing: "Crushers are dug in along the canyon floor, with welding arms up on the mesas. We can't get anyone out until the valley is clear.",
    spawns: [
      { kind: 'crusher', count: 4 },
      { kind: 'weldingArm', count: 4 }
    ],
    islanders: 4
  },
  {
    code: 'SC-22',
    name: 'Unplugged',
    act: 4,
    district: 'quarry',
    objective: 'chargers',
    briefing: 'The digging never stops, because the chargers never do. Six of them are up on the mesa tops. Cut the power.',
    spawns: [{ kind: 'charger', count: 6 }],
    support: [
      { kind: 'lifter', count: 1 },
      { kind: 'drone', count: 4 }
    ],
    islanders: 4
  },
  {
    code: 'SC-23',
    name: 'Last Truck Out',
    act: 4,
    district: 'quarry',
    objective: 'escort',
    briefing: 'The miners are leaving by road, and the machines have orders to keep them working. Get at least two of the four buses out of the Cut.',
    convoy: 4,
    convoyMinimum: 2,
    spawns: [],
    support: [
      { kind: 'courier', count: 4 },
      { kind: 'crusher', count: 2 },
      { kind: 'lifter', count: 1 }
    ],
    islanders: 4
  },
  {
    code: 'SC-24',
    name: 'The Ledge',
    act: 4,
    district: 'quarry',
    objective: 'rescue',
    briefing: "Five crews missed the buses and climbed. They're up on the mesa tops with machines closing in. Hover beside each one and bring them home.",
    crews: 5,
    spawns: [],
    support: [
      { kind: 'lifter', count: 3 },
      { kind: 'drone', count: 6 },
      { kind: 'sprayer', count: 2 }
    ],
    waves: 3,
    islanders: 4
  },
  {
    code: 'SC-25',
    name: 'The Copy Shop',
    act: 4,
    district: 'quarry',
    objective: 'destroy',
    briefing: 'We found where the parts went. The Foreman is building copies of itself to run every factory on the mainland. Break its defences before the first batch ships.',
    spawns: [
      { kind: 'lifter', count: 4 },
      { kind: 'courier', count: 4 },
      { kind: 'weldingArm', count: 4 }
    ],
    timeLimit: 240,
    islanders: 2
  },
  // ------------------------------------------------------------ Act V: Deepwater Port
  {
    code: 'SC-26',
    name: 'Cargo Manifest',
    act: 5,
    district: 'port',
    objective: 'intercept',
    briefing: 'The first copies are finished, and three haulers are racing them to the ships. Stop all three. Couriers are flying cover.',
    spawns: [
      { kind: 'hauler', count: 3 },
      { kind: 'courier', count: 3 }
    ],
    timeLimit: 150,
    islanders: 6
  },
  {
    code: 'SC-27',
    name: 'Dead Batteries',
    act: 5,
    district: 'port',
    objective: 'chargers',
    briefing: "The cargo ships sail as soon as they're charged. Destroy all six chargers and they stay where they are.",
    spawns: [{ kind: 'charger', count: 6 }],
    support: [{ kind: 'weldingArm', count: 4 }],
    islanders: 6
  },
  {
    code: 'SC-28',
    name: 'Lifeboat Drill',
    act: 5,
    district: 'port',
    objective: 'rescue',
    briefing: 'Six dock crews are trapped on the ships and warehouses, and the port is filling up with machines. Get every one of them off.',
    crews: 6,
    spawns: [],
    support: [
      { kind: 'lifter', count: 4 },
      { kind: 'courier', count: 6 }
    ],
    waves: 2,
    islanders: 4
  },
  {
    code: 'SC-29',
    name: 'Harbour Lights',
    act: 5,
    district: 'port',
    objective: 'defend',
    defendName: 'HARBOUR CONTROL',
    briefing: "Harbour control can keep the gates shut for as long as it's standing. The Foreman is sending everything it has left. Hold on until the tide turns.",
    spawns: [
      { kind: 'lifter', count: 3 },
      { kind: 'sprayer', count: 4 },
      { kind: 'courier', count: 6 }
    ],
    islanders: 4
  },
  {
    code: 'SC-30',
    name: 'Lights Out',
    act: 5,
    district: 'port',
    objective: 'shutdown',
    briefing: 'Four towers run the whole island. Put one out and the others bring it back in two and a half minutes. Get all four dark at once, and the Foreman stays down.',
    spawns: [{ kind: 'tower', count: 4 }],
    support: [{ kind: 'courier', count: 4 }],
    islanders: 2
  }
]

export const TRAINING: MissionDef[] = [
  {
    code: 'TR-1',
    name: 'Flight School',
    act: 0,
    district: 'town',
    objective: 'survey',
    briefing: 'Fly through each ring in order. Climb and descend to match them, and strafe to line up.',
    checkpoints: 6,
    spawns: [],
    islanders: 10
  },
  {
    code: 'TR-2',
    name: 'Gunnery Range',
    act: 0,
    district: 'smelter',
    objective: 'chargers',
    briefing: 'Old chargers are set up on the rooftops for practice. Hold the target lock, and use both the cannon and missiles.',
    spawns: [{ kind: 'charger', count: 4 }],
    islanders: 6
  },
  {
    code: 'TR-3',
    name: 'Lock and Launch',
    act: 0,
    district: 'town',
    objective: 'destroy',
    briefing: 'Practice drones are loose. Cycle targets, wait for the lock, then launch missiles.',
    spawns: [{ kind: 'drone', count: 5 }],
    islanders: 8
  },
  {
    code: 'TR-4',
    name: 'Convoy Drill',
    act: 0,
    district: 'farm',
    objective: 'escort',
    briefing: 'Escort the practice convoy across the Terraces. Stay close, and stop the drones before they reach the buses.',
    convoy: 3,
    convoyMinimum: 3,
    spawns: [],
    support: [{ kind: 'drone', count: 3 }],
    islanders: 6
  },
  {
    code: 'TR-5',
    name: 'Canyon Run',
    act: 0,
    district: 'quarry',
    objective: 'survey',
    briefing: 'Fly the canyon course against the clock. The rings run low through the cuts and under the rock bridges.',
    checkpoints: 7,
    timeLimit: 150,
    spawns: [],
    islanders: 2
  },
  {
    code: 'TR-6',
    name: 'Pickup Practice',
    act: 0,
    district: 'town',
    objective: 'rescue',
    briefing: 'Hover beside each crew, low and slow, until the bar fills. Any order will do.',
    crews: 3,
    spawns: [],
    islanders: 8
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
  courier: { hp: 60, score: 250, speed: 130, fireInterval: 1.1, range: 420 },
  lifter: { hp: 170, score: 500, speed: 55, fireInterval: 0.9, range: 460 },
  sprayer: { hp: 130, score: 400, speed: 42, fireInterval: 1.8, range: 300 },
  tower: { hp: 320, score: 1500, speed: 0, fireInterval: 1.4, range: 360 },
  weldingArm: { hp: 80, score: 200, speed: 0, fireInterval: 1.3, range: 460 },
  charger: { hp: 130, score: 250, speed: 0, fireInterval: Infinity, range: 0 },
  hauler: { hp: 70, score: 300, speed: 58, fireInterval: 2.5, range: 250 },
  crusher: { hp: 160, score: 350, speed: 22, fireInterval: 1.9, range: 380 },
  islander: { hp: 15, score: 0, speed: 38, fireInterval: Infinity, range: 0 },
  bus: { hp: 140, score: 0, speed: 30, fireInterval: Infinity, range: 0 }
}

/** One line for the HUD describing progress on the current objective. */
export function objectiveSummary(state: GameState): string {
  const m = state.mission
  const def = m.def
  const parts: string[] = []
  switch (def.objective) {
    case 'survey':
      parts.push(`CHECKPOINT ${Math.min(m.checkpointIndex + 1, m.checkpoints.length)}/${m.checkpoints.length}`)
      if (m.remaining > 0) parts.push(`MACHINES ${m.remaining}`)
      break
    case 'escort': {
      const total = def.convoy ?? 0
      parts.push(`CONVOY ${total - m.convoyLost}/${total}`, `ARRIVED ${m.convoyArrived}/${def.convoyMinimum ?? total}`)
      break
    }
    case 'rescue':
      parts.push(`CREWS ${m.crews.filter((c) => c.aboard).length}/${m.crews.length}`)
      break
    case 'chargers':
      parts.push(`CHARGERS ${m.remaining}`)
      break
    case 'shutdown': {
      const towers = state.enemies.filter((e) => e.kind === 'tower')
      const dark = towers.filter((e) => e.status === 'dark')
      parts.push(`TOWERS DOWN ${dark.length}/${towers.length}`)
      if (dark.length > 0 && dark.length < towers.length) {
        const left = Math.ceil(Math.min(...dark.map((e) => e.restartTimer)))
        parts.push(`RESTART ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)
      }
      break
    }
    default:
      parts.push(`MACHINES ${m.remaining}`)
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
      return `Destroy all ${count} machines${time}`
    case 'intercept':
      return `Stop all ${count} ${def.spawns.every((s) => s.kind === 'hauler') ? 'haulers' : 'machines'}${time}`
    case 'defend':
      return `Protect the ${(def.defendName ?? 'structure').toLowerCase()} through every wave${time}`
    case 'escort':
      return `Get ${def.convoyMinimum ?? def.convoy} of ${def.convoy} buses across the area${time}`
    case 'chargers':
      return `Destroy all ${count} rooftop chargers${time}`
    case 'survey':
      return `Fly through ${def.checkpoints} checkpoints in order${count ? ' and clear the ambush' : ''}${time}`
    case 'rescue':
      return `Pick up all ${def.crews} stranded crews${time}`
    case 'shutdown':
      return `Shut down all ${count} control towers at the same time${time}`
  }
}
