import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { rmSync, writeFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// PREVIEW=1 builds the Claude artifact preview: relative paths, no service worker.
const preview = process.env.PREVIEW === '1'

const buildId = String(Date.now())

export default defineConfig({
  base: preview ? './' : (process.env.BASE_PATH ?? '/'),
  define: { 'import.meta.env.VITE_PREVIEW': JSON.stringify(preview ? '1' : ''), __BUILD_ID__: JSON.stringify(buildId), __APP_BUILD__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
  // Main bundle is ~605 kB (~191 kB gzipped, with Radix for shadcn sheets), loaded once and cached offline, so the 500 kB warning is noise here.
  build: { chunkSizeWarningLimit: 650, ...(preview ? { outDir: 'dist-preview', /* one script, so a preview update is 2 or 3 files */ rolldownOptions: { output: { codeSplitting: false } } } : {}) },
  plugins: [
    // Mark: public/personal/ (owner's photo) is gitignored; if a public build runs where it exists, drop it anyway.
    process.env.VITE_PUBLIC_BUILD === '1' && { name: 'drop-personal', apply: 'build', closeBundle() { rmSync(preview ? 'dist-preview/personal' : 'dist/personal', { recursive: true, force: true }) } },
    !preview && { name: 'version-json', apply: 'build', closeBundle() { writeFileSync('dist/version.json', JSON.stringify({ id: buildId })) } },
    react(),
    tailwindcss(),
    !preview && VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Garage',
        short_name: 'Garage',
        description: 'Tools, vehicles and jobs in one calm place. Works offline.',
        theme_color: '#000000', // Anya S8: matches the Night themes
        background_color: '#000000',
        display: 'standalone',
        start_url: process.env.BASE_PATH ?? '/',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'], navigateFallbackDenylist: [/version\.json/] },
    }),
  ],
})
