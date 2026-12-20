import { replay, type Snapshot, type Signal } from '../packages/engine/index.ts'
import { captured, decodeBook, registered, type Book } from './canonical.ts'
import type { Proof } from './verify.ts'

// Feed a copy into the paper engine. Never infer a trading pair from a ticker.
// A testnet market mapping must be supplied by the reviewed adapter revision.
export function unpack(d:Pick<Proof,'entry'|'exit'|'registration'|'mode'>) {
  const r = registered(d.registration.log)
  const p = r.policy
  const venue = d.mode === 'Local contract rehearsal' ? 'Hardhat' : 'Elysium replay'
  const asset = 'BASE', quote = 'QUOTE'
  const levels = (items:Book['asks']) => items.map(l=>({price:l.price.toString(),size:l.size.toString()}))
  function snapshot(record:Proof['entry']): Snapshot {
    const b = decodeBook(captured(record.log).canonicalBook)
    return {
      source:[venue,asset,quote].join('/'),sequence:b.sourceBlock.toString(),sourceBlock:b.sourceBlock.toString(),
      localBlock:null,timestamp:b.stamp,unit:'s',observedAt:record.time,
      asks:levels(b.asks),bids:levels(b.bids),asksComplete:b.asksComplete,bidsComplete:b.bidsComplete,
      truncation:b.asksComplete && b.bidsComplete ? null : 'depth limit',kind:'exact',status:'captured'
    }
  }
  const b = decodeBook(captured(d.entry.log).canonicalBook)
  const signal:Signal = {
    schema:'mirage.signal.v1',model:'mirage.queue.v1',adapter:'paper.v1',issuer:r.issuer,
    id:r.id,name:'Event replay',fixture:null,reference:p.referencePrice.toString(),committedAt:d.registration.time,
    market:{source:'import',venue,network:'offline',kind:'spot',asset,quote,
      priceDecimals:b.priceDecimals,sizeDecimals:b.sizeDecimals,depthLimit:16},
    policy:{lot:p.lot.toString(),cap:p.cap.toString(),feeBps:p.feeBps,maxN:p.maxN,
      entryAt:p.entryAt,exitAt:p.exitAt,window:p.window,maxAge:p.maxAge},
    entry:snapshot(d.entry),exit:snapshot(d.exit)
  }
  const a = replay(signal).at(p.maxN)
  return {signal,totals:{n:a.n,filled:a.filled,closed:a.closed,net:a.net.toString(),spent:a.spent.toString(),
    proceeds:a.proceeds.toString(),fees:(a.entryFees+a.exitFees).toString()}}
}
