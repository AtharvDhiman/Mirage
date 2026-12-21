import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { localServer } from './tools/arena/server'
let source = 'working-tree'
try {
  if (existsSync('.git'))
    source = execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
} catch {
  /* source archive */
}
export default defineConfig({
  root: 'apps/web',
  base: './',
  publicDir: false,
  plugins: [
    react(),
    {
      name: 'mirage-arena',
      configureServer(server) {
        server.middlewares.use(localServer)
      },
      configurePreviewServer(server) {
        server.middlewares.use(localServer)
      },
      generateBundle() {
        const file = 'solana/idl/mirage_arena.json'
        if (existsSync(file))
          this.emitFile({
            type: 'asset',
            fileName: 'mirage_arena.json',
            source: readFileSync(file),
          })
      },
    },
  ],
  define: {
    __REVISION__: JSON.stringify(source),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: '../../dist-arena',
    emptyOutDir: true,
    rollupOptions: { input: 'apps/web/arena.html' },
  },
  server: { host: '127.0.0.1', port: 4208, strictPort: true, fs: { allow: ['../..'] } },
  preview: { host: '127.0.0.1', port: 4209, strictPort: true },
})
