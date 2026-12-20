import { execFile, fork } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { parseEnv } from 'node:util'
import { WebSocket, WebSocketServer } from 'ws'

const host = '127.0.0.1'
const dist = new URL('../../dist/', import.meta.url)
const envFile = new URL('../../.env.local', import.meta.url)
const pages = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['mirage.svg', 'image/svg+xml'],
  ['NOTICES.md', 'text/plain; charset=utf-8'],
  ['Manrope-LICENSE.txt', 'text/plain; charset=utf-8'],
  ['Inter-LICENSE.txt', 'text/plain; charset=utf-8'],
])
const assets = { js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png' }
function key() {
  const local = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}
  if ((process.env.MIRAGE_PRESAGE_FREE ?? local.MIRAGE_PRESAGE_FREE) !== 'yes') return
  return (process.env.PRESAGE_API_KEY ?? local.PRESAGE_API_KEY)?.trim()
}

// Give native code and the URL opener system paths only.
function systemPaths() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(PATH|SystemRoot|WINDIR|USERPROFILE|HOME|LOCALAPPDATA|APPDATA|TMP|TEMP|TMPDIR|XDG_CACHE_HOME|XDG_RUNTIME_DIR|DISPLAY|WAYLAND_DISPLAY)$/i.test(
        k,
      ),
    ),
  )
}

function launch() {
  // The key travels to the camera over private IPC.
  return fork(new URL('./capture.mjs', import.meta.url), [], {
    env: systemPaths(),
    execArgv: [],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    windowsHide: true,
  })
}

// Tests supply a fake camera process. No client input selects a device,
// duration, credentials, requested metrics, or native executable.
export function createBridge({ getKey = key, spawn = launch, limit = 90_000 } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256, perMessageDeflate: false })
  let session
  // Short-lived, local verification only. Never retain a rate, image, key or SDK message.
  let check = null
  const server = createServer(async (req, res) => {
    if (
      req.headers.host !== host + ':' + req.socket.localPort ||
      !['GET', 'HEAD'].includes(req.method)
    ) {
      res.writeHead(403).end()
      return
    }
    const url = req.url.split('?')[0]
    if (
      req.url === '/pulse-check' &&
      req.headers['x-mirage-check'] === '1' &&
      (!req.headers.origin || req.headers.origin === 'http://' + req.headers.host)
    ) {
      let configured = false
      try {
        configured = Boolean(getKey())
      } catch {
        /* unavailable */
      }
      res
        .writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'X-Content-Type-Options': 'nosniff',
        })
        .end(JSON.stringify({ configured, active: Boolean(session), check }))
      return
    }
    const path = url === '/' ? 'index.html' : url.slice(1)
    const asset = /^assets\/[A-Za-z0-9_-]+\.(js|css|woff2|png)$/.exec(path)
    const mime = asset ? assets[asset[1]] : pages.get(path)
    if (!mime || !url.startsWith('/')) {
      res.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(new URL(path, dist))
      res
        .writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Permissions-Policy': 'camera=(), microphone=()',
        })
        .end(req.method === 'GET' ? data : undefined)
    } catch {
      res.writeHead(404).end('Build Mirage from the project root with npm run build.')
    }
  })
  server.on('upgrade', (req, socket, head) => {
    const authority = host + ':' + socket.localPort
    if (
      req.method !== 'GET' ||
      req.url !== '/pulse' ||
      req.headers.host !== authority ||
      req.headers.origin !== 'http://' + authority ||
      socket.remoteAddress !== host
    ) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, connect)
  })
  function connect(ws) {
    let child,
      ending = false,
      run = null
    const consentTimer = setTimeout(() => stop(), 10_000)
    let deadline, drain, force
    function send(msg) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
    }
    function ended() {
      clearTimeout(consentTimer)
      clearTimeout(deadline)
      clearTimeout(drain)
      clearTimeout(force)
      if (session === stop) {
        session = undefined
        if (!ending) run.failed = true
        setTimeout(() => {
          if (check === run) check = null
        }, 120_000).unref()
      }
      if (!ending) send({ type: 'error', message: 'Camera session ended unexpectedly.' })
      ending = true
      send({ type: 'stopped' })
      ws.close()
    }
    function stop(reason) {
      if (ending) return
      ending = true
      if (reason && run) run.failed = true
      if (reason) send({ type: 'error', message: reason })
      if (!child) return ended()
      if (child.connected) child.send({ type: 'stop' })
      force = setTimeout(() => child.kill('SIGKILL'), 3000)
    }
    ws.on('close', () => stop())
    ws.on('error', () => stop())
    ws.on('message', (data, binary) => {
      if (ending) return
      let msg
      try {
        if (!binary) msg = JSON.parse(data.toString())
      } catch {
        /* reject below */
      }
      if (msg?.type === 'stop') return stop()
      if (child || msg?.type !== 'start' || msg.consent !== true || Object.keys(msg).length !== 2)
        return stop('Explicit consent is required for each session.')
      if (session) return stop('Another camera session is active.')
      clearTimeout(consentTimer)
      try {
        const apiKey = getKey()
        if (!apiKey)
          return stop(
            'Camera disabled. A local Presage key and free access confirmation are required.',
          )
        session = stop
        check = run = { stable: false, repeated: false, failed: false }
        send({ type: 'status', message: 'Starting the default camera on this computer.' })
        child = spawn()
        child.on('error', () => stop('Camera process unavailable.'))
        child.once('close', ended)
        child.on('message', (event) => {
          if (ending) return
          if (event.type === 'error') return stop(event.message)
          if (ws.bufferedAmount > 4096) return stop('Camera connection stalled.')
          if (event.type === 'pulse' && ws.readyState === WebSocket.OPEN) {
            run.repeated = run.stable
            run.stable = true
          }
          if (event.type === 'pulse' || event.type === 'status') send(event)
        })
        // Allow the SDK to drain first. The hard deadline also covers blocked
        // native calls and a child that never acknowledges shutdown.
        drain = setTimeout(() => stop(), Math.max(1, limit - 1000))
        deadline = setTimeout(() => child.kill('SIGKILL'), limit)
        child.send({ type: 'start', apiKey })
      } catch {
        stop('Unable to start the camera session.')
      }
    })
  }
  function shutdown() {
    session?.()
    for (const ws of wss.clients) ws.terminate()
    wss.close()
    server.close()
    server.closeAllConnections()
  }
  return { server, shutdown }
}

if (import.meta.filename === process.argv[1]) {
  const { server, shutdown } = createBridge()
  server.on('error', () => {
    console.error('Mirage could not use port 4179.')
    shutdown()
    process.exitCode = 1
  })
  server.listen(4179, host, () => {
    console.log('Mirage · http://127.0.0.1:4179/#/pulse')
    let configured = false
    try {
      configured = Boolean(key())
    } catch {
      /* invalid configuration stays offline */
    }
    console.log(
      configured
        ? 'Camera idle. Start only with consent to Presage processing and automatic AI Insights.'
        : 'Camera disabled. Demo available.',
    )
    if (configured) {
      console.log(
        'Telemetry is off. Presage says it stores measurements and sends them to Anthropic for Insights. See https://presagetech.com/legal/privacy-policy#b',
      )
      if (process.platform === 'win32' && process.argv[2] === '--open') {
        // Only after binding our own port. The browser must never inherit the key.
        execFile(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            "Start-Process -FilePath 'http://127.0.0.1:4179/?mode=live#/pulse'",
          ],
          { env: systemPaths(), windowsHide: true },
          (error) => {
            if (error) console.log('Open the local Pulse link above in your browser.')
          },
        )
      }
    }
  })
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}
