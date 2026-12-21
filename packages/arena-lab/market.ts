import type { Strategy } from '../engine/types.ts'

export const source = {
  feed: 'ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu',
  owner: 'PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd',
  rpc: 'https://devnet-us.magicblock.app/',
  id: 6,
  scale: -8,
  discriminator: 'eaa10e24acef0fe8',
  feedBytes: 'c6ad3e841d9c0f248adff90cf776f839fd59f1cbd8ffbc8f9402883ea16e8420',
} as const

export const hex = (a: Uint8Array) => Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('')
export type Quote = {
  price: bigint
  confidence: bigint
  published: number
  observed: number
  slot: number
}
export function validateQuote({ price, confidence, published, observed, slot }: Quote) {
  if (
    typeof price !== 'bigint' ||
    price <= 0n ||
    price > 100_000_000_000_000n ||
    typeof confidence !== 'bigint' ||
    confidence < 0n ||
    confidence * 100n > price
  )
    throw Error('Invalid price or confidence')
  if (
    ![published, observed, slot].every((x) => Number.isSafeInteger(x) && x > 0) ||
    observed - published > 20 ||
    published - observed > 5
  )
    throw Error('Stale or future SOL/USD update')
}
export function decodeQuote(
  key: string,
  owner: string,
  data: Uint8Array,
  observed: number,
  slot: number,
): Quote {
  if (
    key !== source.feed ||
    owner !== source.owner ||
    data.length !== 144 ||
    hex(data.slice(0, 8)) !== source.discriminator ||
    data[40] !== 1 ||
    hex(data.slice(41, 73)) !== source.feedBytes
  )
    throw Error('Unexpected feed identity or layout')
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (dv.getInt32(89, true) !== 8) throw Error('Unsupported feed layout')
  const quote = {
    price: dv.getBigInt64(73, true),
    confidence: dv.getBigUint64(81, true),
    published: Number(dv.getBigInt64(93, true)),
    observed,
    slot,
  }
  validateQuote(quote)
  return quote
}
export async function getQuote(): Promise<Quote> {
  const res = await fetch(source.rpc, {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getAccountInfo',
      params: [source.feed, { encoding: 'base64', commitment: 'processed' }],
    }),
  })
  if (!res.ok) throw Error('MagicBlock ER unavailable')
  const j = await res.json()
  const item = j?.result?.value
  if (
    !item ||
    item.executable !== false ||
    !Array.isArray(item.data) ||
    item.data[1] !== 'base64' ||
    typeof item.data[0] !== 'string' ||
    item.data[0].length !== 192
  )
    throw Error('SOL/USD feed unavailable')
  return decodeQuote(
    source.feed,
    item.owner,
    Uint8Array.from(atob(item.data[0]), (v) => v.charCodeAt(0)),
    Math.floor(Date.now() / 1000),
    j.result.context.slot,
  )
}

export function sellValue(open: bigint, current: bigint, strategy: Strategy, sold: number) {
  if (
    open <= 0n ||
    current <= 0n ||
    !Number.isInteger(sold) ||
    sold < 0 ||
    sold >= 8 ||
    !['Flash', 'Harbor'].includes(strategy)
  )
    throw Error('No eligible sell level')
  const base = strategy === 'Flash' ? (sold === 0 ? 10050n : 10000n) : sold < 4 ? 10020n : 9995n
  const delta = ((current - open) * 10000n) / open
  const bps = delta > 500n ? 500n : delta < -500n ? -500n : delta
  return (base * (10000n + bps)) / 10000n
}

export interface PaperOrder {
  actor: string
  side: 'copy' | 'exit'
  strategy: Strategy
  quote: Quote
}
export interface Holding {
  actor: string
  strategy: Strategy
  entry: bigint
  exit: bigint | null
  net: bigint | null
  status: 'open' | 'closed' | 'unresolved'
}
export function replayMarket(opening: Quote, orders: PaperOrder[], now: number) {
  validateQuote(opening)
  if (!Number.isSafeInteger(now) || now < opening.observed || orders.length > 16)
    throw Error('Invalid interval')
  const deadline = opening.observed + 60,
    sold = { Flash: 0, Harbor: 0 },
    positions: Holding[] = []
  let last = opening
  for (const { actor, side, strategy, quote } of orders) {
    validateQuote(quote)
    if (
      !actor ||
      !['Flash', 'Harbor'].includes(strategy) ||
      quote.observed < last.observed ||
      quote.observed > now ||
      quote.observed >= deadline ||
      quote.published < last.published ||
      quote.slot < last.slot
    )
      throw Error('Late or invalid order')
    const seat = positions.find((s) => s.actor === actor)
    if (side === 'copy') {
      if (seat || positions.length >= 8) throw Error('No seat available')
      // No simulated prefix in market mode. Both first eight entry asks cost $100.
      positions.push({ actor, strategy, entry: 10000n, exit: null, net: null, status: 'open' })
    } else if (side === 'exit' && seat?.status === 'open' && seat.strategy === strategy) {
      seat.exit = sellValue(opening.price, quote.price, strategy, sold[strategy]++)
      seat.net = seat.exit - seat.entry
      seat.status = 'closed'
    } else throw Error('No matching open position')
    last = quote
  }
  if (now >= deadline) for (const p of positions) if (p.status === 'open') p.status = 'unresolved'
  return { deadline, sold, positions }
}

// A disposable key for one practice seat. It never leaves this closure.
async function paperKey() {
  let pair: CryptoKeyPair
  try {
    pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
      'sign',
      'verify',
    ])) as CryptoKeyPair
  } catch (error) {
    // Some WebKit versions have WebCrypto but lack Ed25519 key generation.
    if (!(error instanceof DOMException && error.name === 'NotSupportedError')) throw error
    const { ed25519 } = await import('@noble/curves/ed25519')
    const seed = crypto.getRandomValues(new Uint8Array(32))
    const publicKey = ed25519.getPublicKey(seed)
    return {
      actor: hex(publicKey),
      signAndVerify(bytes: Uint8Array) {
        const signature = ed25519.sign(bytes, seed)
        if (!ed25519.verify(signature, bytes, publicKey, { zip215: false }))
          throw Error('Local signature check failed')
        return signature
      },
    }
  }
  return {
    actor: hex(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    async signAndVerify(bytes: Uint8Array<ArrayBuffer>) {
      const signature = await crypto.subtle.sign('Ed25519', pair.privateKey, bytes)
      if (!(await crypto.subtle.verify('Ed25519', pair.publicKey, signature, bytes)))
        throw Error('Local signature check failed')
      return new Uint8Array(signature)
    },
  }
}

export async function paperSigner() {
  const { actor, signAndVerify } = await paperKey()
  return {
    actor,
    async sign(open: Quote, order: PaperOrder, sequence: number) {
      if (order.actor !== actor) throw Error('Wrong local seat')
      const body = JSON.stringify(
        { domain: 'mirage.lab.market.v1', open, order, sequence },
        (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
      )
      const bytes = new TextEncoder().encode(body)
      return { body, signature: hex(await signAndVerify(bytes)) }
    },
  }
}
