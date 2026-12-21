import { readFileSync } from 'node:fs'
import type { Idl } from '@coral-xyz/anchor'
import { Message, PublicKey } from '@solana/web3.js'
import bs58 from 'bs58'
import { afterEach, expect, test, vi } from 'vitest'
import { Codec, PROGRAM, ZERO } from '../../packages/arena-client/codec'
import { localReceipt, references, verifyChain } from '../../packages/arena-client/receipt'
import type { NetworkClient, TxRef } from '../../packages/arena-client/transport'

const codec = new Codec(JSON.parse(readFileSync('solana/idl/mirage_arena.json', 'utf8')) as Idl)
const { input, snapshot } = localReceipt(
  readFileSync(
    'evidence/arena/network/2fKBZiJQXAA4XxveVL67hAi87fqoQhjNNMWBSpx1QzwL.receipt.json',
    'utf8',
  ),
  codec,
)
const [host, guest] = input.state.seats.map((s) => s.wallet)
const room = new PublicKey(input.room)
type Step = [action: string, signer?: string]
afterEach(() => vi.unstubAllGlobals())

// Replay the recorded account against synthetic transaction histories. No signing or network.
function history(lobby: Step[], versionOne = false) {
  const steps: Step[] = [
    ['create'],
    ...lobby,
    ['start'],
    ['copy_order'],
    ['copy_order', guest],
    ['settle'],
    ['finalize'],
    ['claim'],
  ]
  const refs: TxRef[] = steps.map(([action], i) => ({
    action,
    layer: ['create', 'prepare_seat', 'delegate', 'claim'].includes(action) ? 'base' : 'er',
    signature: bs58.encode(Buffer.alloc(64, i + 1)),
  }))
  const tx = (signature: string) => {
    const [action, actor = host] = steps[refs.findIndex((item) => item.signature === signature)]
    const args = {
      id: input.state.id,
      capacity: 2,
      mode: 1,
      strategy: 1,
      action_id: actor === host ? 1 : 2,
    }
    const data = codec.instructions.encode(action, args)
    const message = new Message({
      header: {
        numRequiredSignatures: 1,
        numReadonlySignedAccounts: 0,
        numReadonlyUnsignedAccounts: 2,
      },
      recentBlockhash: ZERO,
      accountKeys: [new PublicKey(actor), room, new PublicKey(input.state.asset), PROGRAM],
      instructions: [{ accounts: [0, 1, 2], programIdIndex: 3, data: bs58.encode(data) }],
    })
    return { transaction: { signatures: [signature], message }, meta: { err: null } }
  }
  const layer = (name: string) => ({
    getSignaturesForAddress: async () => refs.filter((v) => v.layer === name).reverse(),
    getTransaction: async (signature: string) => (versionOne ? null : tx(signature)),
  })
  const client = {
    codec,
    read: async () => snapshot,
    ownership: async () => true,
    cluster: async () => {},
    validator: async () => {},
    base: layer('base'),
    er: layer('er'),
  } as unknown as NetworkClient
  if (versionOne)
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const [signature] = JSON.parse(String(init.body)).params
      return Response.json({ result: { ...tx(signature), version: 1 } })
    })
  const check = (transactions = refs) =>
    verifyChain(JSON.stringify({ ...input, transactions }), client)
  return { client, refs, check }
}

test('prepared guest joins and readies once, with direct host on the rollup', async () => {
  const { check, client, refs } = history([['prepare_seat', guest], ['delegate'], ['ready']])
  const exported = await references(client, room)
  expect(exported).toHaveLength(refs.length)
  expect((await check(exported)).status).toBe('verified')
  expect((await check([...refs, refs[1]])).status).toBe('mismatch')
  expect(
    (await check(refs.map((t) => (t.action === 'prepare_seat' ? { ...t, layer: 'er' } : t))))
      .status,
  ).toBe('mismatch')
})

test('version-one history also supports both prepared seats and old direct seats', async () => {
  for (const lobby of [
    [['prepare_seat'], ['prepare_seat', guest], ['delegate']],
    [['delegate'], ['join', guest], ['ready'], ['ready', guest]],
  ] satisfies Step[][])
    expect((await history(lobby, true).check()).status).toBe('verified')
})

test('host preparation never covers guest join, duplicate ready cannot replace missing host', async () => {
  expect((await history([['prepare_seat'], ['delegate'], ['ready', guest]]).check()).status).toBe(
    'unavailable',
  )
  expect(
    (await history([['prepare_seat', guest], ['delegate'], ['ready', guest]]).check()).status,
  ).toBe('unavailable')
})

test('reject duplicate preparation, outsider and post-delegation preparation', async () => {
  for (const lobby of [
    [['prepare_seat', guest], ['prepare_seat', guest], ['delegate'], ['ready']],
    [['prepare_seat', ZERO], ['delegate'], ['ready']],
    [['delegate'], ['prepare_seat', guest], ['ready']],
  ] satisfies Step[][])
    expect((await history(lobby).check()).status).toBe('mismatch')
})
