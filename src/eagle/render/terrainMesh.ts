import { BufferAttribute, BufferGeometry, MeshStandardNodeMaterial } from 'three/webgpu'
import type { Node, Texture, TextureNode } from 'three/webgpu'
import {
  abs,
  acos,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  dot,
  float,
  luminance,
  max,
  mix,
  mx_noise_float,
  normalWorld,
  positionWorld,
  pow,
  smoothstep,
  sqrt,
  texture,
  vec3,
  vec4
} from 'three/tsl'
import type { World } from '../engine/world'
import type { TileKey } from '../engine/tiles'
import { TILE_M, parseTileKey } from '../engine/tiles'
import { STAGES } from '../engine/stages'
import type { Material, TerrainTextures } from './assets'

export type TileSegments = 128 | 64 | 32

const ROWS_PER_SLICE = 16
const SKIRT_M = 8
/** Forest weight is sampled on a coarse grid and interpolated. */
const FOREST_GRID = 8

/** Which detail a tile should have at this distance from the camera. */
export const segmentsForDistance = (d: number): TileSegments => (d < 600 ? 128 : d < 1200 ? 64 : 32)

/**
 * Build a tile's geometry a band of rows at a time: each `next()` does a slice of the work, so tiles
 * can be built between frames. Heights come from the same terrain function collision uses.
 */
export function* tileGeometrySteps(world: World, key: TileKey, segments: TileSegments): Generator<void, BufferGeometry> {
  const { ix, iz } = parseTileKey(key)
  const step = TILE_M / segments
  const n = segments + 1
  const x0 = ix * TILE_M
  const z0 = iz * TILE_M
  // Heights with a one-vertex border so normals match across tile edges.
  const nb = n + 2
  const h = new Float32Array(nb * nb)
  for (let row = 0; row < nb; row += ROWS_PER_SLICE) {
    const rows = Math.min(ROWS_PER_SLICE, nb - row)
    h.set(world.terrain.heightGrid(x0 - step, z0 - step + row * step, step, nb, rows), row * nb)
    yield
  }

  const forest = forestGrid(world, x0, z0)
  const skirtCount = 4 * n
  const verts = n * n + skirtCount
  const pos = new Float32Array(verts * 3)
  const nor = new Float32Array(verts * 3)
  const fst = new Float32Array(verts)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = j * n + i
      const c = (j + 1) * nb + (i + 1)
      pos[v * 3] = x0 + i * step
      pos[v * 3 + 1] = h[c]
      pos[v * 3 + 2] = z0 + j * step
      const nx = h[c - 1] - h[c + 1]
      const nz = h[c - nb] - h[c + nb]
      const ny = 2 * step
      const len = Math.hypot(nx, ny, nz)
      nor[v * 3] = nx / len
      nor[v * 3 + 1] = ny / len
      nor[v * 3 + 2] = nz / len
      fst[v] = sampleForest(forest, i / segments, j / segments)
    }
  }
  yield

  // Skirts: each edge vertex again, 8 m lower, to hide cracks next to tiles of other detail.
  const edge: number[] = []
  for (let i = 0; i < n; i++) edge.push(i) // north (j = 0)
  for (let j = 0; j < n; j++) edge.push(j * n + n - 1) // east
  for (let i = n - 1; i >= 0; i--) edge.push((n - 1) * n + i) // south
  for (let j = n - 1; j >= 0; j--) edge.push(j * n) // west
  edge.forEach((src, k) => {
    const v = n * n + k
    pos[v * 3] = pos[src * 3]
    pos[v * 3 + 1] = pos[src * 3 + 1] - SKIRT_M
    pos[v * 3 + 2] = pos[src * 3 + 2]
    nor.copyWithin(v * 3, src * 3, src * 3 + 3)
    fst[v] = fst[src]
  })

  const tris = segments * segments * 2 + 4 * segments * 2
  const index = verts > 65535 ? new Uint32Array(tris * 3) : new Uint16Array(tris * 3)
  let t = 0
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n + i
      const b = a + 1
      const c = a + n
      const d = c + 1
      index[t++] = a
      index[t++] = c
      index[t++] = b
      index[t++] = b
      index[t++] = c
      index[t++] = d
    }
  }
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < segments; k++) {
      const e = side * n + k
      const top0 = edge[e]
      const top1 = edge[e + 1]
      const bot0 = n * n + e
      const bot1 = n * n + e + 1
      index[t++] = top0
      index[t++] = top1
      index[t++] = bot0
      index[t++] = top1
      index[t++] = bot1
      index[t++] = bot0
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('normal', new BufferAttribute(nor, 3))
  geo.setAttribute('forest', new BufferAttribute(fst, 1))
  geo.setIndex(new BufferAttribute(index, 1))
  geo.computeBoundingSphere()
  return geo
}

export function buildTileGeometry(world: World, key: TileKey, segments: TileSegments): BufferGeometry {
  const steps = tileGeometrySteps(world, key, segments)
  for (;;) {
    const r = steps.next()
    if (r.done) return r.value
  }
}

/** How much forest floor belongs here: stages with dense trees, inside the canyon. */
function forestGrid(world: World, x0: number, z0: number): Float32Array {
  const g = new Float32Array((FOREST_GRID + 1) ** 2)
  const step = TILE_M / FOREST_GRID
  for (let j = 0; j <= FOREST_GRID; j++) {
    for (let i = 0; i <= FOREST_GRID; i++) {
      const near = world.path.nearestWithin(x0 + i * step, z0 + j * step, 0, 600)
      if (!near) continue
      const smp = world.path.sample(near.s)
      const dense = Math.min(1, Math.max(0, (STAGES[smp.stage - 1].treeDensity - 0.2) / 0.2))
      const inside = Math.min(1, Math.max(0, (smp.halfWidth + 40 - Math.abs(near.lateral)) / 40))
      g[j * (FOREST_GRID + 1) + i] = dense * inside
    }
  }
  return g
}

function sampleForest(g: Float32Array, u: number, v: number): number {
  const fx = u * FOREST_GRID
  const fz = v * FOREST_GRID
  const i = Math.min(FOREST_GRID - 1, Math.floor(fx))
  const j = Math.min(FOREST_GRID - 1, Math.floor(fz))
  const kx = fx - i
  const kz = fz - j
  const row = FOREST_GRID + 1
  const a = g[j * row + i] + (g[j * row + i + 1] - g[j * row + i]) * kx
  const b = g[(j + 1) * row + i] + (g[(j + 1) * row + i + 1] - g[(j + 1) * row + i]) * kx
  return a + (b - a) * kz
}

// ── material ────────────────────────────────────────────────────────────────

/** The terrain shader samples 9 textures: with shadows and the environment map that stays within 16. */
type TexNodes = {
  rock: { color: TextureNode; normal: TextureNode; arm: TextureNode }
  grass: { color: TextureNode; normal: TextureNode; arm: TextureNode }
  forestfloor: { color: TextureNode }
  scree: { color: TextureNode }
  snow: { color: TextureNode }
}

/** Texture repeats: rock every 28 m, ground every 10 m; the detail layer 4× finer. */
const ROCK_SCALE = 1 / 28
const GROUND_SCALE = 1 / 10
const DETAIL = 4
/** How much larger the far copy of each texture is drawn. */
const FAR_SCALE = 6

/** Material textures can be swapped (1k → 2k) without rebuilding the shader. */
export function setTerrainTextures(material: MeshStandardNodeMaterial, t: TerrainTextures): void {
  const nodes = material.userData.texNodes as TexNodes
  for (const m of Object.keys(nodes) as (keyof TexNodes)[]) nodes[m].color.value = t[m].color
  for (const m of ['rock', 'grass'] as const) {
    nodes[m].normal.value = surface(t, m).normal
    nodes[m].arm.value = surface(t, m).arm
  }
}

function surface(t: TerrainTextures, m: Material): { normal: Texture; arm: Texture } {
  const { normal, arm } = t[m]
  if (!normal || !arm) throw new Error(`Eagle Canyon: ${m} has no normal or ARM map`)
  return { normal, arm }
}

/**
 * Rock on steep faces (triplanar, sharpness 4), snow up high, scree on gentle slopes low down,
 * forest floor where trees grow, grass everywhere else; a fine detail layer fades in close up.
 */
export function createTerrainMaterial(t: TerrainTextures): MeshStandardNodeMaterial {
  const full = (m: 'rock' | 'grass') => ({ color: texture(t[m].color), normal: texture(surface(t, m).normal), arm: texture(surface(t, m).arm) })
  const nodes: TexNodes = {
    rock: full('rock'),
    grass: full('grass'),
    forestfloor: { color: texture(t.forestfloor.color) },
    scree: { color: texture(t.scree.color) },
    snow: { color: texture(t.snow.color) }
  }

  const N = normalWorld
  const P = positionWorld
  const decode = (tex: TextureNode) => {
    const s = vec4(tex)
    const xy = vec3(s.r, s.a, 0).xy.mul(2).sub(1)
    return vec3(xy.x, xy.y, sqrt(max(float(0), float(1).sub(dot(xy, xy)))))
  }

  // Rock: triplanar.
  const w0 = pow(abs(N), vec3(4))
  const w = w0.div(w0.x.add(w0.y).add(w0.z))
  const uvX = P.zy.mul(ROCK_SCALE)
  const uvY = P.xz.mul(ROCK_SCALE)
  const uvZ = P.xy.mul(ROCK_SCALE)
  const rk = nodes.rock
  // Far away the same textures are drawn 6× larger, so their repeat doesn't read as a grid.
  const dist = P.sub(cameraPosition).length()
  const far = smoothstep(80, 450, dist)
  const tri = (tex: TextureNode, k: number) =>
    vec4(tex.sample(uvX.mul(k))).rgb.mul(w.x).add(vec4(tex.sample(uvY.mul(k))).rgb.mul(w.y)).add(vec4(tex.sample(uvZ.mul(k))).rgb.mul(w.z))
  // Close up, a second copy at a different scale is blended in by a 3D noise mask, so the 28 m repeat
  // doesn't read as a grid on tall walls.
  const rockMask = smoothstep(-0.35, 0.35, mx_noise_float(P.mul(0.013)))
  const rockNear = mix(tri(rk.color, 1), tri(rk.color, 0.37), rockMask)
  const rockColor = mix(rockNear, tri(rk.color, 1 / FAR_SCALE), far)
  const rockArm = vec4(rk.arm.sample(uvX)).rgb.mul(w.x).add(vec4(rk.arm.sample(uvY)).rgb.mul(w.y)).add(vec4(rk.arm.sample(uvZ)).rgb.mul(w.z))
  const nX = decode(rk.normal.sample(uvX))
  const nY = decode(rk.normal.sample(uvY))
  const nZ = decode(rk.normal.sample(uvZ))
  // Whiteout blend (Ben Golus), swizzled back to world space.
  const wX = vec3(abs(nX.z).mul(N.x), nX.y.add(N.y), nX.x.add(N.z))
  const wY = vec3(nY.x.add(N.x), abs(nY.z).mul(N.y), nY.y.add(N.z))
  const wZ = vec3(nZ.x.add(N.x), nZ.y.add(N.y), abs(nZ.z).mul(N.z))
  const rockNormal = wX.mul(w.x).add(wY.mul(w.y)).add(wZ.mul(w.z)).normalize()

  // Ground layers: projected from above. Forest floor borrows grass's surface maps and scree rock's.
  const uvG = P.xz.mul(GROUND_SCALE)
  // Surface detail repeats every 10 m; far away it would read as a grid, so it fades to flat.
  const lift = (n: ReturnType<typeof decode>) => mix(vec3(n.x.add(N.x), abs(n.z).mul(N.y), n.y.add(N.z)).normalize(), N, far)
  const grassN = lift(decode(nodes.grass.normal.sample(uvG)))
  const flatArm = (a: Node<"vec3">, rough: number) => mix(a, vec3(1, rough, 0), far)
  const grassA = flatArm(vec4(nodes.grass.arm.sample(uvG)).rgb, 0.92)
  const top = (tex: TextureNode) => mix(vec4(tex.sample(uvG)).rgb, vec4(tex.sample(uvG.div(FAR_SCALE))).rgb, far)
  const grass = { c: top(nodes.grass.color), a: grassA, n: grassN }
  const forest = { c: top(nodes.forestfloor.color), a: grassA, n: grassN }
  const scree = { c: top(nodes.scree.color), a: flatArm(vec4(rk.arm.sample(uvG)).rgb, 0.85), n: lift(decode(rk.normal.sample(uvG))) }
  const snowC = top(nodes.snow.color)
  const snowA = vec3(1, 0.55, 0)

  // Weights.
  const slope = acos(clamp(N.y, 0, 1)).div(Math.PI / 2)
  const h = P.y
  const rock = smoothstep(0.45, 0.65, slope)
  const notRock = float(1).sub(rock)
  const snow = smoothstep(360, 420, h).mul(notRock)
  const band = (v: typeof h, a: number, b: number, soft: number) => smoothstep(a - soft, a + soft, v).mul(float(1).sub(smoothstep(b - soft, b + soft, v)))
  const screeW = band(h, 5, 25, 2).mul(band(slope, 0.3, 0.5, 0.03)).mul(notRock).mul(float(1).sub(snow))
  const rest = notRock.sub(snow).sub(screeW).max(0)
  const forestW = rest.mul(attribute('forest', 'float'))
  const grassW = rest.sub(forestW)

  let color = rockColor
    .mul(rock)
    .add(snowC.mul(snow))
    .add(scree.c.mul(screeW))
    .add(forest.c.mul(forestW))
    .add(grass.c.mul(grassW))
  const arm = rockArm.mul(rock).add(snowA.mul(snow)).add(scree.a.mul(screeW)).add(forest.a.mul(forestW)).add(grass.a.mul(grassW))
  const nrm = rockNormal
    .mul(rock)
    .add(N.mul(snow))
    .add(scree.n.mul(screeW))
    .add(forest.n.mul(forestW))
    .add(grass.n.mul(grassW))
    .normalize()

  // Broad light and dark patches, like weathering and moisture, break up everything at a distance.
  // 3D noise, so steep walls get them too, not only the ground seen from above.
  const patches = mx_noise_float(P.mul(0.0035)).mul(0.5).add(0.5)
  const speckle = mx_noise_float(P.mul(0.02)).mul(0.5).add(0.5)
  color = color.mul(float(0.78).add(patches.mul(0.32)).add(speckle.mul(0.1)))

  // Close up, a finer copy of the ground breaks up the repeat.
  const near = float(1).sub(smoothstep(30, 60, dist))
  const fine = vec4(nodes.grass.color.sample(uvG.mul(DETAIL))).rgb
  const ratio = clamp(luminance(fine).div(max(luminance(grass.c), 0.02)), 0.6, 1.4)
  color = color.mul(mix(float(1), ratio, near.mul(notRock).mul(0.6)))

  const mat = new MeshStandardNodeMaterial()
  mat.colorNode = color
  mat.roughnessNode = arm.g
  mat.metalnessNode = float(0)
  mat.aoNode = arm.r
  mat.normalNode = cameraViewMatrix.mul(vec4(nrm, 0)).xyz.normalize()
  mat.userData.texNodes = nodes
  return mat
}
