// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(__dirname, '..', '..')
const PUBLIC = join(ROOT, 'public', 'eagle')
const MIB = 1024 * 1024

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

const files = (): string[] => walk(PUBLIC).filter((p) => !p.endsWith('.DS_Store'))

describe('Eagle Canyon assets', () => {
  it('stay within the 13.5 MiB download budget', () => {
    const total = files().reduce((sum, p) => sum + statSync(p).size, 0)
    expect(total / MIB).toBeLessThanOrEqual(13.5)
  })

  it('are all listed in CREDITS.md', () => {
    const credits = readFileSync(join(PUBLIC, 'CREDITS.md'), 'utf8')
    const missing = files()
      .map((p) => relative(PUBLIC, p).split('\\').join('/'))
      .filter((p) => p !== 'CREDITS.md' && !credits.includes(p))
    expect(missing).toEqual([])
  })

  it("ship three.js's own Basis transcoder, unchanged", () => {
    const lib = join(ROOT, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'basis')
    for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
      expect(readFileSync(join(PUBLIC, 'basis', f)).equals(readFileSync(join(lib, f)))).toBe(true)
    }
  })

  it('include all 18 textures: colour at 1k and 2k for 6 materials, normal and ARM at 1k for rock, grass and bark', () => {
    const expected = [
      ...['rock', 'grass', 'forestfloor', 'scree', 'snow', 'bark'].flatMap((m) => [`${m}_color_1k.ktx2`, `${m}_color_2k.ktx2`]),
      ...['rock', 'grass', 'bark'].flatMap((m) => [`${m}_normal_1k.ktx2`, `${m}_arm_1k.ktx2`])
    ]
    expect(expected.filter((name) => !existsSync(join(PUBLIC, 'textures', name)))).toEqual([])
    expect(readdirSync(join(PUBLIC, 'textures')).filter((f) => f.endsWith('.ktx2')).sort()).toEqual([...expected].sort())
  })
})
