import { expect, test, type Page } from '@playwright/test'

const routes = ['Compare', 'Run lab', 'Evidence', 'History', 'Method'] as const
type Route = (typeof routes)[number]
type Motion = 'running' | 'paused' | 'reduced'
const scene = (page: Page) => page.locator('canvas[data-mirage-scene]')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const nav = (page: Page, name: Route) =>
  page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true })
const followers = (page: Page) => page.getByRole('spinbutton', { name: 'Follower count' })

test.use({ contextOptions: { reducedMotion: 'no-preference' } })
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((e) => e.message)).toEqual([])
})

async function checkRoute(
  page: Page,
  name: Route,
  motion: Motion,
  count: number,
  leader: 'a' | 'b' | 'tie' | 'unavailable',
) {
  await expect(page).toHaveURL((url) => {
    const [path, query] = url.hash.split('?')
    const n = new URLSearchParams(query).get('n') ?? '1'
    return path === '#/' + name.toLowerCase().replace(' ', '-') && n === String(count)
  })
  await expect(nav(page, name)).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  const canvas = scene(page)
  await expect(canvas).toHaveCount(1)
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveAttribute('data-page', name)
  await expect(canvas).toHaveAttribute('data-motion', motion)
  await expect(canvas).toHaveAttribute('data-count', String(count))
  await expect(canvas).toHaveAttribute('data-leader', leader)
  await expect(button(page, motion === 'running' ? 'Pause motion' : 'Play motion')).toBeVisible()
}

// Ignore hover colors and ongoing decorative effects. Watch finite motion on the
// page, including browser-generated view-transition pseudo-elements.
const routeMoving = (page: Page) =>
  page.evaluate(() =>
    document.getAnimations().some((animation) => {
      const effect = animation.effect
      if (!(effect instanceof KeyframeEffect) || animation.playState !== 'running') return false
      const duration = Number(effect.getComputedTiming().activeDuration)
      if (!Number.isFinite(duration) || duration <= 1) return false
      if (effect.pseudoElement?.includes('view-transition')) return true
      if (!effect.target?.closest('main') && !effect.target?.querySelector('main')) return false
      return effect
        .getKeyframes()
        .some((frame) =>
          ['opacity', 'transform', 'translate', 'scale', 'clipPath', 'filter'].some(
            (key) => key in frame,
          ),
        )
    }),
  )

// Sample the middle of the composited surface, avoiding the toggle and edge
// masks. This also works after WebGL has discarded its drawing buffer.
async function sample(page: Page) {
  const png = await scene(page).screenshot({ scale: 'css' })
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(96, 48).getContext('2d')!
    const { width: w, height: h } = image
    ctx.drawImage(image, w * 0.15, h * 0.15, w * 0.7, h * 0.7, 0, 0, 96, 48)
    image.close()
    const pixels = ctx.getImageData(0, 0, 96, 48).data
    const light = []
    for (let i = 0; i < pixels.length; i += 4)
      light.push(Math.max(pixels[i], pixels[i + 1], pixels[i + 2]))
    return light
  }, png.toString('base64'))
}

async function checkDrawing(page: Page, playing: boolean) {
  // Let navigation finish before measuring the scene's independent motion.
  await expect.poll(() => routeMoving(page)).toBe(false)
  const first = await sample(page)
  expect(first.filter((light) => light > 60).length).toBeGreaterThan(12)
  const changed = async () => {
    const next = await sample(page)
    return next.filter((light, i) => Math.abs(light - first[i]) > 8).length
  }
  if (playing) {
    await expect.poll(changed).toBeGreaterThan(12)
  } else {
    await page.evaluate(async () => {
      for (let frame = 0; frame < 8; frame++) await new Promise(requestAnimationFrame)
    })
    expect(await changed()).toBeLessThan(5)
  }
}

test('each route animates the same dashboard canvas and inherits the last pause choice', async ({
  page,
}) => {
  await page.goto('/#/compare')
  await followers(page).fill('12')
  await page.evaluate(() => document.fonts.ready)
  const original = await scene(page).elementHandle()
  for (const name of routes) {
    await test.step(name, async () => {
      if (name !== 'Compare') {
        await nav(page, name).click()
        await checkRoute(page, name, 'paused', 12, 'b')
        await button(page, 'Play motion').press('Enter')
      }
      await checkRoute(page, name, 'running', 12, 'b')
      expect(await scene(page).evaluate((node, first) => node === first, original)).toBe(true)
      await checkDrawing(page, true)
      await button(page, 'Pause motion').click()
      await checkRoute(page, name, 'paused', 12, 'b')
      await checkDrawing(page, false)
    })
  }
  await nav(page, 'Compare').click()
  await checkRoute(page, 'Compare', 'paused', 12, 'b')
  await expect(followers(page)).toHaveValue('12')
  await page.getByRole('slider').press('ArrowLeft')
  await checkRoute(page, 'Compare', 'paused', 11, 'a')
  await button(page, 'Play motion').click()
  await nav(page, 'Method').click()
  await checkRoute(page, 'Method', 'running', 11, 'a')
})

test('rapid switches and browser history keep the latest controls and replay in sync', async ({
  page,
}) => {
  await page.goto('/#/compare?v=1&n=100&bot=Harbor&case=flat&lot=1&cap=10100&fee=0')
  await checkRoute(page, 'Compare', 'running', 100, 'tie')
  // Do not wait for each intermediate animation to complete.
  for (const name of ['Run lab', 'Method', 'Evidence', 'History'] as const)
    await nav(page, name).dispatchEvent('click')
  await checkRoute(page, 'History', 'running', 100, 'tie')
  await button(page, 'Incomplete').click()
  await expect(button(page, 'Incomplete')).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await checkRoute(page, 'Evidence', 'running', 100, 'tie')
  await button(page, 'Replay receipt').click()
  await expect(page.getByRole('status')).toContainText('Replay matches')
  await page.goForward()
  await checkRoute(page, 'History', 'running', 100, 'tie')
  await nav(page, 'Run lab').click()
  await expect(page.getByLabel('Scenario')).toHaveValue('flat')
  await expect(button(page, 'Harbor')).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Scenario').selectOption('crossing')
  await button(page, 'Apply to comparison').click()
  await checkRoute(page, 'Compare', 'running', 100, 'b')
  await expect(followers(page)).toHaveValue('100')
  await nav(page, 'Run lab').click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await checkRoute(page, 'Run lab', 'reduced', 100, 'b')
  await page.getByLabel('Scenario').selectOption('thin')
  await button(page, 'Apply to comparison').click()
  await checkRoute(page, 'Compare', 'reduced', 100, 'unavailable')
  await nav(page, 'Evidence').click()
  await checkRoute(page, 'Evidence', 'reduced', 100, 'unavailable')
})

test.describe('small touch screen', () => {
  test.use({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
    isMobile: true,
    contextOptions: { reducedMotion: 'reduce' },
  })

  test('reduced motion skips page transitions and keeps the scene still until explicit play', async ({
    page,
  }) => {
    await page.goto('/#/method')
    await page.evaluate(() => document.fonts.ready)
    for (const name of routes) {
      await nav(page, name).tap()
      expect(await routeMoving(page)).toBe(false)
      await checkRoute(page, name, 'reduced', 1, 'a')
      await expect(scene(page)).toBeInViewport()
      await expect(button(page, 'Play motion')).toBeInViewport()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      await checkDrawing(page, false)
    }
    await button(page, 'Play motion').tap()
    await checkRoute(page, 'Method', 'running', 1, 'a')
    await checkDrawing(page, true)
    await nav(page, 'Evidence').tap()
    await checkRoute(page, 'Evidence', 'running', 1, 'a')
    await button(page, 'Pause motion').tap()
    await checkRoute(page, 'Evidence', 'paused', 1, 'a')
  })
})

test('dashboard keeps the selected replay when the graphics context is lost', async ({ page }) => {
  await page.goto('/#/compare')
  await followers(page).fill('100')
  await nav(page, 'Evidence').click()
  await checkRoute(page, 'Evidence', 'running', 100, 'b')
  if ((await scene(page).getAttribute('data-renderer')) === 'webgl2') {
    await scene(page).dispatchEvent('webglcontextlost', { cancelable: true })
  }
  await expect(scene(page)).toHaveAttribute('data-renderer', 'canvas')
  await expect(page.getByRole('heading', { name: /Flash · 100 followers/ })).toBeVisible()
  await nav(page, 'Method').click()
  await checkRoute(page, 'Method', 'running', 100, 'b')
  await checkDrawing(page, true)
  await nav(page, 'Compare').click()
  await expect(followers(page)).toHaveValue('100')
})
