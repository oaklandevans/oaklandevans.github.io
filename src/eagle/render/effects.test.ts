import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Scene } from 'three/webgpu'
import type { MRTNode, RenderTarget, Vector2, WebGPURenderer } from 'three/webgpu'
import { PRESETS, applyReduceMotion } from './quality'
import { buildPipeline, buildPlainPipeline, unsupportedEffects, wantedEffects } from './effects'
import { TARGET_BYTES, ULTRA_TARGET_BYTES, keepSurfaceTargets } from './mrt'

describe('wantedEffects', () => {
  it('follows the quality table', () => {
    expect([...wantedEffects(PRESETS.low, new Set())].sort()).toEqual(['bloom', 'traa'])
    expect([...wantedEffects(PRESETS.medium, new Set())].sort()).toEqual(['ao', 'bloom', 'motionBlur', 'traa'])
    expect([...wantedEffects(PRESETS.high, new Set())].sort()).toEqual(['ao', 'bloom', 'motionBlur', 'ssr', 'traa'])
    expect([...wantedEffects(PRESETS.ultra, new Set())].sort()).toEqual(['ao', 'bloom', 'motionBlur', 'ssgi', 'ssr', 'traa'])
  })

  it('leaves out effects that failed on this device', () => {
    expect(wantedEffects(PRESETS.ultra, new Set(['ssr', 'ssgi'])).has('ssr')).toBe(false)
  })

  it('reduce motion removes the dive blur', () => {
    expect(wantedEffects(applyReduceMotion(PRESETS.high, true), new Set()).has('motionBlur')).toBe(false)
  })
})

describe('warm-up', () => {
  /** Stands in for the renderer, and notes what the scene's shaders would write to when they're compiled. */
  function fakeRenderer(): { renderer: WebGPURenderer; compiled: { outputs: string[]; targets: string[] }[] } {
    const compiled: { outputs: string[]; targets: string[] }[] = []
    let target: RenderTarget | null = null
    let outputs: MRTNode | null = null
    const renderer = {
      samples: 0,
      contextNode: null,
      getRenderTarget: () => target,
      setRenderTarget: (t: RenderTarget | null) => void (target = t),
      getMRT: () => outputs,
      setMRT: (m: MRTNode | null) => void (outputs = m),
      getPixelRatio: () => 1,
      getDrawingBufferSize: (v: Vector2) => v.set(300, 150),
      compileAsync: async () => {
        compiled.push({ outputs: Object.keys(outputs?.outputNodes ?? {}), targets: (target?.textures ?? []).map((t) => t.name) })
      }
    }
    return { renderer: renderer as unknown as WebGPURenderer, compiled }
  }

  it('compiles the scene for the targets the frame draws to', async () => {
    const { renderer, compiled } = fakeRenderer()
    await buildPipeline(renderer, new Scene(), new PerspectiveCamera(), PRESETS.high).compile()
    expect(compiled).toHaveLength(1)
    expect(compiled[0].targets.sort()).toEqual(['metalrough', 'normal', 'output', 'velocity'])
    expect(compiled[0].outputs).toEqual(expect.arrayContaining(compiled[0].targets))
    expect(renderer.getMRT()).toBeNull()
    expect(renderer.getRenderTarget()).toBeNull()
  })

  it('fits the targets in the room the device gives, without bounce light if it has to', async () => {
    for (const room of [ULTRA_TARGET_BYTES, 32]) {
      const { renderer, compiled } = fakeRenderer()
      const missing = new Set(unsupportedEffects('webgpu', room))
      const p = buildPipeline(renderer, new Scene(), new PerspectiveCamera(), PRESETS.ultra, missing)
      await p.compile()
      expect(compiled[0].targets.length * TARGET_BYTES).toBeLessThanOrEqual(room)
      expect(p.effects.has('ssgi')).toBe(room === ULTRA_TARGET_BYTES)
      expect(p.effects.has('ssr')).toBe(true)
    }
    expect(unsupportedEffects('webgl2', 0)).toEqual(['ssr'])
  })

  it('still gives see-through materials a colour to write when every effect is off', async () => {
    const { renderer, compiled } = fakeRenderer()
    const plain = buildPlainPipeline(renderer, new Scene(), new PerspectiveCamera())
    await plain.compile()
    expect(plain.effects.size).toBe(0)
    expect(compiled).toEqual([{ outputs: ['output'], targets: ['output'] }])
    // On its own, a see-through material's list has no colour, which is an empty shader.
    expect(keepSurfaceTargets().has('output')).toBe(false)
  })
})
