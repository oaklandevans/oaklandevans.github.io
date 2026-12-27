// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describePage, writePageFiles } from './pageFiles'
import { SITE_PAGES } from './sitePages'

const TEMPLATE = join(__dirname, '..', 'index.html')

describe('page files', () => {
  let dist: string
  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'pages-'))
    copyFileSync(TEMPLATE, join(dist, 'index.html'))
    writePageFiles(dist)
  })
  afterEach(() => rmSync(dist, { recursive: true }))

  const read = (file: string): string => readFileSync(join(dist, file), 'utf8')

  it('gives every page a file, so GitHub Pages answers 200 at its address', () => {
    expect(readdirSync(dist).sort()).toEqual(['404.html', 'about.html', 'eagle-canyon.html', 'index.html', 'keytype.html', 'sky-corp.html'])
  })

  it("puts each page's own title and description in its file, and still loads the app", () => {
    for (const { path, title, description } of SITE_PAGES) {
      const html = read(path === '/' ? 'index.html' : `${path.slice(1)}.html`)
      expect(html.match(/<title>.*<\/title>/g)).toEqual([`<title>${title}</title>`])
      expect(html).toContain(`<meta name="description" content="${description}">`)
      expect(html).toContain('<script type="module"')
    }
    expect(new Set(SITE_PAGES.map((p) => p.title)).size).toBe(SITE_PAGES.length)
  })

  it('keeps the plain page for addresses that do not exist', () => {
    expect(read('404.html')).toBe(readFileSync(TEMPLATE, 'utf8'))
  })

  it('escapes characters that mean something in HTML', () => {
    const html = describePage('<title>x</title>', { title: 'A & B', description: 'Say "hi" for $& <now>' })
    expect(html).toContain('<title>A &amp; B</title>')
    expect(html).toContain('content="Say &quot;hi&quot; for $&amp; &lt;now>"')
  })
})
