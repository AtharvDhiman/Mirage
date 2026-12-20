import type { Aggregate, Fill, Leader, Level, Policy, Rank, Replay, Signal, Slice } from './types.ts'
import { validateSignal } from './schema.ts'

export * from './types.ts'
export * from './schema.ts'

export function feeFor(gross: bigint, feeBps: number): bigint {
  if (gross < 0n || !Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10_000)
    throw new Error('Invalid fee input.')
  return (gross * BigInt(feeBps) + 9_999n) / 10_000n
}

export function budget(policy: Policy) {
  const principal = BigInt(policy.cap) * BigInt(policy.lot)
  return { principal, allowance: feeFor(principal, policy.feeBps) }
}

interface Attempt { fill: Fill | null; blockedAt: bigint | null; unknown: boolean }

// Preview using local cursor state. Only a full request can advance the shared cursor.
// Exhaustion is final for identical requests, even when a few eligible units remain.
function side(levels: Level[], complete: boolean, lot: bigint, fee: number, cap?: bigint) {
  const prices = levels.map(level => BigInt(level.price))
  const sizes = levels.map(level => BigInt(level.size))
  const available = sizes.reduce((sum, size, i) => !cap || prices[i] <= cap ? sum + size : sum, 0n)
  const fullLot = prices.map(price => {
    const gross = price * lot
    return { gross, fee: feeFor(gross, fee) }
  })
  let index = 0
  let left = sizes[index] ?? 0n
  let stop: Attempt | null = null
  function take(): Attempt {
    if (stop) return stop
    // A deep price level can satisfy many identical orders without another sweep.
    if (left >= lot && (!cap || prices[index] <= cap)) {
      const price = prices[index]
      const {gross, fee} = fullLot[index]
      const remainder = left - lot
      left = remainder || (sizes[++index] ?? 0n)
      return {
        fill: {gross, fee, worst: price, slices: [{price, size: lot, left: remainder}]},
        blockedAt: null, unknown: false
      }
    }
    let i = index
    let remaining = left
    let need = lot
    let gross = 0n
    let worst = 0n
    const slices: Slice[] = []
    while (need > 0n) {
      const price = prices[i]
      if (price === undefined || (cap && price > cap)) {
        stop = {fill: null, blockedAt: price ?? null, unknown: price === undefined && !complete}
        return stop
      }
      const size = need < remaining ? need : remaining
      need -= size
      remaining -= size
      gross += size * price
      worst = price
      slices.push({price, size, left: remaining})
      if (!remaining) remaining = sizes[++i] ?? 0n
    }
    index = i
    left = remaining
    return {fill: {gross, fee: feeFor(gross, fee), worst, slices}, blockedAt: null, unknown: false}
  }
  return {take, available}
}

function empty(askLeft: bigint, bidLeft: bigint): Aggregate {
  return {
    n: 0, win: 0, loss: 0, flat: 0, miss: 0, unknownEntry: 0, open: 0, unknownExit: 0,
    filled: 0, closed: 0, withinReference: 0, spent: 0n, proceeds: 0n, entryFees: 0n, exitFees: 0n,
    net: 0n, inventoryBasis: 0n, askLeft, bidLeft, worstEntry: null, worstExit: null, rankable: false
  }
}

function validateN(n: number, limit: number) {
  if (!Number.isInteger(n) || n < 1 || n > limit) throw new Error('Follower count must be 1–' + limit + '.')
}

/** Replay a fixed sequence once. Every prefix is independent of the requested final N. */
export function replay(input: Signal, limit?: number, feeAllowance?: bigint): Replay {
  const signal = validateSignal(input)
  const {policy, entry, exit} = signal
  const count = limit ?? policy.maxN
  validateN(count, policy.maxN)
  if (feeAllowance !== undefined && feeAllowance < budget(policy).allowance)
    throw new Error('Insufficient entry fee allowance for declared maximum principal.')
  const lot = BigInt(policy.lot)
  const reference = BigInt(signal.reference)
  const asks = side(entry.asks, entry.asksComplete, lot, policy.feeBps, BigInt(policy.cap))
  const bids = side(exit.bids, exit.bidsComplete, lot, policy.feeBps)
  const full = asks.available / lot
  const capacity = full > BigInt(policy.maxN) ? policy.maxN : Number(full)
  const ranks: Rank[] = []
  const sums: Aggregate[] = [empty(asks.available, bids.available)]
  for (let rank = 1; rank <= count; rank++) {
    const sum = {...sums[rank - 1]}
    const buy = asks.take()
    const position: Rank = {
      rank, outcome: buy.unknown ? 'unknownEntry' : 'miss',
      entry: buy.fill, exit: null, net: null, blockedAt: buy.blockedAt
    }
    if (buy.fill) {
      const purchase = buy.fill
      sum.filled++
      if (purchase.worst <= reference) sum.withinReference++
      sum.askLeft -= lot
      sum.spent += purchase.gross
      sum.entryFees += purchase.fee
      sum.worstEntry = purchase.worst
      const sale = bids.take()
      const basis = purchase.gross + purchase.fee
      if (sale.fill) {
        position.exit = sale.fill
        position.net = sale.fill.gross - sale.fill.fee - basis
        position.outcome = position.net < 0n ? 'loss' : position.net > 0n ? 'win' : 'flat'
        sum.closed++
        sum.net += position.net
        sum.proceeds += sale.fill.gross
        sum.exitFees += sale.fill.fee
        sum.bidLeft -= lot
        sum.worstExit = sale.fill.worst
      } else {
        position.outcome = sale.unknown ? 'unknownExit' : 'open'
        sum.inventoryBasis += basis
      }
    }
    sum.n = rank
    sum[position.outcome]++
    sum.rankable = sum.closed > 0 && sum.closed + sum.miss === rank
    ranks.push(position)
    sums.push(sum)
  }
  return {
    signal, capacity, ranks,
    at(n: number) { validateN(n, count); return sums[n] }
  }
}

export function comparable(a: Signal, b: Signal): boolean {
  const x = a.policy
  const y = b.policy
  return x.lot === y.lot && x.cap === y.cap && x.feeBps === y.feeBps
    && x.window === y.window && x.maxAge === y.maxAge
    && x.exitAt - x.entryAt === y.exitAt - y.entryAt
    && a.market.source === b.market.source && a.market.network === b.market.network
    && a.market.quote === b.market.quote && a.market.priceDecimals === b.market.priceDecimals
    && a.market.sizeDecimals === b.market.sizeDecimals
}

function pick(a: Aggregate, b: Aggregate): Leader {
  if (!a.rankable || !b.rankable) return 'unavailable'
  return a.net === b.net ? 'tie' : a.net > b.net ? 'a' : 'b'
}

export function leader(a: Replay, b: Replay, n: number): Leader {
  return comparable(a.signal, b.signal) ? pick(a.at(n), b.at(n)) : 'unavailable'
}

export function changes(a: Replay, b: Replay): {n: number; leader: Leader}[] {
  if (!comparable(a.signal, b.signal)) return []
  const changes: {n: number; leader: Leader}[] = []
  let previous = pick(a.at(1), b.at(1))
  for (let n = 2; n <= Math.min(a.ranks.length, b.ranks.length); n++) {
    const current = pick(a.at(n), b.at(n))
    if (current !== previous) changes.push({n, leader: current})
    previous = current
  }
  return changes
}
