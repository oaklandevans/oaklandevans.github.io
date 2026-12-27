import { describe, expect, it } from 'vitest'
import { targetRoom } from './createRenderer'
import { ULTRA_TARGET_BYTES } from './mrt'

const gpu = (limit?: number): Parameters<typeof targetRoom>[0] => ({
  requestAdapter: async () => ({ limits: { maxColorAttachmentBytesPerSample: limit } })
})

describe('targetRoom', () => {
  it('asks for what Ultra needs, and never for more than the device has', async () => {
    expect(await targetRoom(gpu(128))).toBe(ULTRA_TARGET_BYTES)
    expect(await targetRoom(gpu(32))).toBe(32)
  })

  it("settles for WebGPU's usual 32 when the device doesn't say", async () => {
    expect(await targetRoom(gpu())).toBe(32)
    expect(await targetRoom({ requestAdapter: async () => null })).toBe(32)
    expect(await targetRoom({ requestAdapter: async () => Promise.reject(new Error('lost')) })).toBe(32)
    expect(await targetRoom(undefined)).toBe(32)
  })
})
