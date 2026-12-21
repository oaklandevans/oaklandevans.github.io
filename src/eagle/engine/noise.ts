import { mulberry32 } from '../../shared/rng'

export type Noise2D = (x: number, z: number) => number

const F2 = 0.5 * (Math.sqrt(3) - 1)
const G2 = (3 - Math.sqrt(3)) / 6
const GRAD: readonly [number, number][] = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1]
]

/** Seeded 2D simplex noise in [−1, 1]. */
export function createNoise2D(seed: number): Noise2D {
  const rng = mulberry32(seed >>> 0)
  const p = new Uint8Array(256)
  for (let i = 0; i < 256; i++) p[i] = i
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const t = p[i]
    p[i] = p[j]
    p[j] = t
  }
  const perm = new Uint8Array(512)
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]

  const corner = (gi: number, x: number, z: number): number => {
    const t = 0.5 - x * x - z * z
    if (t < 0) return 0
    const g = GRAD[gi & 7]
    const t2 = t * t
    return t2 * t2 * (g[0] * x + g[1] * z)
  }

  return (xin: number, zin: number): number => {
    const s = (xin + zin) * F2
    const i = Math.floor(xin + s)
    const j = Math.floor(zin + s)
    const t = (i + j) * G2
    const x0 = xin - (i - t)
    const z0 = zin - (j - t)
    const i1 = x0 > z0 ? 1 : 0
    const j1 = x0 > z0 ? 0 : 1
    const x1 = x0 - i1 + G2
    const z1 = z0 - j1 + G2
    const x2 = x0 - 1 + 2 * G2
    const z2 = z0 - 1 + 2 * G2
    const ii = i & 255
    const jj = j & 255
    const n =
      corner(perm[ii + perm[jj]], x0, z0) +
      corner(perm[ii + i1 + perm[jj + j1]], x1, z1) +
      corner(perm[ii + 1 + perm[jj + 1]], x2, z2)
    return Math.max(-1, Math.min(1, 70 * n))
  }
}

/** Ridged multifractal in [0, 1]: sharp crests where the noise crosses zero, like mountain ridges. */
export function ridged(noise: Noise2D, x: number, z: number, octaves = 5): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  let weight = 1
  for (let o = 0; o < octaves; o++) {
    let v = 1 - Math.abs(noise(x * freq, z * freq))
    v *= v
    v *= weight
    weight = Math.min(1, v * 2)
    sum += v * amp
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return Math.max(0, Math.min(1, sum / norm))
}
