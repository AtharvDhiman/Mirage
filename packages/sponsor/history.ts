import { z } from 'zod'

export const HOUR = 3_600_000
export const VERSION = 'mirage.stress.v1'
const cutoff = Date.parse('2026-12-15T00:00:00.000Z')

export const shockSchema = z.object({
  version: z.literal(VERSION),
  asset: z.literal('HYPE'),
  source: z.string().min(1).max(80),
  status: z.enum(['synthetic', 'observed', 'unavailable', 'stale']),
  bps: z.number().int().min(0).max(9999).nullable(),
  cutoff: z.string().datetime(),
  samples: z.number().int().min(0).max(168),
  returns: z.number().int().min(0).max(167),
  coverage: z.string().max(140),
  details: z.array(z.string().max(280)).max(8),
}).strict().refine(s => {
  if (s.status === 'unavailable' || s.status === 'stale') return s.bps === null
  const supported = s.status === 'observed'
    ? ['Global HYPE','Elysium mainnet WHYPE'].includes(s.source)
    : s.source === 'Synthetic hourly history'
  return supported && s.bps !== null && s.returns >= 48 && s.returns < s.samples
})
export type Shock = z.infer<typeof shockSchema>
export type Sample = { timestampMs: number; price: string }
export type Estimate = { bps: number; samples: number; returns: number }

export class InputIssue extends Error {}

// The provider sends numbers in ordinary or exponential notation.
// Align to the smallest decimal exponent without binary floating-point prices.
export function decimal(text: string, allowZero = false) {
  const match = typeof text === 'string' && text.length <= 80 &&
    /^(0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d{1,2}))?$/.exec(text)
  if (!match) throw new InputIssue('Malformed hourly price.')
  const coefficient = BigInt(match[1] + (match[2] ?? ''))
  if (coefficient === 0n && !allowZero) throw new InputIssue('Prices must be positive.')
  return { coefficient, power: Number(match[3] ?? 0) - (match[2]?.length ?? 0) }
}

export function estimate(history: Sample[], cutoffMs: number): Estimate {
  const validMs = (t: number) => Number.isSafeInteger(t) && t >= 1e12 && t < 1e13
  if (!validMs(cutoffMs)) throw new InputIssue('Cutoff must use Unix milliseconds.')
  if (!Array.isArray(history) || history.length > 512) throw new InputIssue('Invalid history size.')
  const end = Math.floor(cutoffMs / HOUR) * HOUR
  const start = (Math.ceil(cutoffMs / HOUR) - 168) * HOUR
  const buckets = new Map<number, Sample>()
  const observed = new Map<number, string>()
  for (const row of history) {
    if (!row || !validMs(row.timestampMs)) throw new InputIssue('Expected Unix milliseconds.')
    // Only information in the declared trailing week can affect the replay.
    if (row.timestampMs >= end || row.timestampMs < start) continue
    decimal(row.price)
    const hour = Math.floor(row.timestampMs / HOUR) * HOUR
    const previous = buckets.get(hour)
    if (observed.has(row.timestampMs) && observed.get(row.timestampMs) !== row.price)
      throw new InputIssue('Conflicting hourly samples.')
    observed.set(row.timestampMs, row.price)
    if (!previous || row.timestampMs > previous.timestampMs) buckets.set(hour, row)
  }
  const prices = [...buckets.values()].sort((a,b) => a.timestampMs - b.timestampMs)
  const newest = prices.at(-1)
  if (!newest) throw new InputIssue('No completed hours in this window.')
  if (cutoffMs - newest.timestampMs > 2 * HOUR) throw new InputIssue('Stale hourly samples.')
  const changes: bigint[] = []
  for (let i = 1; i < prices.length; i++) {
    const before = prices[i-1], after = prices[i]
    if (Math.floor(after.timestampMs / HOUR) - Math.floor(before.timestampMs / HOUR) !== 1) continue
    const a = decimal(before.price), b = decimal(after.price)
    const power = Math.min(a.power, b.power)
    const x = a.coefficient * 10n ** BigInt(a.power - power)
    const y = b.coefficient * 10n ** BigInt(b.power - power)
    const delta = x > y ? x - y : y - x
    changes.push((delta * 10_000n + x - 1n) / x)
  }
  const count = changes.length
  if (count < 48) throw new InputIssue('Need at least 48 adjacent hourly returns.')
  changes.sort((a,b) => a > b ? 1 : a < b ? -1 : 0)
  const p95 = changes[Math.floor((95 * count + 99) / 100) - 1]
  if (p95 >= 10_000n) throw new InputIssue('Shock must be below 10,000 bps.')
  return { bps: Number(p95), samples: prices.length, returns: count }
}

export function syntheticHistory(bps: 10 | 60): Sample[] {
  if (bps !== 10 && bps !== 60) throw new InputIssue('Unknown calibration.')
  return Array.from({length: 72}, (_, i) => ({
    timestampMs: cutoff - (72 - i) * HOUR,
    price: String(10_000 + (i % 2) * bps),
  }))
}

export function syntheticShock(bps: 10 | 60): Shock {
  const samples = syntheticHistory(bps)
  return {
    version: VERSION, asset: 'HYPE', status: 'synthetic',
    source: 'Synthetic hourly history', cutoff: new Date(cutoff).toISOString(),
    ...estimate(samples, cutoff),
    coverage: 'Synthetic calibration',
    details: [
      'Alternating hourly observations of ' + samples[0].price + ' and ' + samples[1].price + ' in fixed units.',
      '95th percentile of absolute hourly moves, rounded up to whole basis points.',
    ],
  }
}

export function unavailable(message: string, at = Date.now(), stale = false): Shock {
  return {
    version: VERSION, asset: 'HYPE', status: stale ? 'stale' : 'unavailable',
    source: 'Stress unavailable', bps: null, cutoff: new Date(at).toISOString(),
    samples: 0, returns: 0, coverage: 'No usable source', details: [message],
  }
}
