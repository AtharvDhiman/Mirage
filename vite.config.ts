import { defineConfig } from 'vite'
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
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

// Workers resolve their runtime, language data and WASM relative to this directory.
// Serve the same closed list in development without rewriting their JavaScript.
const readerAssets = new Map(
  [
    'tools/vision/vision-worker.mjs',
    'node_modules/@huggingface/transformers/dist/transformers.min.js',
    'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs',
    'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm',
    'node_modules/tesseract.js/dist/worker.min.js',
    'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
    'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
    'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
    'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  ].map((source) => ['reader/' + basename(source), source] as const),
)

// Lens only loads Qwen3.5. Exclude the unrelated Mistral 3 auto-registration
// and exports which GitHub classifies as a credential in the npm browser build.
// Keep the installed package intact and check the pinned build before editing.
function lensTransformers(path: string) {
  const original = readFileSync(path, 'utf8')
  const result = original
    .replace(/\["mistral3","Mistral3\w+"\],/g, '')
    .replace(/Mistral3\w+:\(\)=>\w+,/g, '')
    .replace(/\w+ as Mistral3\w+,/g, '')
  if (
    result === original ||
    /Mistral3\w+/.test(result) ||
    !result.includes('Qwen3_5ForConditionalGeneration')
  ) {
    throw new Error('Review the Transformers.js browser exports before changing versions.')
  }
  return Buffer.from(result)
}

function readerNotices() {
  const notice = (path: string) => readFileSync('node_modules/' + path, 'utf8').trim()
  return [
    '## Mirage Lens browser reader',
    '### Apache License 2.0',
    'Transformers.js (Mirage removes unused Mistral 3 registration and exports), Tesseract.js, Tesseract.js Core and the Tesseract English trained data.',
    'wasm-feature-detect — Copyright 2017 Google Inc.',
    'idb-keyval — Copyright 2016, Jake Archibald.',
    notice('@huggingface/transformers/LICENSE'),
    '### MIT License',
    'ONNX Runtime Web — Copyright (c) Microsoft Corporation. All rights reserved.',
    '@tesseract.js-data/eng packaging by Balearica and jeromewu.',
    'buffer — Copyright (c) Feross Aboukhadijeh, and other contributors.',
    'bmp-js — Copyright (c) 2014 @丝刀口',
    'zlib.js — Copyright (c) 2012 imaya',
    'is-url and regenerator-runtime',
    notice('regenerator-runtime/LICENSE'),
    '### Tesseract.js bundled worker credits',
    notice('tesseract.js/dist/worker.min.js.LICENSE.txt'),
    // The prebuilt worker includes ieee754, but the npm package only ships its credit.
    '### ieee754 (BSD-3-Clause)',
    `Copyright 2008 Fair Oaks Labs, Inc.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`,
  ]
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
    {
      name: 'mirage-reader',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const path = request.url?.split('?', 1)[0]
          if (!path?.startsWith('/reader/')) return next()
          const source = readerAssets.get(path.slice(1))
          if (!source) {
            response.writeHead(404).end()
            return
          }
          if (request.method !== 'GET' && request.method !== 'HEAD') {
            response.writeHead(405, { Allow: 'GET, HEAD' }).end()
            return
          }
          const mime = source.endsWith('.wasm')
            ? 'application/wasm'
            : source.endsWith('.gz')
              ? 'application/gzip'
              : 'text/javascript; charset=utf-8'
          response.setHeader('Content-Type', mime)
          if (source.endsWith('/transformers.min.js')) {
            const runtime = lensTransformers(source)
            response.setHeader('Content-Length', runtime.length)
            response.setHeader('Cache-Control', 'no-cache')
            response.end(request.method === 'HEAD' ? undefined : runtime)
            return
          }
          response.setHeader('Content-Length', statSync(source).size)
          response.setHeader('Cache-Control', 'no-cache')
          if (request.method === 'HEAD') response.end()
          else createReadStream(source).on('error', next).pipe(response)
        })
      },
      generateBundle() {
        for (const [fileName, source] of readerAssets) {
          this.emitFile({
            type: 'asset',
            fileName,
            source: source.endsWith('/transformers.min.js')
              ? lensTransformers(source)
              : readFileSync(source),
          })
        }
      },
    },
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
            .concat(readerNotices())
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
