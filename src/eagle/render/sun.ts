import { RUN_SECONDS } from '../engine/constants'

/** The sun sinks toward evening over the run: 28° → 6° high, swinging from 110° to 250°. */
export function sunAt(t: number): { elevationDeg: number; azimuthDeg: number } {
  const k = Math.max(0, Math.min(1, t / RUN_SECONDS))
  return { elevationDeg: 28 + (6 - 28) * k, azimuthDeg: 110 + (250 - 110) * k }
}
