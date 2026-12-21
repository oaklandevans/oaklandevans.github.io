import { WebGPURenderer } from 'three/webgpu'
import type { Backend } from './backend'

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

/** A WebGPU renderer, which falls back to WebGL 2 by itself when WebGPU isn't available. */
export async function createRenderer(canvas: HTMLCanvasElement, opts: { forceWebGL: boolean }): Promise<{ renderer: WebGPURenderer; backend: Backend }> {
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: opts.forceWebGL })
  await renderer.init()
  const backend: Backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true ? 'webgpu' : 'webgl2'
  return { renderer, backend }
}
