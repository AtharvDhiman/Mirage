import { expect, test } from 'vitest'
import { PublicKey } from '@solana/web3.js'
import { permissionPdaFromAccount } from '@magicblock-labs/ephemeral-rollups-sdk'
import { privateProgram, checkGrant } from '../../packages/arena-lab/private'
import {
  privateCard,
  decodeCard,
  instruction,
  revealedPair,
  checkedRoom,
  matchPair,
} from '../../packages/arena-lab/privateRoom'
import idl from '../../solana/private/idl/mirage_private.json'
import completed from '../../evidence/arena/private.json'
import expired from '../../evidence/arena/private-timeout.json'
const id = Uint8Array.from({ length: 16 }, (_, i) => i + 1)
const wallets = [
  new PublicKey('4czWD7ZCu3LwzK29Qh6yr96UfExe2q65xjvYjZePM7iD'),
  new PublicKey('HDJfiSR3Eb7KZTBkwAMCuwb7YiMWUprFKJbJNSdfHgfC'),
]
function sample(seat: 0 | 1, phase: number) {
  const bytes = Buffer.alloc(76)
  bytes.set(idl.accounts[0].discriminator)
  bytes.set(id, 8)
  bytes.set(wallets[seat].toBytes(), 24)
  bytes.writeBigInt64LE(1900000000n, 56)
  bytes[64] = seat
  bytes[65] = phase
  if (phase === 2 || phase === 3) bytes[66] = 1
  if (phase === 3) {
    bytes[67] = 8 + seat
    bytes.writeBigInt64LE(seat === 0 ? 50n : -50n, 68)
  }
  return bytes
}
test('ephemeral permissions bind the program default and sole seated user', () => {
  const grant = new Uint8Array(101),
    card = privateCard(id, 0)
  grant[0] = 1
  grant.set(card.toBytes(), 2)
  grant[34] = 1
  grant.set(privateProgram.toBytes(), 36)
  grant[68] = 2
  grant.set(wallets[0].toBytes(), 69)
  expect(() => checkGrant(grant, card, wallets[0])).not.toThrow()
  expect(() => checkGrant(grant, card, wallets[1])).toThrow()
  expect(() => checkGrant(grant, privateCard(id, 1), wallets[0])).toThrow()
  for (const offset of [0, 34, 35, 36, 68, 69]) {
    const altered = grant.slice()
    altered[offset] ^= 1
    expect(() => checkGrant(altered, card, wallets[0])).toThrow()
  }
  expect(() => checkGrant(Uint8Array.of(...grant, ...grant.slice(68)), card, wallets[0])).toThrow()
})
test('generated IDL builds each instruction and binds the protected pick to a single seat', () => {
  const [a, b] = wallets
  const open = instruction(id, a, { kind: 'open', other: b })
  expect(open.programId.equals(privateProgram)).toBe(true)
  expect(open.keys.map((k) => k.isSigner)).toEqual([true, false, false, false])
  expect(open.data.subarray(8, 24)).toEqual(Buffer.from(id))
  expect(() => instruction(id, a, { kind: 'open', other: a })).toThrow()
  expect(() => privateCard(new Uint8Array(17), 0)).toThrow()
  const pda = privateCard(id, 0)
  const another = privateCard(id, 1)
  expect(pda.equals(another)).toBe(false)
  for (const seat of [0, 1] as const) {
    const key = wallets[seat],
      address = privateCard(id, seat)
    const route = instruction(id, key, { kind: 'route', seat })
    expect(route.keys[4].pubkey.equals(address)).toBe(true)
    const protect = instruction(id, key, { kind: 'protect', seat })
    const pick = instruction(id, key, { kind: 'pick', seat, strategy: 'Flash' })
    expect(pick.keys.map((k) => k.isSigner)).toEqual([true, false, false, false])
    expect(pick.keys[0].pubkey.equals(key)).toBe(true)
    expect(pick.keys[1].pubkey.equals(address)).toBe(true)
    expect(pick.keys[2].pubkey.equals(permissionPdaFromAccount(address))).toBe(true)
    expect(protect.keys[1].pubkey.equals(pick.keys[2].pubkey)).toBe(true)
    expect(pick.keys.some((k) => k.pubkey.equals(privateCard(id, seat === 1 ? 0 : 1)))).toBe(false)
  }
  expect(instruction(id, b, { kind: 'reveal' }).keys).toHaveLength(7)
  expect(instruction(id, a, { kind: 'publish' }).keys[0].isSigner).toBe(true)
})
test('spectator decoder rejects all unrevealed, wrong-seat or unrelated protected cards', () => {
  for (const phase of [0, 1, 2]) {
    expect(() => revealedPair(id, sample(0, phase), sample(1, phase))).toThrow()
    expect(() => revealedPair(id, sample(0, phase), sample(1, 3))).toThrow()
  }
  expect(() => decodeCard(sample(0, 2), id, 1)).toThrow()
  expect(() => decodeCard(sample(0, 2), new Uint8Array(16), 0)).toThrow()
  expect(() => decodeCard(sample(0, 2).subarray(0, 65), id, 0)).toThrow()
})
test('revealed simulated pair follows the ninth-follower book, rejects edited payout or leaked expired pick', () => {
  const a = sample(0, 3),
    b = sample(1, 3)
  expect(revealedPair(id, a, b).results.map((s) => s.net)).toEqual([50n, -50n])
  b.writeBigInt64LE(50n, 68)
  expect(() => revealedPair(id, a, b)).toThrow()
  expect(revealedPair(id, sample(0, 4), sample(1, 4))).toEqual({ expired: true, results: [] })
  const expired = sample(1, 4)
  expired[66] = 2
  expect(() => revealedPair(id, sample(0, 4), expired)).toThrow()
})
test('both public test records pin the program, room and two distinct cards', () => {
  for (const record of [completed, expired]) {
    expect(checkedRoom(record).toString('hex')).toBe(record.room)
    expect(() => checkedRoom({ ...record, program: wallets[0].toBase58() })).toThrow()
    expect(() => checkedRoom({ ...record, cards: [...record.cards].reverse() })).toThrow()
    expect(() => checkedRoom({ ...record, room: record.room + '00' })).toThrow()
    expect(() => checkedRoom({ ...record, validator: '' })).toThrow()
    const pair = {
      expired: record.pair.expired,
      results: record.pair.results.map((v) => ({ ...v, net: BigInt(v.net) })),
    }
    expect(matchPair(record, pair)).toBe(pair)
    expect(() => matchPair(record, { ...pair, expired: !pair.expired })).toThrow()
  }
  const changed = completed.pair.results.map((v) => ({ ...v, net: BigInt(v.net) + 1n }))
  expect(() => matchPair(completed, { expired: false, results: changed })).toThrow()
})
