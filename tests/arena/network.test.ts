import { readFileSync } from 'node:fs'
import { Buffer } from 'node:buffer'
import { describe, expect, test, vi } from 'vitest'
import { ComputeBudgetProgram, Keypair, PublicKey, Transaction } from '@solana/web3.js'
import { type Idl } from '@coral-xyz/anchor'
import * as sdk from '@magicblock-labs/ephemeral-rollups-sdk'
import {
  Codec,
  PROGRAM,
  CORE,
  VALIDATOR,
  MAGIC,
  CONTEXT,
  DELEGATION,
  SESSION,
  ZERO,
  roomAddress,
  assetAddress,
  sessionAddress,
  invite,
  type Snapshot,
  type Input,
} from '../../packages/arena-client/codec'
import {
  accepts,
  observe,
  NetworkClient,
  freezeSignature,
  walletBudget,
  signer,
  confirmsAsset,
  inspectCollectible,
  confirmDelegation,
  failure,
} from '../../packages/arena-client/transport'
import {
  prepareSeat,
  sessionIx,
  useSession as authorized,
} from '../../packages/arena-client/wallet'
import { audit, standings, hypothetical, aggregates } from '../../packages/arena-client/audit'
import { buildReceipt, localReceipt, verifyChain } from '../../packages/arena-client/receipt'

const idl = JSON.parse(readFileSync('solana/idl/mirage_arena.json', 'utf8')) as Idl
const codec = new Codec(idl)
const a = Keypair.generate(),
  b = Keypair.generate()
const id = new Uint8Array(16).fill(5)
const room = roomAddress(id)
// Match the Anchor IDL independently of the SDK encoder (its scratch buffer is only 1000 bytes).
function challenge(reverse = false, nonce = 1, epoch = Date.UTC(2026, 11, 21) / 1000): Snapshot {
  const buf = Buffer.alloc(1467)
  const round = Buffer.alloc(16, nonce)
  const [address, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from('arena-v1'), round],
    PROGRAM,
  )
  let cursor = 0
  function copy(b: Buffer) {
    cursor += b.copy(buf, cursor)
  }
  function skip(n: number) {
    cursor += n
  }
  function u8(n: number) {
    cursor = buf.writeUInt8(n, cursor)
  }
  function u16(n: number) {
    cursor = buf.writeUInt16LE(n, cursor)
  }
  function u32(n: number) {
    cursor = buf.writeUInt32LE(n, cursor)
  }
  function i64(n: number) {
    cursor = buf.writeBigInt64LE(BigInt(n), cursor)
  }
  copy(codec.accounts.accountDiscriminator(codec.roomType))
  copy(round)
  u8(bump)
  copy(a.publicKey.toBuffer())
  u8(1)
  u8(2)
  u8(3)
  u8(2)
  u32(9)
  i64(epoch - 10)
  i64(epoch)
  i64(epoch + 60)
  i64(epoch + 5)
  u16(9)
  u16(0)
  u8(0)
  copy((reverse ? b : a).publicKey.toBuffer())
  skip(32)
  for (const [idx, key] of [a, b].entries()) {
    const first = idx === Number(reverse)
    copy(key.publicKey.toBuffer())
    u8(1)
    skip(40)
    u8(1)
    u32(idx + 1)
    u32(first ? 7 : 8)
    i64(epoch + (first ? 1 : 2))
    u16(first ? 8 : 9)
    i64(first ? 10000 : 10100)
    i64(10050)
    i64(first ? 50 : -50)
    u8(3)
  }
  return {
    room: codec.decode(buf, address),
    raw: buf.toString('base64'),
    slot: 123,
    address: address.toBase58(),
    layer: 'base',
  }
}
describe('Anchor instructions and relay', () => {
  test('combines an unfunded session and its exact seat in one Devnet approval', async () => {
    const client = new NetworkClient(codec)
    const state = challenge(false, 1, Math.floor(Date.now() / 1000))
    const address = new PublicKey(state.address)
    state.room.phase = 0
    state.room.seats = state.room.seats.slice(0, 1)
    state.room.count = 1
    vi.spyOn(client, 'read').mockResolvedValue(state)
    const send = vi.spyOn(client, 'transact').mockResolvedValue({
      action: 'prepare_seat',
      layer: 'base',
      signature: 'test',
    })
    const guest = signer(b)
    const session = await prepareSeat(client, guest, address, vi.fn())
    const [key, owner, layer, action, instructions, extra] = send.mock.calls[0]
    expect(key.equals(address)).toBe(true)
    expect(owner).toBe(guest)
    expect([layer, action]).toEqual(['base', 'prepare_seat'])
    const token = sessionAddress(session.wallet.publicKey, b.publicKey)
    expect(extra?.[0].publicKey.equals(session.wallet.publicKey)).toBe(true)
    expect(session.token.equals(token)).toBe(true)
    expect(instructions).toEqual([
      sessionIx(b.publicKey, session.wallet.publicKey, session.expires),
      codec.ix({ name: 'prepare_seat', token }, b.publicKey, address),
    ])
    if (!Array.isArray(instructions)) throw Error('Expected atomic preparation')
    expect(instructions[0].data[9]).toBe(0)
    expect(instructions[1].keys.map((k) => k.pubkey.toBase58())).toEqual([
      b.publicKey.toBase58(),
      state.address,
      token.toBase58(),
    ])
    state.room.phase = 1
    await expect(prepareSeat(client, guest, address, vi.fn())).rejects.toThrow(/before delegation/)
    expect(send).toHaveBeenCalledTimes(1)
  })
  test('a lost preparation reply recovers only the same unexpired seat without resending', async () => {
    for (const match of [true, false]) {
      const client = new NetworkClient(codec)
      const state = challenge(false, 1, Math.floor(Date.now() / 1000))
      const seat = state.room.seats[1]
      state.room.phase = 0
      seat.ready = false
      vi.spyOn(client, 'read').mockResolvedValue(state)
      vi.spyOn(client, 'hasPending').mockReturnValue(true)
      const send = vi.spyOn(client, 'transact').mockImplementation(async (...args) => {
        seat.ready = true
        seat.session = match ? args[5]![0].publicKey.toBase58() : ZERO
        seat.expires = Math.floor(Date.now() / 1000) + 240
        throw Error('lost response')
      })
      const result = prepareSeat(client, signer(b), new PublicKey(state.address), vi.fn())
      if (match) expect((await result).wallet.publicKey.toBase58()).toEqual(seat.session)
      else await expect(result).rejects.toThrow('lost response')
      expect(send).toHaveBeenCalledTimes(1)
    }
  })
  test('room recovery only follows an ambiguous submission, until reconciliation', async () => {
    const client = new NetworkClient(codec)
    vi.spyOn(client, 'cluster').mockResolvedValue(undefined)
    vi.spyOn(client.base, 'getLatestBlockhash').mockResolvedValue({
      blockhash: ZERO,
      lastValidBlockHeight: 100,
    })
    const submit = vi
      .spyOn(client.base, 'sendRawTransaction')
      .mockRejectedValue(new Error('timeout'))
    const sign = vi.fn<(tx: Transaction) => Promise<Transaction>>()
    const create = () =>
      client.send(
        room,
        { publicKey: a.publicKey, sign },
        {
          name: 'create',
          args: { id: [...id], mode: 1, capacity: 2 },
        },
      )
    sign.mockRejectedValueOnce(new Error('User rejected'))
    await expect(create()).rejects.toThrow('User rejected')
    expect(sign.mock.calls[0][0].instructions).toEqual([
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }),
      ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }),
      codec.ix({ name: 'create', args: { id: [...id], mode: 1, capacity: 2 } }, a.publicKey, room),
    ])
    expect(submit).not.toHaveBeenCalled()
    expect(client.hasPending(room)).toBe(false)

    // Transport-only double. No real signature or network call.
    sign.mockImplementationOnce(async (tx) => {
      tx.signatures[0].signature = Buffer.alloc(64, 7)
      vi.spyOn(tx, 'verifySignatures').mockReturnValue(true)
      vi.spyOn(tx, 'serialize').mockReturnValue(Buffer.alloc(0))
      return tx
    })
    await expect(create()).rejects.toThrow('timeout')
    expect(client.hasPending(room)).toBe(true)
    vi.spyOn(client.base, 'getSignatureStatuses').mockResolvedValue({
      context: { slot: 123 },
      value: [null],
    })
    vi.spyOn(client.base, 'getBlockHeight').mockResolvedValue(101)
    await expect(client.clearPending(room)).rejects.toThrow('Previous request reconciled')
    expect(client.hasPending(room)).toBe(false)
  })
  test('delegation and commit account order agree with the pinned MagicBlock SDK', () => {
    expect(codec.accounts.size('Room')).toBe(1467)
    const ix = codec.ix({ name: 'delegate' }, a.publicKey, room)
    expect(
      ix.keys[1].pubkey.equals(
        sdk.delegateBufferPdaFromDelegatedAccountAndOwnerProgram(room, PROGRAM),
      ),
    ).toBe(true)
    expect(ix.keys[2].pubkey.equals(sdk.delegationRecordPdaFromDelegatedAccount(room))).toBe(true)
    expect(ix.keys[3].pubkey.equals(sdk.delegationMetadataPdaFromDelegatedAccount(room))).toBe(true)
    expect(MAGIC.equals(sdk.MAGIC_PROGRAM_ID)).toBe(true)
    expect(CONTEXT.equals(sdk.MAGIC_CONTEXT_ID)).toBe(true)
    expect(DELEGATION.equals(sdk.DELEGATION_PROGRAM_ID)).toBe(true)
    expect(() => new Codec({ ...idl, address: ZERO })).toThrow()
  })
  test('every player instruction has a room, signer and valid IDL discriminator', () => {
    const choices: Input[] = [
      { name: 'create', args: { id: [...id], mode: 1, capacity: 2 } },
      { name: 'delegate' },
      { name: 'ready' },
      { name: 'join' },
      { name: 'draw' },
      { name: 'start', feed: true },
      { name: 'copy_order', args: { action_id: 14, strategy: 1 } },
      { name: 'sell' },
      { name: 'settle' },
      { name: 'finalize' },
      { name: 'claim' },
      { name: 'revoke_session' },
    ]
    for (const c of choices) {
      const ix = codec.ix(c, a.publicKey, room)
      expect(ix.keys.some((k) => k.pubkey.equals(room) && k.isWritable)).toBe(true)
      expect(ix.keys.some((k) => k.isSigner && k.pubkey.equals(a.publicKey))).toBe(true)
      expect(codec.instructions.decode(ix.data)?.name).toBe(c.name)
    }
    const claim = codec.ix({ name: 'claim' }, a.publicKey, room)
    expect(claim.keys[2].pubkey.equals(assetAddress(room))).toBe(true)
    expect(codec.ix(choices[6], a.publicKey, room).keys[3].pubkey.equals(PROGRAM)).toBe(true)
  })
  test('invite rejects ordinary wallet addresses, query injection and malformed rooms', () => {
    expect(invite('https://example.org/arena.html#/arena/watch/' + room)).toBe(room.toBase58())
    expect(() => invite(a.publicKey.toBase58())).toThrow()
    expect(() => invite('#/arena/play/' + room + '?rpc=foreign')).toThrow()
    const s = challenge()
    expect(() => codec.decode(Buffer.from(s.raw, 'base64'), room)).toThrow()
    expect(() => codec.decode(Buffer.alloc(1468), new PublicKey(s.address))).toThrow()
  })
  test('validator and owner must match the delegated account and Core record', () => {
    const account = {
      data: Buffer.concat([Buffer.alloc(8), VALIDATOR.toBuffer()]),
      executable: false,
      owner: DELEGATION,
      lamports: 1,
      rentEpoch: 0,
    }
    expect(() => confirmDelegation(account)).not.toThrow()
    for (const invalid of [
      null,
      { ...account, lamports: 0 },
      { ...account, owner: PROGRAM },
      { ...account, data: Buffer.alloc(40) },
    ])
      expect(() => confirmDelegation(invalid)).toThrow()
    const asset = {
      ...account,
      data: Buffer.concat([Buffer.from([1]), a.publicKey.toBuffer()]),
      owner: CORE,
    }
    expect(confirmsAsset(asset, a.publicKey.toBase58())).toBe(true)
    expect(confirmsAsset(asset, b.publicKey.toBase58())).toBe(false)
    expect(confirmsAsset({ ...asset, owner: PROGRAM }, a.publicKey.toBase58())).toBe(false)
  })
  test('the session co-signature survives a wallet round trip with the fixed budget', async () => {
    const tx = new Transaction({ feePayer: a.publicKey, recentBlockhash: ZERO }).add(
      ...walletBudget(),
      sessionIx(a.publicKey, b.publicKey, 999),
    )
    tx.partialSign(b)
    const partial = tx.signatures[1].signature
    const signed = await freezeSignature(
      {
        publicKey: a.publicKey,
        sign: async (request) => {
          const copy = Transaction.from(request.serialize({ requireAllSignatures: false }))
          copy.partialSign(a)
          return Transaction.from(copy.serialize())
        },
      },
      tx,
    )
    expect(signed.signatures[1].signature).toEqual(partial)
    expect(signed.verifySignatures(true)).toBe(true)
  })
  test('rejects a changed price or limit, an extra program and a missing signature', async () => {
    const request = () =>
      new Transaction({ feePayer: a.publicKey, recentBlockhash: ZERO }).add(
        ...walletBudget(),
        codec.ix({ name: 'ready' }, a.publicKey, room),
      )
    const edits = [
      (tx: Transaction) => {
        tx.instructions[0] = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 })
      },
      (tx: Transaction) => {
        tx.instructions[1] = ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 })
      },
      (tx: Transaction) => tx.add({ programId: CORE, keys: [], data: Buffer.alloc(0) }),
    ]
    for (const edit of edits) {
      const altered = request()
      edit(altered)
      altered.sign(a)
      expect(altered.verifySignatures()).toBe(true)
      await expect(
        freezeSignature({ publicKey: a.publicKey, sign: async () => altered }, request()),
      ).rejects.toThrow(/changed/)
    }
    await expect(
      freezeSignature({ publicKey: a.publicKey, sign: async (tx) => tx }, request()),
    ).rejects.toThrow(/omitted/)
  })
  test('wallet cannot change signed bytes and session is scoped to room, wallet, binding and expiry', async () => {
    const create = { name: 'create', args: { id: [...id], mode: 1, capacity: 2 } } as const
    const tx = new Transaction({ feePayer: a.publicKey, recentBlockhash: ZERO }).add(
      codec.ix(create, a.publicKey, room),
    )
    await expect(freezeSignature(signer(a), tx)).resolves.toBe(tx)
    await expect(
      freezeSignature(
        {
          publicKey: a.publicKey,
          sign: async (t) => {
            t.recentBlockhash = b.publicKey.toBase58()
            return signer(a).sign(t)
          },
        },
        tx,
      ),
    ).rejects.toThrow()
    const auth = sessionIx(a.publicKey, b.publicKey, 999)
    expect(auth.programId.equals(SESSION)).toBe(true)
    expect(auth.keys[0].pubkey.equals(sessionAddress(b.publicKey, a.publicKey))).toBe(true)
    expect(auth.data.readBigInt64LE(11)).toBe(999n)
    const s = {
      wallet: signer(b),
      owner: a.publicKey.toBase58(),
      room: room.toBase58(),
      token: auth.keys[0].pubkey,
      expires: 999,
    }
    const key = b.publicKey.toBase58()
    expect(authorized(s, s.owner, s.room, key, 998)).toBe(s)
    expect(authorized(s, s.owner, s.room, key, 999)).toBeUndefined()
    expect(authorized(s, ZERO, s.room, key, 998)).toBeUndefined()
    expect(authorized(s, s.owner, ZERO, key, 998)).toBeUndefined()
    expect(authorized(s, s.owner, s.room, ZERO, 998)).toBeUndefined()
  })
})
test('active play refreshes the rollup and revalidates routing on Solana events, reconnect and timeout', async () => {
  const s = challenge()
  s.layer = 'er'
  s.room.phase = 2
  const client = new NetworkClient(codec)
  const read = vi.spyOn(client, 'read').mockResolvedValue(s)
  const fast = vi.spyOn(client, 'readDelegated').mockResolvedValue(s)
  const subscribe = vi.spyOn(client.base, 'onAccountChange').mockReturnValue(9)
  vi.spyOn(client.er, 'onAccountChange').mockReturnValue(10)
  const unsub = vi.spyOn(client.base, 'removeAccountChangeListener').mockResolvedValue(undefined)
  const unsubEr = vi.spyOn(client.er, 'removeAccountChangeListener').mockResolvedValue(undefined)
  vi.useFakeTimers()
  vi.stubGlobal('window', new EventTarget())
  const update = vi.fn(),
    fail = vi.fn()
  const sub = observe(client, new PublicKey(s.address), update, fail)
  try {
    await vi.advanceTimersByTimeAsync(8100)
    expect(read).toHaveBeenCalledTimes(1)
    expect(fast).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(4000)
    expect(read).toHaveBeenCalledTimes(2)
    const baseChanged = subscribe.mock.calls[0][1] as () => void
    baseChanged()
    await vi.advanceTimersByTimeAsync(600)
    expect(read).toHaveBeenCalledTimes(3)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(600)
    expect(read).toHaveBeenCalledTimes(4)
    fast.mockRejectedValueOnce(new Error('delegation ended'))
    sub.refresh()
    await vi.advanceTimersByTimeAsync(600)
    expect(fail).toHaveBeenCalledTimes(1)
    read.mockResolvedValue(challenge())
    await vi.advanceTimersByTimeAsync(2500)
    expect(read).toHaveBeenCalledTimes(5)
    expect(unsubEr).toHaveBeenCalledWith(10)
    expect(update.mock.lastCall?.[0].layer).toBe('base')
  } finally {
    sub.stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
  expect(unsub).toHaveBeenCalledWith(9)
})
describe('isolated receipt and ranking verification', () => {
  test('permutations and counterfactuals recompute from the account', () => {
    for (const reverse of [false, true]) {
      const s = challenge(reverse)
      const [first, last] = audit(s)
      expect(first.net).toBe('50')
      expect(last.net).toBe('-50')
      expect(first.wallet).toBe((reverse ? b : a).publicKey.toBase58())
      expect(hypothetical(s.room, last)?.result.net).toBe(20n)
      expect(aggregates(s.room)).toEqual({
        human: { net: 0n, count: 2, miss: 0 },
        total: 350n,
        simulated: 350n,
      })
    }
  })
  test('deduplication, monthly rollover, incomplete and invalid matches', () => {
    const date = Date.UTC(2027, 0, 1) / 1000
    const a = challenge(false, 1, date - 6),
      b = challenge(true, 2, date - 5)
    const bad = challenge(true, 3)
    bad.room.winner = ZERO
    const results = [a, b, a, { ...a, layer: 'er' } as Snapshot, bad]
    const overall = standings(results, 1)
    expect(overall.invalid).toBe(1)
    expect(overall.rows.map((r) => r.profit)).toEqual([0n, 0n])
    expect(standings(results, 1, '2026-12').rows[0].wallet).toBe(a.room.winner)
    expect(standings(results, 1, '2027-01').rows[0].wallet).toBe(b.room.winner)
    expect(standings(results, 0).rows).toHaveLength(0)
  })
  test('receipt remains local when provider history is absent, never trusts a user-supplied digest', async () => {
    const s = challenge()
    const doc = buildReceipt(s, 'unversioned', [])
    const raw = JSON.stringify(doc)
    expect(localReceipt(raw, codec).snapshot.room.winner).toBe(s.room.winner)
    for (const change of [
      { cluster: 'mainnet-beta' },
      { program: ZERO },
      { digest: 'edited' },
      { state: { ...s.room, winner: ZERO } },
      { simulatedPrefix: 0 },
      { books: [] },
      { account: s.raw + 'A' },
    ])
      expect(() => localReceipt(JSON.stringify({ ...doc, ...change }), codec)).toThrow()
    const client = new NetworkClient(codec)
    vi.spyOn(client, 'read')
      .mockRejectedValueOnce(new Error('Pending commitment'))
      .mockRejectedValueOnce(new Error('RPC unavailable'))
      .mockResolvedValueOnce(challenge(true))
      .mockResolvedValueOnce(s)
    vi.spyOn(client, 'cluster').mockResolvedValue(undefined)
    vi.spyOn(client, 'validator').mockResolvedValue(undefined)
    vi.spyOn(client.base, 'getSignaturesForAddress').mockResolvedValue([])
    vi.spyOn(client.er, 'getSignaturesForAddress').mockResolvedValue([])
    for (const expected of ['pending', 'unavailable', 'mismatch', 'unavailable'])
      expect((await verifyChain(raw, client)).status).toBe(expected)
  })
  test('no stale sequence after reconnect, and network errors are distinct from user cancellation', () => {
    const s = challenge()
    expect(accepts(s, { ...s, slot: 1 })).toBe(false)
    expect(accepts(s, { ...s, layer: 'er' })).toBe(false)
    expect(accepts(s, { ...s, room: { ...s.room, seq: 3 } })).toBe(false)
    expect(accepts(s, { ...s, room: { ...s.room, seq: 15 } })).toBe(true)
    expect(failure(new Error('429'))).toContain('rate limit')
    expect(failure(new Error('User rejected'))).toContain('cancelled')
    expect(failure(new Error('insufficient funds'))).toContain('balance')
    for (const reason of ['Blockhash not found', 'BlockhashNotFound', 'block height exceeded']) {
      expect(failure(new Error(reason))).toContain('expired')
      expect(failure(new Error(reason))).not.toContain('balance')
    }
  })
})

// Offline regression checks for each observed mode. A new network verification
// still requires live transaction histories from both configured networks.
describe('recorded Arena room replays', () => {
  const observed = (key: string) =>
    localReceipt(readFileSync('evidence/arena/network/' + key + '.receipt.json', 'utf8'), codec)
  const forward = '2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL'
  const reverse = 'FGcJijgNCuWxFaRXn2TZqCE6sPZxN583dtgxmJcJdXJe'
  const market = 'Dt8PW59G9uQY4PryP71MiHJjDiqSZAKVkpveMgSjWb4n'
  const classic = '7MeM3hNQCXv8pMib3h4rkCFWvd6gJHQBvE4DdTnD95WX'
  const random = '7KCPeSau22cDpLBTCF1EUjifE2NXt5jMLGYnsE1ge5GC'

  test('two awards follow opposite queue winners at the same rank', () => {
    const a = observed(forward).snapshot
    const b = observed(reverse).snapshot
    expect(a.room.winner).not.toBe(b.room.winner)
    for (const s of [a, b]) {
      const rows = audit(s)
      expect(rows.map((r) => [r.rank, r.net])).toEqual([
        [8, '50'],
        [9, '-50'],
      ])
      expect(rows[0].wallet).toBe(s.room.winner)
      expect(s.room.asset).toBe(assetAddress(new PublicKey(s.address)).toBase58())
      expect(hypothetical(s.room, rows[1])?.result.net).toBe(20n)
    }
  })
  test('unknown artwork and a different owner cannot produce a trusted image', () => {
    const s = observed(forward).snapshot
    const field = (v: string) => {
      const n = Buffer.alloc(4)
      n.writeUInt32LE(Buffer.byteLength(v))
      return Buffer.concat([n, Buffer.from(v)])
    }
    const name = 'Mirage #8 +50c'
    const metadata = {
      name,
      attributes: [{ value: s.address }, { value: 8 }, { value: 50 }],
      image: 'data:image/svg+xml,<svg onload="alert(1)"/>',
    }
    const data = Buffer.concat([
      Buffer.from([1]),
      new PublicKey(s.room.winner).toBuffer(),
      Buffer.from([0]),
      field(name),
      field('data:application/json,' + encodeURIComponent(JSON.stringify(metadata))),
    ])
    const asset = { data, executable: false, lamports: 1, owner: CORE, rentEpoch: 0 }
    expect(inspectCollectible(s, asset)).toEqual({ matches: true, owner: s.room.winner })
    a.publicKey.toBuffer().copy(data, 1)
    expect(inspectCollectible(s, asset)).toEqual({ matches: false, owner: a.publicKey.toBase58() })
    expect(inspectCollectible(s, { ...asset, owner: PROGRAM })).toEqual({ matches: false })
  })
  test('observed Classic session was rebound and cleared on settlement', () => {
    const { input, snapshot } = observed(classic)
    expect(
      input.transactions.filter((t) => t.action.endsWith('_session')).map((t) => t.action),
    ).toEqual(['bind_session', 'revoke_session', 'bind_session'])
    expect(snapshot.room.seats.every((v) => v.session === ZERO)).toBe(true)
    expect(audit(snapshot).map((v) => v.rank)).toEqual([1, 3])
    snapshot.room.seats[0].session = a.publicKey.toBase58()
    expect(() => audit(snapshot)).toThrow(/session/)
  })
  test('manual exits consume depth in sale order and reject stale samples', () => {
    const { snapshot } = observed(market)
    const r = snapshot.room
    expect(audit(snapshot).map((v) => v.net)).toEqual(['0', '50'])
    expect(r.lab.sales[1].sequence).toBeLessThan(r.lab.sales[0].sequence)
    r.lab.sales[0].published = r.lab.sales[0].observed - 21
    expect(() => audit(snapshot)).toThrow(/feed/)
    const { snapshot: expired } = observed(market)
    expired.room.seats[0].status = 4
    expired.room.seats[0].exit = '0'
    expired.room.lab.sales[0] = expired.room.lab.sales[2]
    expired.room.winner = ZERO
    expect(() => audit(expired)).toThrow(/unresolved/)
    expired.room.settled_at = expired.room.deadline
    expect(() => audit(expired)).not.toThrow()
    expect(standings([expired], 2).rows).toEqual([])
  })
  test('recorded VRF mapping cannot change independently from the random bytes', () => {
    const { snapshot } = observed(random)
    expect(snapshot.room.lab.randomness[0]).toBe(204)
    expect(snapshot.room.lab.scenario).toBe(1)
    snapshot.room.lab.scenario = 2
    expect(() => audit(snapshot)).toThrow(/VRF mapping/)
  })
})
