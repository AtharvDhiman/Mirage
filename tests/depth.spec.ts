import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const count = (page: Page) => page.getByRole('spinbutton', { name: 'Follower count' })
const stage = (page: Page) => page.locator('.queue-stage')
const rank = (page: Page) => page.locator('.queue-position strong')
const matrix = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).transform)

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([])
})

test('scrolling changes the projection while keyboard input still picks exact chart values', async ({
  page,
}) => {
  await page.goto('/#/compare')
  await page.evaluate(() => document.fonts.ready)
  const plot = page.locator('.profit-chart')
  const flash = page.locator('.bot.Flash')
  await expect(flash).toHaveAttribute('data-in-view', '')
  await plot.press('End')
  await expect(count(page)).toHaveValue('100')
  await expect(flash.locator('.filled-arc')).toHaveAttribute('stroke-dashoffset', '80')
  await expect(page.locator('.bot.Harbor .filled-arc')).toHaveAttribute('stroke-dashoffset', '20')
  const wall = await matrix(page, '.profit-back')
  const dial = await matrix(page, '.Flash .fill-dial svg')
  // The browser must be free to scroll even while the chapter is animating.
  const nativeWheel = await stage(page).evaluate((el) =>
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 265, bubbles: true, cancelable: true })),
  )
  expect(nativeWheel).toBe(true)
  await page.mouse.move(30, 280)
  await page.mouse.wheel(0, 265)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(210)
  await expect.poll(() => matrix(page, '.profit-back')).not.toEqual(wall)
  await expect.poll(() => matrix(page, '.Flash .fill-dial svg')).not.toEqual(dial)
  await expect(count(page)).toHaveValue('100')
  await plot.press('Home')
  await plot.press('ArrowRight')
  await expect(count(page)).toHaveValue('2')
  await expect(flash.locator('.totals strong')).toHaveText('+$1.00')
  await button(page, 'Pause motion').click()
  await expect(page.locator('.ledger')).toHaveAttribute('data-depth-motion', 'paused')
  const still = await matrix(page, '.profit-back')
  await page.evaluate(() => scrollTo(0, 250))
  await expect.poll(() => matrix(page, '.profit-back')).toEqual(still)
  expect(
    await plot.evaluate(
      (el) =>
        el
          .getAnimations({ subtree: true })
          .filter(
            (a) =>
              a.playState === 'running' &&
              !isFinite(Number(a.effect?.getComputedTiming().activeDuration)),
          ).length,
    ),
  ).toBe(0)
})

test('the scroll replay follows the first hundred fills without overwriting the selected comparison', async ({
  page,
}) => {
  await page.goto('/#/compare')
  await count(page).fill('9')
  const original = page.url()
  await expect(button(page, 'Explore queue')).toHaveCount(0)
  await expect(stage(page).locator('canvas')).toBeInViewport()
  await expect(page.locator('.queue-chapter .profit-chart')).toBeInViewport()
  await expect(rank(page)).toHaveText('1')
  const pixels = () =>
    stage(page)
      .locator('canvas')
      .evaluate((canvas) => {
        const ctx = (canvas as HTMLCanvasElement).getContext('2d')!
        const { width, height } = ctx.canvas
        const image = ctx.getImageData(0, 0, width, height).data
        let bright = 0
        for (let i = 0; i < image.length; i += 16)
          if (image[i + 1] > 140 && image[i + 3] > 190) bright++
        return bright
      })
  const single = await pixels()
  expect(single).toBeGreaterThan(0)
  await page.mouse.wheel(0, 285)
  await expect.poll(async () => Number(await rank(page).textContent())).toBeGreaterThan(1)
  await expect(stage(page)).toHaveCSS('position', 'sticky')
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  await expect(rank(page)).toHaveText('100')
  expect(await pixels()).toBeGreaterThan(single + 800)
  await expect(page.locator('.queue-stat.Flash')).toContainText('20 filled')
  await expect(page.locator('.queue-stat.Harbor')).toContainText('80 filled')
  await expect(page.locator('.queue-chapter [data-scene-step]').last()).toHaveAttribute(
    'data-scene-current',
    '',
  )
  await expect(page.locator('.bot.Harbor')).toBeInViewport()
  await button(page, 'Lead change · 12').click()
  await expect(rank(page)).toHaveText('12')
  await expect(page.locator('.queue-stat.Harbor')).toContainText('+$2.40')
  expect(page.url()).toBe(original)
  await expect(count(page)).toHaveValue('9')
  await button(page, 'Use 12 in comparison').click()
  await expect(count(page)).toHaveValue('12')
  await expect(page.locator('.best h2')).toHaveText('Harbor')
  await expect(page.getByRole('slider')).toBeFocused()
  await expect(page.locator('.profit-chart')).toBeInViewport()
})

test('small touch screens retain all queue checkpoints with reduced motion', async ({
  browser,
}) => {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 360, height: 800 },
    reducedMotion: 'reduce',
  })
  try {
    await page.goto('/#/compare')
    await expect(stage(page)).toBeInViewport()
    await expect(stage(page)).toHaveCSS('position', 'static')
    await button(page, 'First order').tap()
    await expect(rank(page)).toHaveText('1')
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await expect(rank(page)).toHaveText('1')
    await button(page, 'All 100').tap()
    await expect(rank(page)).toHaveText('100')
    await button(page, 'Use 100 in comparison').tap()
    await expect(count(page)).toHaveValue('100')
    await expect(page.locator('.mark')).toHaveCount(200)
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    expect(await page.pageErrors()).toHaveLength(0)
  } finally {
    await page.close()
  }
})
