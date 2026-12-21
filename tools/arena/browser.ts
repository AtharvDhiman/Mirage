// Opt-in Devnet browser integration. Use only with the isolated test build on loopback.
// A Playwright Wallet Standard test adapter passes unsigned instructions to Node.
// The node signer admits one room, an ordered list of approved actions and no transfers.
import { chromium, expect, type Page } from '@playwright/test'
import { ComputeBudgetProgram, Keypair, Transaction, PublicKey, Connection } from '@solana/web3.js'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import assert from 'node:assert/strict'
import type { Idl } from '@coral-xyz/anchor'
import {
  BASE,
  GENESIS,
  Codec,
  PROGRAM,
  ZERO,
  roomAddress,
  type Input,
} from '../../packages/arena-client/codec'
import { NetworkClient } from '../../packages/arena-client/transport'
const origin = 'http://127.0.0.1:4210'
const initial = process.argv.find((v) => v.startsWith('--resume='))?.slice(9)
const split = process.argv.includes('--split')
if (!process.argv.includes('--execute'))
  throw Error('Opt-in Devnet test only. Start the verified local preview before --execute.')
const connection = new Connection(BASE, 'finalized')
assert.equal(await connection.getGenesisHash(), GENESIS)
assert((await connection.getAccountInfo(PROGRAM))?.executable)
const publicKeys = [
  '4czWD7ZCu3LwzK29Qh6yr96UfExe2q65xjvYjZePM7iD',
  'HDJfiSR3Eb7KZTBkwAMCuwb7YiMWUprFKJbJNSdfHgfC',
]
const cache =
  process.platform === 'win32'
    ? execFileSync(
        'wsl.exe',
        ['-d', 'Ubuntu', '--', 'bash', '-lc', 'wslpath -w ~/.cache/mirage-arena'],
        { encoding: 'utf8', windowsHide: true },
      ).trim()
    : join(homedir(), '.cache', 'mirage-arena')
const idl = JSON.parse(readFileSync('solana/idl/mirage_arena.json', 'utf8')) as Idl
const codec = new Codec(idl)
const network = new NetworkClient(codec)
await network.cluster(true)
await network.validator(true)
let room: PublicKey | undefined = initial ? new PublicKey(initial) : undefined
if (room) {
  const proof = JSON.parse(readFileSync('evidence/arena/ui-' + room.toBase58() + '.json', 'utf8'))
  assert.equal(proof.room, room.toBase58())
  assert.equal(proof.signed[0].action, 'create')
  assert.equal(proof.split ?? false, split, 'Resume with the original strategies.')
  const before = (await network.read(room)).room
  assert.equal(before.host, publicKeys[0])
  assert.equal(before.mode, 1)
  assert(before.seats.every((seat, i) => seat.wallet === publicKeys[i]))
}
const signed: { action: string; participant: string; at: string }[] = []
const begin = new Date().toISOString()
const suffix = initial ? '-resume-' + Date.now() : ''
const browser = await chromium.launch()
const monitors: Page[] = []
function record(status: string) {
  if (!room) return
  const data = {
    schema: 'mirage.arena.ui.v1',
    source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    started: begin,
    finished: new Date().toISOString(),
    program: PROGRAM.toBase58(),
    cluster: GENESIS,
    room: room.toBase58(),
    split,
    signed,
    status,
  }
  writeFileSync(
    'evidence/arena/ui-' + room.toBase58() + suffix + '.json',
    JSON.stringify(data, null, 2) + '\n',
  )
}
async function player(i: number) {
  const key = Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(readFileSync(join(cache, i ? 'second.json' : 'deploy.json'), 'utf8')),
    ),
  )
  assert.equal(key.publicKey.toBase58(), publicKeys[i])
  const page = await browser.newPage({
    viewport: { width: i ? 390 : 1280, height: 870 },
    reducedMotion: 'reduce',
  })
  monitors.push(page)
  let expected = ''
  await page.exposeBinding('approveArenaTest', async ({ frame }, input: number[]) => {
    assert(frame === page.mainFrame() && new URL(frame.url()).origin === origin)
    assert(expected)
    const action = expected
    expected = ''
    const tx = Transaction.from(Buffer.from(input))
    assert.equal(tx.instructions.length, 3)
    assert(tx.feePayer?.equals(key.publicKey))
    const ix = tx.instructions[2]
    assert(ix.programId.equals(PROGRAM))
    const def = idl.instructions.find((d) => d.name === action)!
    assert(ix.data.subarray(0, 8).equals(Buffer.from(def.discriminator)))
    let cmd: Input
    if (action === 'create') {
      assert(!room && i === 0)
      const id = ix.data.subarray(8, 24)
      room = roomAddress(id)
      cmd = { name: 'create', args: { id: [...id], mode: 1, capacity: 2 } }
    } else if (action === 'copy_order')
      cmd = {
        name: 'copy_order',
        args: { strategy: split && i === 1 ? 2 : 1, action_id: ix.data.readUInt32LE(9) },
      }
    else cmd = { name: action as Input['name'] }
    assert(room)
    const ref = codec.ix(cmd, key.publicKey, room)
    const rebuilt = new Transaction({
      feePayer: key.publicKey,
      recentBlockhash: tx.recentBlockhash,
    }).add(
      // Pin the allowed budget here independently of the client under test.
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }),
      ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
      ref,
    )
    assert(tx.serializeMessage().equals(rebuilt.serializeMessage()))
    tx.sign(key)
    signed.push({ action, participant: publicKeys[i], at: new Date().toISOString() })
    console.log(i, action, room.toBase58())
    record('Signed, pending observation')
    return [...tx.serialize()]
  })
  page.on('pageerror', (error) => console.log('UI error', error.message.slice(0, 130)))
  page.on('response', (response) => {
    if (response.status() >= 400 && response.request().method() === 'POST')
      console.log(
        new URL(response.url()).host,
        response.request().postDataJSON()?.method,
        response.status(),
      )
  })
  const adapter = readFileSync('tools/arena/browser-wallet.mjs', 'utf8').replace(
    'export function install',
    'function install',
  )
  await page.addInitScript({
    content:
      adapter +
      '\ninstall(' +
      JSON.stringify({ address: publicKeys[i], pub: [...key.publicKey.toBytes()] }) +
      ')',
  })
  const connect = () =>
    page.getByRole('button', { name: 'Connect Arena test' }).click({ timeout: 16000 })
  const click = async (action: string, label: string | RegExp) => {
    const count = () => signed.filter((item) => item.participant === publicKeys[i]).length
    const before = count()
    assert(!expected)
    expected = action
    await page
      .getByRole('button', { name: label, exact: typeof label === 'string' })
      .click({ timeout: 30000 })
    await expect.poll(count, { timeout: 25000 }).toBe(before + 1)
  }
  return { page, connect, click }
}
try {
  const a = await player(0)
  if (!room) {
    await a.page.goto(origin + '/arena.html#/arena/create')
    await a.connect()
    await a.click('create', 'Create Devnet room')
    await a.page.waitForURL(/arena\/play\//, { timeout: 40000 })
  }
  assert(room)
  const url = origin + '/arena.html#/arena/play/' + room
  if (initial) await a.page.goto(url)
  await a.connect()
  let check = await network.read(room)
  if (check.room.phase === 0) await a.click('delegate', 'Delegate room to MagicBlock')
  const b = await player(1)
  await b.page.goto(url)
  await b.connect()
  if (check.room.count === 1) await b.click('join', 'Sign to join')
  await b.page
    .getByText('Seat 2', { exact: false })
    .first()
    .waitFor({ timeout: 1000 })
    .catch(() => {})
  for (const [i, user] of [a, b].entries())
    if (check.room.phase < 2 && !check.room.seats[i]?.ready)
      await user.click('ready', 'Ready my seat')
  const w = await browser.newPage({
    viewport: { width: 768, height: 840 },
    reducedMotion: 'reduce',
  })
  monitors.push(w)
  await w.goto(url.replace('/play/', '/watch/'))
  if (check.room.phase < 2) await a.click('start', 'Start 60 seconds')
  if (check.room.phase < 3) {
    if (split && !check.room.seats[1]?.action_id)
      await b.page.locator('button.ar-lane.Harbor').click()
    await Promise.all(
      [a, b].map((user, i) =>
        check.room.seats[i]?.action_id
          ? null
          : user.click(
              'copy_order',
              split && i === 1 ? /Sign binding copy.*Harbor/ : /Sign binding copy.*Flash/,
            ),
      ),
    )
    await a.click('settle', 'Settle the round')
    await a.page
      .getByRole('button', { name: 'Commit and return to Solana' })
      .waitFor({ timeout: 30000 })
  }
  check = await network.read(room)
  if (check.layer === 'er') await a.click('finalize', 'Commit and return to Solana')
  await w.getByText('Finalized', { exact: true }).first().waitFor({ timeout: 65000 })
  check = await network.read(room, true)
  assert.equal(check.room.phase, 3)
  const owner = publicKeys.indexOf(check.room.winner)
  assert(owner >= 0)
  if (split) {
    assert.equal(owner, 0)
    assert.deepEqual(
      check.room.seats.map((s) => [s.strategy, s.rank, s.net]),
      [
        [1, 8, '50'],
        [2, 1, '20'],
      ],
    )
  } else assert.deepEqual(check.room.seats.map((s) => s.rank).sort(), [8, 9])
  if (check.room.asset === ZERO) await [a, b][owner].click('claim', 'Claim Devnet collectible')
  await [a, b][owner].page
    .getByText(/Core ownership confirmed/)
    .first()
    .waitFor({ timeout: 65000 })
  await w.reload()
  await w
    .getByText(/Core ownership confirmed/)
    .first()
    .waitFor({ timeout: 45000 })
  for (const user of [a, b]) {
    await user.page.reload()
    await user.connect()
    await user.page
      .getByText(/Core ownership confirmed/)
      .first()
      .waitFor({ timeout: 50000 })
    await user.page.getByText(publicKeys[owner], { exact: false }).first().waitFor()
  }
  const address = room
  await expect
    .poll(
      () =>
        network
          .read(address, true)
          .then((next) => network.ownership(next))
          .catch(() => false),
      { timeout: 45000, intervals: [4000, 8000] },
    )
    .toBe(true)
  record(
    'Two signed browser seats, spectator, finalized account, reconnect and collectible ownership confirmed',
  )
  console.log('Browser ownership confirmed')
} catch (error) {
  record('Incomplete. Inspect authoritative account before resuming.')
  for (const page of monitors)
    console.log(
      'Status',
      (
        await page
          .locator('[role=alert],[role=status],button')
          .allTextContents()
          .catch(() => [])
      )
        .join(' ')
        .slice(-520),
    )
  throw error
} finally {
  await browser.close()
}
