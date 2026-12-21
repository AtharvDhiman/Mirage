import { test, expect } from 'vitest'
import { changes, leader, replay } from '../../packages/engine/index'
import { sample } from '../../packages/data/samples'
import {
  append,
  alternate,
  bytes,
  crowd,
  eligible,
  hex,
  practice,
  quote,
  randomId,
  results,
  rules,
  sequence,
  state,
  verifySigned,
  type Command,
  type Mode,
  type Room,
} from '../../packages/arena/index'
import { arenaRoute, practiceUrl, receipt, verifyReceipt } from '../../packages/arena/receipt'
const books = [replay(sample('Flash')), replay(sample('Harbor'))] as const
test('canonical crossing fixture stays separate from per-wallet ranks', () => {
  for (const [n, a, b, l] of [
    [1, 50, 20, 'a'],
    [8, 400, 160, 'a'],
    [11, 250, 220, 'a'],
    [12, 200, 240, 'b'],
    [20, -200, 400, 'b'],
    [100, -200, 800, 'b'],
  ] as const) {
    expect(leader(...books, n)).toBe(l)
    expect(books[0].at(n).net).toBe(BigInt(a))
    expect(books[1].at(n).net).toBe(BigInt(b))
  }
  expect(books[0].at(100)).toMatchObject({ win: 8, loss: 12, miss: 80 })
  expect(books[1].at(100)).toMatchObject({ win: 60, loss: 20, miss: 20 })
  expect(changes(...books).find((c) => c.leader === 'b')?.n).toBe(12)
  for (const b of books) {
    expect(b.at(10000).net).toBe(b.at(100).net)
    expect(b.ranks[b.capacity].net).toBeNull()
  }
  expect(replay(sample('Flash', 'crossing', { feeBps: 30 })).ranks[0].net).toBe(-11n)
  expect(
    changes(replay(sample('Flash', 'steady')), replay(sample('Harbor', 'steady'))).some(
      (c) => c.leader === 'b',
    ),
  ).toBe(false)
})
test('only affordable full lots consume the book, no unknown or open profit', () => {
  expect(replay(sample('Flash', 'crossing', { cap: '10000' }), 10).at(10).filled).toBe(8)
  expect(replay(sample('Flash', 'crossing', { lot: '3' }), 10).at(10).filled).toBe(6)
  for (const kind of ['thin', 'truncated', 'unknown-exit'] as const)
    expect(replay(sample('Flash', kind), 25).ranks[21].net).toBeNull()
  expect(() => replay(sample('Flash', 'crossing', { lot: '18446744073709551616' }))).toThrow()
})
const A = '1'.repeat(64),
  B = '2'.repeat(64)
function add(
  previous: Room | undefined,
  player: string,
  action: Command['action'],
  at = 1000,
  mode: Mode = 'ninth',
) {
  return append(
    previous,
    {
      command: {
        scope: rules,
        id: randomId(),
        player,
        action,
        room: previous?.id ?? randomId(),
        mode: previous?.mode ?? mode,
      },
      signature: '0'.repeat(128),
    },
    at,
  )
}
function start(mode: Mode = 'ninth') {
  return add(add(add(add(undefined, A, 'create', 1000, mode), B, 'join'), B, 'ready'), A, 'ready')
}
test('the same two seats reverse the final cheap unit when arrival order changes', () => {
  for (const [a, b] of [
    [A, B],
    [B, A],
  ]) {
    const room = add(add(start(), a, 'Flash'), b, 'Flash')
    const round = state(room)
    expect(round.status).toBe('closed')
    expect(round.best?.player).toBe(a)
    expect(round.orders.map((o) => o.fill.net).slice(-2)).toEqual([50n, -50n])
    expect(quote(round.orders, 'Flash').available).toBe(11)
    expect(alternate(round.orders, 9)?.fill.net).toBe(20n)
    expect(results(round.orders)).toMatchObject({ net: 350n, mean: 39n, closed: 9 })
    expect(results(round.orders.filter((o) => !o.simulated)).net).toBe(0n)
    expect(() => add(room, a, 'Harbor')).toThrow()
  }
})
test('half-open clock and crowd catch-up cannot be influenced by spectator refresh', () => {
  const room = start('classic')
  const snapshot = { ...room, now: 4000 }
  expect(state(snapshot)).toEqual(state(snapshot))
  expect(crowd('classic', 1000, 3999)).toHaveLength(0)
  expect(state(add(room, B, 'Flash', 4000)).orders[2].fill.rank).toBe(2)
  expect(state({ ...room, now: 61000 }).orders).toHaveLength(38)
  expect(state({ ...room, now: 61000 }).best).toBeNull()
  expect(() => add(room, A, 'Flash', 61000)).toThrow()
  expect(state(add(room, A, 'Flash', 60999)).status).toBe('live')
  expect(state({ ...room, now: 99999 }).status).toBe('closed')
  expect(() => add(room, '3'.repeat(64), 'Harbor')).toThrow()
  expect(() => add(add(room, A, 'Flash'), A, 'Harbor')).toThrow()
  expect(() => add(room, A, 'join')).toThrow()
  expect(() => add(add(undefined, A, 'create'), A, 'Flash')).toThrow()
})
test('idempotent replay and conflict handling', () => {
  const r = start()
  const { command, signature } = r.entries[1]
  expect(append(r, { command, signature }, 2000)).toBe(r)
  expect(() => append(r, { command, signature: '1'.repeat(128) }, 2000)).toThrow()
  expect(() =>
    append(r, { command: { ...command, id: randomId(), room: randomId() }, signature }, 2000),
  ).toThrow()
})
test('awards exclude practice, simulated seats, losses and misses, ties use sequence', () => {
  expect(eligible(practice('Flash', 'early'))).toBeNull()
  const list = sequence(
    Array.from({ length: 23 }, (_, i) => ({
      player: String(i),
      strategy: 'Flash',
      simulated: false,
      at: i,
    })),
  )
  expect(eligible(list)?.player).toBe('0')
  expect(eligible(list.slice(8))).toBeNull()
  expect(results(list).misses).toBe(3)
  expect(eligible(list.slice(0, 1))).toBeNull()
})
test('receipt rejects edited results, unknown keys, bad signatures and cross-network relabelling', async () => {
  const fresh = async () => {
    const keys = (await crypto.subtle.generateKey('Ed25519', false, [
      'sign',
      'verify',
    ])) as CryptoKeyPair
    return {
      player: hex(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))),
      key: keys.privateKey,
    }
  }
  const [a, b] = await Promise.all([fresh(), fresh()])
  let room: Room | undefined
  for (const [actor, action] of [
    [a, 'create'],
    [b, 'join'],
    [a, 'ready'],
    [b, 'ready'],
    [b, 'Flash'],
    [a, 'Flash'],
  ] as const) {
    const command: Command = {
      scope: rules,
      id: randomId(),
      player: actor.player,
      mode: 'ninth',
      action,
      room: room?.id ?? randomId(),
    }
    const signature = hex(
      new Uint8Array(await crypto.subtle.sign('Ed25519', actor.key, bytes(command))),
    )
    await verifySigned({ command, signature })
    await expect(
      verifySigned({ command: { ...command, room: randomId() }, signature }),
    ).rejects.toThrow()
    room = append(room, { command, signature }, 1000)
  }
  const doc = receipt(room!, 'working-tree')
  expect((await verifyReceipt(JSON.stringify(doc))).orders[8].fill.net).toBe(-50n)
  for (const patch of [
    { cluster: 'devnet' },
    { best: a.player },
    { untrusted: true },
    { award: 'fake' },
    { rows: [] },
  ])
    await expect(verifyReceipt(JSON.stringify({ ...doc, ...patch }))).rejects.toThrow()
  await expect(verifyReceipt('x'.repeat(100001))).rejects.toThrow()
})
test('safe practice links carry choices and no editable scores or arbitrary RPC', async () => {
  const play = { strategy: 'Flash', position: 'late', mode: 'ninth' } as const
  expect(arenaRoute(practiceUrl(play))?.play).toEqual(play)
  for (const hash of [
    '#/arena/../x',
    '#/arena/play/0',
    '#/arena?rpc=untrusted',
    '#/arena/room/key',
    '#/arena/replay/ninth-Flash-late-99',
  ])
    expect(arenaRoute(hash)).toBeNull()
  expect((await verifyReceipt(JSON.stringify(receipt(play, 'working-tree')))).level).toBe(
    'Local replay only',
  )
})
test('rematch links contain only permitted practice choices or Devnet room settings', () => {
  const recipe = { mode: 'classic', strategy: 'Harbor', position: 'early' } as const
  expect(arenaRoute(practiceUrl(recipe, 'practice'))).toEqual({ name: 'practice', play: recipe })
  for (const mode of [0, 1, 2, 3]) {
    for (const capacity of [2, 4, 8]) {
      expect(arenaRoute('#/arena/create/' + mode + '-' + capacity)).toEqual(
        mode === 1 && capacity !== 2 ? null : { name: 'create', preset: { mode, capacity } },
      )
    }
  }
  for (const path of [
    'create/1-3',
    'create/3-1',
    'create/2-9',
    'create/4-2',
    'create/01-2',
    'create/1-2-3',
    'create/0-3?extra=1',
    'practice/unknown-Flash-late',
    'practice/ninth-Flash-early-0',
  ]) {
    expect(arenaRoute('#/arena/' + path)).toBeNull()
  }
})
