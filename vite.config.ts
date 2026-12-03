import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [
    // TanStack Router plugin MUST come before React plugin
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('react-dom') || /node_modules[\\/]react[\\/]/.test(id)) {
            return 'react-vendor'
          }
          if (id.includes('@tanstack')) {
            return 'tanstack-vendor'
          }
          if (id.includes('@radix-ui')) {
            return 'radix-vendor'
          }
          if (id.includes('socket.io-client') || id.includes('engine.io-client')) {
            return 'socket-vendor'
          }
          return undefined
        },
      },
    },
  },
})
