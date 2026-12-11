import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  base: mode === 'browser-demo' ? './' : '/',
  build: { outDir: mode === 'browser-demo' ? 'dist-browser' : 'dist' },
  plugins: [react(), tailwind()],
  server: {
    host: '127.0.0.1',
    proxy: { '/api': { target: `http://127.0.0.1:${process.env.FINPILOT_PORT || 8000}` } },
  },
}))
