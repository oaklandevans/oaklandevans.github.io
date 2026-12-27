// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..')
const read = (...path: string[]): string => readFileSync(join(ROOT, ...path), 'utf8').replace(/\r\n/g, '\n')

interface LockPackage {
  dev?: boolean
}

/** Every package the site depends on at run time, direct or not. */
function runtimePackages(): string[] {
  const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, LockPackage> }
  return Object.entries(lock.packages)
    .filter(([path, pkg]) => path !== '' && !pkg.dev)
    .map(([path]) => path)
}

describe('third-party notices', () => {
  // The build strips license comments, so public/third-party-notices.txt has to carry them.
  it("include every runtime package's full license text", () => {
    const notices = read('public', 'third-party-notices.txt')
    const missing = runtimePackages().filter((path) => {
      const file = readdirSync(join(ROOT, path)).find((f) => /^licen[sc]e/i.test(f))
      return !file || !notices.includes(read(path, file).trim())
    })
    expect(missing).toEqual([])
  })

  it('include the licenses of the Basis transcoder and Font Awesome', () => {
    const notices = read('public', 'third-party-notices.txt')
    expect(notices).toContain('Binomial LLC')
    expect(notices).toContain('Apache License')
    expect(notices).toContain('SIL OPEN FONT LICENSE')
  })
})
