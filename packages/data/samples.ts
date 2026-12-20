import golden from './crossing.json' with { type: 'json' }
import type { Level, Policy, Scenario, Signal, Snapshot, Strategy } from '../engine/index.ts'

const committedAt = Date.UTC(2026, 11, 15, 12) / 1000
const entryAt = committedAt + 60
const exitAt = entryAt + 3600
export const scenarios: Scenario[] = [
  'crossing', 'capacity', 'truncated', 'thin', 'unknown-exit', 'flat', 'steady', 'sweep', 'stale', 'missing'
]

function levels(values: number[][]): Level[] {
  return values.map(([price, size]) => ({price: String(price), size: String(size)}))
}

function snapshot(at: number, sequence: number, asks: number[][], bids: number[][]): Snapshot {
  return {
    source: 'Mirage/HYPE/USD', sequence: String(sequence), sourceBlock: null, localBlock: null,
    timestamp: at, unit: 's', observedAt: at + 2, asks: levels(asks), bids: levels(bids),
    asksComplete: true, bidsComplete: true, truncation: null, kind: 'exact', status: 'captured'
  }
}

export type Overrides = Partial<Pick<Policy,'lot' | 'cap' | 'feeBps'>>

export function sample(name: Strategy = 'Flash', scenario: Scenario = 'crossing', overrides: Overrides = {}): Signal {
  const seed = golden.signals.find(item => item.name === name)
  if (!seed || !scenarios.includes(scenario)) throw new Error('Unknown example.')
  const policy: Policy = {
    lot: String(golden.orderUnits), cap: String(golden.maxEntryCents), feeBps: golden.feeBpsEachSide,
    maxN: 10_000, entryAt, exitAt, window: 60, maxAge: 15
  }
  const entry = snapshot(entryAt, 1, seed.entryAsks, [[9990, 20]])
  const exit = snapshot(exitAt, 2, [[10300, 20]], seed.exitBids)
  if (scenario === 'capacity' || scenario === 'truncated' || scenario === 'thin' || scenario === 'unknown-exit') {
    entry.asks = levels([[10000, 12], [10100, 8], [10200, 10_000]])
    exit.bids = levels([[10050, (scenario === 'thin' || scenario === 'unknown-exit') ? 15 : 20]])
  }
  if (scenario === 'truncated') {
    entry.asks.pop()
    entry.asksComplete = false
    entry.truncation = 'depth limit'
  }
  if (scenario === 'unknown-exit') {
    exit.bidsComplete = false
    exit.truncation = 'depth limit'
  }
  if (scenario === 'flat') {
    entry.asks = levels([[10000, 100]])
    exit.bids = levels([[10000, 100]])
  }
  if (scenario === 'steady') {
    entry.asks = levels([[10000, 10_000]])
    exit.bids = levels([[name === 'Flash' ? 10050 : 10020, 10_000]])
  }
  if (scenario === 'sweep') {
    entry.asks = levels([[10000, 1], [10100, 2], [10200, 10]])
    exit.bids = levels([[10080, 1], [10040, 2]])
    policy.lot = '2'
  }
  if (scenario === 'stale') entry.observedAt = entryAt + policy.maxAge + 1
  if (scenario === 'missing') {
    exit.status = 'missing'
    exit.asks = []
    exit.bids = []
  }
  policy.lot = overrides.lot ?? policy.lot
  policy.cap = overrides.cap ?? policy.cap
  policy.feeBps = overrides.feeBps ?? policy.feeBps
  const fixture = scenario === 'crossing' ? golden.fixture : 'mirage-' + scenario + '-v1'
  return {
    schema: 'mirage.signal.v1', model: 'mirage.queue.v1', adapter: 'paper.v1',
    issuer: 'Mirage', id: [fixture, seed.id, policy.lot, policy.cap, policy.feeBps].join(':'),
    name, fixture, reference: String(golden.referenceCents), committedAt,
    market: {
      source: 'synthetic', venue: 'Mirage', network: 'offline', kind: 'spot', asset: 'HYPE',
      quote: 'USD', priceDecimals: 2, sizeDecimals: 0, depthLimit: 16
    },
    policy, entry, exit
  }
}
