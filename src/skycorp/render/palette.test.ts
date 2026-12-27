import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { HUD } from './palette'

const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lum = (c: number[]): number => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const { backing, backingAlpha, ...text } = HUD

it('keeps every HUD colour readable on its backing over a white sky', () => {
  const bg = lum(rgb(backing).map((v) => v * backingAlpha + 255 * (1 - backingAlpha)))
  for (const [name, hex] of Object.entries(text)) expect((lum(rgb(hex)) + 0.05) / (bg + 0.05), name).toBeGreaterThanOrEqual(4.5)
})

it('uses the same colours in the stylesheet', () => {
  const css = readFileSync('src/styles/SkyCorp.css', 'utf8')
  for (const [name, hex] of Object.entries(text)) expect(css).toContain(`--sc-${name}: ${hex};`)
})
