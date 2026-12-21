import './runtime'
import { BorshAccountsCoder, BorshInstructionCoder, type Idl } from '@coral-xyz/anchor'
import {
  PublicKey,
  SystemProgram,
  SYSVAR_SLOT_HASHES_PUBKEY,
  TransactionInstruction,
  type AccountMeta,
} from '@solana/web3.js'
import { Buffer } from 'buffer'
import { z } from 'zod'

export const BASE = 'https://api.devnet.solana.com'
export const ER = 'https://devnet-as.magicblock.app'
export const GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
export const VALIDATOR = new PublicKey('MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57')
export const PROGRAM = new PublicKey('6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa')
export const CORE = new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d')
export const FEED = new PublicKey('ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu')
export const SESSION = new PublicKey('KeyspM2ssCJbqUhQ4k7sveSiY4WjnYsrXkC8oDbwde5')
export const VRF = new PublicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz')
export const QUEUE = new PublicKey('5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc')
// Reproduce the documented public PDA derivations. The parity tests use the
// full MagicBlock SDK without putting its unrelated TEE WASM into this view.
export const DELEGATION = new PublicKey('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh')
export const MAGIC = new PublicKey('Magic11111111111111111111111111111111111111')
export const CONTEXT = new PublicKey('MagicContext1111111111111111111111111111111')
export const ZERO = PublicKey.default.toBase58()
export const MODES = ['Classic', 'The ninth follower', 'Timed market', 'Random scenario'] as const
export const PHASES = [
  'Awaiting delegation',
  'Lobby',
  'Decision window',
  'Settled',
  'Cancelled',
] as const
export const ruleName = 'mirage-crossing-v1'

export function derive(program: PublicKey, seed: string, ...keys: (PublicKey | Uint8Array)[]) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(seed), ...keys.map((k) => (k instanceof PublicKey ? k.toBytes() : k))],
    program,
  )[0]
}
export const roomAddress = (id: Uint8Array) => derive(PROGRAM, 'arena-v1', id)
export const assetAddress = (room: PublicKey) => derive(PROGRAM, 'prize-v1', room)
export const delegationRecord = (room: PublicKey) => derive(DELEGATION, 'delegation', room)
export const sessionAddress = (key: PublicKey, authority: PublicKey) =>
  derive(SESSION, 'session_token_v2', PROGRAM, key, authority)
export function validRoom(text: string) {
  try {
    const key = new PublicKey(text)
    return !PublicKey.isOnCurve(key.toBytes()) && text === key.toBase58()
  } catch {
    return false
  }
}
export function invite(input: string) {
  const raw = input.trim()
  const match = /^#\/arena\/(?:play|watch|join)\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(
    raw.slice(raw.indexOf('#')),
  )
  const key = match ? match[1] : raw
  if (!validRoom(key)) throw Error('Paste an Arena room address or its invite link.')
  return key
}
export const accountURL = (address: string) =>
  'https://explorer.solana.com/address/' + address + '?cluster=devnet'
export const txURL = (sig: string) => 'https://explorer.solana.com/tx/' + sig + '?cluster=devnet'
export const compact = (a: string) => a.slice(0, 5) + '…' + a.slice(-4)
export function money(n: bigint, sign = false) {
  const v = n < 0n ? -n : n
  return (
    (n < 0n ? '−' : sign && n > 0n ? '+' : '') +
    '$' +
    (v / 100n).toLocaleString('en-US') +
    '.' +
    (v % 100n).toString().padStart(2, '0')
  )
}
export const keyString = z
  .string()
  .min(32)
  .max(44)
  .refine((s) => {
    try {
      return new PublicKey(s).toBase58() === s
    } catch {
      return false
    }
  })
const int = z.number().int().nonnegative().safe()
const cents = z.string().regex(/^-?\d{1,20}$/)
const seatSchema = z
  .object({
    wallet: keyString,
    ready: z.boolean(),
    session: keyString,
    expires: int,
    strategy: int.max(2),
    action_id: int,
    seq: int,
    accepted_at: int,
    rank: int,
    entry: cents,
    exit: cents,
    net: cents,
    status: int.max(4),
  })
  .strict()
export type Seat = z.infer<typeof seatSchema>
const observation = z
  .object({ price: int, confidence: int, published: int, observed: int, sequence: int })
  .strict()
const lab = z
  .object({
    opening: observation,
    sales: z.array(observation).length(8),
    draw_at: int,
    scenario: int.max(4),
    randomness: z.array(int.max(255)).length(32),
  })
  .strict()
export const roomSchema = z
  .object({
    id: z.array(int.max(255)).length(16),
    bump: int.max(255),
    host: keyString,
    mode: int.max(3),
    capacity: int.min(2).max(8),
    phase: int.max(4),
    count: int.min(1).max(8),
    seq: int,
    created_at: int,
    started_at: int,
    deadline: int,
    settled_at: int,
    flash: int.max(10000),
    harbor: int.max(10000),
    ticks: int.max(19),
    winner: keyString,
    asset: keyString,
    seats: z.array(seatSchema).max(8),
    lab,
  })
  .strict()
export type Room = z.infer<typeof roomSchema>
export type Snapshot = {
  room: Room
  address: string
  layer: 'er' | 'base'
  slot: number
  raw: string
}
function jsonFields(value: unknown, field = ''): unknown {
  if (value instanceof PublicKey) return value.toBase58()
  if (Array.isArray(value) || value instanceof Uint8Array)
    return Array.from(value, (v) => jsonFields(v, field))
  if (value && typeof value === 'object') {
    if ('toTwos' in value)
      return ['entry', 'exit', 'net'].includes(field) ? String(value) : Number(String(value))
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, jsonFields(v, k)]))
  }
  return value
}
export function checkAddress(room: Room, key: PublicKey) {
  const [address, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from('arena-v1'), Uint8Array.from(room.id)],
    PROGRAM,
  )
  if (!key.equals(address) || bump !== room.bump)
    throw Error('Room address does not match its round ID.')
  if (
    room.capacity < room.count ||
    room.seats.length !== room.count ||
    room.seats[0].wallet !== room.host ||
    new Set(room.seats.map((s) => s.wallet)).size !== room.count ||
    room.seats.some((s) => s.wallet === ZERO)
  )
    throw Error('Invalid room seats.')
  if (room.asset !== ZERO && room.asset !== assetAddress(key).toBase58())
    throw Error('Unexpected award address.')
}

export type Command =
  | 'create'
  | 'prepare_seat'
  | 'delegate'
  | 'join'
  | 'ready'
  | 'bind_session'
  | 'revoke_session'
  | 'start'
  | 'copy_order'
  | 'draw'
  | 'sell'
  | 'settle'
  | 'finalize'
  | 'claim'
export type Input = {
  name: Command
  args?: Record<string, unknown>
  token?: PublicKey
  feed?: boolean
}

export class Codec {
  readonly idl: Idl
  readonly accounts: BorshAccountsCoder
  readonly instructions: BorshInstructionCoder
  readonly roomType: string
  constructor(idl: Idl) {
    if (idl.address !== PROGRAM.toBase58() || idl.metadata.name !== 'mirage_arena')
      throw Error('Wrong Arena program IDL.')
    this.idl = idl
    this.accounts = new BorshAccountsCoder(idl)
    this.instructions = new BorshInstructionCoder(idl)
    const type = idl.accounts?.find((a) => a.name.toLowerCase() === 'room')
    if (!type) throw Error('Arena IDL does not include the room account.')
    this.roomType = type.name
  }
  decode(data: Buffer, key: PublicKey) {
    if (data.length !== this.accounts.size(this.roomType)) throw Error('Wrong room account size.')
    const fields = jsonFields(this.accounts.decode(this.roomType, data)) as Record<string, unknown>
    if (Array.isArray(fields.seats)) fields.seats = fields.seats.slice(0, Number(fields.count))
    const room = roomSchema.parse(fields)
    checkAddress(room, key)
    return room
  }
  ix(input: Input, signer: PublicKey, room: PublicKey): TransactionInstruction {
    const spec = this.idl.instructions.find((x) => x.name === input.name)
    if (!spec) throw Error('Instruction unavailable in this Arena program release.')
    const addresses: Record<string, PublicKey | undefined> = {
      host: signer,
      payer: signer,
      signer,
      winner: signer,
      room,
      system_program: SystemProgram.programId,
      magic_program: MAGIC,
      magic_context: CONTEXT,
      core_program: CORE,
      asset: assetAddress(room),
      owner_program: PROGRAM,
      delegation_program: DELEGATION,
      session_token: input.token,
      buffer_room: derive(PROGRAM, 'buffer', room),
      delegation_record_room: delegationRecord(room),
      delegation_metadata_room: derive(DELEGATION, 'delegation-metadata', room),
      validator: VALIDATOR,
      feed: FEED,
      oracle_queue: QUEUE,
      vrf_program: VRF,
      slot_hashes: SYSVAR_SLOT_HASHES_PUBKEY,
      program_identity: derive(PROGRAM, 'identity'),
    }
    const keys: AccountMeta[] = spec.accounts.map((a) => {
      if ('accounts' in a) throw Error('Unsupported nested account.')
      const pubkey = addresses[a.name] ?? (a.address ? new PublicKey(a.address) : undefined)
      if (!pubkey && a.optional) return { pubkey: PROGRAM, isSigner: false, isWritable: false }
      if (!pubkey || (a.address && !pubkey.equals(new PublicKey(a.address))))
        throw Error('Unknown account ' + a.name + '.')
      return { pubkey, isSigner: !!a.signer, isWritable: !!a.writable }
    })
    if (input.feed) keys.push({ pubkey: FEED, isSigner: false, isWritable: false })
    return new TransactionInstruction({
      programId: PROGRAM,
      keys,
      data: this.instructions.encode(input.name, input.args ?? {}),
    })
  }
}
export async function browserCodec() {
  const response = await fetch(new URL('./mirage_arena.json', document.baseURI), {
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('json'))
    throw Error('The Arena IDL is unavailable in this build. Network actions are disabled.')
  return new Codec(await response.json())
}
