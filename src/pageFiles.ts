import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SITE_PAGES } from './sitePages'
import type { SitePage } from './sitePages'

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** The app's HTML with one page's title and description in it. */
export function describePage(html: string, page: Pick<SitePage, 'title' | 'description'>): string {
  const head = `<title>${escapeHtml(page.title)}</title>\n    <meta name="description" content="${escapeHtml(page.description)}">`
  return html.replace(/<title>.*<\/title>/, () => head)
}

/**
 * Give every page an HTML file of its own in the built site. GitHub Pages serves `about.html` at
 * `/about` with status 200. An address with no file gets 404.html and status 404, which keeps it out
 * of search results.
 */
export function writePageFiles(dist: string): void {
  const index = join(dist, 'index.html')
  const html = readFileSync(index, 'utf8')
  copyFileSync(index, join(dist, '404.html'))
  for (const page of SITE_PAGES) {
    writeFileSync(page.path === '/' ? index : join(dist, `${page.path.slice(1)}.html`), describePage(html, page))
  }
}
