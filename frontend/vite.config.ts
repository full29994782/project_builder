import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_API_PROXY_TARGET')

  return {
    plugins: [react()],
    // The generated app owns the shared management view. It needs no separate install in the builder.
    resolve: { dedupe: ['react', 'react-dom', 'lucide-react'] },
    server: {
      fs: { allow: [import.meta.dirname, resolve(import.meta.dirname, '../skeleton/frontend/src')] },
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': env.VITE_API_PROXY_TARGET?.trim() || 'http://127.0.0.1:8000',
      },
    },
  }
})
