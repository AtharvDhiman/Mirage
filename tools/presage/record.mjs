import { once } from 'node:events'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createBridge } from './server.mjs'

const origin = 'http://127.0.0.1:4179'
const url = origin + '/#/pulse'
const root = fileURLToPath(new URL('../../.tmp/', import.meta.url))
const practice = process.argv[2] === '--practice-check'

async function record() {
  if (!practice && !process.stdin.isTTY) throw Error('Terminal required')
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const lines = input[Symbol.asyncIterator]()
  let browser, context, timer, bridge, video, directory
  const extras = []
  let stop
  const done = new Promise((resolve) => {
    stop = () => resolve()
  })
  input.once('SIGINT', stop)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    console.log(
      'Record the Pulse page to a local WebM for up to 180 seconds. Visible pulse values are sensitive.\n' +
        'No microphone, camera feed, desktop or upload. Sharing requires separate permission.\n' +
        'Read docs/PULSE.md first. Only start a live session in the app with consent to Presage and Anthropic processing.\n' +
        'Type RECORD to agree to local recording, or press Enter to cancel.',
    )
    const answer = await Promise.race([lines.next(), done])
    if (answer?.value !== 'RECORD') return

    // The only noninteractive path cannot read a key or open a sensor socket.
    bridge = createBridge(practice ? { getKey: () => undefined } : {})
    bridge.server.listen(4179, '127.0.0.1')
    await once(bridge.server, 'listening')
    browser = await chromium.launch({
      headless: practice,
      handleSIGINT: false,
      handleSIGTERM: false,
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) => !/PRESAGE|SMARTSPECTRA/i.test(k)),
      ),
    })
    await mkdir(root, { recursive: true })
    directory = await mkdtemp(join(root, 'pulse-'))
    console.log('Private recording directory: .tmp/' + basename(directory))
    const viewport = { width: 1440, height: 900 }
    context = await browser.newContext({
      viewport,
      recordVideo: { dir: directory, size: viewport },
      serviceWorkers: 'block',
      acceptDownloads: false,
    })
    let page,
      opened = false
    context.on('page', (p) => {
      if (!page || p === page) return
      extras.push(p.video())
      void p.close().catch(() => {})
    })
    await context.route('**/*', (route) => {
      const r = route.request()
      if (r.isNavigationRequest()) {
        if (opened || r.url().split('#')[0] !== origin + '/') return route.abort()
        opened = true
      }
      return new URL(r.url()).origin === origin ? route.continue() : route.abort()
    })
    await context.routeWebSocket(
      (u) => practice || u.href !== 'ws://127.0.0.1:4179/pulse',
      (socket) => socket.close(),
    )
    await context.addInitScript(() => {
      window.open = () => null
      for (const name of ['click', 'auxclick', 'dragstart', 'drop']) {
        window.addEventListener(
          name,
          (event) => {
            if (name === 'drop' || event.target.closest?.('a')) event.preventDefault()
          },
          true,
        )
      }
    })
    timer = setTimeout(stop, 180_000)
    page = await context.newPage()
    video = page.video()
    page.once('close', stop)
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && frame.url() !== url) stop()
    })
    await page.goto(url)
    await page.locator('.pulse-page').waitFor({ timeout: 8000 })
    console.log('Recording Pulse. Press Enter in this terminal or close the page to finish.')
    await Promise.race([done, lines.next()])
  } finally {
    clearTimeout(timer)
    input.close()
    bridge?.shutdown()
    try {
      await context?.close()
    } finally {
      await browser?.close()
      for (const extra of extras) await extra?.delete()
    }
    if (video) {
      const file = await video.path()
      console.log('Private WebM saved. Review before sharing. Delete this file when done:')
      console.log('.tmp/' + basename(directory) + '/' + basename(file))
    }
  }
}

record().catch(() => {
  console.error(
    'Check the terminal, port 4179, production build and Playwright Chromium install. Remove any partial video from the printed folder.',
  )
  process.exitCode = 1
})
