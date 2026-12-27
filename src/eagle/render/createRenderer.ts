import { WebGPURenderer } from 'three/webgpu'
import type { Backend } from './backend'
import { ULTRA_TARGET_BYTES } from './mrt'

export type { Backend } from './backend'

/** True when this browser can run WebGPU or, failing that, WebGL 2. */
export function canRender(): boolean {
  if (typeof navigator !== 'undefined' && (navigator as Navigator & { gpu?: unknown }).gpu) return true
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

/** The one part of WebGPU's `navigator.gpu` used here. */
interface Gpu {
  requestAdapter(o: { featureLevel: string }): Promise<{ limits: { maxColorAttachmentBytesPerSample?: number } } | null>
}

/**
 * How many bytes per pixel a frame can write to its targets here, up to what Ultra needs. WebGPU gives
 * a page 32 unless it asks for more, and refuses a page that asks for more than the device has.
 */
export async function targetRoom(gpu: Gpu | undefined): Promise<number> {
  const adapter = await gpu?.requestAdapter({ featureLevel: 'compatibility' }).catch(() => null) // as Three asks
  return Math.min(ULTRA_TARGET_BYTES, adapter?.limits.maxColorAttachmentBytesPerSample ?? 32)
}

/** A WebGPU renderer, which falls back to WebGL 2 by itself when WebGPU isn't available. */
export async function createRenderer(
  canvas: HTMLCanvasElement,
  opts: { forceWebGL: boolean }
): Promise<{ renderer: WebGPURenderer; backend: Backend; room: number }> {
  const room = await targetRoom(opts.forceWebGL ? undefined : (navigator as Navigator & { gpu?: Gpu }).gpu)
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: opts.forceWebGL, requiredLimits: { maxColorAttachmentBytesPerSample: room } })
  await renderer.init()
  const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true ? 'webgpu' : 'webgl2'
  return { renderer, backend, room }
}
