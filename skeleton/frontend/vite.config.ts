import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_API_PROXY_TARGET')

  return {
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      port: Number('{{FRONTEND_PORT}}'),
      strictPort: true,
      proxy: {
        '/api': env.VITE_API_PROXY_TARGET?.trim() || 'http://127.0.0.1:{{BACKEND_PORT}}',
      },
    },
  }
})
