import { test, expect, type Page, type WebSocketRoute } from '@playwright/test'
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
  const answer = () =>
    page
      .getByRole('status')
      .innerText()
      .then((text) => text.match(/lead at (\d+)/)?.[1])
  const first = await answer()
  expect(first).toBeDefined()
  await expect(page.locator('.pulse-stats > div').nth(1)).toContainText('First lead ' + first)
  await expect(page.locator('.pulse-axis')).toContainText('Flip ' + first)
  await page.getByText('Play again').tap()
  await expect(act).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByText(/perfect \/ 2 rounds/)).toBeVisible()
  expect(await answer()).not.toEqual(first)
  await page.getByRole('link', { name: 'Lens' }).tap()
  await expect(page.getByLabel('Example scoreboard')).toHaveValue('0')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(opened).toEqual([])
  await page.close()
})

test('Pulse walkthrough teaches the first lead change without a camera or socket', async ({
  page,
}) => {
  const opened: string[] = []
  await page.routeWebSocket(/.*/, async (socket) => {
    opened.push(socket.url())
    await socket.close()
  })
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.cameraRequested = 'true'
      throw new DOMException('Camera blocked by test', 'NotAllowedError')
    }
  })
  await page.goto('/?learn=1#/pulse')
  const figures = page.locator('.pulse-stats strong')
  const act = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await expect(figures).toHaveText(['+$2.50', '11 / 20', '+$2.20'])
  await act('Add one follower')
  await expect(figures).toHaveText(['+$2.00', '12 / 20', '+$2.40'])
  await act('Call the flip')
  await expect(page.getByRole('status')).toContainText('You caught the flip')
  await act('Try practice')
  await expect(page.getByRole('button', { name: 'Start practice' })).toBeEnabled()
  await expect(page.locator('html')).not.toHaveAttribute('data-camera-requested', 'true')
  expect(opened).toEqual([])
})

test('Pulse scores the follower shown at contact, even across a tick', async ({ page }) => {
  await page.goto('/#/pulse')
  await page.getByText('Start practice').click()
  const action = page.getByRole('button', { name: /Call the flip/ })
  await expect(action).toBeFocused()
  await expect(page.getByText('Orange Flash leads.')).toBeVisible()
  const follower = page.locator('.pulse-stats strong').nth(1)
  await action.hover()
  // Snapshot in the pointer event itself. A slow test runner may receive
  // the result of mouse.down() after the next animation frame.
  await follower.evaluate((label) => {
    document.addEventListener(
      'pointerdown',
      () => label.setAttribute('data-at-contact', label.textContent ?? ''),
      { once: true },
    )
  })
  await page.mouse.down()
  const atContact = (await follower.getAttribute('data-at-contact'))!
  expect(atContact).toMatch(/^\d+\s*\/\s*20$/)
  await expect(follower).not.toHaveText(atContact)
  await page.mouse.up()
  await expect(page.getByRole('status')).toContainText('You called ' + parseInt(atContact) + '.')
})

async function mockLoopback(
  page: Page,
  baseURL: string | undefined,
  connect: (socket: WebSocketRoute) => void,
) {
  // Fulfill every request locally from the test preview. No native SDK or webcam.
  await page.route('http://127.0.0.1:4179/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const response = await page.request.get(baseURL + path)
    await route.fulfill({ response })
  })
  await page.routeWebSocket('ws://127.0.0.1:4179/pulse', connect)
  await page.goto('http://127.0.0.1:4179/#/pulse')
  await page.getByText('Live pulse', { exact: true }).click()
}

test('camera failure explains how to retry without scoring a round', async ({ page, baseURL }) => {
  const message = 'Webcam unavailable. Close other camera apps and check desktop camera access.'
  await mockLoopback(page, baseURL, (socket) => {
    socket.onMessage((data) => {
      if (String(data) !== JSON.stringify({ type: 'start', consent: true })) return
      socket.send(JSON.stringify({ type: 'error', message }))
      socket.send(JSON.stringify({ type: 'stopped' }))
    })
  })
  const start = page.getByRole('button', { name: 'Start camera' })
  const consent = page.getByRole('checkbox')
  await consent.check()
  await start.click()
  const status = page.locator('.pulse-signal').getByRole('status')
  await expect(status).toContainText(message)
  await expect(status).toContainText('Session ended · No score')
  await expect(page.getByRole('heading', { name: 'No stable pulse received' })).toBeVisible()
  await expect(page.locator('.pulse-stats, .pulse-arena canvas')).toHaveCount(0)
  await expect(page.getByText(/Harbor took the lead|perfect \/ \d+ rounds/)).toHaveCount(0)
  await expect(consent).not.toBeChecked()
  await expect(start).toBeDisabled()
  await page.getByRole('button', { name: 'Try practice instead' }).click()
  await expect(page.getByRole('button', { name: 'Start practice' })).toBeEnabled()
  await expect(page.locator('.pulse-signal')).toHaveCount(0)
})

test('an unresponsive sensor times out and clears consent without awarding a score', async ({
  page,
  baseURL,
}) => {
  await page.clock.install()
  const events: string[] = []
  await mockLoopback(page, baseURL, (ws) => {
    ws.onMessage((data) => events.push(JSON.parse(String(data)).type))
  })
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect.poll(() => events).toEqual(['start'])
  await page.clock.fastForward(91_000)
  await expect(page.getByRole('status')).toContainText('The camera session reached its time limit.')
  await expect.poll(() => events).toEqual(['start', 'stop'])
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(page.locator('.pulse-stats, .pulse-arena')).toHaveCount(0)
})

test('navigating away during live setup stops the session and removes old status on return', async ({
  page,
  baseURL,
}) => {
  const events: string[] = []
  await mockLoopback(page, baseURL, (ws) => {
    ws.onMessage((data) => events.push(JSON.parse(String(data)).type))
  })
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect.poll(() => events).toEqual(['start'])
  await page.getByRole('link', { name: 'Lens' }).click()
  await expect.poll(() => events).toEqual(['start', 'stop'])
  await expect(page.getByLabel('Example scoreboard')).toBeVisible()
  await page.goBack()
  await expect(page.getByText('Start practice')).toBeVisible()
  await page.getByText('Live pulse', { exact: true }).click()
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await expect(page.getByRole('timer')).toHaveCount(0)
  expect(events).toEqual(['start', 'stop'])
})

test('multiple faces end the session with a specific explanation and no score', async ({
  page,
  baseURL,
}) => {
  await mockLoopback(page, baseURL, (socket) => {
    socket.onMessage((data) => {
      if (JSON.parse(String(data)).type !== 'start') return
      socket.send(JSON.stringify({ type: 'status', message: 'Waiting for a stable signal.' }))
      socket.send(
        JSON.stringify({
          type: 'error',
          message: 'More than one face detected. The session stopped. Only you should be in view.',
        }),
      )
    })
  })
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.getByRole('heading', { name: 'More than one face detected' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Only you should be in view.')
  await expect(page.getByText('Waiting for a stable signal.')).toHaveCount(0)
  await expect(page.locator('.pulse-arena, .pulse-stats')).toHaveCount(0)
  await expect(page.getByRole('checkbox')).not.toBeChecked()
})

test('mock loopback requires consent, pauses on stale input, resumes, and sends stop', async ({
  page,
  baseURL,
}) => {
  const events: string[] = []
  let socket: WebSocketRoute | undefined
  await mockLoopback(page, baseURL, (ws) => {
    socket = ws
    ws.onMessage((data) => events.push(String(data)))
  })
  const start = page.getByRole('button', { name: 'Start camera' })
  await expect(start).toBeDisabled()
  await page.getByRole('checkbox').check()
  expect(socket).toBeUndefined()
  await start.click()
  await expect.poll(() => events).toEqual([JSON.stringify({ type: 'start', consent: true })])
  await expect(page.getByRole('timer')).toBeVisible()
  await expect(page.locator('.pulse-arena, .pulse-stats')).toHaveCount(0)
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
  await expect(page.getByRole('status')).toContainText('You stopped the camera session.')
  await expect(page.locator('.pulse-arena, .pulse-stats')).toHaveCount(0)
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
