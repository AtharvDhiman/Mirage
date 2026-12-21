import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { localReceipt } from '../../packages/arena-client/receipt'
import { Codec } from '../../packages/arena-client/codec'
import type { Idl } from '@coral-xyz/anchor'
const base = '/arena.html#/arena/'
test('play every wallet-free challenge without mislabelling it a Devnet score', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const issues: string[] = []
  page.on('pageerror', (e) => issues.push(e.message))
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto(base + 'ai')
  await press('Run classifier')
  await expect(page.locator('.lab-result')).toHaveCount(0)
  await press('Reveal outcome')
  const event = page.waitForEvent('download')
  await press('Save round')
  const file = JSON.parse(await readFile(await (await event).path(), 'utf8'))
  expect(file.ranked).toBe(false)
  expect(file.data.decision.choice).toMatch(/^(Flash|Harbor|Wait)$/)
  await page.goto(base + 'history')
  await press('Replay Harbor')
  await expect(page.locator('.lab-result')).toBeVisible()
  await page.goto(base + 'random')
  await press('Draw practice book')
  await press('Copy Flash')
  await expect(page.locator('.lab-result')).toBeVisible()
  await page.goto(base + 'sealed')
  await press('Play a bot')
  await press('Lock Harbor')
  await expect(page.locator('.lab-result')).toHaveCount(0)
  await press('Verify and reveal both')
  await expect(page.locator('.lab-result')).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  expect(issues).toEqual([])
})
test('each downloaded round is a complete replay that agrees with the recorded Solana account', async ({
  page,
}) => {
  const codec = new Codec(JSON.parse(await readFile('solana/idl/mirage_arena.json', 'utf8')) as Idl)
  await page.goto(base + 'proof')
  const buttons = page.getByRole('button', { name: 'Download recorded receipt' })
  await expect(buttons).toHaveCount(2)
  const winners = new Set()
  for (const btn of await buttons.all()) {
    const ev = page.waitForEvent('download')
    await btn.click()
    const { input } = localReceipt(await readFile(await (await ev).path(), 'utf8'), codec)
    winners.add(input.state.winner)
    expect(
      input.state.seats
        .filter((s) => s.action_id)
        .map((s) => s.rank)
        .sort(),
    ).toEqual([8, 9])
    expect(input.transactions.map((t) => t.action)).toContain('claim')
  }
  expect(winners.size).toBe(2)
})
test('a visitor without an extension can inspect room rules and choose practice', async ({
  page,
}) => {
  await page.goto(base + 'create')
  await expect(page.getByText(/No compatible wallet/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create Devnet room' })).toBeDisabled()
  await page.getByRole('link', { name: /Try it without a wallet/ }).click()
  await expect(page.getByText('Pick your queue.')).toBeVisible()
})
