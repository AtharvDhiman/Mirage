import { test, expect, type WebSocketRoute } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { AxeBuilder } from '@axe-core/playwright'

test('practice works on small screens with no device or socket access', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const opened: string[] = []
  page.on('websocket', (s) => opened.push(s.url()))
  await page.goto(baseURL + '/#/pulse')
  await page.getByText('Live pulse', { exact: true }).tap()
  await expect(page.getByRole('link', { name: 'Local setup' })).toBeVisible()
  await expect(page.getByText('Start camera')).toHaveCount(0)
  await page.getByText('Try practice instead').tap()
  await page.getByText('Start practice').tap()
  const act = page.getByRole('button', { name: /Call the flip/ })
  await expect(act).toBeInViewport()
  await expect(page.getByText('Motion off')).toBeVisible()
  await act.tap()
  await expect(page.getByRole('status')).toContainText('Harbor took the lead')
  await page.getByText('Play again').tap()
  await expect(act).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByText(/perfect \/ 2 rounds/)).toBeVisible()
  await page.getByRole('link', { name: 'Lens' }).tap()
  await expect(page.getByLabel('Example scoreboard')).toHaveValue('0')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(opened).toEqual([])
  await page.close()
})

test('mock loopback requires consent, pauses on stale input, resumes, and sends stop', async ({
  page,
  baseURL,
}) => {
  // Fulfill every request locally from the test preview. No native SDK or webcam.
  const events: string[] = []
  let socket: WebSocketRoute | undefined
  await page.route('http://127.0.0.1:4179/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const response = await page.request.get(baseURL + path)
    await route.fulfill({ response })
  })
  await page.routeWebSocket('ws://127.0.0.1:4179/pulse', (ws) => {
    socket = ws
    ws.onMessage((data) => events.push(String(data)))
  })
  await page.goto('http://127.0.0.1:4179/#/pulse')
  await page.getByText('Live pulse', { exact: true }).click()
  const start = page.getByRole('button', { name: 'Start camera' })
  await expect(start).toBeDisabled()
  await page.getByRole('checkbox').check()
  expect(socket).toBeUndefined()
  await start.click()
  await expect.poll(() => events).toEqual([JSON.stringify({ type: 'start', consent: true })])
  const emit = (bpm: number, confidence: number) =>
    socket!.send(JSON.stringify({ type: 'pulse', bpm, confidence }))
  emit(84, 60)
  await expect(page.getByText('Finding a pulse…')).toBeVisible()
  emit(76, 81)
  await expect(page.getByText('76 BPM')).toBeVisible()
  await expect(page.getByText(/Clock paused/)).toBeVisible({ timeout: 7000 })
  await expect(page.getByText(/Call the flip/)).toHaveCount(0)
  emit(82, 90)
  await expect(page.getByText('82 BPM')).toBeVisible()
  await page.getByText('Stop camera').click()
  await expect.poll(() => events[1]).toBe(JSON.stringify({ type: 'stop' }))
  await expect(start).toBeDisabled()
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await expect(page.getByText('82 BPM')).toHaveCount(0)
})

test('all three images and their recorded answers work from the standalone file', async ({
  page,
}) => {
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/Mirage.html')).href + '#/lens')
  const select = page.getByLabel('Example scoreboard')
  for (const [i, net] of ['-2.00', '+8.00', ''].entries()) {
    await select.selectOption(String(i))
    await expect
      .poll(() => page.locator('.ml-image img').evaluate((e: HTMLImageElement) => e.naturalWidth))
      .toBe(704)
    await expect(page.getByLabel('Group net (USD)')).toHaveValue(net)
    await page.getByText('Compare with replay').click()
    await expect(page.locator('#ml-verdict')).toHaveText(
      i === 2 ? 'Incomplete reading' : 'Both figures match',
    )
  }
  await expect(page.getByRole('cell', { name: 'Missing' })).toBeVisible()
  await page.getByLabel('Group net (USD)').fill('-2')
  await page.getByText('Compare with replay').click()
  await expect(page.locator('#ml-verdict')).toHaveText('Figures differ')
  await expect(page.getByText(/Includes your edits/)).toBeVisible()
  await page.getByText('Reset edits').click()
  await expect(page.getByLabel('Group net (USD)')).toHaveValue('')
  await expect(page.locator('#ml-verdict')).toHaveCount(0)
  await page.getByText('Compare with replay').click()
  await page.getByText('Open this comparison').click()
  await expect(page).toHaveURL(/compare.*n=12&bot=Flash/)
})

test('the two public experiences pass axe WCAG A and AA checks', async ({ page }) => {
  for (const name of ['pulse', 'lens']) {
    await page.goto('/#/' + name)
    await page.locator(name === 'pulse' ? '.pulse-board' : '.ml-review').waitFor()
    if (name === 'lens') await page.getByText('Compare with replay').click()
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  }
})
