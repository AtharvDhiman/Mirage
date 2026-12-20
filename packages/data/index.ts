import { keccak256, stringToHex } from 'viem'
import { z } from 'zod'
import { parseJson, replay, validateSignal } from '../engine/index.ts'
import type { Aggregate, Replay, Signal } from '../engine/index.ts'
import { sample, scenarios } from './samples.ts'
export * from './samples.ts'
export type { Signal } from '../engine/index.ts'

type Wire<T> = T extends bigint ? string : T
export type WireAggregate = { [K in keyof Aggregate]: Wire<Aggregate[K]> }
export interface Receipt {
  schema: 'mirage.receipt.v1'
  signal: Signal
  n: number
  aggregate: WireAggregate
  revision: string | null
  digest: string
}

// Canonical JSON v1 uses sorted object keys, unchanged array order, decimal strings
// for bigints and JSON.stringify escaping. Call only on bounded, validated shapes.
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item) => {
    if (typeof item === 'bigint') return item.toString()
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    }
    return item
  })
}

function fixtureMatch(signal: Signal): boolean {
  if (signal.market.source === 'import' && signal.fixture === null) return false
  if (signal.market.source === 'synthetic' && (signal.name === 'Flash' || signal.name === 'Harbor')) {
    const scenario = scenarios.find(s => signal.fixture === 'mirage-' + s + '-v1')
    if (scenario && canonical(signal) === canonical(sample(signal.name, scenario, signal.policy))) return true
  }
  throw new Error('Fixture mismatch. Set market.source to import and fixture to null for custom data.')
}

/** Convert a paper signal, or a validated local what-if, into an untrusted import. */
export function asImport(signal: Signal): Signal {
  return {...signal, fixture: null, market: {...signal.market, source: 'import'}}
}

export function parseSignal(text: string): Signal {
  const signal = validateSignal(parseJson(text))
  fixtureMatch(signal)
  return signal
}

const revisionField = z.string().regex(/^[a-f0-9]{7,64}$/).nullable()
const envelope = z.object({
  schema: z.literal('mirage.receipt.v1'), signal: z.unknown(), n: z.number().int().min(1).max(10_000),
  aggregate: z.record(z.union([z.string().max(48), z.number().int(), z.boolean(), z.null()])),
  revision: revisionField, digest: z.string().regex(/^0x[a-f0-9]{64}$/)
}).strict()

function seal(run: Replay, n: number, revision: string | null): Receipt {
  const body = {
    schema: 'mirage.receipt.v1' as const,
    signal: run.signal, n,
    aggregate: JSON.parse(canonical(run.at(n))) as WireAggregate,
    revision: revisionField.parse(revision)
  }
  return {...body, digest: keccak256(stringToHex(canonical(body)))}
}

export function receipt(signal: Signal, n: number, revision: string | null = null): Receipt {
  const run = replay(signal, n)
  fixtureMatch(run.signal)
  return seal(run, n, revision)
}

export function verifyReceipt(text: string): {receipt: Receipt; replay: Replay; fixtureMatch: boolean} {
  const parsed = envelope.safeParse(parseJson(text))
  if (!parsed.success) throw new Error('Invalid receipt. Wrong schema, missing fields or unsupported chain evidence.')
  const incoming = parsed.data
  const signal = validateSignal(incoming.signal)
  const matched = fixtureMatch(signal)
  const run = replay(signal, incoming.n)
  const expected = seal(run, incoming.n, incoming.revision)
  // Reject equivalent-but-edited raw levels too. Only the canonical merged input is a receipt.
  if (canonical(incoming) !== canonical(expected)) throw new Error('Receipt mismatch. Inputs, digest or aggregate changed.')
  return {receipt: expected, replay: run, fixtureMatch: matched}
}

export function summary(record: Receipt): string {
  const {signal, n, aggregate: a} = record
  return [
    'Mirage | ' + signal.name + ' | ' + n + ' hypothetical followers',
    (signal.market.source === 'synthetic' ? 'Synthetic replay' : 'Unverified paper import') + ' · ' + signal.model,
    signal.id + ' · ' + signal.market.asset + '/' + signal.market.quote,
    'Amounts in ' + signal.market.quote + ' atoms (10^−' + signal.market.priceDecimals + ').',
    'Lot ' + signal.policy.lot + ' atomic units · cap ' + signal.policy.cap + ' · ' + signal.policy.feeBps + ' bps per side',
    'Entered ' + a.filled + ' · closed ' + a.closed + ' · missed ' + a.miss + ' · open ' + a.open,
    'Unknown entry ' + a.unknownEntry + ' · unknown exit ' + a.unknownExit,
    'Won ' + a.win + ' · lost ' + a.loss + ' · flat ' + a.flat,
    'Spent ' + a.spent + ' · proceeds ' + a.proceeds + ' · fees ' + a.entryFees + ' + ' + a.exitFees,
    'Realized net ' + a.net + ' · held basis ' + a.inventoryBasis,
    'File digest ' + record.digest,
    'No real execution or independent market confirmation. Replay the JSON for the full assumptions.'
  ].join('\n')
}
