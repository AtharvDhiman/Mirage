import { chromium, type Locator } from '@playwright/test'
import { preview } from 'vite'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const scenes = readFileSync('submission/DEMO.md', 'utf8')
  .split('\n')
  .filter((s) => /^\| \d/.test(s))
  .map((s) => {
    const [, t, , caption] = s.split('|')
    return { time: Number(t), caption: caption.trim() }
  })
const words = scenes
  .map((s) => s.caption)
  .join(' ')
  .split(/\s+/).length
assert(words >= 300 && words <= 345, 'Check narration length')
const fast = process.argv.includes('--check-path')
const output = 'submission/REHEARSAL.webm'
const browser = await chromium.launch({args:process.platform==='win32'?['--enable-gpu','--use-angle=d3d11']:[]})
const origin = 'http://127.0.0.1:4197'
const server = await preview({
  preview: { host: '127.0.0.1', port: 4197, strictPort: true, open: false },
})
const viewport = { width: 1440, height: 900 }
const shell = `<!doctype html><html lang="en"><meta charset="utf-8"><style>
*{box-sizing:border-box}body{background:#1c1c20;margin:0;color:#eeeff2;font-family:Arial,sans-serif}
iframe{height:780px;display:block;width:100%;border:0}
footer{padding:0 65px;height:120px;display:flex;align-items:center;gap:40px;background:#18181b;border-top:1px solid #605f67}
b{flex:none;font-size:17px;line-height:1.65;letter-spacing:2px;color:#c6d9e9}
span{font-size:26px;line-height:1.34}
i{opacity:0;background:#f3d4a624;position:absolute;z-index:2;width:34px;height:34px;border:2px solid #f0c6a2;border-radius:100%;transform:translate(-50%,-50%);transition:opacity .25s,top .45s,left .45s;pointer-events:none;box-shadow:0 0 0 4px #1415133d}
i:after{content:'';position:absolute;left:12px;top:12px;width:6px;height:6px;border-radius:50%;background:white;box-shadow:0 1px 3px #000}
</style><iframe title="Mirage" src="/#/casebook/07"></iframe><i style="top:130px;left:840px"></i><footer><b>MIRAGE<br>LOCAL REHEARSAL</b><span></span></footer></html>`
const issues: string[] = []
try {
  const ctx = await browser.newContext({
    viewport,
    ...(fast ? {} : { recordVideo: { dir: '.tmp/video', size: viewport } }),
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(5500)
  page.on('pageerror', (e) => issues.push(e.name))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (url === origin + '/rehearsal') return route.fulfill({ contentType: 'text/html', body: shell })
    if (url.startsWith(origin + '/') || url.startsWith('blob:')) return route.continue()
    issues.push('External request')
    return route.abort()
  })
  await page.goto(origin + '/rehearsal', { waitUntil: 'domcontentloaded', timeout: 20_000 })
  const app = page.frameLocator('iframe')
  const button = (name: string) => app.getByRole('button', { name, exact: true })
  const link = (name: string) => app.getByRole('link', { name, exact: true })
  const wait = async (ms: number) => {
    if (ms > 0) await page.waitForTimeout(fast ? Math.min(ms, 65) : ms)
  }
  const point = async (target: Locator, click = false) => {
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (!box) throw Error('Target hidden')
    const x = box.x + (click ? box.width / 2 : box.width + 16),
      y = box.y + box.height / 2
    await page.locator('i').evaluate(
      (el, pos) => {
        el.style.opacity = '1'
        el.style.top = pos.y + 'px'
        el.style.left = pos.x + 'px'
      },
      { x, y },
    )
    await wait(580)
    if (click) await target.click()
  }
  const click = (target: Locator) => point(target, true)
  const close = () => click(button('Close'))
  const home = async () => { await click(link('Mirage home')); await click(link('Open app')) }
  const hundred = () => click(button('Try 100 followers'))
  const start = Date.now()
  let replayOpenedAtMs = 0
  let exported = ''
  for (const { time, caption } of scenes) {
    await wait(time * 1000 - (Date.now() - start))
    console.log(time + 's')
    await page.locator('footer span').evaluate((el, copy) => {
      el.textContent = copy
    }, caption)
    switch (time) {
      case 0: {
        // Show both scenario charts before the replay opens.
        await app.locator('.case-room').waitFor()
        const open = button('Open replay')
        await wait(4450)
        await app.locator('.case-room.is-ready').waitFor({ timeout: 8500 })
        await click(open)
        const count = app.getByRole('spinbutton', { name: 'Follower count', exact: true })
        assert.equal(await count.inputValue(), '1', 'Open replay must start at one follower')
        replayOpenedAtMs = Date.now() - start
        break
      }
      case 7:
        await point(app.locator('.bot.Flash strong'))
        await wait(2400)
        await point(app.locator('.bot.Harbor strong'))
        break
      case 15:
        await hundred()
        await wait(1900)
        await point(app.locator('.best .leader'))
        break
      case 22:
        await click(button('Jump to 12'))
        await point(app.locator('.annotation'))
        break
      case 30:
        await hundred()
        await click(app.locator('.bot.Flash .mark').nth(8))
        await app.getByRole('dialog').getByText('Flash · Rank 9').waitFor()
        break
      case 38:
        await close()
        await click(app.locator('.bot.Flash .mark').nth(20))
        await app.getByText(/next ask of/).waitFor()
        break
      case 45:
        await close()
        await click(button('Inspect receipt for Flash'))
        break
      case 53:
        await click(app.locator('summary'))
        await app.locator('details').evaluate((el) => el.scrollIntoView({ block: 'center' }))
        break
      case 63:
        await app.locator('#rehearsal').evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await point(app.locator('#rehearsal h2'))
        break
      case 70:
        await point(app.locator('#rehearsal .stat').nth(0))
        await wait(2700)
        await point(app.locator('#rehearsal .stat').nth(1))
        break
      case 78:
        await click(button('Replay local EVM logs'))
        await app
          .locator('#rehearsal [role=status]')
          .getByText(/Entry capacity/)
          .or(app.locator('#rehearsal [role=status]').filter({ hasText: 'Entry capacity' }))
          .first()
          .waitFor()
        break
      case 85:
        await home()
        await click(button('CoinGecko stress test'))
        break
      case 94:
        await click(button('10 bps'))
        await point(app.getByText('+$0.39', { exact: true }))
        break
      case 102:
        await click(button('60 bps'))
        await point(app.getByText('−$0.11', { exact: true }))
        break
      case 110:
        await click(app.getByRole('dialog').locator('summary'))
        await app.getByRole('dialog').evaluate((el) => (el.scrollTop = el.scrollHeight))
        break
      case 115:
        await close()
        await click(link('Method'))
        await point(app.getByText('For organizers'))
        break
      case 124: {
        await click(link('Evidence'))
        const download = page.waitForEvent('download')
        await click(button('Export JSON'))
        exported = await (await download).path()
        break
      }
      case 133: {
        const chooser = page.waitForEvent('filechooser')
        await click(button('Import and replay'))
        await (await chooser).setFiles(exported)
        await app.getByText('Replay matches').waitFor()
        break
      }
      case 142:
        await click(button('Test a changed quantity'))
        await app.getByText('Mismatch').waitFor()
        break
      case 146:
        await home()
        await hundred()
        await point(app.locator('.best .leader'))
        break
      default:
        throw Error('Unknown scene')
    }
  }
  await wait(160000 - (Date.now() - start))
  assert.deepEqual(issues, [])
  await ctx.close()
  if (!fast || process.argv.includes('--playback')) {
    const raw = fast ? output : await page.video()!.path()
    const playback = await browser.newPage({ viewport })
    await playback.goto(pathToFileURL(resolve(raw)).href)
    const video = playback.locator('video')
    const duration = await video.evaluate(
      async (el) => {
        const v = el as HTMLVideoElement
        v.muted = true
        await v.play()
        await new Promise((r) => setTimeout(r, 900))
        if (!v.currentTime) throw Error('No playback')
        v.pause()
        if (!Number.isFinite(v.duration)) {
          v.currentTime = 1e7
          await new Promise((r) => v.addEventListener('seeked', r, { once: true }))
        }
        return Number.isFinite(v.duration) ? v.duration : v.currentTime
      },
      undefined,
      { timeout: 20000 },
    )
    console.log({ duration, words })
    assert(duration > 145 && duration < 180, 'Recording length out of range')
    mkdirSync('.tmp/playback', { recursive: true })
    for (const sec of [4, 9, 34, 73, 105, 137, 155]) {
      await video.evaluate(async (el, t) => {
        const v = el as HTMLVideoElement
        v.controls = false
        await new Promise<void>((done) => {
          v.addEventListener('seeked', () => done(), { once: true })
          v.currentTime = t
        })
        if (Math.abs(v.currentTime - t) > 0.1) throw Error('Recording seek failed')
      }, sec, { timeout: 20000 })
      await playback.waitForTimeout(400)
      await playback.screenshot({ path: '.tmp/playback/' + sec + '.png' })
    }
    if (!fast) copyFileSync(raw, output)
    if (!fast) writeFileSync(
      'evidence/recording.json',
      JSON.stringify(
        {
          utc: new Date().toISOString(),
          path: output,
          mode: 'Local rehearsal',
          opening: 'Casebook',
          replayOpenedAtMs,
          duration,
          words,
          captions: scenes.length,
          viewport,
          bytes: statSync(output).size,
          sha256: createHash('sha256').update(readFileSync(output)).digest('hex'),
          playback: browser.version(),
        },
        null,
        2,
      ) + '\n',
    )
  }
} finally {
  await browser.close()
  await server.close()
}
