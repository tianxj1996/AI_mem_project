import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Frontend for IERAgent Phase 1 — Three.js scene viewer.
// Dev server proxies /api/* to the FastAPI backend (see src/ieragent/api/app.py).
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
  },
})
