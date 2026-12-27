import * as THREE from 'three'
import { BLOCK_SIZE, CITY_HALF, GRID_BLOCKS } from '../engine/constants'
import { mulberry32 } from '../engine/rng'
import type { WorldTheme } from './world'

/** Compass sides of the map. North is -z. */
export type Side = 'north' | 'east' | 'south' | 'west'

export const SEA_LEVEL = -4
const SEA_BED = -14
const HILL_HEIGHT = 120
const SEA_RADIUS = 3000

const rad = THREE.MathUtils.degToRad
const { clamp, lerp, smoothstep } = THREE.MathUtils

/** A unit vector pointing at the sun. Azimuth 0 is north, 90 is east. */
export function sunDirection(azimuth: number, elevation: number): THREE.Vector3 {
  const a = rad(azimuth)
  const e = rad(elevation)
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))
}

/** Phones get a smaller shadow map, and no device gets a bigger one than it can hold. */
export function shadowMapSize(maxTextureSize: number, touch: boolean): number {
  return Math.min(maxTextureSize, touch ? 2048 : 4096)
}

/** How far a point lies past each edge of the block grid. Negative means inside. */
const past = (x: number, z: number): Record<Side, number> => ({
  north: -z - CITY_HALF,
  east: x - CITY_HALF,
  south: z - CITY_HALF,
  west: -x - CITY_HALF
})

/** Ground height outside the grid: flat for a while, then hills inland, or a beach down to the sea. */
export function landHeight(x: number, z: number, sea: Side[], shore: number): number {
  const d = past(x, z)
  const out = Math.max(d.north, d.east, d.south, d.west)
  if (out <= 0) return 0
  const drop = shore > 0 ? 34 : 1 // a beach, or a quay wall
  let wet = 0
  let coast = 1 // hills shrink as they near the sea
  for (const side of sea) {
    wet = Math.max(wet, smoothstep(d[side], shore, shore + drop))
    coast *= 1 - smoothstep(d[side], -260, shore)
  }
  const bumps = 0.5 + 0.28 * Math.sin(x * 0.0061 + 1.7) * Math.cos(z * 0.0053 - 0.6) + 0.22 * Math.sin(x * 0.0137 + z * 0.0112)
  const hill = HILL_HEIGHT * clamp(bumps, 0.1, 1) * smoothstep(out, 200, 900) * coast
  return lerp(hill, SEA_BED, wet)
}

/** The land around the grid, coloured by height: sand at the shore, then grass, then bare hilltops. */
function buildLand(sea: Side[], shore: number, ground: number): THREE.BufferGeometry {
  const beyond = [...(shore > 0 ? [shore + 17, shore + 34] : [0.5, 1]), 60, 120, 200, 290, 390, 510, 660, 850, 1100, 1450, 1900, 2400].sort((a, b) => a - b)
  const lines = [
    ...beyond.map((d) => -CITY_HALF - d).reverse(),
    ...Array.from({ length: GRID_BLOCKS + 1 }, (_, i) => -CITY_HALF + i * BLOCK_SIZE),
    ...beyond.map((d) => CITY_HALF + d)
  ]
  const grass = new THREE.Color(ground)
  const sand = new THREE.Color(0xd9c79a)
  const top = grass.clone().lerp(new THREE.Color(0x8b8068), 0.55)
  const c = new THREE.Color()
  const pos: number[] = []
  const col: number[] = []
  const index: number[] = []
  for (const z of lines) {
    for (const x of lines) {
      const y = landHeight(x, z, sea, shore)
      pos.push(x, y - 0.05, z)
      const toShore = Math.max(...sea.map((s) => past(x, z)[s])) - shore
      c.copy(grass).lerp(top, clamp(y / HILL_HEIGHT, 0, 1))
      if (shore > 0) c.lerp(sand, smoothstep(toShore, -60, 0))
      col.push(c.r, c.g, c.b)
    }
  }
  const n = lines.length
  const first = beyond.length // the grid itself is drawn as streets
  const inside = (i: number): boolean => i >= first && i < first + GRID_BLOCKS
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      if (inside(i) && inside(j)) continue
      const corners = [j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1]
      if (corners.every((k) => pos[k * 3 + 1] <= SEA_BED)) continue // open water
      const [a, b, d, e] = corners
      index.push(a, d, b, b, d, e)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

/** Two unrelated layers of soft, seamless noise in red and green: clouds in the sky, ripples on the sea. */
function noiseTexture(): THREE.DataTexture {
  const size = 256
  const rng = mulberry32(5)
  const layer = (): Float32Array => {
    const out = new Float32Array(size * size)
    for (let cells = 4, weight = 0.5; cells <= 64; cells *= 2, weight /= 2) {
      const grid = Float32Array.from({ length: cells * cells }, () => rng())
      const step = size / cells
      const ease = (t: number): number => t * t * (3 - 2 * t)
      for (let y = 0; y < size; y++) {
        const gy = Math.floor(y / step)
        const ty = ease(y / step - gy)
        for (let x = 0; x < size; x++) {
          const gx = Math.floor(x / step)
          const tx = ease(x / step - gx)
          const at = (i: number, j: number): number => grid[((j % cells) * cells) + (i % cells)]
          out[y * size + x] += weight * lerp(lerp(at(gx, gy), at(gx + 1, gy), tx), lerp(at(gx, gy + 1), at(gx + 1, gy + 1), tx), ty)
        }
      }
    }
    return out
  }
  const a = layer()
  const b = layer()
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) data.set([a[i] * 255, b[i] * 255, 0, 255], i * 4)
  const tex = new THREE.DataTexture(data, size, size)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

const SKY_COLOUR = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform sampler2D uNoise;
  uniform float uTime;
  vec3 skyColour(float up) {
    return mix(uHorizon, uZenith, 1.0 - exp(-max(up, 0.0) * 3.2));
  }
`

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    // Turn with the camera but never move, and sit behind everything else.
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }
`

const SKY_FRAGMENT = /* glsl */ `
  varying vec3 vDir;
  ${SKY_COLOUR}
  void main() {
    vec3 d = normalize(vDir);
    vec3 c = skyColour(d.y);
    float toSun = max(dot(d, uSunDir), 0.0);
    c += uSun * (pow(toSun, 10.0) * 0.10 + pow(toSun, 90.0) * 0.22);
    if (d.y > 0.01) {
      vec2 uv = d.xz / (d.y + 0.16) * 0.11 + uTime * vec2(0.0011, 0.0005);
      float n = texture2D(uNoise, uv).r * 0.72 + texture2D(uNoise, uv * 3.1 + 0.4).g * 0.28;
      float cover = smoothstep(0.5, 0.68, n) * smoothstep(0.02, 0.2, d.y);
      vec3 lit = mix(uHorizon, vec3(1.0), 0.72) + uSun * pow(toSun, 6.0) * 0.12;
      c = mix(c, lit, cover * 0.82);
    }
    c += uSun * smoothstep(0.99935, 0.9997, toSun) * 5.0;
    gl_FragColor = vec4(c, 1.0);
  }
`

const SEA_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const SEA_FRAGMENT = /* glsl */ `
  varying vec3 vWorld;
  uniform vec3 uDeep;
  uniform float uFog;
  ${SKY_COLOUR}
  void main() {
    vec3 toEye = cameraPosition - vWorld;
    float dist = length(toEye);
    vec3 v = toEye / dist;
    vec2 swell = texture2D(uNoise, vWorld.xz * 0.0045 + uTime * vec2(0.006, 0.003)).rg - 0.5;
    vec2 chop = texture2D(uNoise, vWorld.xz * 0.019 - uTime * vec2(0.007, 0.012)).gr - 0.5;
    vec2 tilt = swell * 0.32 + chop * 0.28;
    vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
    vec3 r = reflect(-v, n);
    float fresnel = 0.05 + 0.75 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 c = mix(uDeep * (0.85 + chop.x * 0.6), skyColour(r.y), fresnel);
    c += uSun * pow(max(dot(r, uSunDir), 0.0), 160.0) * 0.9;
    float fog = 1.0 - exp(-uFog * uFog * dist * dist);
    // Fully the horizon's colour before the water runs out, so sea and sky never show a seam.
    c = mix(c, uHorizon, max(fog, smoothstep(${(SEA_RADIUS * 0.5).toFixed(1)}, ${(SEA_RADIUS * 0.93).toFixed(1)}, dist)));
    gl_FragColor = vec4(c, 1.0);
  }
`

/** Everything past the edge of the map: sky, sun, clouds, sea, shore and hills. */
export class SkyAndSea {
  readonly group = new THREE.Group()
  private noise = noiseTexture()
  private uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSun: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uNoise: { value: this.noise },
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color() },
    uFog: { value: 0 }
  }
  private sky = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 24),
    new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false })
  )
  private sea = new THREE.Mesh(
    new THREE.CircleGeometry(SEA_RADIUS, 48).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SEA_VERTEX, fragmentShader: SEA_FRAGMENT })
  )
  private land = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }))

  constructor() {
    this.sky.frustumCulled = false
    this.sea.position.y = SEA_LEVEL
    // Buildings and land first, so the water and sky behind them are never shaded.
    this.sea.renderOrder = 1
    this.sky.renderOrder = 2
    this.land.receiveShadow = true
    this.group.add(this.land, this.sea, this.sky)
  }

  setTheme(t: WorldTheme): void {
    const u = this.uniforms
    u.uZenith.value.setHex(t.zenith)
    u.uHorizon.value.setHex(t.fog)
    u.uSun.value.setHex(t.sun.color)
    u.uSunDir.value.copy(sunDirection(t.sun.azimuth, t.sun.elevation))
    u.uDeep.value.setHex(t.zenith).lerp(new THREE.Color(0x0b5c70), 0.6).multiplyScalar(0.6)
    u.uFog.value = t.fogDensity
    this.land.geometry.dispose()
    this.land.geometry = buildLand(t.sea, t.ground === 'deck' ? 0 : 200, t.apron)
  }

  update(time: number, camera: THREE.Vector3): void {
    this.uniforms.uTime.value = time
    this.sea.position.set(camera.x, SEA_LEVEL, camera.z)
  }

  dispose(): void {
    this.noise.dispose()
    for (const m of [this.sky, this.sea, this.land]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
