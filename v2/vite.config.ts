import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Rutas relativas: el mismo dist/ sirve en GitHub Pages, en /v2/ o en local.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 800 },
})
