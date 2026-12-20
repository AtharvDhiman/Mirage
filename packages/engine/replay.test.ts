import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import golden from '../data/crossing.json' with {type:'json'}
import { sample } from '../data/samples.ts'
import { atoms, budget, changes, feeFor, leader, priceAtoms, replay, U64 } from './index.ts'
import type { Replay, Signal } from './types.ts'
import { brute } from './reference.test-helper.ts'

function checkReference(run: Replay, n: number) {
  const expected = brute(run.signal, n)
  expect(run.at(n)).toMatchObject(expected.summary)
  expect(run.ranks.slice(0,n).map(rank => rank.outcome)).toEqual(expected.outcomes)
}

describe('mirage-crossing-v1', () => {
  const a = replay(sample('Flash'))
  const b = replay(sample('Harbor'))
  it('reads prices and exact sizes from the provided fixture', () => {
    expect(golden.fixture).toBe(a.signal.fixture)
    for (const [i, {signal}] of [a,b].entries()) {
      expect(signal.entry.asks.map(x => [Number(x.price), Number(x.size)])).toEqual(golden.signals[i].entryAsks)
      expect(signal.exit.bids.map(x => [Number(x.price), Number(x.size)])).toEqual(golden.signals[i].exitBids)
      expect(signal.policy).toMatchObject({lot:'1', cap:'10100', feeBps:0})
      expect(signal.reference).toBe('10000')
    }
  })
  it.each([
    [1,50,20,'a'], [8,400,160,'a'], [9,350,180,'a'], [11,250,220,'a'],
    [12,200,240,'b'], [20,-200,400,'b'], [21,-200,420,'b'], [60,-200,1200,'b'],
    [61,-200,1180,'b'], [80,-200,800,'b'], [81,-200,800,'b'], [100,-200,800,'b'],
    [10_000,-200,800,'b']
  ] as const)('computes cash flows at N=%d', (n,x,y,winner) => {
    expect([a.at(n).net, b.at(n).net, leader(a,b,n)]).toEqual([BigInt(x), BigInt(y), winner])
  })
  it('settles both books exactly at 100 and reports the first reversal', () => {
    expect(a.at(100)).toMatchObject({win:8, loss:12, miss:80, closed:20, spent:201200n, proceeds:201000n, withinReference:8})
    expect(b.at(100)).toMatchObject({win:60, loss:20, miss:20, closed:80, spent:800800n, proceeds:801600n, withinReference:60})
    expect(changes(a,b)).toEqual([{n:12,leader:'b'}])
    expect([a.capacity,b.capacity]).toEqual([20,80])
    expect(a.ranks[8]).toMatchObject({
      entry:{gross:10100n, slices:[{price:10100n, size:1n, left:11n}]},
      exit:{gross:10050n, slices:[{price:10050n,size:1n,left:11n}]}, net:-50n, outcome:'loss'
    })
    expect(a.ranks[20]).toMatchObject({entry:null, exit:null, net:null, blockedAt:10200n, outcome:'miss'})
    expect(b.ranks[80]).toMatchObject({entry:null, exit:null, net:null, blockedAt:10200n, outcome:'miss'})
  })
  it('agrees with a fresh independent replay at every N from 1 to 100 and larger cohorts', () => {
    for (const run of [a,b]) {
      for (let n = 1; n <= 100; n++) checkReference(run,n)
      for (const n of [101, 250, 1000, 8093, 10_000]) checkReference(run,n)
    }
  })
  it('reserves fees and rounds per completed side', () => {
    const more = sample('Flash','crossing',{feeBps:30})
    expect(replay(more,1).at(1)).toMatchObject({net:-11n, entryFees:30n, exitFees:31n})
    expect(budget(more.policy)).toEqual({principal:10100n, allowance:31n})
    expect(() => replay(more,1,30n)).toThrow(/allowance/)
    expect(replay(more,1,31n).ranks[0].net).toBe(-11n)
    expect(leader(replay(more,1),b,1)).toBe('unavailable')
  })
})

describe('known, incomplete and unsupported runs', () => {
  it('uses a separate 12/8/80 capacity fixture', () => {
    const cap = replay(sample('Flash','capacity'),100)
    expect(cap.at(100)).toMatchObject({win:12,loss:8,miss:80,net:200n, rankable:true})
    const cut = replay(sample('Flash','truncated'),100)
    expect(cut.at(100)).toMatchObject({win:12,loss:8,miss:0,unknownEntry:80,net:200n, rankable:false})
    expect(cut.at(20).rankable).toBe(true)
    expect(changes(cap,cut)).toEqual([{n:21, leader:'unavailable'}])
    const proof = sample('Flash','capacity')
    proof.entry.asksComplete = false
    proof.entry.truncation = 'depth limit'
    expect(replay(proof,100).at(100).miss).toBe(80)
  })
  it('keeps known and unknown unsold positions open at cost including fees', () => {
    const thin = replay(sample('Flash','thin',{feeBps:30}),100)
    expect(thin.at(100)).toMatchObject({win:0,loss:15,miss:80,open:5,unknownExit:0, inventoryBasis:50655n})
    const unknown = replay(sample('Flash','unknown-exit',{feeBps:30}),100)
    expect(unknown.at(100)).toMatchObject({closed:15,miss:80,open:0,unknownExit:5,inventoryBasis:50655n})
    expect(unknown.ranks[15]).toMatchObject({net:null, entry:{gross:10100n},exit:null,outcome:'unknownExit'})
    expect(leader(thin,unknown,100)).toBe('unavailable')
    checkReference(thin,100)
    checkReference(unknown,100)
  })
  it('handles a two-level sweep atomically and leaves residual eligible units untouched', () => {
    const run = replay(sample('Flash','sweep',{feeBps:1}),3)
    expect(run.ranks[0]).toMatchObject({
      entry:{gross:20100n,fee:3n,slices:[{price:10000n,size:1n,left:0n},{price:10100n,size:1n,left:1n}]},
      exit:{gross:20120n,fee:3n},net:14n
    })
    expect(run.at(3)).toMatchObject({win:1,miss:2,filled:1,askLeft:1n,bidLeft:1n,entryFees:3n,exitFees:3n})
    expect(run.ranks[1]).toMatchObject({entry:null,exit:null,blockedAt:10200n})
    checkReference(run,3)
  })
  it('merges adjacent equal levels, leaves the source unchanged and records flats', () => {
    const signal = sample('Flash','flat')
    signal.entry.asks = [{price:'10000',size:'5'}, {price:'10000',size:'10'}]
    const run = replay(signal,20)
    expect(signal.entry.asks.length).toBe(2)
    expect(run.signal.entry.asks).toEqual([{price:'10000',size:'15'}])
    expect(run.at(20)).toMatchObject({flat:15,miss:5,net:0n})
    expect(leader(run,run,20)).toBe('tie')
  })
  it('distinguishes confirmed empty books, no fills and a nonreversing winner', () => {
    const empty = sample()
    empty.entry.asks = []
    const run = replay(empty,10)
    expect(run.at(10)).toMatchObject({miss:10,filled:0,rankable:false})
    expect(leader(run,run,10)).toBe('unavailable')
    const a = replay(sample('Flash','steady'))
    const b = replay(sample('Harbor','steady'))
    expect(changes(a,b)).toEqual([])
    expect(leader(a,b,10_000)).toBe('a')
    expect(a.at(10_000)).toMatchObject({win:10_000,closed:10_000,net:500000n})
  })
  it('reports every leader transition including ties and multiple reversals', () => {
    const a = sample()
    const b = sample('Harbor')
    a.entry.asks = [{price:'10000',size:'8'}]
    b.entry.asks = a.entry.asks
    a.exit.bids = [{price:'10100',size:'1'}, {price:'10040',size:'7'}]
    b.exit.bids = [{price:'10070',size:'3'}, {price:'10010',size:'5'}]
    expect(changes(replay(a,8),replay(b,8))).toEqual([
      {n:2,leader:'tie'}, {n:3,leader:'b'}, {n:4,leader:'tie'}, {n:5,leader:'a'}
    ])
  })
})

describe('bounded exact arithmetic and validation', () => {
  it('uses fixed scales and rejects precision loss', () => {
    expect(atoms('12.3450',3)).toBe(12345n)
    expect(priceAtoms('123.45',5,3)).toBe(12345n)
    expect(() => priceAtoms('123.45',2,3)).toThrow(/divisible/)
    expect(() => atoms('0.001',2)).toThrow(/divisible/)
    expect(atoms(U64.toString(),0)).toBe(U64)
    expect(feeFor(U64 * U64,10_000)).toBe(U64 * U64)
    for (const value of ['0','-1','NaN','3e9','0x2','',String(U64 + 1n)]) {
      expect(() => atoms(value,0)).toThrow()
      expect(() => replay(sample('Flash','crossing',{lot:value}),1)).toThrow()
    }
    for (const value of [0,NaN,1.5,-1,10001,Infinity]) expect(() => replay(sample(),value)).toThrow()
  })
  it('rejects missing, stale, crossed, gapped, reordered and incompatible inputs', () => {
    expect(() => replay(sample('Flash','stale'))).toThrow(/Stale/)
    expect(() => replay(sample('Flash','missing'))).toThrow(/Missing/)
    const malformed: ((s: Signal) => void)[] = [
      s => s.entry.asks.reverse(), s => {s.entry.bids[0].price = '10000'},
      s => {s.entry.asks[0].size = '0'}, s => {s.entry.asks[0].size = '-1'},
      s => {s.entry.source = 'other'}, s => {s.entry.timestamp += 100},
      s => {s.entry.observedAt = s.policy.entryAt + s.policy.window},
      s => {s.entry.sequence = s.exit.sequence}, s => {s.policy.entryAt = s.committedAt},
      s => {s.policy.exitAt = s.policy.entryAt + 1}, s => {s.market.depthLimit = 1},
      s => {s.entry.asksComplete = false}, s => {s.policy.feeBps = NaN},
      s => {s.entry.asks = []; s.entry.asksComplete = false; s.entry.truncation = 'depth limit'},
      s => {s.policy.exitAt = 4_294_967_294},
      s => {s.exit.bids.push({price:'10051',size:'1'})},
      s => {s.entry.asks[0].size = String(U64); s.entry.asks[1].price = s.entry.asks[0].price},
      s => Object.assign(s.market,{network:'99801'}), s => Object.assign(s.entry,{gap:true}),
      s => Object.assign(s.entry,{kind:'aggregated'}), s => Object.assign(s,{exit:undefined})
    ]
    for (const mutation of malformed) {
      const s = sample()
      mutation(s)
      expect(() => replay(s,1)).toThrow()
    }
  })
})

it('conserves atomic lots, quote and fees under seeded randomized books', () => {
  const size = fc.integer({min:1,max:15})
  fc.assert(fc.property(fc.record({
    buys:fc.array(size,{maxLength:8}), sells:fc.array(size,{maxLength:8}),
    lot:size, fee:fc.integer({min:0,max:9000}), n:fc.integer({min:1,max:55}),
    cap:fc.integer({min:9999,max:10100}), knownAsk:fc.boolean(), knownBid:fc.boolean()
  }), ({buys,sells,lot,fee,n,cap,knownAsk,knownBid}) => {
    const input = sample('Flash','crossing',{lot:String(lot),feeBps:fee,cap:String(cap)})
    input.entry.asks = buys.map((quantity,i) => ({price:String(10000+i*15),size:String(quantity)}))
    input.exit.bids = sells.map((quantity,i) => ({price:String(10080-i*7),size:String(quantity)}))
    input.entry.asksComplete = knownAsk || !buys.length
    input.entry.truncation = input.entry.asksComplete ? null : 'depth limit'
    input.exit.bidsComplete = knownBid || !sells.length
    input.exit.truncation = input.exit.bidsComplete ? null : 'depth limit'
    const saved = structuredClone(input)
    const run = replay(input,n)
    const aggregate = run.at(n)
    checkReference(run,n)
    expect(input).toEqual(saved)
    expect(aggregate.win + aggregate.loss + aggregate.flat + aggregate.open + aggregate.unknownExit
      + aggregate.miss + aggregate.unknownEntry).toBe(n)
    expect(run.ranks.every((r,i) => r.rank === i+1 && (!r.entry ? r.exit === null : r.entry.worst <= BigInt(cap)))).toBe(true)
    for (const [side,levels] of [['entry',input.entry.asks],['exit',input.exit.bids]] as const) {
      const remaining = new Map(levels.map(row => [BigInt(row.price), BigInt(row.size)]))
      for (const rank of run.ranks) {
        const fill = rank[side]
        if (!fill) continue
        for (const part of fill.slices) {
          const available = remaining.get(part.price) ?? 0n
          if (part.left !== available - part.size || part.left < 0n) throw new Error('Double consumption')
          remaining.set(part.price,part.left)
        }
      }
    }
    const higherFees = replay({...input,policy:{...input.policy, feeBps:fee+1}},n)
    expect(higherFees.at(n).net <= aggregate.net).toBe(true)
    const tighter = replay({...input,policy:{...input.policy, cap:String(cap-5)}},n)
    expect(tighter.at(n).filled <= aggregate.filled).toBe(true)
    const m = Math.ceil(n/2)
    const prefix = replay(input,m)
    expect(prefix.at(m)).toEqual(run.at(m))
    expect(prefix.ranks).toEqual(run.ranks.slice(0,m))
  }), {seed:19492026,numRuns:180})
})
