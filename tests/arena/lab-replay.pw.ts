import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { source } from '../../packages/arena-lab/market'

const base = '/arena.html#/arena/'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

test('two practice seats can exchange reveals even if A verifies before sending theirs', async ({
  page,
}) => {
  const a = page
  const b = await page.context().newPage()
  await Promise.all([a, b].map((p) => p.goto(base + 'sealed')))
  await button(a, 'Host by code').click()
  await b.getByLabel('Join by code').fill(await a.getByLabel('Room code').inputValue())
  await button(b, 'Join as B').click()
  await Promise.all([a, b].map((p) => button(p, 'Lock Flash').click()))
  const mine = (p: Page) => p.getByLabel('Send your commitment to the other seat')
  const reveal = (p: Page) => p.getByLabel(/Share your reveal with the other seat/)
  await a.getByLabel('Other commitment').fill(await mine(a).inputValue())
  await button(a, 'Bind commitments').click()
  await expect(a.getByRole('alert')).toContainText('your own commitment')
  await expect(reveal(a)).toHaveCount(0)
  await Promise.all(
    [a, b].map(async (p, i) => {
      await expect(reveal(p)).toHaveCount(0)
      await p.getByLabel('Other commitment').fill(await mine(i ? a : b).inputValue())
    }),
  )
  await expect(a.getByRole('alert')).toHaveCount(0)
  await Promise.all([a, b].map((p) => button(p, 'Bind commitments').click()))
  for (const [receiver, sender] of [
    [a, b],
    [b, a],
  ]) {
    await receiver.getByLabel('Other reveal').fill(await reveal(sender).inputValue())
    await button(receiver, 'Verify both').click()
    const results = receiver.locator('.lab-result')
    await expect(results).toHaveCount(2)
    await expect(results.nth(0)).toContainText('Rank 8')
    await expect(results.nth(1)).toContainText('Rank 9')
    await expect(results.nth(1)).toContainText('−$0.50')
    await expect(
      receiver.getByRole('heading', {
        name: receiver === a ? 'Seat A · Flash · You' : 'Seat B · Flash · You',
      }),
    ).toBeVisible()
    await expect(reveal(receiver)).toBeVisible()
  }
  await button(a, 'New round').click()
  await expect(reveal(a)).toHaveCount(0)
  await b.close()
})

// A deterministic local feed fixture for exercising the practice clock. No live pricing or transactions.
async function startMarket(page: Page) {
  const start = 1797833963
  await page.clock.install({ time: new Date(start * 1000) })
  const bytes = Buffer.alloc(144)
  bytes.write(source.discriminator, 0, 'hex')
  bytes[40] = 1
  bytes.write(source.feedBytes, 41, 'hex')
  bytes.writeBigInt64LE(5000000000n, 73)
  bytes.writeInt32LE(8, 89)
  bytes.writeBigInt64LE(BigInt(start), 93)
  await page.route(source.rpc, async (route) => {
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        result: {
          context: { slot: 1 },
          value: {
            owner: source.owner,
            executable: false,
            data: [bytes.toString('base64'), 'base64'],
          },
        },
      },
    })
  })
  await page.goto(base + 'market')
  await button(page, 'Start timed practice').click()
  await button(page, 'Sign Flash copy').click()
  await expect(button(page, 'Sign early exit')).toBeEnabled()
}

async function exported(page: Page) {
  const event = page.waitForEvent('download')
  await button(page, 'Save round').click()
  return JSON.parse(await readFile(await (await event).path(), 'utf8')).data
}

test('the first exit freezes the practice snapshot and the clock across the deadline', async ({
  page,
}) => {
  await startMarket(page)
  await button(page, 'Sign early exit').click()
  await expect(page.getByText('Round finished')).toBeVisible()
  await expect(page.getByText(/Next modeled bid/)).toHaveCount(0)
  await expect(page.getByText(/\d+s left/)).toHaveCount(0)
  const before = await exported(page)
  expect(before.result.positions[0]).toMatchObject({
    status: 'closed',
    net: '50',
  })
  expect(before.result.positions[1].status).toBe('open')
  await page.clock.fastForward(61000)
  expect(await exported(page)).toEqual(before)
  await button(page, 'Reset').click()
  await expect(button(page, 'Start timed practice')).toBeEnabled()
})

test('a rival sale updates the next bid and a player who times out receives no score', async ({
  page,
}) => {
  await startMarket(page)
  await button(page, 'Simulate rival sale').click()
  await expect(page.getByText(/scripted rival sold first/)).toContainText('$100.50')
  await expect(page.getByText(/Next modeled bid/)).toContainText('$100.00')
  await expect(page.getByText(/Sell first, or/)).toHaveCount(0)
  await page.clock.fastForward(61000)
  await expect(page.getByText('Time expired')).toBeVisible()
  await expect(page.getByText('No exit recorded')).toBeVisible()
  const snapshot = await exported(page)
  expect(snapshot.result.positions[0]).toMatchObject({
    status: 'unresolved',
    net: null,
  })
  expect(snapshot.result.positions[1]).toMatchObject({
    status: 'closed',
    net: '50',
  })
})

test('the historical heading and result follow the selected exit day', async ({ page }) => {
  await page.goto(base + 'history')
  await button(page, 'Replay Harbor').click()
  await expect(page.locator('.lab-result')).toContainText('Harbor · Rank 1')
  await button(page, 'Replay Flash').click()
  await expect(page.locator('.lab-result')).toContainText('Flash · Rank 9')
  await expect(button(page, 'Replay Harbor')).toHaveAttribute('aria-pressed', 'false')
  await expect(button(page, 'Replay Flash')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('combobox', { name: 'Exit' }).selectOption('1')
  await expect(page.getByText('What changes by 4 June?')).toBeVisible()
  await expect(page.locator('.lab-result')).toHaveCount(0)
  await expect(button(page, 'Replay Flash')).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Replay Harbor').click()
  expect((await exported(page)).trade.to.day).toBe('2024-06-04')
})

test('source and room links have full touch targets on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  for (const mode of ['random', 'market', 'history']) {
    await page.goto(base + mode)
    const link = page.getByRole('link', {
      name: mode === 'history' ? /European Central Bank/ : /Create room/,
    }).first()
    await expect(link).toBeVisible()
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  }
})

test('practice draws consume one unit from the chosen book and clear the pick on reset', async ({
  page,
}) => {
  await page.goto(base + 'random')
  for (const strategy of ['Harbor', 'Flash']) {
    await button(page, 'Draw practice book').click()
    const depth = page.getByText(/Eight simulated orders entered/)
    await expect(depth).toContainText('Before your order')
    await expect(depth).toContainText('Harbor has 52.')
    const choice = button(page, 'Copy ' + strategy)
    await expect(choice).toHaveAttribute('aria-pressed', 'false')
    await choice.click()
    await expect(choice).toHaveAttribute('aria-pressed', 'true')
    await expect(button(page, 'Copy Flash')).toBeDisabled()
    await expect(button(page, 'Copy Harbor')).toBeDisabled()
    await expect(page.locator('.lab-result')).toContainText(strategy + ' · Rank 9')
    const snapshot = await exported(page)
    expect(snapshot.pick).toBe(strategy)
    const flashLeft = Math.max(0, snapshot.chosen.depth - (strategy === 'Flash' ? 9 : 8))
    await expect(depth).toContainText('After your order')
    await expect(depth).toContainText('Flash has ' + flashLeft + ' units left at $100.')
    await expect(depth).toContainText('Harbor has ' + (strategy === 'Harbor' ? 51 : 52) + '.')
    await button(page, 'New round').click()
    await expect(page.locator('.lab-result')).toHaveCount(0)
    await expect(button(page, 'Save round')).toHaveCount(0)
  }
})
