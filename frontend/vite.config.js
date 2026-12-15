import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
      // The prompts MCP endpoint, so the Connect page's dev URL (this origin + /mcp) works.
      '/mcp': 'http://localhost:8000',
      // Sign in with Arceo (backend prompts/oauth.py): discovery + the OAuth endpoints.
      '/.well-known': 'http://localhost:8000',
      '^/(authorize|token|register|revoke)(\\?.*)?$': 'http://localhost:8000',
    },
  },
})
