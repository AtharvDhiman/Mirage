import { z } from 'zod'
import type { Level, Signal, Snapshot } from './types.ts'

export const U64 = (1n << 64n) - 1n
export const MAX_FILE = 65536
export const MAX_N = 10_000

export function parseJson(text: string): unknown {
  if (typeof text !== 'string' || text.length > MAX_FILE || new TextEncoder().encode(text).length > MAX_FILE)
    throw new Error('File exceeds the 64 KiB import limit.')
  try {
    // Check tokens before JSON.parse can coerce a fractional value into an integer.
    // Ignore quoted content, including escaped quotes. Every numeric field in
    // the paper and local event envelopes uses integer decimal notation.
    let quoted = false
    for (let i = 0; i < text.length; i++) {
      if (quoted && text[i] === '\\') i++
      else if (text[i] === '"') quoted = !quoted
      else if (!quoted && (text[i] === '.' || (/[eE]/.test(text[i]) && /\d/.test(text[i-1])))) throw new Error()
    }
    return JSON.parse(text, (key: string, value: unknown) => {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new Error()
      if (typeof value === 'number' && (!Number.isSafeInteger(value) || Object.is(value, -0))) throw new Error()
      return value
    })
  } catch { throw new Error('Invalid JSON. Choose a Mirage JSON file with integer fields.') }
}

/** Scale a positive decimal to uint64 atoms. Reject any nonzero sub-atom remainder. */
export function atoms(value: string, decimals: number): bigint {
  if (typeof value !== 'string' || value.length > 40 || !/^(0|[1-9]\d*)(\.\d+)?$/.test(value)
    || !Number.isInteger(decimals) || decimals < 0 || decimals > 18)
    throw new Error('Use a positive decimal string with a supported scale.')
  const [whole, fraction = ''] = value.split('.')
  if (/[1-9]/.test(fraction.slice(decimals))) throw new Error('Quantity is not divisible into whole atoms.')
  const result = BigInt(whole + fraction.slice(0, decimals).padEnd(decimals, '0'))
  if (result <= 0n || result > U64) throw new Error('Positive uint64 required.')
  return result
}

/** Convert a quote price per whole asset to quote atoms per atomic lot. */
export function priceAtoms(value: string, quoteDecimals: number, sizeDecimals: number): bigint {
  if (![quoteDecimals, sizeDecimals].every(n => Number.isInteger(n) && n >= 0 && n <= 18))
    throw new Error('Unsupported scale.')
  const gross = atoms(value, quoteDecimals)
  const unit = 10n ** BigInt(sizeDecimals)
  if (gross % unit !== 0n) throw new Error('Price is not divisible by the lot scale.')
  return gross / unit
}

const id = z.string().max(96).regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/ -]{0,95}$/)
const uint = z.string().refine(v => v.length <= 20 && /^[1-9]\d*$/.test(v) && BigInt(v) <= U64, 'Expected positive uint64 string')
const count = (max: number) => z.number().int().min(1).max(max)
const time = count(4_294_967_295)
const decimals = z.number().int().min(0).max(18)
const levels = z.array(z.object({price: uint, size: uint}).strict()).max(16)
const snapshot = z.object({
  source: id, sequence: uint, sourceBlock: uint.nullable(), localBlock: z.null(),
  timestamp: time, unit: z.literal('s'), observedAt: time, asks: levels, bids: levels,
  asksComplete: z.boolean(), bidsComplete: z.boolean(),
  truncation: z.literal('depth limit').nullable(), kind: z.literal('exact'),
  status: z.enum(['captured', 'missing'])
}).strict()

const schema = z.object({
  schema: z.literal('mirage.signal.v1'), model: z.literal('mirage.queue.v1'),
  adapter: z.literal('paper.v1'), issuer: id, id, name: id, fixture: id.nullable(),
  reference: uint, committedAt: time,
  market: z.object({
    source: z.enum(['synthetic', 'import']), venue: id, network: z.literal('offline'),
    kind: z.literal('spot'), asset: id, quote: id, priceDecimals: decimals,
    sizeDecimals: decimals, depthLimit: count(16)
  }).strict(),
  policy: z.object({
    lot: uint, cap: uint, feeBps: z.number().int().min(0).max(10_000), maxN: count(MAX_N),
    entryAt: time, exitAt: time, window: count(86_400), maxAge: count(86_400)
  }).strict(),
  entry: snapshot, exit: snapshot
}).strict()

function combine(levels: Level[], asks: boolean): Level[] {
  const merged: Level[] = []
  for (const level of levels) {
    const previous = merged.at(-1)
    if (previous && (asks ? BigInt(previous.price) > BigInt(level.price) : BigInt(previous.price) < BigInt(level.price)))
      throw new Error('Out-of-order book. Check the original level order.')
    if (previous?.price === level.price) {
      const combined = BigInt(previous.size) + BigInt(level.size)
      if (combined > U64) throw new Error('Merged level exceeds uint64.')
      previous.size = combined.toString()
    } else merged.push({...level})
  }
  return merged
}

function checkBook(signal: Signal, book: Snapshot, start: number, phase: string) {
  const {policy, market} = signal
  if (book.status !== 'captured') throw new Error('Missing ' + phase + ' window. No score.')
  if (book.observedAt - book.timestamp > policy.maxAge) throw new Error('Stale ' + phase + ' snapshot. No score.')
  if (book.timestamp > book.observedAt || book.timestamp < start || book.observedAt >= start + policy.window)
    throw new Error('Outside the declared ' + phase + ' window.')
  if (book.source !== [market.venue, market.asset, market.quote].join('/'))
    throw new Error('Incompatible snapshot source.')
  if (book.asks.length > market.depthLimit || book.bids.length > market.depthLimit)
    throw new Error('Book exceeds declared depth.')
  if ((!book.asks.length && !book.asksComplete) || (!book.bids.length && !book.bidsComplete))
    throw new Error('Missing depth. An empty side requires confirmed completeness.')
  if ((book.asksComplete && book.bidsComplete) !== (book.truncation === null))
    throw new Error('Inconsistent completeness flag.')
  book.asks = combine(book.asks, true)
  book.bids = combine(book.bids, false)
  if (book.asks[0] && book.bids[0] && BigInt(book.asks[0].price) <= BigInt(book.bids[0].price))
    throw new Error('Crossed or locked book.')
}

/** Validate before matching. Zod clones the input, so merging cannot mutate a record. */
export function validateSignal(value: unknown): Signal {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error('Invalid paper signal at ' + (issue?.path.join('.') || 'root') + '. Check version, units and bounds.')
  }
  const s = parsed.data
  const {policy: p, entry, exit} = s
  if (s.committedAt >= p.entryAt || p.entryAt + p.window > p.exitAt || p.exitAt + p.window > 4_294_967_295)
    throw new Error('Late commitment or invalid windows.')
  if (s.market.asset === s.market.quote) throw new Error('An asset and its quote must differ.')
  checkBook(s, entry, p.entryAt, 'entry')
  checkBook(s, exit, p.exitAt, 'exit')
  if (BigInt(exit.sequence) <= BigInt(entry.sequence)
    || ((entry.sourceBlock === null) !== (exit.sourceBlock === null))
    || (entry.sourceBlock && exit.sourceBlock && BigInt(exit.sourceBlock) <= BigInt(entry.sourceBlock)))
    throw new Error('Missing or stale source sequence.')
  return s
}
