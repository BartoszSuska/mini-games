import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'
import path from 'path'

const BASE = '/mini-games/'

// Vite only serves the app under the base path with its trailing slash, so
// http://localhost:5173/mini-games gave a 404. Redirect it to /mini-games/ instead
// (GitHub Pages does the same for the deployed site).
function redirectBaseWithoutSlash(): Plugin {
  const withoutSlash = BASE.slice(0, -1)
  const redirect: Connect.NextHandleFunction = (req, res, next) => {
    const [pathname, query] = (req.url ?? '').split('?')
    if (pathname === withoutSlash) {
      res.statusCode = 301
      res.setHeader('Location', BASE + (query ? `?${query}` : ''))
      res.end()
      return
    }
    next()
  }
  return {
    name: 'redirect-base-without-slash',
    configureServer(server) {
      server.middlewares.use(redirect)
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirect)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), redirectBaseWithoutSlash()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    }
  },
  base: BASE,
})
