// All monetary and size inputs are unsigned integer strings in market atoms.
export type Strategy = 'Flash' | 'Harbor'
export type Scenario = 'crossing' | 'capacity' | 'truncated' | 'thin' | 'unknown-exit' | 'flat' | 'steady' | 'sweep' | 'stale' | 'missing'
export interface Level {price: string; size: string}
export interface Snapshot {
  source: string
  sequence: string
  sourceBlock: string | null
  localBlock: string | null
  timestamp: number
  unit: 's'
  observedAt: number
  asks: Level[]
  bids: Level[]
  asksComplete: boolean
  bidsComplete: boolean
  truncation: 'depth limit' | null
  kind: 'exact'
  status: 'captured' | 'missing'
}
export interface Policy {
  lot: string
  cap: string
  feeBps: number
  maxN: number
  entryAt: number
  exitAt: number
  window: number
  maxAge: number
}
export interface Market {
  source: 'synthetic' | 'import'
  venue: string
  network: 'offline'
  kind: 'spot'
  asset: string
  quote: string
  priceDecimals: number
  sizeDecimals: number
  depthLimit: number
}
export interface Signal {
  schema: 'mirage.signal.v1'
  model: 'mirage.queue.v1'
  adapter: 'paper.v1'
  issuer: string
  id: string
  name: string
  fixture: string | null
  reference: string
  committedAt: number
  market: Market
  policy: Policy
  entry: Snapshot
  exit: Snapshot
}
export type Outcome = 'win' | 'loss' | 'flat' | 'miss' | 'unknownEntry' | 'open' | 'unknownExit'
export interface Slice {price: bigint; size: bigint; left: bigint}
export interface Fill {gross: bigint; fee: bigint; worst: bigint; slices: Slice[]}
export interface Rank {
  rank: number
  outcome: Outcome
  entry: Fill | null
  exit: Fill | null
  net: bigint | null
  blockedAt: bigint | null
}
export interface Aggregate extends Record<Outcome,number> {
  n: number
  filled: number
  closed: number
  withinReference: number
  spent: bigint
  proceeds: bigint
  entryFees: bigint
  exitFees: bigint
  net: bigint
  inventoryBasis: bigint
  askLeft: bigint
  bidLeft: bigint
  worstEntry: bigint | null
  worstExit: bigint | null
  rankable: boolean
}
export interface Replay {
  signal: Signal
  capacity: number
  ranks: Rank[]
  at(n: number): Aggregate
}
export type Leader = 'a' | 'b' | 'tie' | 'unavailable'
