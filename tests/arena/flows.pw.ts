import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import { verifyReceipt } from '../../packages/arena/receipt'
const base = '/arena.html#/arena'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const overflow = async (p: Page) =>
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(1)
for (const width of [360, 390, 768, 1440]) {
  test('practice, replay, export, offline rematch at ' + width, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width, height: 870 },
      hasTouch: width < 790,
      isMobile: width < 790,
      reducedMotion: 'reduce',
      baseURL: 'http://127.0.0.1:4209',
    })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/(?:^https:|Network-|Lab-|\.wasm|arena-api)/.test(r.url())) errors.push(r.url())
    })
    await page.goto('/#/arena')
    const go = page.getByText('Try in 30 seconds')
    await expect(go).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await overflow(page)
    await ctx.setOffline(true)
    if (width < 790) await go.tap()
    else {
      await go.focus()
      await page.keyboard.press('Enter')
    }
    await expect(page.getByText('Flash #9')).toBeVisible()
    await button(page, 'Why does the last cheap unit matter?').click()
    await expect(page.getByText(/Both sell/)).toBeVisible()
    await overflow(page)
    await button(page, 'Copy Flash').click()
    await expect(page.locator('h1')).toContainText('−$0.50')
    await page.getByText('What if I chose Harbor?').click()
    await expect(page.getByText(/Hypothetical Harbor/)).toContainText('+$0.20')
    await overflow(page)
    const download = page.waitForEvent('download')
    await button(page, 'Receipt').click()
    const source = await readFile(await (await download).path(), 'utf8')
    const actual = await verifyReceipt(source)
    expect(actual.orders[8].fill.net).toBe(-50n)
    await button(page, 'Rematch').click()
    await page.getByText('Copy Flash').click()
    await expect(page.locator('h1')).toContainText('+$0.50')
    await page.getByText('Verify receipt', { exact: true }).click()
    await page.locator('input[type=file]').setInputFiles({
      name: 'test.json',
      mimeType: 'application/json',
      buffer: Buffer.from(source),
    })
    await expect(page.getByRole('status').first()).toContainText('Local replay only')
    await ctx.setOffline(false)
    await page.goBack()
    await expect(page).toHaveURL(/practice/)
    await page.goForward()
    await expect(page).toHaveURL(/verify/)
    expect(errors).toEqual([])
    await ctx.close()
  })
}
test('two isolated device signers race for the last unit, reload and replay from a third profile', async ({
  browser,
}) => {
  const clients = await Promise.all(
    [390, 1280, 768].map((width) =>
      browser.newContext({ viewport: { width, height: 890 }, baseURL: 'http://127.0.0.1:4209' }),
    ),
  )
  const [a, b, w] = await Promise.all(clients.map((c) => c.newPage()))
  const posts: string[] = [],
    errors: string[] = []
  for (const p of [a, b, w]) p.on('pageerror', (e) => errors.push(e.message))
  w.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await a.goto(base + '/local')
  await button(a, 'Create local room').click()
  const id = await a.locator('[data-room-id]').getAttribute('data-room-id')
  expect(id).toMatch(/^[0-9a-f]{32}$/)
  await b.goto(base + '/room/' + id)
  await w.goto(base + '/spectate/' + id)
  await expect(button(w, 'Sign to join')).toHaveCount(0)
  await button(b, 'Sign to join').click()
  await expect(button(b, 'Ready')).toBeEnabled()
  await w.goto(base + '/room/' + id)
  await expect(w.getByText(/Room full/)).toBeVisible()
  await expect(button(w, 'Sign to join')).toHaveCount(0)
  await expect(button(w, 'Copy invite')).toHaveCount(0)
  await w.getByRole('link', { name: 'Watch instead' }).click()
  await expect(w).toHaveURL(base + '/spectate/' + id)
  await expect(button(w, 'Watch link')).toBeVisible()
  await b.reload()
  await Promise.all([button(a, 'Ready').click(), button(b, 'Ready').click()])
  for (const p of [a, b, w]) {
    await expect(p.getByRole('heading', { name: 'Shared queue', exact: true })).toBeVisible()
    await overflow(p)
  }
  await Promise.all([a, b].map((p) => p.getByRole('button', { name: /Sign copy/ }).click()))
  await expect(w.getByRole('heading', { name: 'Round replay' })).toBeVisible()
  for (const p of [a, b]) await expect(p.locator('h1')).toContainText('Your result')
  const outcomes = await Promise.all([a, b].map((p) => p.locator('h1 span').textContent()))
  expect([...outcomes].sort()).toEqual(['+$0.50', '−$0.50'])
  // Reload both profiles. Each replay should resume at its own accepted order,
  // even when the room arrives before the asynchronous device identity.
  await Promise.all([a.reload(), b.reload()])
  for (const [i, p] of [a, b].entries()) {
    await expect(p.locator('h1')).toContainText('Your result')
    await expect(p.locator('h1 span')).toHaveText(outcomes[i]!)
    await expect(p.getByRole('slider', { name: 'Replay sequence' })).toHaveValue(
      outcomes[i] === '+$0.50' ? '8' : '9',
    )
    await expect(p.locator('.ar-result-line small')).toHaveText(outcomes[i]!)
  }
  await expect(button(w, 'Rematch')).toHaveCount(0)
  const ev = w.waitForEvent('download')
  await button(w, 'Receipt').click()
  const content = await readFile(await (await ev).path(), 'utf8')
  expect((await verifyReceipt(content)).orders).toHaveLength(9)
  await button(a, 'Rematch').click()
  await expect(a).not.toHaveURL(base + '/room/' + id)
  await expect(a.locator('[data-room-id]')).not.toHaveAttribute('data-room-id', id!)
  expect(posts).toEqual([])
  expect(errors).toEqual([])
  await Promise.all(clients.map((c) => c.close()))
})
test('lightweight SVG and keyboard navigation work without WebGL and pass core axe checks', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebGLRenderingContext', { value: undefined })
  })
  await page.goto(base)
  await expect(page.locator('.ar-deck svg')).toBeVisible()
  await button(page, '#9').click()
  await expect(page.locator('.ar-deck strong')).toHaveText('−$0.50')
  await page.getByText('Try in 30 seconds').click()
  await expect(page.getByText('Pick your queue.')).toBeVisible()
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  await page.goto(base + '/play/xx?rpc=foreign')
  await expect(page.locator('h1')).toHaveText('Invalid invite.')
})
