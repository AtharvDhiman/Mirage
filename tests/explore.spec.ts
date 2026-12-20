import { expect, test, type Page } from '@playwright/test'

const at = (page: Page) => page.locator('#explorer')
const values = (page: Page) => at(page).locator('dd')
const steps = (page: Page) =>
  page.getByRole('group', { name: 'Scene checkpoints' }).getByRole('button')
const go = (page: Page, label: string) =>
  page.getByRole('button', { name: label, exact: true }).click()
const progress = (page: Page) =>
  page
    .locator('.explore-rail')
    .evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--progress')))
const sample = (page: Page) =>
  at(page)
    .locator('canvas')
    .evaluate((el) => {
      const ctx = new OffscreenCanvas(70, 40).getContext('2d')!
      ctx.drawImage(el as HTMLCanvasElement, 0, 0, 70, 40)
      return ctx.getImageData(0, 0, 70, 40).data.reduce((hash, b) => ((hash * 31) ^ b) >>> 0, 0)
    })

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})

test('all four chapters track scroll in both directions, respond to drag and preserve the shared view', async ({
  page,
}) => {
  const pages = [
    ['run-lab', 'order book', 'Closed net'],
    ['evidence', 'receipt', 'Keccak-256'],
    ['history', 'history', 'Missed window'],
    ['method', 'method', '−$2.00'],
  ]
  for (const [i, [slug, label, ending]] of pages.entries()) {
    await page.setViewportSize(
      [
        { width: 1344, height: 818 },
        { width: 1280, height: 850 },
        { width: 1440, height: 900 },
        { width: 1024, height: 630 },
      ][i],
    )
    await page.goto('/#/' + slug + '?v=1&n=100&bot=Flash&case=crossing&lot=1&cap=10100&fee=0')
    const url = page.url()
    await expect(page.getByRole('button', { name: 'Explore ' + label })).toHaveCount(0)
    await expect(at(page).locator('canvas')).toBeInViewport()
    await expect(at(page).locator('.scene-copy [data-scene-step]')).toHaveCount(
      await steps(page).count(),
    )
    await expect(at(page)).toHaveAttribute('data-pinned', '')
    await expect.poll(() => progress(page)).toBe(0)
    await expect.poll(() => sample(page)).not.toBe(0)
    const start = await sample(page)
    expect(start).not.toBe(0)
    await page.mouse.wheel(0, 315)
    await expect.poll(() => progress(page)).toBeGreaterThan(0.11)
    await expect(at(page).locator('.scene-stage')).toHaveCSS('position', 'sticky')
    await expect(at(page).locator('[data-scene-current]')).toBeInViewport()
    expect(await sample(page)).not.toBe(start)
    const area = await at(page).locator('canvas').boundingBox()
    const x = area!.x + area!.width / 2,
      y = area!.y + area!.height / 2
    await page.mouse.move(x, y)
    const front = await sample(page)
    await page.mouse.down()
    await page.mouse.move(x + area!.width * 0.29, y + area!.height * 0.2, { steps: 4 })
    await expect.poll(() => sample(page)).not.toBe(front)
    await page.mouse.up()
    await at(page).evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 200),
    )
    await expect.poll(() => progress(page)).toBeGreaterThan(0.99)
    await expect(at(page).locator('[data-scene-step]').last()).toHaveAttribute(
      'data-scene-current',
      '',
    )
    await expect(at(page).locator('.explore-readout')).toContainText(ending)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(() => progress(page)).toBeLessThan(0.01)
    await steps(page).first().press('End')
    await expect(steps(page).last()).toHaveAttribute('aria-pressed', 'true')
    await steps(page).last().press('Home')
    await expect(steps(page).first()).toHaveAttribute('aria-pressed', 'true')
    expect(page.url()).toBe(url)
  }
})

test('the book uses edited limits, rejects invalid settings and labels imported paper data', async ({
  page,
}) => {
  await page.goto('/#/run-lab')
  await go(page, 'Pause motion')
  const cap = page.getByLabel(/Max entry/)
  await cap.fill('100')
  await expect(values(page)).toHaveText(['$100.00', '1 / 3', '1'])
  await go(page, 'Full orders')
  await expect(values(page)).toHaveText(['8', '92', '0'])
  await go(page, 'Edit settings')
  await expect(cap).toBeFocused()
  await cap.fill('')
  await expect(at(page)).toContainText('Preview unavailable')
  await page.locator('input[type=file]').setInputFiles('evidence/mirage-agent.json')
  await expect(at(page)).toContainText('Unverified import')
  await expect(at(page)).not.toContainText('Preview unavailable')
})

test('the turntable respects filters and opens the selected scenario', async ({ page }) => {
  await page.goto('/#/history')
  await go(page, 'Incomplete')
  await expect(steps(page)).toHaveCount(5)
  await steps(page).last().click()
  await expect(at(page).locator('.explore-readout')).toContainText('Missed window')
  await expect(values(page)).toHaveText(['—', '—', 'Missed exit'])
  await go(page, 'Inspect scenario')
  await expect(page).toHaveURL(/#\/run-lab\?.*case=missing/)
  await expect(at(page)).toContainText('Preview unavailable')
})

test('mobile checkpoints keep working without pinning when motion is reduced', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#/evidence?v=1&n=26&bot=Harbor&case=crossing&lot=1&cap=10100&fee=0')
  await expect(at(page)).not.toHaveAttribute('data-pinned', '')
  await expect(values(page).first()).toHaveText('26')
  await go(page, 'Settlement')
  await expect(values(page)).toHaveText(['26', '26', '+$5.20'])
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await expect(steps(page).nth(1)).toHaveAttribute('aria-pressed', 'true')
  await go(page, 'Fingerprint')
  await expect(at(page)).toContainText('Keccak-256')
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  await go(page, 'Inspect last order')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('small screens keep the model above the corresponding content during natural scroll', async ({
  browser,
}) => {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 320, height: 568 },
  })
  try {
    for (const slug of ['run-lab', 'method', 'history', 'evidence']) {
      await page.goto('/#/' + slug)
      await expect(at(page)).toHaveAttribute('data-pinned', '')
      await page.evaluate(() => window.scrollTo(0, 510))
      await expect.poll(() => progress(page)).toBeGreaterThan(0.06)
      await expect(at(page).locator('canvas')).toBeInViewport({ ratio: 1 })
      await expect(at(page).locator('.scene-copy')).toBeInViewport()
      await steps(page).last().tap()
      await expect.poll(() => progress(page)).toBeGreaterThan(0.99)
      await expect(at(page).locator('[data-scene-step]').last()).toBeInViewport()
      expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    }
    expect(await page.pageErrors()).toEqual([])
  } finally {
    await page.close()
  }
})
