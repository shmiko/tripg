import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  // classic.html keeps the previous planner available beside the new design.
  build: {
    rollupOptions: { input: ['index.html', 'classic.html'] },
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
