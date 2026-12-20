import { defineConfig } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { execFileSync } from 'node:child_process'
let revision: string | null = null
try {
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  if (!git('status', '--porcelain', '--', 'packages', 'apps', 'contracts', 'package-lock.json'))
    revision = git('rev-parse', 'HEAD')
} catch {
  /* source archive */
}
/** A second entry for judges who only have a browser. Embed all local assets and notices. */
function standalone() {
  const read = (path: string) => readFileSync('dist/' + path, 'utf8')
  const data = (path: string, mime: string) =>
    'data:' + mime + ';base64,' + readFileSync('dist/' + path).toString('base64')
  const html = read('index.html')
  const jsPath = html.match(/src="\.\/(assets\/[\w-]+\.js)"/)?.[1]
  const cssPath = html.match(/href="\.\/(assets\/[\w-]+\.css)"/)?.[1]
  if (!jsPath || !cssPath) throw Error('Missing static entry files')
  const css = read(cssPath).replace(
    /url\(\.\/([\w-]+\.woff2)\)/g,
    (_match, name) => 'url(' + data('assets/' + name, 'font/woff2') + ')',
  )
  if (/url\((?!["']?data:)/.test(css)) throw Error('Unexpected external asset')
  const js = read(jsPath)
    .replace(/<\/script/gi, '<\\/script')
    .replace(/new URL\("([\w-]+\.png)",import\.meta\.url\)\.href/g, (_, name) =>
      JSON.stringify(data('assets/' + name, 'image/png')),
    )
  let body = html
    .replace(
      /<script type="module"[^>]*><\/script>/,
      () => '<script type="module">' + js + '</script>',
    )
    .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
  for (const name of ['mirage.svg', 'Inter-LICENSE.txt', 'Manrope-LICENSE.txt', 'NOTICES.md']) {
    body = body.replaceAll(
      './' + name,
      data(name, name.endsWith('svg') ? 'image/svg+xml' : 'text/plain'),
    )
  }
  writeFileSync('dist/Mirage.html', body)
}
export default defineConfig({
  root: 'apps/web',
  base: './',
  plugins: [
    react(),
    { name: 'mirage-offline', apply: 'build', closeBundle: standalone },
    {
      name: 'mirage-notices',
      generateBundle() {
        // Emit only the app assets. Old illustration caches can remain on disk.
        for (const fileName of ['mirage.svg', 'Inter-LICENSE.txt', 'Manrope-LICENSE.txt']) {
          this.emitFile({
            type: 'asset',
            fileName,
            source: readFileSync('apps/web/public/' + fileName),
          })
        }
        this.emitFile({
          type: 'asset',
          fileName: 'NOTICES.md',
          source: [
            'docs/NOTICES.md',
            'node_modules/@fontsource-variable/exo-2/LICENSE',
            'node_modules/three/LICENSE',
            'node_modules/lenis/LICENSE',
          ]
            .map((path) => readFileSync(path, 'utf8'))
            .join('\n\n'),
        })
      },
    },
  ],
  define: { __REVISION__: JSON.stringify(revision) },
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    copyPublicDir: false,
    chunkSizeWarningLimit: 1450,
  },
  server: { host: '127.0.0.1', fs: { allow: ['../..'] } },
  preview: { host: '127.0.0.1' },
})
