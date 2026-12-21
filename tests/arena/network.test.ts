import { readFileSync } from 'node:fs'
import { Buffer } from 'node:buffer'
import { describe, expect, test, vi } from 'vitest'
import { Keypair, PublicKey, Transaction } from '@solana/web3.js'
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
  NetworkClient,
  freezeSignature,
  signer,
  confirmsAsset,
  confirmDelegation,
  failure,
} from '../../packages/arena-client/transport'
import { sessionIx, useSession as authorized } from '../../packages/arena-client/wallet'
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
  })
})
