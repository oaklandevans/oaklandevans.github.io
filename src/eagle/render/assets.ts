import { RepeatWrapping } from 'three/webgpu'
import type { Texture, WebGPURenderer } from 'three/webgpu'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'

export type Material = 'rock' | 'grass' | 'forestfloor' | 'scree' | 'snow' | 'bark'
export const MATERIALS: readonly Material[] = ['rock', 'grass', 'forestfloor', 'scree', 'snow', 'bark']

/** Materials with their own normal and ARM maps; the others borrow (see scripts/eagle-textures.sh). */
export const SURFACE_MAPS: readonly Material[] = ['rock', 'grass', 'bark']

/**
 * Colour comes at 1k or 2k; normal (X in .r, Y in .a) and ARM (R = AO, G = roughness) at 1k, for
 * SURFACE_MAPS only.
 */
export type TerrainTextures = Record<Material, { color: Texture; normal?: Texture; arm?: Texture }>

const BASE = `${import.meta.env.BASE_URL}eagle/`
const loaders = new WeakMap<WebGPURenderer, KTX2Loader>()

function loaderFor(renderer: WebGPURenderer): KTX2Loader {
  let l = loaders.get(renderer)
  if (!l) {
    l = new KTX2Loader().setTranscoderPath(`${BASE}basis/`).detectSupport(renderer)
    loaders.set(renderer, l)
  }
  return l
}

/**
 * Load every material's textures. Pass `previous` to fetch only the colour maps at the new
 * resolution and keep its normal and ARM maps.
 */
export async function loadTerrainTextures(
  renderer: WebGPURenderer,
  res: '1k' | '2k',
  onProgress: (f: number) => void,
  previous?: TerrainTextures
): Promise<TerrainTextures> {
  const loader = loaderFor(renderer)
  const jobs: { m: Material; map: 'color' | 'normal' | 'arm'; file: string }[] = []
  for (const m of MATERIALS) {
    jobs.push({ m, map: 'color', file: `${m}_color_${res}` })
    if (!previous && SURFACE_MAPS.includes(m)) jobs.push({ m, map: 'normal', file: `${m}_normal_1k` }, { m, map: 'arm', file: `${m}_arm_1k` })
  }
  let done = 0
  onProgress(0)
  const loaded = await Promise.all(
    jobs.map(async (j) => {
      const tex = await loader.loadAsync(`${BASE}textures/${j.file}.ktx2`)
      tex.wrapS = RepeatWrapping
      tex.wrapT = RepeatWrapping
      tex.anisotropy = 8
      tex.name = j.file
      onProgress(++done / jobs.length)
      return { ...j, tex }
    })
  )
  const out = {} as TerrainTextures
  for (const m of MATERIALS) {
    const p = previous?.[m]
    out[m] = { color: p?.color as Texture, normal: p?.normal, arm: p?.arm }
  }
  for (const j of loaded) out[j.m][j.map] = j.tex
  return out
}

export function disposeTextures(t: TerrainTextures, keep?: TerrainTextures): void {
  for (const m of MATERIALS) {
    for (const map of ['color', 'normal', 'arm'] as const) if (t[m][map] !== keep?.[m][map]) t[m][map]?.dispose()
  }
}
