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

test('Lens is home, compares seven scorecards and exports a printable report', async ({ page }) => {
  await page.goto('/')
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
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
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
