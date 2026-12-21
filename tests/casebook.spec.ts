import { expect, test, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const next = (page: Page) => button(page, 'Next case')
const previous = (page: Page) => button(page, 'Previous case')
const open = (page: Page) => button(page, 'Open replay')
const lens = (page: Page) => page.locator('.case-lens')
const ready = (page: Page) =>
  expect(page.locator('.case-room.is-ready')).toBeVisible({ timeout: 8000 })
const issues = new WeakMap<Page, string[]>()

test.beforeEach(async ({ page }) => {
  const errors: string[] = []
  issues.set(page, errors)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400 || response.url().includes('/journal/'))
      errors.push(response.url())
  })
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) => {
    errors.push('External request ' + route.request().url())
    return route.abort()
  })
})

test.afterEach(({ page }) => {
  expect(issues.get(page)).toEqual([])
})

async function pose(page: Page) {
  return lens(page).evaluate((glass) => {
    const style = getComputedStyle(glass)
    const book = getComputedStyle(document.querySelector('.case-book')!)
    return {
      u: Number.parseFloat(style.getPropertyValue('--u')),
      v: Number.parseFloat(style.getPropertyValue('--v')),
      r: Number.parseFloat(style.getPropertyValue('--r')),
      rx: Number.parseFloat(book.getPropertyValue('--rx')),
      ry: Number.parseFloat(book.getPropertyValue('--ry')),
    }
  })
}

async function spread(page: Page, id: string) {
  await expect(lens(page).locator('.lens-ink')).toHaveAttribute('data-case', id)
  await expect(page.locator('.case-book > .book-half[data-case="' + id + '"]')).toHaveCount(2)
  await expect(page.locator('.case-numbers a[aria-current]')).toHaveText(id)
}

// A tilted circular lens has a slightly asymmetric projected bounding box.
async function glassDistance(page: Page, x: number, y: number) {
  const box = await lens(page).locator('.lens-glass').boundingBox()
  if (!box) return Infinity
  return Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y)
}

test.describe('Casebook with reduced motion', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  })

  test('opens the replay plates, names their controls and holds the lens still', async ({
    page,
  }) => {
    await page.goto('/#/casebook/07')
    await page.evaluate(() => document.fonts.ready)
    for (const selector of ['.case-room', '.case-stage', '.case-book', '.case-lens'])
      await expect(page.locator(selector)).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: /Mirage/i })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Casebook controls' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Mirage home' })).toHaveAttribute(
      'href',
      '#/mirage',
    )
    await expect(
      page.getByRole('img', { name: 'Group profit at 12 followers. Flash +$2.00, Harbor +$2.40' }),
    ).toBeVisible()
    await expect(page.getByRole('img', { name: /Entry depth at 100 followers/ })).toContainText(
      '−$2.00',
    )
    await expect(page.locator('.case-copy[aria-live="polite"]')).toContainText('Ranking reversal')
    await expect(previous(page)).toBeDisabled()
    await expect(next(page)).toBeEnabled()
    await expect(open(page)).toBeEnabled()
    await spread(page, '07')
    const rest = await pose(page)
    expect(rest.u).toBeCloseTo(249.65, 1)
    expect(rest.v).toBeCloseTo(246.37, 1)
    await page.mouse.move(1100, 420)
    await page.waitForTimeout(250)
    expect(await pose(page)).toEqual(rest)
    await expect(
      page.locator('.case-room video, .case-room img:not([src$="mirage.svg"])'),
    ).toHaveCount(0)
    const report = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      report.violations.map((v) => [
        v.id,
        v.nodes.map((node) => [node.target, node.failureSummary]),
      ]),
    ).toEqual([])
  })

  test('tabs and keys swap benchmark data and preserve both end stops', async ({ page }) => {
    await page.goto('/#/casebook/07')
    await next(page).press('Enter')
    await expect(page).toHaveURL(/#\/casebook\/08$/)
    await expect(page.locator('.case-copy')).toContainText('Entry limit')
    await expect(page.getByRole('img', { name: /Order capacity at 100 followers/ })).toContainText(
      'Missed 80',
    )
    await expect(page.locator('.case-leaf')).toHaveCount(0)
    await spread(page, '08')
    await page.keyboard.press('PageDown')
    await expect(page).toHaveURL(/#\/casebook\/09$/)
    await expect(page.locator('.case-copy')).toContainText('Thin exit')
    await expect(page.getByRole('img', { name: /Exit depth at 20 followers/ })).toContainText(
      'Open 5',
    )
    await spread(page, '09')
    await expect(next(page)).toBeDisabled()
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/#\/casebook\/09$/)
    await previous(page).click()
    await expect(page).toHaveURL(/#\/casebook\/08$/)
    await page.keyboard.press('q')
    await expect(previous(page)).toBeDisabled()
    await spread(page, '07')
    await page.getByRole('link', { name: /Case 09/ }).click()
    await spread(page, '09')
  })

  for (const [id, scenario, count] of [
    ['07', 'crossing', '1'],
    ['08', 'capacity', '100'],
    ['09', 'thin', '20'],
  ]) {
    test('case ' + id + ' opens its replay and returns to the same spread', async ({ page }) => {
      await page.goto('/#/casebook/' + id)
      await spread(page, id)
      await open(page).click()
      await expect(page).toHaveURL(/#\/compare(?:\?|$)/)
      await expect(page.getByRole('spinbutton', { name: 'Follower count' })).toHaveValue(count)
      await page.getByRole('link', { name: 'Run lab', exact: true }).click()
      await expect(page.getByLabel('Scenario')).toHaveValue(scenario)
      await page.getByRole('link', { name: 'Back to casebook', exact: true }).click()
      await spread(page, id)
      await page.reload()
      await spread(page, id)
    })
  }
})

test('the 720p Casebook keeps axis labels and totals on the printed page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/#/compare')
  await page.getByRole('link', { name: 'Back to casebook', exact: true }).click()
  await ready(page)
  const book = page.locator('.case-book')
  const ticks = book.locator(':scope > .book-left .plate-tick')
  const depth = book.locator(':scope > .book-right .plate-depth')
  await expect(ticks).toHaveText(['1', '12', '20'])
  await expect(depth).toContainText('20 · 80')
  // In Chromium the SVG text can paint outside its reported bounds on a tilted layer.
  await expect(book.locator('.plate-plot svg text')).toHaveCount(0)
  await expect(depth).toBeInViewport({ ratio: 1 })
  await next(page).click()
  await spread(page, '08')
  await expect(ticks).toHaveText(['1', '20', '100'])
  await expect(depth).toContainText('20/100')
})

test('desktop tilt, lens return and queued turns survive the animated intro', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#/casebook/07')
  await ready(page)
  const rest = await pose(page)
  await expect(lens(page).locator('.lens-value')).toHaveText('12 followers')
  await page.mouse.move(652, 374)
  await expect.poll(() => glassDistance(page, 652, 374)).toBeLessThan(6)
  await expect(
    page.getByRole('img', { name: 'Group profit at 6 followers. Flash +$3.00, Harbor +$1.20' }),
  ).toBeVisible()
  await page.mouse.move(1100, 420)
  await expect.poll(() => glassDistance(page, 1100, 420)).toBeLessThan(6)
  await expect.poll(async () => (await pose(page)).ry).toBeCloseTo(2.9, 1)
  // Measure in browser time so Playwright round trips cannot consume the 700 ms hold.
  await page.evaluate(() => {
    document.addEventListener(
      'pointermove',
      () => {
        const el = document.querySelector<HTMLElement>('.case-lens')!
        const value = () => parseFloat(el.style.getPropertyValue('--u'))
        const atLeave = value()
        const start = performance.now()
        let drift = 0
        function sample() {
          if (performance.now() - start < 600) {
            drift = Math.max(drift, Math.abs(value() - atLeave))
            requestAnimationFrame(sample)
          } else el.dataset.holdDrift = String(drift)
        }
        sample()
      },
      { once: true },
    )
  })
  await page.mouse.move(90, 500)
  await expect
    .poll(async () => Number((await lens(page).getAttribute('data-hold-drift')) ?? 'NaN'))
    .toBeLessThan(6)
  await expect.poll(async () => (await pose(page)).u).toBeCloseTo(rest.u, 0)
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(/#\/casebook\/08$/)
  await expect(page.locator('.case-book.turning.forward .case-leaf')).toHaveCount(1)
  await page.keyboard.press('e')
  await expect(page).toHaveURL(/#\/casebook\/09$/)
  await spread(page, '09')
  await page.mouse.wheel(0, -120)
  await expect(page).toHaveURL(/#\/casebook\/08$/)
  await expect(page.locator('.case-book.turning.reverse .case-leaf')).toHaveCount(1)
  await spread(page, '08')
  await button(page, 'Pause motion').click()
  await expect(page.locator('.case-room')).toHaveClass(/is-still/)
  await button(page, 'Resume motion').click()
  await expect(page.locator('.case-room')).not.toHaveClass(/is-still/)
})

test.describe('stacked Casebook', () => {
  test.use({ hasTouch: true, isMobile: true })

  for (const [width, height] of [
    [768, 1024],
    [390, 844],
  ]) {
    test('stage and controls fit and accept touch at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ reducedMotion: width === 390 ? 'no-preference' : 'reduce' })
      await page.goto('/#/casebook/07')
      await page.evaluate(() => document.fonts.ready)
      await ready(page)
      const bounds = await page.locator('.case-stage').boundingBox()
      expect(bounds).toBeTruthy()
      expect(bounds!.x).toBeGreaterThanOrEqual(-1)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
      const touch = await page.context().newCDPSession(page)
      if (width === 390) {
        const point = (x: number) => ({
          x: bounds!.x + x * bounds!.width,
          y: bounds!.y + 0.5 * bounds!.height,
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [point(0.4)],
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [point(0.65)],
        })
        const target = point(0.65)
        await expect.poll(() => glassDistance(page, target.x, target.y)).toBeLessThan(4)
        await expect(page.locator('.case-readout')).toContainText('100 followers')
        expect(await pose(page)).toMatchObject({ rx: 0, ry: 0 })
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await expect(previous(page)).toBeDisabled()
      } else {
        // A swipe that starts above the pages turns the spread.
        const title = await page.locator('.case-title').boundingBox()
        const y = title!.y + title!.height / 2
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: width / 2 + 70, y }],
        })
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: width / 2 - 70, y }],
        })
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await spread(page, '08')
        await previous(page).tap()
        await spread(page, '07')
      }
      await touch.detach()
      await next(page).tap()
      await expect(page).toHaveURL(/#\/casebook\/08$/)
      await spread(page, '08')
      await open(page).tap()
      await expect(page.getByRole('spinbutton', { name: 'Follower count' })).toHaveValue('100')
    })
  }
})
