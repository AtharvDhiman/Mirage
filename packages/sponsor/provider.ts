import { parse } from 'lossless-json'
import { z } from 'zod'
import { HOUR, InputIssue, VERSION, decimal, estimate, unavailable, type Estimate, type Sample, type Shock } from './history.ts'

// Public candidate identities only. Always revalidate against the network list,
// pool relationships, token metadata and candle metadata in the same read.
export const PAIR = {
  network: 'elysium',
  pool: '0xd329b88ba62483918c3f6c9421178345cf9eebc2',
  wrapped: '0xba876237b0f021a6c6d852d6c26e107997cc5e81',
  usd: '0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65',
  wrappedId: 'kinetiq-wrapped-hype',
  usdId: 'usd-coin',
} as const
const poolPath = '/onchain/networks/' + PAIR.network + '/pools/' + PAIR.pool
const CHART = '/coins/hyperliquid/market_chart?vs_currency=usd&days=7'
const META = poolPath + '?include=base_token,quote_token'
const networks = [1,2,3,4].map(page => '/onchain/networks?page=' + page)
const candles = (side: Side) => poolPath + '/ohlcv/hour?aggregate=1&limit=169&currency=usd&token=' + side
const allowlist = new Set([CHART, META, ...networks, candles('base'), candles('quote')])
const root = 'https://api.coingecko.com/api/v3'
const MAX_BYTES = 256 * 1024

export async function decode(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) throw new InputIssue('No response body.')
  const decoder = new TextDecoder('utf-8', {fatal: true})
  let size = 0, text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) {
      await reader.cancel()
      throw new InputIssue('Response exceeds 256 KiB.')
    }
    text += decoder.decode(value, {stream: true})
  }
  // Original JSON number lexemes go directly to the decimal validator.
  return parse(text + decoder.decode(), null, token => token)
}

const price = z.string().max(80)
const chart = z.object({prices: z.array(z.tuple([z.string().regex(/^\d{13}$/), price])).max(512)})
const networkList = z.object({data: z.array(z.object({
  id: z.string(), type: z.literal('network'), attributes: z.object({name: z.string()}),
})).max(300)})
const token = z.object({address: z.string(), coingecko_coin_id: z.string()})
const relation = z.object({data: z.object({id: z.string(), type: z.literal('token')})})
const metadata = z.object({
  data: z.object({
    id: z.string(), type: z.literal('pool'), attributes: z.object({address: z.string()}),
    relationships: z.object({base_token: relation, quote_token: relation}),
  }),
  included: z.array(z.object({id:z.string(), type:z.literal('token'), attributes:token})).length(2),
})
const ohlcv = z.object({
  data: z.object({
    type: z.literal('ohlcv_request_response'),
    attributes: z.object({ohlcv_list: z.array(z.tuple([
      z.string().regex(/^\d{10}$/), price, price, price, price, price,
    ])).max(169)}),
  }),
  meta: z.object({base:token, quote:token}),
})

export function chartHistory(payload: unknown): Sample[] {
  return chart.parse(payload).prices.map(([ms, price]) => ({timestampMs:Number(ms), price}))
}

type Side = 'base' | 'quote'
function requirePair(base: z.infer<typeof token>, quote: z.infer<typeof token>): Side {
  const isWrapped = (v: typeof base) => v.address.toLowerCase() === PAIR.wrapped && v.coingecko_coin_id === PAIR.wrappedId
  const isUsd = (v: typeof base) => v.address.toLowerCase() === PAIR.usd && v.coingecko_coin_id === PAIR.usdId
  if (isWrapped(base) && isUsd(quote)) return 'base'
  if (isWrapped(quote) && isUsd(base)) return 'quote'
  throw new InputIssue('Pool asset mapping mismatch.')
}

export function poolSide(payload: unknown): Side {
  const {data, included} = metadata.parse(payload)
  if (data.id.toLowerCase() !== PAIR.network + '_' + PAIR.pool ||
      data.attributes.address.toLowerCase() !== PAIR.pool)
    throw new InputIssue('Pool identifier mismatch.')
  function attributes(id: string) {
    const record = included.find(x => x.id === id)
    if (!record || id.toLowerCase() !== PAIR.network + '_' + record.attributes.address.toLowerCase())
      throw new InputIssue('Token relationship mismatch.')
    return record.attributes
  }
  const {base_token, quote_token} = data.relationships
  return requirePair(attributes(base_token.data.id), attributes(quote_token.data.id))
}

export function poolHistory(payload: unknown, side: Side): Sample[] {
  const {data, meta} = ohlcv.parse(payload)
  if (requirePair(meta.base, meta.quote) !== side) throw new InputIssue('Candle direction mismatch.')
  return data.attributes.ohlcv_list.map(([seconds, open, high, low, close, volume]) => {
    const timestampMs = Number(seconds) * 1000
    if (timestampMs % HOUR) throw new InputIssue('Candle is not on a UTC hour.')
    for (const x of [open, high, low, close]) decimal(x)
    decimal(volume, true)
    return {timestampMs, price: close}
  })
}

type Read = (route: string) => Promise<unknown>
async function fromPool(read: Read, cutoff: number) {
  for (const page of networks) {
    const {data} = networkList.parse(await read(page))
    if (!data.length) break
    const matches = data.filter(s => s.id === PAIR.network)
    if (!matches.length) continue
    if (matches.length !== 1 || matches[0].attributes.name !== 'Elysium')
      throw new InputIssue('Network identity mismatch.')
    const side = poolSide(await read(META))
    const samples = poolHistory(await read(candles(side)), side)
    return estimate(samples, cutoff)
  }
  throw new InputIssue('Elysium network not confirmed within the page budget.')
}

type Result = {name: string; estimate: Estimate | null; detail: string}
async function attempt(name: string, get: () => Promise<Estimate>): Promise<Result> {
  try {
    const result = await get()
    return { name, estimate: result,
      detail: name + ' · ' + result.bps + ' bps from ' + result.samples + ' hours and ' + result.returns + ' returns.' }
  } catch (error) {
    const reason = error instanceof InputIssue ? error.message :
      error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
        ? 'Request timed out.' : 'Malformed data or provider offline.'
    return { name, estimate: null, detail: name + ' · ' + reason }
  }
}

async function context(read: Read, cutoff: number): Promise<Shock> {
  const global = await attempt('Global HYPE', async () => estimate(chartHistory(await read(CHART)), cutoff))
  const pool = await attempt('Elysium mainnet WHYPE', () => fromPool(read, cutoff))
  const chosen = pool.estimate && (!global.estimate || pool.estimate.bps > global.estimate.bps) ? pool : global
  const details = [global.detail, pool.detail]
  if (!chosen.estimate)
    return {...unavailable('',cutoff, details.some(line => line.includes('Stale'))), details}
  return {
    version: VERSION, asset: 'HYPE', source: chosen.name, status: 'observed',
    ...chosen.estimate, cutoff: new Date(cutoff).toISOString(), details,
    coverage: global.estimate && pool.estimate ? 'Higher of two valid series' : 'Degraded coverage · one valid series',
  }
}

export type Access = { key?: string; approved: boolean }

/** Operator-only API. Fixed hosts, paths and request count. No HTTP arguments reach this client. */
export function createProvider(access: Access, transport = fetch, now = Date.now) {
  let remaining = 24
  let pending: Promise<Shock> | undefined
  let cached: {value: Shock; until: number} | undefined
  let cooldown = 0
  async function evaluate(at: number) {
    const key = access.key?.trim()
    if (!key) return unavailable('Missing Demo key. Configure the local relay to use real data.', at)
    if (!access.approved) return unavailable('Free Demo access must be approved by the operator.', at)
    if (at < cooldown) return unavailable('Provider cooldown active. Try again later.', at)
    const signal = AbortSignal.timeout(16_000)
    let stop: string | undefined
    const read: Read = async path => {
      if (!allowlist.has(path)) throw new InputIssue('Unapproved endpoint.')
      if (stop) throw new InputIssue(stop)
      if (remaining < 1) throw new InputIssue('Local request budget exhausted.')
      signal.throwIfAborted()
      remaining--
      const response = await transport(root + path, {
        headers: {accept:'application/json', 'x-cg-demo-api-key':key}, redirect: 'error', credentials:'omit', cache:'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(4_000)]),
      })
      if (!response.ok) {
        await response.body?.cancel()
        if ([401,403,429].includes(response.status)) {
          stop = response.status === 429 ? 'Rate limited (429).' : 'Demo access denied (' + response.status + ').'
          cooldown = now() + 60_000
          throw new InputIssue(stop)
        }
        throw new InputIssue('Provider returned HTTP ' + response.status + '.')
      }
      return decode(response)
    }
    return context(read, at)
  }
  return () => {
    const at = now()
    if (cached && at < cached.until && at >= Date.parse(cached.value.cutoff)) return Promise.resolve(cached.value)
    if (!pending) {
      pending = evaluate(at).then(value => {
        const until = Math.min(at + 60_000, Math.floor(at / HOUR + 1) * HOUR)
        cached = {value, until}
        // Drop even an idle session's last derived result at expiration.
        setTimeout(() => {
          if (cached?.until === until) cached = undefined
        }, Math.max(0, until - now())).unref()
        return value
      }).finally(() => {pending = undefined})
    }
    return pending
  }
}
