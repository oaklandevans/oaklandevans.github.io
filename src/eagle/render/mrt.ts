import { mrt, vec4 } from 'three/tsl'

/** The extra render targets the effects read: surface normals, metal/roughness and surface colour. */
export const SURFACE_TARGETS = ['normal', 'metalrough', 'diffuse'] as const

/**
 * For transparent materials (clouds, waterfall sheets, spray, mist). The effects pipeline blends the
 * surface targets by each material's own blending, so writing alpha 0 here leaves the opaque surface
 * behind in place. Without it a cloud would replace the wall's normal and roughness, and the
 * screen-space effects would shade it as a solid mirror.
 */
export function keepSurfaceTargets() {
  return mrt(Object.fromEntries(SURFACE_TARGETS.map((name) => [name, vec4(0, 0, 0, 0)])))
}
