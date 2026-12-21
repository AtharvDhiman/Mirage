import { expect, test, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const issues = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const errors: string[] = []
  issues.set(page, errors)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 160))
  })
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, (route) => {
    errors.push('External request ' + route.request().url().slice(0, 100))
    return route.abort()
  })
})
test.afterEach(({ page }) => {
  expect(issues.get(page)).toEqual([])
})

const main = (page: Page) => page.locator('.mirage-story')
const canvas = (page: Page) => page.locator('canvas.ms-stage')
const menu = (page: Page) => page.getByRole('button', { name: 'Open menu' })
async function launch(page: Page, url: string) {
  await page.goto(url)
  await expect(main(page)).toHaveAttribute('data-ready', 'true', { timeout: 20000 })
  await expect(page.getByRole('heading', { level: 1 })).toContainText('One signal.')
  await expect(canvas(page)).toBeVisible()
  await expect(page).toHaveTitle(/Mirage/)
}

for (const [url, width, height, entry] of [
  ['/', 1440, 900, 'Analyse screenshot'],
  ['/#/', 320, 568, 'Analyse screenshot with Mirage Lens'],
] as const) {
  test(`The homepage at ${width}px opens Lens directly from the story`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await launch(page, url)
    for (const name of ['Analyse screenshot', 'Analyse screenshot with Mirage Lens']) {
      // Transformed subpixel bounds can yield 0.99999958 even for a fully visible link.
      await expect(page.getByRole('link', { name, exact: true })).toBeInViewport({ ratio: 0.99999 })
    }
    await page.getByRole('link', { name: entry, exact: true }).click()
    await expect(page).toHaveURL(/#\/lens$/)
    await expect(page.locator('.mirage-lens')).toBeVisible()
    await expect(page.locator('html')).not.toHaveClass(/\blenis\b/)
  })
}

test('Watch Demo loads only on demand and recovers from an unavailable film', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/media/mirage-demo-v1.*', (route) => {
    const url = route.request().url()
    requests.push(url)
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      contentType: url.endsWith('.mp4')
        ? 'video/mp4'
        : url.endsWith('.vtt')
          ? 'text/vtt'
          : 'image/svg+xml',
      body: url.endsWith('.jpg') ? '<svg xmlns="http://www.w3.org/2000/svg"/>' : '',
    })
  })
  await page.setViewportSize({ width: 360, height: 740 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await launch(page, '/')
  const logo = await page.getByRole('button', { name: 'Mirage home' }).boundingBox()
  const app = await page.getByRole('link', { name: 'Open app' }).boundingBox()
  expect(app!.x - logo!.x - logo!.width).toBeGreaterThan(10)
  await page.setViewportSize({ width: 320, height: 568 })
  const watch = page.getByRole('button', { name: 'Watch Demo' })
  await expect(watch).toBeInViewport({ ratio: 0.99999 })
  await expect(page.locator('video')).toHaveCount(0)
  expect(requests).toEqual([])
  await watch.click()
  const dialog = page.getByRole('dialog', { name: 'Mirage demo' })
  await expect(dialog).toBeInViewport({ ratio: 0.99999 })
  await expect(dialog.getByRole('button', { name: 'Close demo' })).toBeFocused()
  await expect(dialog.getByRole('alert')).toContainText('The video could not load')
  expect(requests.some((url) => url.endsWith('.mp4'))).toBe(true)
  await expect(dialog.getByRole('link', { name: 'Download HD' })).toHaveAttribute(
    'href',
    /releases\/download\/.+1080p60\.mp4$/,
  )
  await page.keyboard.press('Escape')
  await expect(watch).toBeFocused()
  await watch.click()
  await dialog.getByRole('button', { name: 'Close demo' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(main(page)).not.toHaveAttribute('data-scroll-locked', '')
})

test('The Mirage story opens by its own route and lets a user rotate the book and enter Compare', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 620 })
  await launch(page, '/#/mirage')
  await expect(page.locator('.ms-prompt')).toBeVisible({ timeout: 8000 })
  await page.getByRole('button', { name: 'Order book' }).click()
  await expect(main(page)).toHaveAttribute('data-view', '2', { timeout: 12000 })
  await expect(page.getByRole('heading', { name: /One book/ })).toBeVisible()
  await page.mouse.move(450, 300)
  await page.mouse.down()
  await page.mouse.move(610, 330, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('link', { name: 'Open app' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Follower count' })).toBeVisible()
  await expect(page.locator('html')).not.toHaveClass(/\blenis\b/)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
})

test('Offline file has four chapters on a phone and offers opt-in audio and the scenario Casebook', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.context().setOffline(true)
  await launch(page, pathToFileURL(resolve('dist/Mirage.html')).href + '#/mirage')
  await expect(page.getByRole('link', { name: 'Play Arena' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Watch Demo' })).toHaveCount(0)
  await expect(canvas(page)).toHaveAttribute('data-renderer', /^(webgl2|canvas)$/)
  const sound = page.getByRole('button', { name: 'Enable sound' })
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await sound.click()
  await page.getByRole('button', { name: 'Mute sound' }).click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await menu(page).click()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toBeFocused()
  for (const [y, scene, text] of [
    [3.42, '2', /One book/],
    [11.93, '3', /Harbor takes/],
    [15.78, '3', /The ninth/],
    [21.92, '4', /Flash fills/],
    [25, '4', /How far does/],
  ] as const) {
    await page.evaluate((value) => scrollTo(0, innerHeight * value), y)
    await expect(main(page)).toHaveAttribute('data-view', scene, { timeout: 9000 })
    await expect(page.getByRole('heading', { name: text })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await menu(page).click()
  await page.getByRole('dialog').getByRole('link', { name: 'Casebook' }).click()
  await expect(page.getByRole('button', { name: 'Open replay' })).toBeVisible({ timeout: 9000 })
  await page.getByRole('link', { name: 'Mirage home' }).click()
  await expect(main(page)).toHaveAttribute('data-ready', 'true', { timeout: 20000 })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('A lost graphics context can fall back to Canvas without losing the current chapter', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await launch(page, '/#/northline')
  await expect(page).toHaveURL(/#\/mirage$/)
  await menu(page).click()
  await page.getByRole('dialog').getByRole('button', { name: 'The crowd' }).click()
  await expect(main(page)).toHaveAttribute('data-view', '4')
  await expect(page.getByRole('link', { name: /Compare 100 followers/ })).toBeVisible()
  const before = await page.evaluate(() => scrollY)
  if ((await canvas(page).getAttribute('data-renderer')) === 'webgl2') {
    await canvas(page).dispatchEvent('webglcontextlost', { cancelable: true })
  }
  await expect(canvas(page)).toHaveAttribute('data-renderer', 'canvas', { timeout: 9000 })
  expect(await page.evaluate(() => scrollY)).toBe(before)
  await page.getByRole('button', { name: 'Mirage home' }).click()
  await expect(main(page)).toHaveAttribute('data-view', '1')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})
test('Story and dashboard report the same crossover and 100-follower group net', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await launch(page, '/#/mirage')
  const current = page.locator('.ms-readout')
  for (const [chapter, n, a, b] of [
    ['The signal', 1, '+$0.50', '+$0.20'],
    ['Crossover', 12, '+$2.00', '+$2.40'],
    ['The crowd', 100, '−$2.00', '+$8.00'],
  ] as const) {
    await page.getByRole('navigation').getByRole('button', { name: chapter }).click()
    await expect(current).toHaveAttribute('href', new RegExp('n=' + n + '&'))
    const group = n === 1 ? '1 follower' : n + ' followers'
    await expect(current).toHaveAccessibleName(`Compare ${group}. Flash ${a}, Harbor ${b}`)
    await expect(current).toContainText(a)
    await expect(current).toContainText(b)
  }
  await current.click()
  await expect(page.getByRole('spinbutton', { name: 'Follower count' })).toHaveValue('100')
  await expect(page.locator('.bot.Flash strong')).toContainText('−$2.00')
  await expect(page.locator('.bot.Harbor strong')).toContainText('+$8.00')
})
