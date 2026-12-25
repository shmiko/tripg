import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  // concept.html previews the day line design beside the current planner.
  build: {
    rollupOptions: { input: ['index.html', 'concept.html'] },
    // The server's content policy only allows fonts loaded as files.
    assetsInlineLimit: 0,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
    },
  },
})
