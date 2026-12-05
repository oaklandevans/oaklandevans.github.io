import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { copyFileSync, writeFileSync } from 'fs'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'create-nojekyll',
      closeBundle() {
        writeFileSync('dist/.nojekyll', '')
        // GitHub Pages serves 404.html for unknown paths; making it the SPA shell lets
        // direct links like /sky-warden load the app and React Router take over.
        copyFileSync('dist/index.html', 'dist/404.html')
      }
    }
  ],
  base: '/',
  build: {
    outDir: 'dist'
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setupTests.ts']
  }
})

