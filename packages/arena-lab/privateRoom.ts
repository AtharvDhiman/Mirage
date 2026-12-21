// Executable bindings to the separate permissioned Anchor program. Authenticated
// submission is deliberately disjoint from both ranked rooms and practice.
import '../arena-client/runtime.ts'
import { Buffer } from 'buffer'
import { BorshInstructionCoder, type Idl } from '@coral-xyz/anchor'
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js'
import {
  DELEGATION_PROGRAM_ID,
  EPHEMERAL_VAULT_ID,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
  PERMISSION_PROGRAM_ID,
  permissionPdaFromAccount,
  delegateBufferPdaFromDelegatedAccountAndOwnerProgram,
  delegationMetadataPdaFromDelegatedAccount,
  delegationRecordPdaFromDelegatedAccount,
} from '@magicblock-labs/ephemeral-rollups-sdk'
import idl from '../../solana/private/idl/mirage_private.json' with { type: 'json' }
import { privateAvailable, privateChannel, privateProgram, teeValidator } from './private.ts'
import {
  connection,
  freezeSignature,
  walletBudget,
  type WalletSigner,
} from '../arena-client/transport.ts'
import { BASE, GENESIS } from '../arena-client/codec.ts'
import type { Strategy } from '../engine/types.ts'
import { forecast } from './challenges.ts'

const coder = new BorshInstructionCoder(idl as Idl)
type Seat = 0 | 1
type Action =
  | { kind: 'open'; other: PublicKey }
  | { kind: 'route' | 'protect'; seat: Seat }
  | { kind: 'pick'; seat: Seat; strategy: Strategy }
  | { kind: 'reveal' | 'publish' }
export function privateCard(id: Uint8Array, seat: Seat) {
  if (id.length !== 16 || (seat !== 0 && seat !== 1)) throw Error('Invalid private card')
  return PublicKey.findProgramAddressSync(
    [Buffer.from('mirage-hidden-v1'), id, Uint8Array.of(seat)],
    privateProgram,
  )[0]
}

export function instruction(id: Uint8Array, wallet: PublicKey, action: Action) {
  if (idl.address !== privateProgram.toBase58()) throw Error('Unexpected private IDL')
  const a = privateCard(id, 0),
    b = privateCard(id, 1)
  const card = 'seat' in action ? privateCard(id, action.seat) : a
  const accounts: Record<string, PublicKey> = {
    a,
    b,
    card,
    host: wallet,
    owner: wallet,
    payer: wallet,
    system_program: SystemProgram.programId,
    owner_program: privateProgram,
    delegation_program: DELEGATION_PROGRAM_ID,
    buffer_card: delegateBufferPdaFromDelegatedAccountAndOwnerProgram(card, privateProgram),
    delegation_record_card: delegationRecordPdaFromDelegatedAccount(card),
    delegation_metadata_card: delegationMetadataPdaFromDelegatedAccount(card),
    permission: permissionPdaFromAccount(card),
    permission_a: permissionPdaFromAccount(a),
    permission_b: permissionPdaFromAccount(b),
    permission_program: PERMISSION_PROGRAM_ID,
    magic_program: MAGIC_PROGRAM_ID,
    magic_context: MAGIC_CONTEXT_ID,
    vault: EPHEMERAL_VAULT_ID,
  }
  const method = (idl as Idl).instructions.find((i) => i.name === action.kind)
  if (!method || !['open', 'route', 'protect', 'pick', 'reveal', 'publish'].includes(method.name))
    throw Error('Unsupported private instruction')
  const keys = method.accounts.map((k) => {
    if ('accounts' in k || !accounts[k.name]) throw Error('Invalid private IDL accounts')
    return {
      pubkey: accounts[k.name],
      isSigner: k.signer === true,
      isWritable: k.writable === true,
    }
  })
  const params: Record<string, unknown> = {}
  if (action.kind === 'open') {
    if (
      wallet.equals(action.other) ||
      !PublicKey.isOnCurve(action.other.toBytes()) ||
      action.other.equals(PublicKey.default)
    )
      throw Error('Choose a second wallet')
    params.other = action.other
    params.id = Array.from(id)
  } else if (action.kind === 'route') {
    params.id = Array.from(id)
    params.seat = action.seat
  } else if (action.kind === 'pick') {
    if (!['Flash', 'Harbor'].includes(action.strategy)) throw Error('Unknown strategy')
    params.strategy = action.strategy === 'Flash' ? 1 : 2
  }
  return new TransactionInstruction({
    programId: privateProgram,
    keys,
    data: coder.encode(method.name, params),
  })
}

export function decodeCard(data: Uint8Array, id: Uint8Array, seat: Seat) {
  const b = Buffer.from(data)
  if (
    id.length !== 16 ||
    b.length !== 76 ||
    !b.subarray(0, 8).equals(Buffer.from(idl.accounts[0].discriminator)) ||
    !b.subarray(8, 24).equals(Buffer.from(id)) ||
    b[64] !== seat ||
    b[65] > 4
  )
    throw Error('Wrong protected card')
  return {
    owner: new PublicKey(b.subarray(24, 56)),
    deadline: b.readBigInt64LE(56),
    phase: b[65],
    pick: b[66],
    rank: b[67],
    net: b.readBigInt64LE(68),
  }
}

// Spectators only read both finalized Solana accounts after permission removal
// and undelegation. An expired pair has no recorded strategy or resolved score.
export function revealedPair(id: Uint8Array, a: Uint8Array, b: Uint8Array) {
  const pair = [decodeCard(a, id, 0), decodeCard(b, id, 1)] as const
  if (
    pair[0].owner.equals(pair[1].owner) ||
    pair[0].phase !== pair[1].phase ||
    pair[0].deadline !== pair[1].deadline
  )
    throw Error('Different rooms')
  if (pair.every((c) => c.phase === 4 && c.pick === 0 && c.rank === 0 && c.net === 0n))
    return { expired: true, results: [] }
  if (!pair.every((c) => c.phase === 3 && (c.pick === 1 || c.pick === 2)))
    throw Error('Reveal pending')
  const results = pair.map((card, seat) => {
    const strategy = card.pick === 1 ? 'Flash' : 'Harbor'
    const expected = forecast(
      strategy,
      (strategy === 'Flash' ? 7 : 0) + (seat === 1 && pair[0].pick === card.pick ? 1 : 0),
    )
    if (expected.net !== card.net || expected.rank !== card.rank)
      throw Error('Private result disagrees with replay')
    return { wallet: card.owner.toBase58(), strategy, rank: card.rank, net: card.net }
  })
  return { expired: false, results }
}
const base = () => new Connection(BASE, { commitment: 'confirmed', disableRetryOnRateLimit: true })
export async function readPublicPair(id: Uint8Array, participants?: string[]) {
  const conn = connection(BASE)
  if ((await conn.getGenesisHash()) !== GENESIS) throw Error('Wrong network')
  const entries = await conn.getMultipleAccountsInfo(
    [privateCard(id, 0), privateCard(id, 1)],
    'finalized',
  )
  const [a, b] = entries.map((entry, seat) => {
    if (!entry || !entry.owner.equals(privateProgram) || entry.executable)
      throw Error('Finalized pair unavailable')
    if (
      participants &&
      decodeCard(entry.data, id, seat === 0 ? 0 : 1).owner.toBase58() !== participants[seat]
    )
      throw Error('Wrong public seat')
    return entry.data
  })
  return revealedPair(id, a, b)
}

// Public verification never enters the authenticated endpoint. Compare every
// terminal result with the canonical book and the published observation.
export type PublicPairRecord = {
  schema: string
  genesis: string
  program: string
  validator: string
  room: string
  cards: string[]
  participants: string[]
  pair: {
    expired: boolean
    results: { wallet: string; strategy: string; rank: number; net: string }[]
  }
}
export function checkedRoom(record: PublicPairRecord) {
  const id = Buffer.from(record.room, 'hex')
  if (
    !/^[0-9a-f]{32}$/.test(record.room) ||
    record.schema !== 'mirage.lab.private.v1' ||
    record.genesis !== GENESIS ||
    record.program !== privateProgram.toBase58() ||
    record.validator !== teeValidator.toBase58() ||
    record.cards.length !== 2 ||
    record.participants.length !== 2 ||
    ([0, 1] as const).some((seat) => privateCard(id, seat).toBase58() !== record.cards[seat])
  )
    throw Error('Unexpected public room')
  return id
}
export function matchPair(record: PublicPairRecord, pair: ReturnType<typeof revealedPair>) {
  if (
    pair.expired !== record.pair.expired ||
    pair.results.length !== record.pair.results.length ||
    pair.results.some((v, i) => {
      const saved = record.pair.results[i]
      return (
        v.wallet !== record.participants[i] ||
        saved.wallet !== v.wallet ||
        saved.strategy !== v.strategy ||
        saved.rank !== v.rank ||
        saved.net !== v.net.toString()
      )
    })
  )
    throw Error('Public outcome differs')
  return pair
}
export async function replayPublicRecord(record: PublicPairRecord) {
  const id = checkedRoom(record)
  return matchPair(record, await readPublicPair(id, record.participants))
}

export async function privateParticipant(
  wallet: WalletSigner,
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
) {
  if (!(await privateAvailable())) throw Error('Private Devnet deployment unavailable')
  const channel = await privateChannel(wallet.publicKey, signMessage)
  const conn = base()
  let active = true
  return {
    visibility: channel.visibility,
    traceVisibility: channel.traceVisibility,
    status: channel.status,
    read: async (room: Uint8Array, seat: Seat) =>
      decodeCard(await channel.read(privateCard(room, seat)), room, seat),
    close() {
      active = false
      channel.close()
    },
    async submit(room: Uint8Array, action: Action) {
      const id = new Uint8Array(room)
      if (!active || (await conn.getGenesisHash()) !== GENESIS) throw Error('Reconnect to Devnet')
      const ix = instruction(id, wallet.publicKey, action)
      const baseAction = action.kind === 'open' || action.kind === 'route'
      if (!baseAction) {
        const cards =
          'seat' in action
            ? [privateCard(id, action.seat)]
            : [privateCard(id, 0), privateCard(id, 1)]
        const records = await conn.getMultipleAccountsInfo(
          cards.flatMap((c) => [c, delegationRecordPdaFromDelegatedAccount(c)]),
          'confirmed',
        )
        for (let i = 0; i < records.length; i += 2) {
          const card = records[i],
            record = records[i + 1]
          if (
            !card?.owner.equals(DELEGATION_PROGRAM_ID) ||
            !record?.owner.equals(DELEGATION_PROGRAM_ID) ||
            !record.data.subarray(8, 40).equals(teeValidator.toBuffer())
          )
            throw Error('Waiting for private delegation')
        }
      }
      if (action.kind === 'pick') {
        const own = decodeCard(await channel.read(privateCard(id, action.seat)), id, action.seat)
        if (own.phase !== 1 || !own.owner.equals(wallet.publicKey))
          throw Error('Protected seat unavailable')
      }
      const recentBlockhash = baseAction
        ? (await conn.getLatestBlockhash()).blockhash
        : await channel.latest()
      const tx = new Transaction({ recentBlockhash, feePayer: wallet.publicKey }).add(
        ...walletBudget(),
        ix,
      )
      if (!active) throw Error('Disconnected')
      const signed = await freezeSignature(wallet, tx)
      if (!active) throw Error('Disconnected')
      const bytes = signed.serialize()
      // A returned signature acknowledges submission only. Check both final
      // accounts independently using readPublicPair before reporting a result.
      const signature = baseAction
        ? await conn.sendRawTransaction(bytes, { maxRetries: 0 })
        : await channel.send(bytes.toString('base64'))
      return { signature, layer: baseAction ? 'Devnet' : 'TEE', status: 'submitted' }
    },
  }
}
