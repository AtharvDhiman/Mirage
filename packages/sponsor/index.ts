import { replay, type Signal, type Aggregate } from '../engine/index.ts'
import { parseSignal } from '../data/index.ts'
import { shockSchema, syntheticShock, unavailable, type Shock } from './history.ts'

export { syntheticShock, syntheticHistory, estimate, type Shock } from './history.ts'

export interface Decision {
  pass: boolean
  reasons: string[]
  baseline: bigint
  stressed: bigint | null
  firstBid: bigint | null
  prefix: number
  closed: number
  basis: string
}

function failures(row: Aggregate) {
  const reasons: string[] = []
  if (row.unknownEntry || row.unknownExit) reasons.push('Depth is unknown for at least one rank.')
  if (row.open || row.unknownExit) reasons.push('Some inventory is still held.')
  if (row.closed * 5 < row.n * 4) reasons.push('Only ' + row.closed + '/' + row.n + ' closed. At least 80% must close.')
  if (row.net <= 0n) reasons.push('Stressed group net must be positive.')
  return reasons
}

/** Run once when the signal or stress changes, then reuse the returned function on slider input. */
export function prepare(signal: Signal, shock: Shock, historical = false): (n: number) => Decision {
  const base = replay(signal)
  const parsed = shockSchema.safeParse(shock)
  const blocked = (reason: string) => (n: number): Decision => ({
    pass: false, reasons: [reason], baseline: base.at(n).net, stressed: null,
    firstBid: null, prefix: 0, closed: base.at(n).closed, basis: 'Stress unavailable',
  })
  if (!parsed.success) return blocked('Invalid stress parameter or source coverage.')
  const { bps, cutoff, asset, status } = parsed.data
  if (bps === null) return blocked('Stress unavailable. ' + shock.details.join(' '))
  if (signal.market.asset !== asset || signal.market.source !== 'synthetic')
    return blocked('Only the built-in HYPE benchmark has a configured asset mapping.')
  // An arbitrary asset named HYPE is insufficient evidence of provenance.
  if (status === 'observed') {
    try { parseSignal(JSON.stringify(base.signal)) }
    catch { return blocked('Asset mapping requires an exact built-in fixture match.') }
  }
  if (historical && Date.parse(cutoff) > signal.committedAt * 1000)
    return blocked('Historical cutoff follows the commitment.')
  if (status === 'synthetic' && ((bps !== 10 && bps !== 60) ||
      syntheticShock(bps).cutoff !== cutoff || shock.samples !== 72 || shock.returns !== 71))
    return blocked('Synthetic scenario does not match its history.')
  const basis = status === 'synthetic' ? 'Synthetic calibration'
    : historical ? 'Historical scenario' : 'What-if using current conditions'
  const bids = base.signal.exit.bids.map(level => ({
    price: (BigInt(level.price) * BigInt(10_000 - bps) / 10_000n).toString(),
    size: level.size,
  }))
  if (bids.some(b => b.price === '0')) return blocked('Shock would push an exit bid below one price tick.')
  // replay validates and merges adjacent equal prices after the floor.
  const overlay = replay({...base.signal, exit: {...base.signal.exit, bids}})
  let prefix = 0
  while (prefix < signal.policy.maxN && failures(overlay.at(prefix + 1)).length === 0) prefix++
  const firstBid = bids.length ? BigInt(bids[0].price) : null
  return n => {
    const row = overlay.at(n)
    const reasons = failures(row)
    const pass = reasons.length === 0
    if (pass) reasons.push('At least 80% closed, no unresolved ranks and positive stressed group net.')
    return {
      pass, reasons, baseline: base.at(n).net, stressed: row.net, firstBid, prefix, closed: row.closed, basis,
    }
  }
}

/** A badge for an operator's benchmark only. Invalid base inputs throw before a score is possible. */
export function assess(signal: Signal, n: number, shock: Shock, historical = false): Decision {
  return prepare(signal, shock, historical)(n)
}

/** No external market calls from the app. An operator must start the optional loopback relay. */
export async function fetchObservedShock(): Promise<Shock> {
  if (typeof location !== 'undefined' && !['localhost', '127.0.0.1'].includes(location.hostname))
    return unavailable('Real context is available in the local operator demo only.')
  try {
    const response = await fetch('http://127.0.0.1:8787/v1/shock', {
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'X-Mirage-Context': 'v1' }, signal: AbortSignal.timeout(20_000), redirect: 'error',
    })
    if (!response.ok) return unavailable('Start the local relay with npm run relay.')
    const size = Number(response.headers.get('content-length'))
    if (!(size > 0 && size <= 4096)) return unavailable('Invalid relay response size.')
    const parsed = shockSchema.safeParse(await response.json())
    if (!parsed.success || parsed.data.status === 'synthetic') return unavailable('Invalid relay response.')
    const age = Date.now() - Date.parse(parsed.data.cutoff)
    if (age > 5 * 60_000 || age < -5_000) return unavailable('Stale relay cutoff. Refresh the context.', Date.now(), true)
    return parsed.data
  } catch (error) {
    return unavailable(error instanceof Error && error.name === 'TimeoutError'
      ? 'Relay timed out. Try again later.'
      : 'Start npm run relay locally and configure an approved free Demo key.')
  }
}
