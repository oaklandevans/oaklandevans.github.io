import { mrt, vec4 } from 'three/tsl'

/** The extra render targets the effects read: surface normals, metal/roughness and surface colour. */
export const SURFACE_TARGETS = ['normal', 'metalrough', 'diffuse'] as const

/** What WebGPU counts for each pixel of one target. The 8-bit targets cost as much as the half-float ones. */
export const TARGET_BYTES = 8
/** Ultra draws to colour, velocity and all the surface targets at once. */
export const ULTRA_TARGET_BYTES = (2 + SURFACE_TARGETS.length) * TARGET_BYTES

/**
 * For transparent materials (clouds, waterfall sheets, spray, mist). The effects pipeline blends the
 * surface targets by each material's own blending, so writing alpha 0 here leaves the opaque surface
 * behind in place. Without it a cloud would replace the wall's normal and roughness, and the
 * screen-space effects would shade it as a solid mirror.
 *
 * Three adds these to the pass's own list, which is where colour comes from. Drawn or compiled
 * outside a pass, the material has no colour to write, and its shader is empty and fails.
 */
export function keepSurfaceTargets() {
  return mrt(Object.fromEntries(SURFACE_TARGETS.map((name) => [name, vec4(0, 0, 0, 0)])))
}
