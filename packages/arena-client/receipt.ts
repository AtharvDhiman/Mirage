import { Buffer } from 'buffer'
import { PublicKey } from '@solana/web3.js'
import { z } from 'zod'
import bs58 from 'bs58'
import { audit, fixture, picks } from './audit'
import {
  GENESIS,
  VALIDATOR,
  PROGRAM,
  FEED,
  QUEUE,
  VRF,
  MAGIC,
  CORE,
  ZERO,
  BASE,
  ER,
  roomSchema,
  keyString,
  ruleName,
  type Snapshot,
  type Codec,
} from './codec'
import { type NetworkClient, type TxRef } from './transport'

const ref = z
  .object({
    layer: z.enum(['base', 'er']),
    action: z.enum([
      'create',
      'prepare_seat',
      'delegate',
      'join',
      'ready',
      'bind_session',
      'revoke_session',
      'start',
      'copy_order',
      'sell',
      'draw',
      'settle',
      'finalize',
      'claim',
    ]),
    signature: z
      .string()
      .min(64)
      .max(88)
      .regex(/^[1-9A-HJ-NP-Za-km-z]+$/)
      .refine((s) => bs58.decode(s).length === 64),
  })
  .strict()
const receipt = z
  .object({
    schema: z.literal('mirage.arena.devnet.v1'),
    source: z.string().regex(/^(?:[a-f0-9]{7,40}|unversioned)$/),
    rules: z.literal(ruleName),
    cluster: z.literal('devnet'),
    genesis: z.literal(GENESIS),
    program: z.literal(PROGRAM.toBase58()),
    validator: z.literal(VALIDATOR.toBase58()),
    room: keyString,
    account: z
      .string()
      .regex(/^[A-Za-z0-9+/]+=*$/)
      .min(200)
      .max(8192),
    state: roomSchema,
    layer: z.enum(['base', 'er']),
    slot: z.number().int().nonnegative().safe(),
    books: z.array(z.unknown()).length(2),
    feeBps: z.literal(0),
    paperCents: z.literal('1000000'),
    simulatedPrefix: z.number().int().min(0).max(7),
    tickSeconds: z.union([z.literal(0), z.literal(3)]),
    feed: z.literal(FEED.toBase58()).nullable(),
    queue: z.literal(QUEUE.toBase58()).nullable(),
    collection: z.literal(CORE.toBase58()),
    transactions: z.array(ref).max(128),
  })
  .strict()
export type NetworkReceipt = z.infer<typeof receipt>
export const maxFile = 128 * 1024
export function buildReceipt(s: Snapshot, source: string, refs: TxRef[]) {
  audit(s)
  const r = s.room
  const transactions = refs.filter((tx) => tx.action !== 'create_session_v2')
  return receipt.parse({
    schema: 'mirage.arena.devnet.v1',
    source,
    rules: ruleName,
    cluster: 'devnet',
    program: PROGRAM.toBase58(),
    validator: VALIDATOR.toBase58(),
    genesis: GENESIS,
    room: s.address,
    account: s.raw,
    state: r,
    layer: s.layer,
    slot: s.slot,
    books: [fixture(r, 'Flash'), fixture(r, 'Harbor')],
    feeBps: 0,
    paperCents: '1000000',
    simulatedPrefix: r.mode === 1 ? 7 : 0,
    tickSeconds: r.mode === 0 || r.mode === 3 ? 3 : 0,
    feed: r.mode === 2 ? FEED.toBase58() : null,
    queue: r.mode === 3 ? QUEUE.toBase58() : null,
    collection: CORE.toBase58(),
    transactions,
  })
}
export function localReceipt(text: string, codec: Codec) {
  if (new TextEncoder().encode(text).length > maxFile) throw Error('The receipt exceeds 128 KiB.')
  const input = receipt.parse(JSON.parse(text))
  const bytes = Buffer.from(input.account, 'base64')
  if (bytes.toString('base64') !== input.account) throw Error('Invalid account encoding.')
  const snapshot: Snapshot = {
    room: codec.decode(bytes, new PublicKey(input.room)),
    address: input.room,
    raw: input.account,
    slot: input.slot,
    layer: input.layer,
  }
  const canonical = buildReceipt(snapshot, input.source, input.transactions)
  if (JSON.stringify(canonical) !== JSON.stringify(input))
    throw Error('Receipt fields do not match decoded room and replay.')
  if (new Set(input.transactions.map((t) => t.signature)).size !== input.transactions.length)
    throw Error('Duplicate transaction reference.')
  for (const t of input.transactions) {
    const expected = ['create', 'prepare_seat', 'delegate', 'claim'].includes(t.action)
      ? 'base'
      : 'er'
    if (t.layer !== expected) throw Error('Incorrect transaction layer.')
    if (t.action === 'prepare_seat' && snapshot.room.mode !== 1)
      throw Error('Prepared seats require The ninth follower.')
  }
  return { snapshot, input }
}

export type Verification = {
  status: 'verified' | 'mismatch' | 'unavailable' | 'pending'
  message: string
  local: boolean
  callback?: { signature: string; slot: number }
}
// A validator submits the scoped callback separately from the player's draw.
// Check the actual CPI and exact argument bytes against the settled account.
async function checkDraw(
  client: NetworkClient,
  input: NetworkReceipt,
  records: Awaited<ReturnType<typeof history>>['er'],
) {
  const index = (name: 'draw' | 'start') =>
    records.findIndex(
      (r) => r.signature === input.transactions.find((t) => t.action === name)?.signature,
    )
  const draw = index('draw')
  const start = index('start')
  if (start < 0 || draw <= start) return
  const expected = client.codec.instructions.encode('fulfill', {
    randomness: input.state.lab.randomness,
    room_id: input.state.id,
  })
  for (const row of records.slice(start + 1, draw)) {
    if (row.err) continue
    const tx = await client.er.getTransaction(row.signature, {
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 0,
    })
    if (!tx?.meta || tx.meta.err || tx.transaction.signatures[0] !== row.signature) continue
    const message = tx.transaction.message
    const keys = message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses })
    for (const group of tx.meta.innerInstructions ?? []) {
      const parent = message.compiledInstructions[group.index]
      if (!parent || !keys.get(parent.programIdIndex)?.equals(VRF)) continue
      if (!parent.accountKeyIndexes.some((i) => keys.get(i)?.equals(QUEUE))) continue
      for (const ix of group.instructions) {
        if (
          keys.get(ix.programIdIndex)?.equals(PROGRAM) &&
          keys.get(ix.accounts[1])?.toBase58() === input.room &&
          keys.get(ix.accounts[2])?.equals(MAGIC) &&
          expected.equals(Buffer.from(bs58.decode(ix.data)))
        )
          return { signature: row.signature, slot: tx.slot }
      }
    }
  }
}
export async function verifyChain(text: string, client: NetworkClient): Promise<Verification> {
  let checked
  try {
    checked = localReceipt(text, client.codec)
  } catch {
    return {
      status: 'mismatch',
      message: 'Invalid file, network, account or local replay.',
      local: false,
    }
  }
  const { input } = checked,
    key = new PublicKey(input.room)
  try {
    const canonical = await client.read(key, true)
    if (canonical.layer !== 'base' || canonical.room.phase !== 3)
      return { local: true, status: 'pending', message: 'Waiting for settlement.' }
    if (input.account !== canonical.raw)
      return {
        local: true,
        status: 'mismatch',
        message:
          'Receipt differs from the finalized account. Download a current copy after award claims.',
      }
    if (canonical.room.asset !== ZERO && !(await client.ownership(canonical)))
      return {
        local: true,
        status: 'mismatch',
        message: 'Core asset owner differs from this result.',
      }
    const recorded = await history(client, key)
    if (!recorded.base.length || !recorded.er.length)
      return {
        local: true,
        status: 'unavailable',
        message: 'Room matches. A required transaction history is unavailable.',
      }
    // RPC history is newest first. Do not rely on the order of user-supplied references.
    const baseIndex = (action: string) =>
      recorded.base.findIndex(
        (r) => r.signature === input.transactions.find((t) => t.action === action)?.signature,
      )
    const joined = new Set([canonical.room.host])
    const ready = new Set<string>()
    const prepared = new Set<string>()
    for (const tx of input.transactions) {
      const item = recorded[tx.layer].find((v) => v.signature === tx.signature)
      if (!item || item.err)
        return {
          local: true,
          status: 'unavailable',
          message: 'Could not confirm every referenced signature in room history.',
        }
      const instruction = await inspectTransaction(client, tx.layer, key, tx.signature)
      if (!instruction)
        return {
          local: true,
          status: 'unavailable',
          message: 'The provider did not return a complete transaction.',
        }
      if (instruction.action !== tx.action)
        return {
          local: true,
          status: 'mismatch',
          message: 'The signature belongs to a different instruction.',
        }
      if (['prepare_seat', 'join', 'ready'].includes(tx.action)) {
        const actor = instruction.signer
        if (!actor || !canonical.room.seats.some((seat) => seat.wallet === actor))
          return { local: true, status: 'mismatch', message: 'Invalid seat signer.' }
        if (tx.action === 'prepare_seat') {
          const index = recorded.base.indexOf(item)
          if (prepared.has(actor) || index >= baseIndex('create') || index <= baseIndex('delegate'))
            return { local: true, status: 'mismatch', message: 'Invalid seat preparation.' }
          prepared.add(actor)
        }
        // The host already joined at creation. Count each wallet once even on a retry.
        if (tx.action !== 'ready') joined.add(actor)
        if (tx.action !== 'join') ready.add(actor)
      }
    }
    const required = [
      'create',
      'delegate',
      'start',
      'settle',
      'finalize',
      ...(canonical.room.mode === 3 ? ['draw'] : []),
      ...(canonical.room.asset === ZERO ? [] : ['claim']),
    ]
    if (
      required.some((action) => !input.transactions.some((v) => v.action === action)) ||
      input.transactions.filter((t) => t.action === 'copy_order').length <
        picks(canonical.room).length ||
      joined.size !== canonical.room.count ||
      ready.size !== canonical.room.count ||
      (canonical.room.mode === 2 &&
        input.transactions.filter((t) => t.action === 'sell').length <
          canonical.room.seats.filter((s) => s.status === 3).length)
    ) {
      return {
        local: true,
        status: 'unavailable',
        message: 'Finalized account matches. The receipt lacks complete lifecycle references.',
      }
    }
    const callback =
      input.state.mode === 3 ? await checkDraw(client, input, recorded.er) : undefined
    if (input.state.mode === 3 && !callback)
      return {
        local: true,
        status: 'unavailable',
        message: 'Missing a matching VRF callback between draw and start.',
      }
    return {
      local: true,
      status: 'verified',
      ...(callback ? { callback } : {}),
      message:
        'Finalized program account, replay, referenced transactions and any recorded Core ownership match.',
    }
  } catch (error) {
    const pending = error instanceof Error && error.message.includes('Pending commitment')
    return {
      local: true,
      status: pending ? 'pending' : 'unavailable',
      message: pending
        ? 'Still delegated. Await finalized state.'
        : 'Provider unavailable. Local math alone cannot verify a network result.',
    }
  }
}
async function history(client: NetworkClient, key: PublicKey) {
  await client.cluster()
  await client.validator()
  const [base, er] = await Promise.all([
    client.base.getSignaturesForAddress(key, { limit: 128 }, 'finalized'),
    client.er.getSignaturesForAddress(key, { limit: 128 }, 'confirmed'),
  ])
  return { base, er }
}
function inspectInstruction(
  codec: Codec,
  room: string,
  data: Buffer,
  indexes: number[],
  account: (index: number) => string | undefined,
  signerCount: number,
) {
  const decoded = codec.instructions.decode(data)
  if (!decoded || !ref.shape.action.safeParse(decoded.name).success) return
  const action = decoded.name
  const signer =
    indexes[0] < signerCount && account(indexes[1]) === room ? account(indexes[0]) : undefined
  if (action === 'prepare_seat' && !account(indexes[2])) return
  return { action, signer }
}
async function inspectTransaction(
  client: NetworkClient,
  layer: TxRef['layer'],
  key: PublicKey,
  signature: string,
) {
  const connection = layer === 'er' ? client.er : client.base
  const tx = await connection
    .getTransaction(signature, {
      commitment: layer === 'er' ? 'confirmed' : 'finalized',
      maxSupportedTransactionVersion: 0,
    })
    .catch((e) => {
      // Agave v4 also emits version-one system commits. web3.js 1.x only
      // decodes legacy and v0 messages. Inspect the RPC JSON for that version.
      if (e instanceof Error && /Transaction version \(1\)/i.test(e.message)) return null
      throw e
    })
  if (!tx) return inspectVersionOne(client, layer, key, signature)
  if (!tx.meta || tx.meta.err || tx.transaction.signatures[0] !== signature) return
  const m = tx.transaction.message
  const keys = m.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses })
  for (const ix of m.compiledInstructions) {
    if (
      !keys.get(ix.programIdIndex)?.equals(PROGRAM) ||
      !ix.accountKeyIndexes.some((i) => keys.get(i)?.equals(key))
    )
      continue
    const match = inspectInstruction(
      client.codec,
      key.toBase58(),
      Buffer.from(ix.data),
      ix.accountKeyIndexes,
      (index) => keys.get(index)?.toBase58(),
      tx.transaction.signatures.length,
    )
    if (match) return match
  }
}
async function inspectVersionOne(
  client: NetworkClient,
  layer: TxRef['layer'],
  key: PublicKey,
  signature: string,
) {
  const response = await fetch(layer === 'base' ? BASE : ER, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'getTransaction',
      id: 1,
      params: [
        signature,
        {
          encoding: 'json',
          maxSupportedTransactionVersion: 1,
          commitment: layer === 'base' ? 'finalized' : 'confirmed',
        },
      ],
    }),
  })
  if (!response.ok) throw Error('Version-one transaction lookup failed.')
  const indices = z.number().int().nonnegative()
  const v1 = z
    .object({
      version: z.literal(1),
      meta: z.object({
        err: z.null(),
        loadedAddresses: z
          .object({ writable: z.array(keyString), readonly: z.array(keyString) })
          .optional(),
      }),
      transaction: z.object({
        signatures: z.array(z.string()),
        message: z.object({
          accountKeys: z.array(keyString),
          instructions: z.array(
            z.object({ programIdIndex: indices, accounts: z.array(indices), data: z.string() }),
          ),
        }),
      }),
    })
    .parse((await response.json()).result)
  if (v1.transaction.signatures[0] !== signature) throw Error('Unexpected transaction identity.')
  const { message } = v1.transaction
  const extra = v1.meta.loadedAddresses
  const keys = [...message.accountKeys, ...(extra?.writable ?? []), ...(extra?.readonly ?? [])]
  for (const ix of message.instructions) {
    if (
      keys[ix.programIdIndex] !== PROGRAM.toBase58() ||
      !ix.accounts.some((i) => keys[i] === key.toBase58())
    )
      continue
    const match = inspectInstruction(
      client.codec,
      key.toBase58(),
      Buffer.from(bs58.decode(ix.data)),
      ix.accounts,
      (index) => keys[index],
      v1.transaction.signatures.length,
    )
    if (match) return match
  }
}
export async function references(client: NetworkClient, key: PublicKey) {
  const result: TxRef[] = []
  const records = await history(client, key)
  for (const layer of ['base', 'er'] as const) {
    for (const tx of records[layer].slice(0, 48).reverse()) {
      if (tx.err) continue
      const ix = await inspectTransaction(client, layer, key, tx.signature)
      if (ix) result.push({ signature: tx.signature, layer, action: ix.action })
    }
  }
  return result
}

export async function indexRooms(client: NetworkClient) {
  await client.cluster()
  const filter = client.codec.accounts.memcmp(client.codec.roomType)
  const response = await client.base.getProgramAccounts(PROGRAM, {
    commitment: 'finalized',
    withContext: true,
    filters: [{ memcmp: filter }],
  })
  const results: Snapshot[] = []
  let skipped = 0
  for (const { account, pubkey } of response.value) {
    if (!account.owner.equals(PROGRAM) || account.executable) {
      skipped++
      continue
    }
    try {
      const state: Snapshot = {
        room: client.codec.decode(account.data, pubkey),
        address: pubkey.toBase58(),
        layer: 'base',
        slot: response.context.slot,
        raw: account.data.toString('base64'),
      }
      if (state.room.phase === 3) {
        audit(state)
        results.push(state)
      }
    } catch {
      skipped++
    }
  }
  return { results, skipped, slot: response.context.slot }
}
