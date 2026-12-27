import { BlendMode, MaterialBlending, RenderPipeline, UnsignedByteType } from 'three/webgpu'
import type { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu'
import {
  blendColor,
  diffuseColor,
  float,
  luminance,
  convertToTexture,
  metalness,
  mrt,
  normalView,
  output,
  packNormalToRGB,
  pass,
  roughness,
  sample,
  smoothstep,
  uniform,
  unpackRGBToNormal,
  vec2,
  vec3,
  vec4,
  velocity
} from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { ssgi } from 'three/addons/tsl/display/SSGINode.js'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'
import { traa } from 'three/addons/tsl/display/TRAANode.js'
import type { QualitySettings } from './quality'
import type { Backend } from './backend'
import { SURFACE_TARGETS, ULTRA_TARGET_BYTES } from './mrt'

export type Effect = 'ao' | 'ssgi' | 'ssr' | 'motionBlur' | 'bloom' | 'traa'

/**
 * Bloom works on linear HDR colour, where the whole sky is well above 1; a threshold of 0.9 would
 * glow everything. This lets only the sun, its glints on water and the brightest spray bloom.
 */
const BLOOM = { strength: 0.18, radius: 0.1, threshold: 6 }
/** Brightest reflection SSR may add, in linear units (the sun disc is far brighter). */
const SSR_MAX = 30
/** How much of SSGI's bounce light is added. */
const GI_STRENGTH = 0.35
/** Motion blur only shows in fast dives: velocity is scaled by this, 0 below 40 m/s, full at 56 m/s. */
const BLUR_FROM_MS = 40
const BLUR_FULL_MS = 56

export interface Pipeline {
  pipeline: RenderPipeline
  /** The effects actually in this pipeline. */
  effects: ReadonlySet<Effect>
  /** Tell the pipeline how fast the eagle is going (for the dive blur). */
  setSpeed(ms: number): void
  /** Get the scene's shaders ready before the first frame, for the targets this pipeline draws to. */
  compile(): Promise<void>
  dispose(): void
}

/** Effects that can't work here, whatever the quality. `room` is the bytes per pixel the device lets a frame write. */
export function unsupportedEffects(backend: Backend, room: number): Effect[] {
  // On the WebGL 2 fallback SSR leaves black specks on rippled water (seen in testing); the water
  // there keeps its sky reflection without it.
  if (backend === 'webgl2') return ['ssr']
  // SSGI needs a fifth target. Without room for it, WebGPU rejects the frame and the screen stays black.
  return room < ULTRA_TARGET_BYTES ? ['ssgi'] : []
}

/** Which effects the quality settings ask for, less any that failed on this device. */
export function wantedEffects(q: QualitySettings, broken: ReadonlySet<Effect>): Set<Effect> {
  const want = new Set<Effect>(['bloom', 'traa'])
  if (q.ao) want.add('ao')
  if (q.ssgi) want.add('ssgi')
  if (q.ssr) want.add('ssr')
  if (q.motionBlur) want.add('motionBlur')
  for (const e of broken) want.delete(e)
  return want
}

/**
 * The frame, start to finish: the scene into colour, normals, material and velocity targets; then
 * ambient occlusion, indirect light, reflections, bloom and the dive blur as the quality asks; then
 * temporal anti-aliasing. Tone mapping (AgX) is applied once at the end by the pipeline.
 */
export function buildPipeline(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, q: QualitySettings, broken: ReadonlySet<Effect> = new Set()): Pipeline {
  const effects = wantedEffects(q, broken)
  const scenePass = pass(scene, camera)
  const targets = mrt({
    output,
    normal: packNormalToRGB(normalView),
    metalrough: vec2(metalness, roughness),
    velocity,
    // SSGI scales indirect light by the surface colour, so it needs that too; only Ultra pays for it.
    ...(effects.has('ssgi') ? { diffuse: diffuseColor } : {})
  })
  // Surface targets blend as each material does: opaque surfaces overwrite them, and transparent
  // ones (see keepSurfaceTargets) leave the surface behind them in place.
  for (const name of SURFACE_TARGETS) targets.setBlendMode(name, new BlendMode(MaterialBlending))
  scenePass.setMRT(targets)
  // Normals and material fit in 8 bits, which halves their bandwidth.
  scenePass.getTexture('normal').type = UnsignedByteType
  scenePass.getTexture('metalrough').type = UnsignedByteType
  const color = scenePass.getTextureNode('output')
  const depth = scenePass.getTextureNode('depth')
  const normalTex = scenePass.getTextureNode('normal')
  const mr = scenePass.getTextureNode('metalrough')
  const vel = scenePass.getTextureNode('velocity')
  const normal = sample((uv) => unpackRGBToNormal(normalTex.sample(uv).rgb))

  const disposables: { dispose(): void }[] = []
  let rgb = color.rgb

  if (effects.has('ssgi')) {
    // SSGI brings its own occlusion in alpha, so it replaces GTAO when on.
    const gi = ssgi(color, depth, normal, camera)
    gi.sliceCount.value = 2
    gi.stepCount.value = 8
    disposables.push(gi)
    const diffuse = scenePass.getTextureNode('diffuse')
    // The sky is very bright in linear light, so bounce light from it is scaled down to stay subtle.
    rgb = rgb.mul(gi.a).add(diffuse.rgb.mul(gi.rgb).mul(GI_STRENGTH))
  } else if (effects.has('ao')) {
    const aoPass = ao(depth, normal, camera)
    aoPass.resolutionScale = 0.5
    disposables.push(aoPass)
    rgb = rgb.mul(aoPass.getTextureNode().r)
  }

  if (effects.has('ssr')) {
    const base = vec4(rgb, color.a)
    // SSR reads the frame around each pixel, so it needs it as a texture.
    const r = ssr(convertToTexture(base), depth, normal, {
      // Only smooth surfaces (the water) get screen-space reflections: the node reflects what it
      // takes for metal, so smoothness stands in for metalness. Rough rock is lit by the sky instead.
      metalnessNode: float(1).sub(smoothstep(0.12, 0.3, mr.g)),
      roughnessNode: mr.g,
      camera
    })
    r.resolutionScale = 0.5
    disposables.push(r)
    // Rays that come back black (misses, or off the edge of the frame) are dropped, so the sky
    // reflection the water already has shows there instead of dark specks.
    // Reflections of the sun disc are bright enough to overflow half-float targets to infinity,
    // which TRAA then turns into black specks; clamp them. Rays that come back black (misses) are
    // dropped, so the sky reflection the water already has shows there instead.
    const refl = r.rgb.min(vec3(SSR_MAX))
    const trust = r.a.mul(smoothstep(0.01, 0.05, luminance(refl)))
    rgb = blendColor(base, vec4(refl, trust)).rgb
  }

  let out = vec4(rgb, color.a)
  if (effects.has('bloom')) {
    const b = bloom(out, BLOOM.strength, BLOOM.radius, BLOOM.threshold)
    disposables.push(b)
    out = vec4(out.rgb.add(b.rgb), out.a)
  }

  const blurAmount = uniform(0)
  // Motion blur samples its input around each pixel, so it needs the frame so far as a texture.
  if (effects.has('motionBlur')) out = motionBlur(convertToTexture(out), vel.mul(blurAmount)) as typeof out

  let final = out
  if (effects.has('traa')) {
    const t = traa(out, depth, vel, camera)
    disposables.push(t)
    final = t as unknown as typeof out
  }

  const pipeline = new RenderPipeline(renderer, final)
  return {
    pipeline,
    effects,
    setSpeed(ms: number): void {
      blurAmount.value = Math.max(0, Math.min(1, (ms - BLUR_FROM_MS) / (BLUR_FULL_MS - BLUR_FROM_MS)))
    },
    compile: () => scenePass.compileAsync(renderer),
    dispose(): void {
      for (const d of disposables) d.dispose()
      scenePass.dispose()
      pipeline.dispose()
    }
  }
}

/**
 * The scene alone, for a device where every effect failed. It still goes through a pass, because
 * see-through materials (see keepSurfaceTargets) only draw when something says where colour goes.
 */
export function buildPlainPipeline(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera): Pipeline {
  const scenePass = pass(scene, camera)
  scenePass.setMRT(mrt({ output }))
  const pipeline = new RenderPipeline(renderer, scenePass)
  return {
    pipeline,
    effects: new Set(),
    setSpeed: () => undefined,
    compile: () => scenePass.compileAsync(renderer),
    dispose(): void {
      scenePass.dispose()
      pipeline.dispose()
    }
  }
}
