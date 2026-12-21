/** Inputs for the continuous sounds: how fast, how high above the water, how near hazards are. */
export interface MixInput {
  speed: number
  /** Metres above the river. */
  altitude: number
  waterfallDist: number
  cableDist: number
}

export interface MixLevels {
  wind: { gain: number; freq: number }
  river: number
  waterfall: number
  hum: number
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** Speed as 0 (cruise, 17 m/s) … 1 (full dive, 56 m/s), as the camera uses it. */
const speedK = (speed: number): number => clamp01((speed - 17) / (56 - 17))

export function mixLevels(m: MixInput): MixLevels {
  const k = speedK(m.speed)
  return {
    wind: { gain: 0.05 + 0.35 * k, freq: 300 + 1700 * k },
    river: 0.15 * (1 - clamp01((m.altitude - 30) / (120 - 30))),
    waterfall: 0.5 * clamp01(1 - m.waterfallDist / 250),
    hum: 0.06 * clamp01(1 - m.cableDist / 60)
  }
}
