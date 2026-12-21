import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { receipt } from '../../packages/arena/receipt'
import market from '../../evidence/arena/network/Dt8PW59G9uQY4PryP71MiHJjDiqSZAKVkpveMgSjWb4n.receipt.json' with { type: 'json' }

const base = '/arena.html#/arena/'
test('an imported first-place decision stays selected and keeps the original source on export', async ({
  page,
}) => {
  await page.goto(base + 'verify')
  const original = receipt({ strategy: 'Flash', mode: 'ninth', position: 'early' }, 'b'.repeat(40))
  const input = page.locator('input[type=file]')
  const load = (value: unknown) =>
    input.setInputFiles({
      name: 'early.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(value)),
    })
  await load(original)
  await expect(page.locator('.ar-outcome h1')).toContainText('+$0.50')
  await expect(page.locator('.ar-facts h2')).toHaveText('Flash #8 win')
  await expect(page.getByLabel('Replay sequence')).toHaveValue('8')
  await page.getByRole('button', { name: 'What if I chose Harbor?' }).click()
  await expect(page.locator('.ar-facts .ar-note')).toContainText('+$0.20')
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Receipt', exact: true }).click()
  expect(JSON.parse(await readFile(await (await event).path(), 'utf8'))).toEqual(original)
  await load({ ...original, rows: [] })
  await expect(page.getByRole('status')).toContainText('mismatch')
  await expect(page.locator('.ar-outcome')).toHaveCount(0)
})

test('a shared replay keeps strategy and mode, switches priority, and permits another rematch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(base + 'replay/classic-Harbor-late')
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  await btn('Rematch').click()
  await expect(btn('Classic')).toHaveAttribute('aria-pressed', 'true')
  await expect(btn('You first')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.ar-cost')).toContainText('Harbor #10')
  await page.reload()
  await btn('Pace first').click()
  await btn('Copy Harbor').click()
  await expect(page.locator('.ar-outcome h1')).toContainText('+$0.20')
  await expect(page.locator('.ar-outcome h1')).toBeInViewport()
  await btn('Rematch').click()
  await expect(btn('You first')).toHaveAttribute('aria-pressed', 'true')
  await expect(btn('Copy Harbor')).toBeEnabled()
  await page.locator('header summary').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('header summary')).toBeFocused()
  await expect(page.locator('header details')).not.toHaveAttribute('open', '')
})

test('market and random labs open the correct ranked rules. Invalid presets cannot open a room', async ({
  page,
}) => {
  for (const [lab, id] of [
    ['market', '2'],
    ['random', '3'],
  ]) {
    await page.goto(base + lab)
    await page
      .getByRole('link', { name: /Create room/ })
      .first()
      .click()
    await expect(page.getByLabel('Ruleset')).toHaveValue(id)
    await expect(page.getByLabel('Wallet seats')).toHaveValue('2')
  }
  await page.goto(base + 'create/0-8')
  await expect(page.getByLabel('Ruleset')).toHaveValue('0')
  await expect(page.getByLabel('Wallet seats')).toHaveValue('8')
  await page.goto(base + 'create/1-8')
  await expect(page.locator('h1')).toHaveText('Invalid invite.')
})

// Reproduce a stored Devnet race deterministically. Live RPC checks run separately.
test('recorded market renders sale order, separates wins from claims and preserves rematch settings', async ({
  page,
}) => {
  const account = {
    data: [market.account, 'base64'],
    owner: market.program,
    lamports: 4107125,
    rentEpoch: 0,
    executable: false,
  }
  const context = { slot: market.slot }
  const answers: Record<string, unknown> = {
    getGenesisHash: market.genesis,
    getAccountInfo: {
      context,
      value: {
        ...account,
        data: ['', 'base64'],
        executable: true,
        owner: 'BPFLoaderUpgradeab1e11111111111111111111111',
      },
    },
    getMultipleAccounts: { context, value: [account, null] },
    getProgramAccounts: { context, value: [{ pubkey: market.room, account }] },
  }
  await page.routeWebSocket('wss://api.devnet.solana.com/**', (ws) => ws.onMessage(() => {}))
  await page.route('https://api.devnet.solana.com/**', async (route) => {
    const { id, method } = route.request().postDataJSON()
    expect(method in answers).toBe(true)
    await route.fulfill({ json: { id, jsonrpc: '2.0', result: answers[method] } })
  })
  await page.setViewportSize({ width: 360, height: 760 })
  await page.goto(base + 'watch/' + market.room)
  await expect(page.getByText(/Collectible unclaimed/)).toBeVisible()
  const exits = page
    .locator('h3')
    .filter({ hasText: 'Accepted exits' })
    .locator('..')
    .locator('.an-entry')
  await expect(exits).toHaveCount(2)
  await expect(exits.first()).toContainText('#9')
  await expect(exits.first()).toContainText('$100.50')
  await expect(exits.last()).toContainText('#10')
  await expect(exits.last()).toContainText('$100.00')
  await expect(page.locator('body')).not.toContainText('Core ownership confirmed')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  await page.getByRole('link', { name: /Rematch/ }).click()
  await expect(page.getByLabel('Ruleset')).toHaveValue('2')
  await page.goto(base + 'standings')
  await page.getByLabel('Ruleset').selectOption('2')
  await page.locator('.an details summary').first().click()
  await expect(page.getByText(/1 round win · 1 result/)).toBeVisible()
  await expect(page.locator('body')).not.toContainText('trophies earned')
})
