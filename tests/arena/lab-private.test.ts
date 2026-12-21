import { expect, test } from 'vitest'
import { PublicKey } from '@solana/web3.js'
import { permissionPdaFromAccount } from '@magicblock-labs/ephemeral-rollups-sdk'
import { privateProgram } from '../../packages/arena-lab/private'
import {
  privateCard,
  decodeCard,
  instruction,
  revealedPair,
} from '../../packages/arena-lab/privateRoom'
import idl from '../../solana/private/idl/mirage_private.json'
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
