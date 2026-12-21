import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { verifyReceipt } from '../packages/data/index.ts'
import { AxeBuilder } from '@axe-core/playwright'
const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const issues: string[] = []
  errors.set(page, issues)
  page.on('pageerror', (e) => issues.push(e.message))
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).hostname === '127.0.0.1') return route.continue()
    issues.push('External request')
    return route.abort()
  })
  await page.goto('/#/compare')
  await page.evaluate(() => document.fonts.ready)
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const nav = (p: Page, name: string) => p.getByRole('link', { name, exact: true }).click()
const input = (p: Page) => p.getByRole('spinbutton', { name: 'Follower count' })
const capture = async (p: Page, name: string) => {
  await p.mouse.move(1, 1)
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({
    path:
      (process.env.MIRAGE_UPDATE_EVIDENCE === '1' ? 'submission/ASSETS/' : 'test-results/views/') +
      name +
      '.png',
    fullPage: true,
    animations: 'disabled',
  })
}
async function checkWidth(p: Page) {
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  )
  const clipped = await p
    .locator('button:visible,nav a, .totals, .bot h2')
    .evaluateAll((list) =>
      list.filter((el) => el.scrollWidth > el.clientWidth + 2).map((e) => e.textContent),
    )
  expect(clipped).toEqual([])
}
test('complete signed-out judge journey, shared view, fee and calibration', async ({
  page,
  context,
}) => {
  await expect(page.locator('.best h2')).toHaveText('Flash')
  await input(page).fill('11')
  await expect(page.locator('.best strong')).toHaveText('+$2.50')
  await page.getByRole('slider').press('ArrowRight')
  await expect(input(page)).toHaveValue('12')
  await expect(page.locator('.best h2')).toHaveText('Harbor')
  await btn(page, 'Try 100 followers').click()
  await page.getByText('Why did the winner change?').click()
  await btn(page, 'Flash rank 9 · Loss').last().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('−$0.50')
  await expect(dialog).toContainText('$100.50')
  await expect(dialog).toContainText('11 left')
  await page.keyboard.press('Escape')
  await expect(btn(page, 'Flash rank 9 · Loss').last()).toBeFocused()
  await btn(page, 'Flash rank 21 · Missed').last().click()
  await expect(dialog).toContainText('$102.00')
  await btn(page, 'Close').click()
  await context.grantPermissions(['clipboard-write', 'clipboard-read'])
  await btn(page, 'Share link').click()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  await page.goto(url)
  await page.reload()
  await expect(input(page)).toHaveValue('100')
  await btn(page, 'Return to 1').click()
  await nav(page, 'Run lab')
  await page.getByLabel('Fee per side').fill('30')
  await btn(page, 'Apply to comparison').click()
  await expect(page.locator('.bot.Flash')).toContainText('−$0.11')
  await expect(page.locator('.bot.Flash')).toContainText('$0.61')
  await btn(page, 'Reset demo').click()
  await btn(page, 'CoinGecko stress test').click()
  await expect(dialog).toContainText('+$0.39')
  await expect(dialog).toContainText('Badge passes')
  await btn(page, '60 bps').click()
  await expect(dialog).toContainText('−$0.11')
  await expect(dialog).toContainText('Badge fails')
  await capture(page, 'stress')
  await btn(page, 'Close').click()
  await btn(page, 'Try 100 followers').click()
  await btn(page, 'Inspect receipt for Flash').click()
  const download = page.waitForEvent('download')
  await btn(page, 'Export JSON').click()
  const saved = await (await download).path()
  const file = readFileSync(saved, 'utf8')
  const record = verifyReceipt(file).receipt
  expect(record.aggregate.net).toBe('-200')
  await page.reload()
  const fileInput = page.locator('input[type=file]')
  await fileInput.setInputFiles(saved)
  await expect(page.getByRole('status')).toContainText('Replay matches')
  await expect(btn(page, 'Share link')).toBeDisabled()
  record.signal.entry.asks[0].size = '9'
  await fileInput.setInputFiles({
    name: 'edited.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(record)),
  })
  await expect(page.getByRole('status')).toContainText('Mismatch')
  await btn(page, 'Verify against testnet').click()
  await expect(page.getByRole('status')).toContainText('Incomplete')
  await context.setOffline(true)
  await btn(page, 'Verify against testnet').click()
  await expect(page.getByRole('status')).toContainText('Offline')
  await btn(page, 'Replay receipt').click()
  await expect(page.getByRole('status')).toContainText('Replay matches')
  await context.setOffline(false)
  await nav(page, 'Mirage home')
  await expect(page.locator('.mirage-lens')).toBeVisible()
  await page.getByRole('link', {name:'Story',exact:true}).click()
  await expect(page).toHaveURL(/#\/mirage$/)
  await page.getByRole('link', {name: 'Open app',exact:true}).click()
  await expect(input(page)).toHaveValue('1')
})

test('local contract logs and malformed imports', async ({ page }) => {
  await nav(page, 'Evidence')
  await btn(page, 'Replay local EVM logs').click()
  await expect(page.locator('#rehearsal [role=status]')).toContainText('Entry capacity 20')
  await page.locator('input[type=file]').setInputFiles('evidence/chain-local.json')
  await btn(page, 'Verify capture against testnet').click()
  await expect(page.locator('section').first()).toContainText('31337')
  for (const [data, expected] of [
    ['{', 'Invalid JSON'],
    [' '.repeat(65537), '64 KiB'],
  ]) {
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(data) })
    await expect(page.locator('section').first()).toContainText(expected)
  }
  await nav(page, 'Run lab')
  await page.locator('input[type=file]').setInputFiles('evidence/mirage-agent.json')
  await btn(page, 'Replay paper copy').click()
  await expect(page.getByText('Unverified paper import')).toBeVisible()
  await page.goto('/#/compare?v=500&n=-1')
  await expect(page.getByRole('alert')).toContainText('expired')
})
test('same-page shared links reset inspectors and load the correct lab settings', async ({
  page,
}) => {
  const url = (screen: string, count: number, cap: number, fee: number) =>
    '/#/' + screen + '?v=1&n=' + count + '&bot=Flash&case=crossing&lot=1&cap=' + cap + '&fee=' + fee
  await page.goto(url('evidence', 100, 10100, 0))
  await btn(page, 'Inspect last order').click()
  await expect(page.getByRole('dialog')).toContainText('Rank 100')
  await page.goto(url('evidence', 1, 10100, 0))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.receipt h2')).toContainText('Flash · 1 follower')
  await page.goto(url('run-lab', 1, 10100, 0))
  await page.getByLabel('Fee per side').fill('80')
  await page.goto(url('run-lab', 1, 9950, 35))
  await expect(page.getByLabel('Fee per side')).toHaveValue('35')
  await expect(page.getByLabel('Max entry')).toHaveValue('99.50')
  await btn(page, 'Apply to comparison').click()
  await expect(page).toHaveURL(/#\/compare\?.*cap=9950&fee=35$/)
})

test('a delayed receipt import cannot replace a different page', async ({ page }) => {
  await nav(page, 'Evidence')
  const file = readFileSync('evidence/mirage-flash-100.json', 'utf8')
  await page.locator('input[type=file]').evaluate((node, text) => {
    const input = node as HTMLInputElement
    const selected = new File([text], 'fixture.json', { type: 'application/json' })
    selected.text = () =>
      new Promise((resolve) => {
        window.addEventListener('complete-read', () => resolve(text), { once: true })
      })
    const transfer = new DataTransfer()
    transfer.items.add(selected)
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, file)
  await nav(page, 'Compare')
  await expect(input(page)).toHaveValue('1')
  await page.evaluate(() => {
    window.dispatchEvent(new Event('complete-read'))
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await expect(btn(page, 'Share link')).toBeEnabled()
  await expect(page.locator('header')).not.toContainText('Imported file')
  await expect(page.locator('canvas[data-mirage-scene]')).toHaveAttribute('data-count', '1')
})

test('Lens catches oversized images before sending them to the local reader', async ({
  page,
  baseURL,
}) => {
  const reads: string[] = []
  await page.route('http://127.0.0.1:4189/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/read') {
      reads.push(path)
      return route.abort()
    }
    const response = await page.request.get(baseURL + path)
    await route.fulfill({ response })
  })
  await page.goto('http://127.0.0.1:4189/#/lens')
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 4096
    canvas.height = 2048
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'oversized.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  })
  await expect(page.getByRole('alert')).toContainText('exceeds 8 megapixels')
  await expect(btn(page, 'Read image')).toBeDisabled()
  await page.getByLabel('Example scoreboard').selectOption('0')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(btn(page, 'Compare with replay')).toBeEnabled()
  expect(reads).toEqual([])
})

test('10,000 followers and incomplete, tied or stale rounds', async ({ page }) => {
  await btn(page, '10,000').click()
  await expect(page.locator('.mark')).toHaveCount(200)
  await expect(page.locator('.best')).toContainText('9,920')
  await btn(page, 'Show table').click()
  await expect(page.locator('table')).toContainText('10,000')
  for (const [id, text] of [
    ['thin', '5 open'],
    ['truncated', '80 unknown'],
    ['flat', 'Both strategies finish level.'],
    ['stale', 'Stale entry'],
    ['missing', 'Missing exit'],
  ]) {
    await nav(page, 'Run lab')
    await page.getByLabel('Scenario').selectOption(id)
    await btn(page, 'Apply to comparison').click()
    await expect(page.locator('main')).toContainText(text)
    await expect(page.locator('.leader')).toHaveCount(0)
  }
})
test('keyboard-only chart, dialog and accessible names', async ({ page }) => {
  await page.getByRole('slider').focus()
  await page.keyboard.press('End')
  await expect(input(page)).toHaveValue('100')
  const first = page.locator('.mark').first()
  await first.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Rank 2')
  await page.keyboard.press('Escape')
  await expect(page.locator('.mark').nth(1)).toBeFocused()
  for (const title of ['Compare', 'Run lab', 'Evidence', 'History', 'Method']) {
    await nav(page, title)
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect
      .soft(
        axe.violations.map((v) => [v.id, v.nodes.slice(0, 3).map((x) => [x.target, x.failureSummary])]),
      )
      .toEqual([])
  }
})
for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [768, 1024],
  [390, 844],
  [360, 800],
]) {
  test('responsive layout and refresh ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await checkWidth(page)
    if (width === 1440 || width === 390) await capture(page, width === 1440 ? 'desktop' : 'mobile')
    await btn(page, 'Try 100 followers').click()
    await checkWidth(page)
    if (width === 1440 || width === 390)
      await capture(page, width === 1440 ? 'comparison' : 'mobile-100')
    await page.reload()
    await expect(page.locator('.best h2')).toHaveText('Harbor')
    await page.locator('.bot.Flash .mark').nth(8).click()
    await expect(page.getByRole('dialog')).toContainText('Rank 9')
    await checkWidth(page)
    if (width === 1440) await capture(page, 'rank-9')
    await btn(page, 'Close').click()
    for (const title of ['Evidence', 'History', 'Method', 'Run lab']) {
      await nav(page, title)
      await checkWidth(page)
    }
  })
}
test('single-file build opens from disk with no network and exports a matching receipt', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ offline: true, reducedMotion: 'no-preference' })
  const tab = await ctx.newPage()
  const external: string[] = []
  tab.on('request', (r) => {
    if (r.url().startsWith('http')) external.push(r.url())
  })
  await tab.goto(pathToFileURL(resolve('dist/Mirage.html')).href + '#/casebook/07')
  await expect(tab.locator('.case-room')).toBeVisible()
  await btn(tab, 'Open replay').click()
  await expectDifferentFrame(tab, await renderedScene(tab))
  await btn(tab, 'Try 100 followers').click()
  await expect(tab.locator('.best')).toContainText('Harbor')
  await tab.reload()
  await btn(tab, 'Inspect receipt for Flash').click()
  await btn(tab, 'Replay receipt').click()
  await expect(tab.getByRole('status')).toContainText('Replay matches')
  const event = tab.waitForEvent('download')
  await btn(tab, 'Export JSON').click()
  const download = await event
  const record = verifyReceipt(readFileSync(await download.path(), 'utf8')).receipt
  expect(record.aggregate.net).toBe('-200')
  expect(record.n).toBe(100)
  expect(external).toEqual([])
  await ctx.close()
})

test('source isolation, wrong network and unreachable relay', async ({ page }) => {
  await nav(page, 'Evidence')
  const capture = JSON.parse(readFileSync('evidence/chain-local.json', 'utf8'))
  capture.chainId = 99901
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: 'other-network.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(capture)),
    })
  await expect(page.getByRole('status')).toContainText('Wrong network')
  await nav(page, 'Compare')
  await page.route('http://127.0.0.1:8787/**', (route) => route.abort())
  await btn(page, 'CoinGecko stress test').click()
  await btn(page, 'Check local relay').click()
  await expect(page.getByRole('dialog')).toContainText('Stress unavailable')
  await btn(page, '10 bps').click()
  await expect(page.getByRole('dialog')).toContainText('Badge passes')
  await btn(page, 'Close').click()
  await expect(page.locator('.best strong')).toHaveText('+$0.50')
})

test('touch controls respond on a small phone', async ({ browser }) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'no-preference',
    viewport: { width: 360, height: 800 },
  })
  const page = await context.newPage()
  await page.goto('/#/compare')
  await btn(page, 'Pause motion').tap()
  await expect(scene(page)).toHaveAttribute('data-motion', 'paused')
  await btn(page, 'Try 100 followers').tap()
  await expect(scene(page)).toHaveAttribute('data-count', '100')
  await expect(scene(page)).toHaveAttribute('data-motion', 'paused')
  await btn(page, 'Flash Losses 12').tap()
  await expect(page.getByRole('dialog')).toContainText('Rank 9')
  await context.close()
})

const scene = (page: Page) => page.locator('canvas[data-mirage-scene]')

// Sample the browser's composited image. A WebGL drawing buffer may already have been
// discarded by the time a test reads it directly from the application's canvas.
async function sceneFrame(page: Page) {
  const png = await scene(page).screenshot({ scale: 'css', animations: 'disabled' })
  return page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const sampler = new OffscreenCanvas(96, 48)
    const ctx = sampler.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, sampler.width, sampler.height)
    bitmap.close()
    const pixels = ctx.getImageData(0, 0, sampler.width, sampler.height).data
    const colors = []
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2]
      const peak = Math.max(r, g, b)
      const lit = peak > 60 && peak - Math.min(r, g, b) > 24
      colors.push(lit ? (r << 16) | (g << 8) | b : 0)
    }
    return colors
  }, png.toString('base64'))
}

async function renderedScene(page: Page) {
  await expect(scene(page)).toBeVisible()
  await expect.poll(async () => (await sceneFrame(page)).filter(Boolean).length).toBeGreaterThan(12)
  return sceneFrame(page)
}

async function expectDifferentFrame(page: Page, initial: number[]) {
  await expect
    .poll(async () => {
      const frame = await sceneFrame(page)
      return frame.filter((color, i) => color !== initial[i]).length
    })
    .toBeGreaterThan(12)
}

async function expectStill(page: Page) {
  const first = await renderedScene(page)
  await page.waitForTimeout(350)
  const second = await sceneFrame(page)
  expect(second.filter((color, i) => color !== first[i]).length).toBe(0)
  return first
}

test('the 3D scene animates and supports keyboard pause and resume', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(scene(page)).toHaveAttribute('data-motion', 'running')
  await expectDifferentFrame(page, await renderedScene(page))
  await btn(page, 'Pause motion').press('Enter')
  await expect(scene(page)).toHaveAttribute('data-motion', 'paused')
  await expect(btn(page, 'Play motion')).toBeFocused()
  const paused = await expectStill(page)
  await page.keyboard.press('Space')
  await expect(scene(page)).toHaveAttribute('data-motion', 'running')
  await expectDifferentFrame(page, paused)
})

test('mobile reduced motion keeps a still 3D scene in sync with the crowd and leader', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await page.evaluate(() => document.fonts.ready)
  await expect(scene(page)).toHaveAttribute('data-motion', 'reduced')
  await expect(scene(page)).toHaveAttribute('data-count', '1')
  await expect(scene(page)).toHaveAttribute('data-leader', 'a')
  const solo = await expectStill(page)
  await input(page).fill('11')
  await expect(scene(page)).toHaveAttribute('data-count', '11')
  await expect(scene(page)).toHaveAttribute('data-leader', 'a')
  await page.getByRole('slider').press('ArrowRight')
  await expect(scene(page)).toHaveAttribute('data-count', '12')
  await expect(scene(page)).toHaveAttribute('data-leader', 'b')
  await btn(page, 'Try 100 followers').click()
  await expect(scene(page)).toHaveAttribute('data-count', '100')
  await expectDifferentFrame(page, solo)
  const crowd = await expectStill(page)
  await btn(page, '10,000').click()
  await expect(scene(page)).toHaveAttribute('data-count', '10000')
  await expect(scene(page)).toHaveAttribute('data-leader', 'b')
  await expect(scene(page)).toHaveAttribute('data-motion', 'reduced')
  await expectDifferentFrame(page, crowd)
  await checkWidth(page)
})
