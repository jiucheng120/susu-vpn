import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './', // Electron file:// 加载需要相对路径
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
