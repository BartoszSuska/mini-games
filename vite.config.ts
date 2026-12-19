import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'
import fs from 'fs'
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

// GitHub Pages has no file for app routes like /mini-games/literki, so refreshing such a
// page gave its 404. Pages serves 404.html for any missing path: make it a copy of the app's
// index.html, and the router then opens the page from the address.
function spaFallback404(): Plugin {
  return {
    name: 'spa-fallback-404',
    apply: 'build',
    writeBundle(options) {
      const outDir = options.dir ?? path.resolve(__dirname, 'dist')
      fs.copyFileSync(path.join(outDir, 'index.html'), path.join(outDir, '404.html'))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), redirectBaseWithoutSlash(), spaFallback404()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    }
  },
  base: BASE,
})
