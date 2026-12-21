import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  forecast,
  historicalMove,
  history,
  infer,
  scenario,
  scoreDecision,
  verifyDraw,
} from '../../packages/arena-lab/challenges'
import {
  source,
  decodeQuote,
  paperSigner,
  replayMarket,
  sellValue,
  validateQuote,
  type PaperOrder,
  type Quote,
} from '../../packages/arena-lab/market'
import { newRound, commit, lock, verifyPicks } from '../../packages/arena-lab/sealed'
import { exactAccess } from '../../packages/arena-lab/private'

const q: Quote = {
  price: 5000000000n,
  observed: 1797833963,
  published: 1797833966,
  confidence: 0n,
  slot: 1,
}
const copy = (actor: string): PaperOrder => ({ actor, side: 'copy', strategy: 'Flash', quote: q })
const exit = (actor: string): PaperOrder => ({ ...copy(actor), side: 'exit' })
test('pinned feed decodes the signed price, rejects a wrong key, owner, layout, scale or stale observation', () => {
  const data = new Uint8Array(144)
  data.set(Buffer.from(source.discriminator, 'hex'))
  data[40] = 1
  data.set(Buffer.from(source.feedBytes, 'hex'), 41)
  const view = new DataView(data.buffer)
  view.setBigInt64(73, q.price, true)
  view.setInt32(89, 8, true)
  view.setBigInt64(93, BigInt(q.published), true)
  const read = (key: string = source.feed, owner: string = source.owner) =>
    decodeQuote(key, owner, data, q.observed, q.slot)
  expect(read()).toEqual(q)
  expect(() => read('wrong')).toThrow()
  expect(() => read(source.feed, 'wrong')).toThrow()
  for (const i of [0, 40, 50, 89]) {
    data[i] ^= 1
    expect(() => read()).toThrow()
    data[i] ^= 1
  }
  for (const wrong of [
    { price: 0n },
    { price: -1n },
    { price: 10n ** 20n },
    { published: q.observed - 21 },
    { published: q.observed + 6 },
    { confidence: 50000001n },
  ])
    expect(() => validateQuote({ ...q, ...wrong })).toThrow()
})
test('manual sells follow acceptance order and price movement never restores the consumed unit', () => {
  const orders = [copy('A'), copy('B')]
  const net = (events: PaperOrder[]) =>
    replayMarket(q, [...orders, ...events], q.observed).positions.map((x) => x.net)
  expect(net([exit('A'), exit('B')])).toEqual([50n, 0n])
  expect(net([exit('B'), exit('A')])).toEqual([0n, 50n])
  expect(net([exit('A'), { ...exit('B'), quote: { ...q, price: q.price * 2n } }])).toEqual([
    50n,
    500n,
  ])
  expect(sellValue(100n, 20n, 'Harbor', 4)).toEqual(9495n)
  expect(() => sellValue(100n, 101n, 'Harbor', 8)).toThrow()
  expect(() => net([exit('A'), exit('A')])).toThrow()
  expect(() => net([copy('A')])).toThrow()
})
test('deadline is exclusive and unclosed positions remain unresolved with original cost basis', () => {
  const events = [copy('A')]
  const hold = (dt: number) => replayMarket(q, events, q.observed + dt).positions[0]
  expect(hold(59).status).toBe('open')
  expect(hold(60)).toMatchObject({ entry: 10000n, exit: null, net: null, status: 'unresolved' })
  expect(() =>
    replayMarket(
      q,
      [
        ...events,
        { ...exit('A'), quote: { ...q, published: q.observed + 60, observed: q.observed + 60 } },
      ],
      q.observed + 60,
    ),
  ).toThrow()
})
describe('disposable practice signatures', () => {
  afterEach(() => vi.restoreAllMocks())

  test.each(['native', 'unsupported'])(
    'binds the room and order with %s WebCrypto Ed25519',
    async (mode) => {
      const generate = vi.spyOn(crypto.subtle, 'generateKey')
      const sign = vi.spyOn(crypto.subtle, 'sign')
      if (mode === 'unsupported')
        generate.mockRejectedValue(new DOMException('Unsupported algorithm', 'NotSupportedError'))
      const seat = await paperSigner()
      expect(seat.actor).toMatch(/^[a-f0-9]{64}$/)
      expect((await paperSigner()).actor).not.toBe(seat.actor)
      const { body, signature } = await seat.sign(q, copy(seat.actor), 1)
      expect(sign).toHaveBeenCalledTimes(mode === 'native' ? 1 : 0)
      expect(signature).toMatch(/^[a-f0-9]{128}$/)
      expect(JSON.parse(body)).toMatchObject({
        domain: 'mirage.lab.market.v1',
        open: { price: q.price.toString() },
        order: { actor: seat.actor, side: 'copy' },
        sequence: 1,
      })
      const pub = await crypto.subtle.importKey(
        'raw',
        Buffer.from(seat.actor, 'hex'),
        'Ed25519',
        false,
        ['verify'],
      )
      const valid = (s: string) =>
        crypto.subtle.verify('Ed25519', pub, Buffer.from(signature, 'hex'), new TextEncoder().encode(s))
      expect(await valid(body)).toBe(true)
      expect(await valid(body.replace('copy', 'exit'))).toBe(false)
      expect(await valid(body.replace(q.price.toString(), '5000000001'))).toBe(false)
      await expect(seat.sign(q, copy('B'), 2)).rejects.toThrow('Wrong local seat')
    },
  )

  test('propagates other key generation errors', async () => {
    const error = new DOMException('Denied', 'SecurityError')
    vi.spyOn(crypto.subtle, 'generateKey').mockRejectedValueOnce(error)
    await expect(paperSigner()).rejects.toBe(error)
  })

  test('rejects a failed signature check without switching signers', async () => {
    const seat = await paperSigner()
    vi.spyOn(crypto.subtle, 'verify').mockResolvedValueOnce(false)
    await expect(seat.sign(q, copy(seat.actor), 1)).rejects.toThrow('Local signature check failed')
  })
})
test('all 256 first-byte values map uniformly to the frozen depth scenarios', () => {
  const counts = [0, 0, 0, 0]
  for (let i = 0; i < 256; i++) counts[scenario(new Uint8Array(32).fill(i)).id - 1]++
  expect(counts).toEqual([64, 64, 64, 64])
  for (const [i, depth] of [8, 4, 12, 16].entries()) {
    const draw = verifyDraw({
      roomId: 'a',
      roundId: 'a',
      drawAt: 5,
      callbackAt: 6,
      id: i + 1,
      bytes: new Uint8Array(32).fill(i),
    })
    expect(draw.depth).toBe(depth)
    expect(forecast('Flash', depth - 1, depth).net).toBe(50n)
    expect(forecast('Flash', depth, depth).net).toBe(-50n)
  }
})
test('replay rejects invalid, mismatched, stale or early random callbacks', () => {
  const ok = {
    roomId: 'a',
    roundId: 'a',
    drawAt: 5,
    callbackAt: 6,
    id: 1,
    bytes: new Uint8Array(32),
  }
  for (const invalid of [
    { roundId: 'b' },
    { callbackAt: 65 },
    { callbackAt: 4 },
    { bytes: new Uint8Array(31) },
    { id: 2 },
  ]) {
    expect(() => verifyDraw({ ...ok, ...invalid })).toThrow()
  }
})
test('salted commitments hide choices and bind both distinct seats, room and expiry before reveal', async () => {
  const room = newRound(q.observed)
  const [a, b, c] = await Promise.all([
    commit(room, 'A', 'Flash', q.observed),
    commit(room, 'B', 'Harbor', q.observed),
    commit(room, 'A', 'Flash', q.observed),
  ])
  expect(a.commitment.hash).not.toEqual(c.commitment.hash)
  const pair = lock(a.commitment, b.commitment, q.observed)
  expect(JSON.stringify(pair)).not.toMatch(/Flash|Harbor|salt|choice/)
  expect(await verifyPicks(pair, a.reveal, b.reveal, q.observed + 119)).toEqual({
    A: 'Flash',
    B: 'Harbor',
  })
  expect(() => lock(a.commitment, c.commitment, q.observed)).toThrow()
  await expect(verifyPicks(pair, a.reveal, b.reveal, q.observed + 120)).rejects.toThrow()
  await expect(
    verifyPicks(pair, a.reveal, { ...b.reveal, choice: 'Flash' }, q.observed),
  ).rejects.toThrow()
  await expect(
    verifyPicks(pair, { ...a.reveal, room: newRound(q.observed) }, b.reveal, q.observed),
  ).rejects.toThrow()
})
test('private adapter requires exactly the authenticated participant, rejects unrelated or public access', () => {
  expect(() => exactAccess('A', ['A'])).not.toThrow()
  for (const allowed of [['B'], ['A', 'B'], [], undefined])
    expect(() => exactAccess('A', allowed)).toThrow()
})
test('classifier uses only observable depth and faithfully replays its frozen decision', () => {
  for (const [flashLeft, harborLeft, choice] of [
    [13, 80, 'Flash'],
    [12, 80, 'Harbor'],
    [0, 20, 'Wait'],
  ] as const) {
    const prediction = infer({ flashLeft, harborLeft })
    expect(prediction.choice).toBe(choice)
    expect(scoreDecision(JSON.parse(JSON.stringify(prediction)))?.net ?? null).toBe(
      choice === 'Flash' ? 50n : choice === 'Harbor' ? 20n : null,
    )
    expect(() => scoreDecision({ ...prediction, cutoff: prediction.cutoff + 1 })).toThrow()
  }
  const tooMuch = { flashLeft: 1, harborLeft: 5, futureOutcome: 5 }
  expect(() => infer(tooMuch)).toThrow()
  expect(() => infer({ flashLeft: NaN, harborLeft: 0 })).toThrow()
  expect(() => infer({ flashLeft: 8, harborLeft: 0 }, { label: 'Unknown' })).toThrow()
})
test('historical replay uses every weekday in chronological order and no actual order book', () => {
  expect(history.source).toBe('European Central Bank')
  expect(new Intl.DateTimeFormat('en', { timeZone: history.zone }).resolvedOptions().timeZone).toBe(
    'Europe/Berlin',
  )
  const move = historicalMove(0, 4, 'Flash')
  expect(move.exit).toBe((10050n * 10898n) / 10842n)
  expect(() => historicalMove(4, 0, 'Harbor')).toThrow()
  expect(() => historicalMove(0, 4, 'Flash', history.records.slice(1))).toThrow()
  expect(() => historicalMove(0, 4, 'Flash', history.records.toReversed())).toThrow()
})
