import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'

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

test('Lens compares seven scorecards and exports a printable report', async ({ page }) => {
  await page.goto('/#/lens')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mirage Lens')
  const example = page.getByLabel('Example scoreboard')
  await expect(example.locator('option')).toHaveCount(7)
  for (const [i, expected] of [
    'Figures differ',
    'Both figures match',
    'Both figures match',
    'Incomplete reading',
  ].entries()) {
    await example.selectOption(String(i + 3))
    const compare = page.getByText('Compare with replay')
    if (i >= 2) {
      await compare.click()
      await expect(page.getByRole('alert')).toContainText('confirm')
      await expect(page.locator('#ml-verdict')).toHaveCount(0)
      await page.getByRole('checkbox').check()
    }
    await compare.click()
    await expect(page.locator('#ml-verdict')).toHaveText(expected)
    if (i === 0) {
      await expect(page.locator('.ml-flag')).toContainText('Opposite signs')
      const event = page.waitForEvent('download')
      await page.getByText('Download report').click()
      const report = await event
      expect(report.suggestedFilename()).toBe('mirage-lens-report.html')
      const doc = await page.context().newPage()
      await doc.setContent(await readFile(await report.path(), 'utf8'))
      await expect(doc.locator('body')).toContainText('Opposite signs')
      await expect(doc.locator('script, img')).toHaveCount(0)
      await doc.close()
    }
  }
})

test('public manual uploads stay in the browser and cannot inherit an example answer', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') requests.push(r.url())
  })
  await page.route('**/reader/worker.min.js', (route) => route.abort())
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/#/lens')
  await page.locator('input[type=file]').setInputFiles('tools/vision/examples/blurred.png')
  await expect(page.getByText('Check image quality')).toBeVisible()
  await expect(page.getByLabel('Group net (USD)')).toHaveValue('')
  await page.getByLabel('Strategy', { exact: true }).selectOption('Flash')
  await page.getByLabel('Followers', { exact: true }).fill('100')
  await page.getByLabel('Group net (USD)').fill('-2.00')
  await page.getByLabel('Filled orders').fill('20')
  await page.getByRole('checkbox').check()
  await page.getByText('Compare with replay').click()
  await expect(page.locator('#ml-verdict')).toHaveText('Both figures match')
  await expect(page.getByRole('columnheader', { name: 'Model' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Enlarge image' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('input[type=file]').setInputFiles('tools/vision/examples/clipped.png')
  await expect(page.locator('.ml-quality')).toContainText('cut off')
  await expect(page.locator('#ml-verdict')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('Lens review and results pass axe WCAG A and AA checks', async ({ page }) => {
  await page.goto('/#/lens')
  await page.getByText('Compare with replay').click()
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
})

test('browser AI reads new pixels automatically with same-origin assets and no image transfer', async ({
  page,
}) => {
  await page.goto('/#/lens')
  const requests: string[] = []
  const reader: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.protocol === 'blob:' || u.protocol === 'data:') return
    if (r.method() !== 'GET' || u.origin !== new URL(page.url()).origin || u.search)
      requests.push(r.url())
    if (u.pathname.includes('/reader/')) reader.push(u.pathname)
  })
  const file = page.locator('input[type=file]')
  await file.setInputFiles('tools/vision/examples/flash.png')
  await expect(page.getByText('4 of 4 fields read')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('#ml-net')).toHaveValue('-2.00')
  await expect(page.locator('#ml-total')).toHaveValue('100')
  await page.getByText('Compare with replay').click()
  await expect(page.locator('#ml-verdict')).toHaveText('Both figures match')
  const event = page.waitForEvent('download')
  await page.getByText('Download report').click()
  const html = await readFile(await (await event).path(), 'utf8')
  expect(html).toContain('Browser OCR')
  expect(html).not.toContain('Synthetic replay\nStrategy')
  await page.setViewportSize({ width: 375, height: 800 })
  const pixels = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 620
    canvas.height = 360
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 620, 360)
    ctx.fillStyle = 'black'
    ctx.font = 'bold 32px Arial'
    ;['Strategy Harbor', 'Total followers 63', 'Group net +$12.60', 'Filled 63'].forEach(
      (label, i) => ctx.fillText(label, 40, 65 + i * 75),
    )
    return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]
  })
  await file.setInputFiles({
    name: 'flash.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(pixels, 'base64'),
  })
  await expect(page.locator('#ml-total')).toHaveValue('63', { timeout: 15000 })
  await expect(page.locator('#ml-strategy')).toHaveValue('Harbor')
  await expect(page.locator('#ml-net')).toHaveValue('+12.60')
  await expect(page.locator('#ml-filled')).toHaveValue('63')
  await expect(page.locator('#ml-verdict')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  expect(reader).toContain('/reader/eng.traineddata.gz')
  expect(reader.some((x) => x.includes('transformers') || x.includes('vision-worker'))).toBe(false)
  expect(requests).toEqual([])
})

test('paste reads a general screenshot, shows the extracted figures and leaves replay optional', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/#/lens')
  await page.locator('.ml-image img').waitFor()
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 300
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, 600, 300)
    ctx.fillStyle = 'white'
    ctx.font = '36px Arial'
    ctx.fillText('Order summary', 50, 70)
    ctx.fillText('Total $25.00', 50, 150)
    ctx.fillText('Discount 15%', 50, 230)
    const data = new DataTransfer()
    const image = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!)))
    data.items.add(new File([image], 'order.png', { type: 'image/png' }))
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }))
  })
  await expect(page.locator('.ml-insights')).toContainText('25.00', { timeout: 15000 })
  await expect(page.locator('.ml-insights')).toContainText('15%')
  await expect(page.locator('#ml-strategy')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByText('Review as a scorecard').click()
  await expect(page.locator('#ml-total')).toHaveValue('')
})

test('stopping a scan and switching images cannot overwrite a recorded answer', async ({
  page,
}) => {
  await page.goto('/#/lens')
  await page.route('**/reader/worker.min.js', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600))
    await route.continue()
  })
  await page.locator('input[type=file]').setInputFiles('tools/vision/examples/ticket.png')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByText('Enter the figures')).toBeVisible()
  await page.getByText('Read again').click()
  await page.getByLabel('Example scoreboard').selectOption('1')
  await expect(page.locator('#ml-net')).toHaveValue('+8.00')
  await expect(page.locator('.ml-running')).toHaveCount(0)
})
