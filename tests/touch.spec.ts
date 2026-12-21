import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
  contextOptions: { reducedMotion: 'no-preference' },
})

// Dispatch real browser input. Finish the gesture at rest so scroll distance
// depends on the finger path rather than the speed of the machine running CI.
async function swipe(page: Page, from: number, to: number) {
  const session = await page.context().newCDPSession(page)
  const start = Date.now() / 1000 - 0.5
  try {
    for (let i = 0; i <= 12; i++) {
      const y = from + (to - from) * (1 - (1 - i / 12) ** 2)
      await session.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: 195, y }],
        timestamp: start + i / 40,
      })
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
      timestamp: start + 0.5,
    })
  } finally {
    await session.detach()
  }
}

const scroll = (page: Page) => page.evaluate(() => window.scrollY)
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })

async function swipeCanvas(canvas: Locator) {
  await expect(canvas).toBeInViewport({ ratio: 1 })
  const box = (await canvas.boundingBox())!
  await swipe(canvas.page(), box.y + box.height / 2, 32)
  await expect.poll(() => scroll(canvas.page())).toBeGreaterThan(160)
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
})

test('reverse a queue swipe and return to a scrollable home page', async ({ page }) => {
  await page.goto('/#/method')
  await link(page, 'Compare').tap()
  const queue = page.locator('.queue-chapter[data-pinned]')
  const canvas = queue.locator('.queue-stage canvas')
  const rank = queue.locator('.queue-position strong')
  await expect(rank).toHaveText('1')
  await swipeCanvas(canvas)
  await expect.poll(async () => Number(await rank.textContent())).toBeGreaterThan(1)
  await expect(canvas).toBeInViewport({ ratio: 1 })
  await swipe(page, 85, 804)
  await expect.poll(() => scroll(page)).toBe(0)
  await expect(rank).toHaveText('1')
  await link(page, 'Mirage home').tap()
  await expect(page.locator('.mirage-lens')).toBeVisible()
  await page.getByRole('link', {name:'Story',exact:true}).tap()
  await expect(page.locator('.mirage-story')).toHaveAttribute('data-ready', 'true', {
    timeout: 15000,
  })
  await expect.poll(() => scroll(page)).toBe(0)
  await swipe(page, 680, 135)
  await expect.poll(() => scroll(page)).toBeGreaterThan(200)
})

test('the draggable evidence canvas allows vertical pan after touch navigation', async ({
  page,
}) => {
  await page.goto('/#/compare')
  await link(page, 'Evidence').tap()
  const chapter = page.locator('#explorer[data-pinned]')
  const canvas = chapter.locator('.explore-stage canvas')
  const signal = chapter.getByRole('button', { name: 'Signal', exact: true })
  await expect(signal).toHaveAttribute('aria-pressed', 'true')
  await swipeCanvas(canvas)
  await swipe(page, 748, 180)
  await expect(signal).toHaveAttribute('aria-pressed', 'false')
  await expect(canvas).toBeInViewport({ ratio: 1 })
  await expect(chapter.locator('[data-scene-current]')).toBeInViewport()
  await expect(link(page, 'Evidence')).toHaveAttribute('aria-current', 'page')
})
