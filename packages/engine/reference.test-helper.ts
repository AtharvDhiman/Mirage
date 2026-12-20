import type { Level, Outcome, Signal } from './types.ts'

// Deliberately slow independent oracle. Expand each price level into individual
// atomic units and splice complete orders off the front. Use small fixtures only.
export function brute(signal: Signal, n: number) {
  const {entry, exit, policy} = signal
  const lot = Number(policy.lot)
  const cap = BigInt(policy.cap)
  const expand = (levels: Level[]) => levels.flatMap(level => Array<bigint>(Number(level.size)).fill(BigInt(level.price)))
  const asks = expand(entry.asks)
  const bids = expand(exit.bids)
  function side(units: bigint[]) {
    const gross = units.splice(0, lot).reduce((a,b) => a + b, 0n)
    const raw = gross * BigInt(policy.feeBps)
    const fee = raw / 10_000n + (raw % 10_000n === 0n ? 0n : 1n)
    return {gross, fee}
  }
  const outcomes: Outcome[] = []
  let spent = 0n
  let proceeds = 0n
  let entryFees = 0n
  let exitFees = 0n
  let inventoryBasis = 0n
  for (let i = 0; i < n; i++) {
    if (asks.slice(0, lot).some(price => price > cap)) {
      outcomes.push('miss')
      continue
    }
    if (asks.length < lot) {
      outcomes.push(entry.asksComplete ? 'miss' : 'unknownEntry')
      continue
    }
    const buy = side(asks)
    spent += buy.gross
    entryFees += buy.fee
    if (bids.length < lot) {
      outcomes.push(exit.bidsComplete ? 'open' : 'unknownExit')
      inventoryBasis += buy.gross + buy.fee
      continue
    }
    const sell = side(bids)
    proceeds += sell.gross
    exitFees += sell.fee
    const delta = sell.gross - buy.gross - buy.fee - sell.fee
    outcomes.push(delta > 0n ? 'win' : delta === 0n ? 'flat' : 'loss')
  }
  return {
    outcomes,
    summary: {
      n, spent, proceeds, entryFees, exitFees, inventoryBasis,
      net: proceeds - spent - entryFees - exitFees + inventoryBasis,
      askLeft: BigInt(asks.filter(price => price <= cap).length),
      bidLeft: BigInt(bids.length)
    }
  }
}
