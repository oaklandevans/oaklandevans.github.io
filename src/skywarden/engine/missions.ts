import type { EnemyKind, MissionDef } from './types'
import type { District } from './city'

export const DISTRICT_NAMES: Record<District, string> = {
  core: 'Central Dome',
  industrial: 'Foundry Dome'
}

export const MISSIONS: MissionDef[] = [
  {
    code: 'SW-01',
    name: 'Night Shift',
    briefing: 'Rogue maintenance drones are shooting up the market district. Ground them.',
    spawns: [{ kind: 'drone', count: 4 }],
    civilians: 10,
    district: 'core'
  },
  {
    code: 'SW-02',
    name: 'Smuggler Run',
    briefing: 'Armoured runners are hauling contraband across town. Stop all three before they slip out. Watch the civilian traffic.',
    spawns: [{ kind: 'runner', count: 3 }],
    timeLimit: 100,
    civilians: 18,
    district: 'core'
  },
  {
    code: 'SW-03',
    name: 'Rooftop Nests',
    briefing: 'A gang has bolted gun turrets to the refinery rooftops in the Foundry Dome. Clear the nests and their drone escort.',
    spawns: [
      { kind: 'turret', count: 5 },
      { kind: 'drone', count: 3 }
    ],
    civilians: 12,
    district: 'industrial'
  },
  {
    code: 'SW-04',
    name: 'Relay Guard',
    briefing: 'The district comms relay is under attack. Hold off every wave. If the relay falls, the mission fails.',
    spawns: [{ kind: 'drone', count: 9 }],
    defend: true,
    civilians: 8,
    district: 'core'
  },
  {
    code: 'SW-05',
    name: 'Blackout',
    briefing: 'Power is down across the Foundry Dome and fast interceptors are using the dark. Runners are moving cargo under their cover.',
    spawns: [
      { kind: 'interceptor', count: 4 },
      { kind: 'turret', count: 3 },
      { kind: 'runner', count: 2 }
    ],
    timeLimit: 160,
    civilians: 14,
    district: 'industrial'
  },
  {
    code: 'SW-06',
    name: 'Last Call',
    briefing: 'Everything they have left is coming at once. Defend the relay and end this.',
    spawns: [
      { kind: 'interceptor', count: 5 },
      { kind: 'drone', count: 6 },
      { kind: 'turret', count: 3 }
    ],
    defend: true,
    civilians: 10,
    district: 'core'
  }
]

/** Missions loop forever, getting harder each lap. */
export function missionFor(index: number): { def: MissionDef; difficulty: number } {
  const lap = Math.floor(index / MISSIONS.length)
  return { def: MISSIONS[index % MISSIONS.length], difficulty: 1 + lap * 0.5 }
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
  turret: { hp: 80, score: 200, speed: 0, fireInterval: 1.3, range: 460 },
  runner: { hp: 70, score: 300, speed: 58, fireInterval: 2.5, range: 250 },
  civilian: { hp: 15, score: 0, speed: 38, fireInterval: Infinity, range: 0 }
}
