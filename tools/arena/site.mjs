import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const live = process.argv.includes('--live')
const capture = process.argv.includes('--screens')
const url = live ? 'https://atharvdhiman.github.io/Mirage/arena/' : 'http://127.0.0.1:4210/public/'
const manifest = JSON.parse(readFileSync('dist-arena/public.json', 'utf8'))
const out = 'submission/magicblock/screens'
if (capture) mkdirSync(out, { recursive: true })
const screenshot = async (p, name) => {
  if (capture)
    await p.screenshot({ path: out + '/' + name + '.png', fullPage: true, animations: 'disabled' })
}
for (const [file, sha] of Object.entries(manifest)) {
  const r = await fetch(url + file + '?v=' + sha.slice(0, 10), {
    signal: AbortSignal.timeout(28000),
  })
  assert(r.ok, file + ' ' + r.status)
  assert.equal(
    createHash('sha256')
      .update(new Uint8Array(await r.arrayBuffer()))
      .digest('hex'),
    sha,
    file,
  )
}
console.log('Verified', Object.keys(manifest).length, 'asset hashes at', url)
const b = await chromium.launch()
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 920 }, reducedMotion: 'reduce' })
  const issues = []
  let subscribed = false
  p.on('websocket', (ws) => {
    if (new URL(ws.url()).hostname !== 'api.devnet.solana.com') return
    ws.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(payload.toString())
      if (typeof msg.result === 'number' && msg.id !== undefined) subscribed = true
    })
  })
  p.on('pageerror', (e) => issues.push(e.message.slice(0, 160)))
  p.on('request', (req) => {
    if (!['GET', 'HEAD', 'POST'].includes(req.method())) issues.push(req.method())
  })
  p.setDefaultTimeout(22000)
  const check = async () => {
    await p.evaluate(() => document.fonts.ready)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    assert.deepEqual(issues, [])
  }
  await p.goto(url)
  await p.getByText('Try in 30 seconds').waitFor()
  await check()
  await screenshot(p, 'home')
  console.log('Signed out ·', await p.title())
  await p.getByText('See both Devnet rounds').click()
  await p.locator('.ar-proof').last().waitFor()
  await check()
  await screenshot(p, 'proof')
  const watches = await p.getByText('Watch replay').evaluateAll((links) => links.map((a) => a.href))
  assert.equal(watches.length, 2)
  for (const [i, link] of watches.entries()) {
    await p.goto(link)
    await p.reload()
    await p
      .getByText('Core ownership confirmed', { exact: false })
      .first()
      .waitFor({ timeout: 32000 })
      .catch(async () => {
        console.log('Watch response', (await p.locator('.ar-screen').innerText()).slice(0, 490))
        throw Error('No owner confirmation')
      })
    await check()
    assert(
      await p
        .locator('.an-collectible img')
        .evaluate((img) => img.complete && img.naturalWidth > 0),
    )
    console.log('Confirmed owner in spectator view', link)
    if (i === 0) await screenshot(p, 'spectator')
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto(url + '#/arena/practice')
  await p.getByText('Copy Flash', { exact: true }).waitFor()
  await check()
  await p.getByText('Copy Flash', { exact: true }).click()
  await p.getByText('What if I chose Harbor?').click()
  await p.getByText(/Hypothetical Harbor/).waitFor()
  assert.match(await p.locator('h1').innerText(), /0\.50/)
  await check()
  await screenshot(p, 'mobile-replay')
  console.log('Mobile practice, replay, alternate book and signed-out spectator checks passed')
  assert(subscribed, 'No acknowledged Solana account subscription')
  console.log('Solana WebSocket subscription acknowledged')
  await p.goto(url + '#/arena/sealed')
  await p.getByText('Replay Devnet match').click()
  for (const expired of [false, true]) {
    if (expired) await p.getByRole('button', { name: 'Timeout', exact: true }).click()
    await p.getByText('Verify on Devnet', { exact: true }).click()
    await p
      .getByText(expired ? /Verified on Devnet. Both cards/ : /Verified on Devnet. Both wallets/)
      .waitFor()
    await check()
    if (!expired) await screenshot(p, 'private-replay')
  }
  console.log('Private published match and timeout replayed on a phone viewport')
  await p.goto(url + '#/arena/standings')
  await p.getByText(/Finalized slot/).waitFor()
  await check()
  console.log('Read finalized standings')
} finally {
  await b.close()
}
