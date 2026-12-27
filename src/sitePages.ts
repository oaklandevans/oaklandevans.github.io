export interface SitePage {
  path: string
  /** Shown on the browser tab and as the heading of a search result. */
  title: string
  /** The text a search result shows under the title. */
  description: string
}

/** Every page of the site. The app draws them, and the build writes an HTML file for each. */
export const SITE_PAGES = [
  {
    path: '/',
    title: 'Oakland Evans - Projects',
    description: 'Browser games and tools by Oakland Evans: Eagle Canyon, Sky Corp and the Key Type typing trainer.'
  },
  {
    path: '/keytype',
    title: 'Key Type - Oakland Evans',
    description: 'A typing trainer with an on-screen keyboard and real-time finger positioning guides.'
  },
  {
    path: '/sky-corp',
    title: 'Sky Corp - Oakland Evans',
    description: 'A 3D flight action campaign of 30 missions that plays in your browser, with keyboard, Bluetooth controller or touch.'
  },
  {
    path: '/eagle-canyon',
    title: 'Eagle Canyon - Oakland Evans',
    description: 'Fly a golden eagle through mountain canyons, forests, waterfalls and power lines, in a 5-minute run that plays in your browser.'
  },
  {
    path: '/about',
    title: 'About - Oakland Evans',
    description: 'About Oakland Evans and the technologies used in these projects.'
  }
] as const satisfies readonly SitePage[]

export type SitePath = (typeof SITE_PAGES)[number]['path']
