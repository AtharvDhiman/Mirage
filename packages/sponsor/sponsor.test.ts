import { describe, expect, it, vi } from 'vitest'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sample, asImport } from '../data/index.ts'
import { HOUR, unavailable } from './history.ts'
import { assess, prepare, estimate, syntheticHistory, syntheticShock, fetchObservedShock } from './index.ts'
import { PAIR, chartHistory, poolSide, poolHistory, decode, createProvider } from './provider.ts'
import { createRelay } from './server.ts'

const cutoff = Date.parse(syntheticShock(10).cutoff)
const quiet = syntheticHistory(10)
const rough = syntheticHistory(60)
const chart = {prices: quiet.map(({timestampMs,price}) => [timestampMs, Number(price)])}
const network = {data:[{id: PAIR.network, type:'network', attributes:{name:'Elysium'}}]}
const wrap = {address: PAIR.wrapped, coingecko_coin_id: PAIR.wrappedId}
const usd = {address: PAIR.usd, coingecko_coin_id: PAIR.usdId}
const relation = (asset: typeof usd | typeof wrap) => ({type:'token', id:PAIR.network + '_' + asset.address})
const pool = (base: typeof usd | typeof wrap, quote: typeof usd | typeof wrap) => ({
  data: {
    type:'pool', id:PAIR.network + '_' + PAIR.pool, attributes:{address:PAIR.pool},
    relationships: {base_token:{data:relation(base)}, quote_token:{data:relation(quote)}},
  },
  included:[{...relation(base), attributes:base}, {...relation(quote), attributes:quote}],
})
const candles = {
  data: {type:'ohlcv_request_response', attributes:{
    ohlcv_list: rough.map(({timestampMs,price}) => [String(timestampMs / 1000),price,price,price,price,'5']).reverse(),
  }}, meta:{base:usd, quote:wrap},
}
const access = {key:'fixture', approved:true}
const fixed = () => cutoff
const respond = (x:unknown, status = 200) => new Response(JSON.stringify(x), {status})
function fakeProvider(override?: (path: string) => Response | undefined) {
  return vi.fn(async (url: RequestInfo | URL, _options?: RequestInit) => {
    const path = String(url)
    const replacement = override?.(path)
    if (replacement) return replacement
    if (path.includes('/market_chart')) return respond(chart)
    if (path.includes('/networks?page=')) return respond(network)
    if (path.includes('?include=')) return respond(pool(usd, wrap))
    if (path.includes('/ohlcv/hour')) return respond(candles)
    throw new Error('Unexpected URL')
  })
}

describe('hourly estimates', () => {
  it('reproduces the calibrations, including descending candle order', () => {
    expect(estimate([...quiet].reverse(), cutoff)).toEqual({bps:10,samples:72,returns:71})
    expect(estimate(poolHistory(candles,'quote'), cutoff)).toEqual({bps:60,samples:72,returns:71})
  })
  it('discards incomplete hours and future observations, uses the latest price per bucket', () => {
    const data = [
      ...quiet, {timestampMs:cutoff,price:'1'}, {timestampMs:cutoff + HOUR,price:'1'},
      {timestampMs:cutoff - HOUR + 1,price:'10001'}, {timestampMs:cutoff - 169 * HOUR,price:'999999'},
    ]
    expect(estimate(data,cutoff + 1)).toEqual({bps:10,samples:72,returns:71})
    expect(() => estimate([...quiet,{...quiet[1],price:'1'}],cutoff)).toThrow(/conflict/i)
  })
  it('skips both sides of a gap and requires 48 adjacent returns', () => {
    expect(estimate(quiet.filter((_,i) => i !== 4), cutoff)).toEqual({bps:10,samples:71,returns:69})
    expect(estimate(quiet.slice(-49),cutoff).returns).toBe(48)
    expect(() => estimate(quiet.slice(-48),cutoff)).toThrow(/48/)
  })
  it('rejects stale, missing, seconds and invalid prices', () => {
    expect(() => estimate(quiet,cutoff + HOUR + 1)).toThrow(/Stale/)
    expect(() => estimate([],cutoff)).toThrow(/completed/)
    expect(() => estimate(quiet,cutoff / 1000)).toThrow(/milliseconds/)
    expect(() => estimate([{timestampMs:cutoff / 1000,price:'10'}], cutoff)).toThrow(/milliseconds/)
    for (const price of ['0','-1','NaN','Infinity','1e9999'])
      expect(() => estimate([{...quiet[0],price}], cutoff)).toThrow()
    expect(() => estimate(quiet.map((p,i) => ({...p,price:i%2?'1':'2'})), cutoff)).toThrow(/10,000/)
  })
  it('keeps exact number lexemes from the provider and rounds upward once per return', async () => {
    const input = await decode(new Response('{"prices":[[1700000000000,1.0010000000000000000001]]}'))
    const price = chartHistory(input)[0].price
    expect(price).toBe('1.0010000000000000000001')
    expect(estimate(quiet.map((p,i) => ({...p,price:i % 2 ? price : '10e-1'})),cutoff).bps).toBe(11)
    expect(() => chartHistory({prices:[['1700000000','1']]})).toThrow()
    const bad = structuredClone(candles)
    bad.data.attributes.ohlcv_list[0][0] = String(cutoff)
    expect(() => poolHistory(bad,'quote')).toThrow()
  })
  it('uses the nearest-rank percentile instead of the single largest jump', () => {
    const rows = quiet.map((p,i) => ({...p,price:i === 20 ? '15000' : p.price}))
    expect(estimate(rows,cutoff).bps).toBe(10)
  })
})

describe('badge policy', () => {
  it('replays both downloads offline and rejects edited hourly inputs', () => {
    const dir = mkdtempSync(join(tmpdir(),'mirage-calibration-'))
    const file = join(dir,'history.json')
    const command = ['--import','tsx','packages/sponsor/leaderboard.ts','--replay','evidence/mirage-flash-100.json',file]
    try {
      const payload = {shock:syntheticShock(10), history:syntheticHistory(10)}
      writeFileSync(file, JSON.stringify(payload))
      const replay = spawnSync(process.execPath,command,{encoding:'utf8'})
      expect(replay.status).toBe(0)
      expect(replay.stdout).toContain('Net cents -200 → -420')
      payload.history[0].price = '99'
      writeFileSync(file, JSON.stringify(payload))
      expect(spawnSync(process.execPath,command).status).toBe(1)
    } finally { unlinkSync(file); rmdirSync(dir) }
  },60_000)
  it('leaves base inputs intact while changing the outcome on the same signal', () => {
    const signal = sample(), before = structuredClone(signal)
    const low = prepare(signal, syntheticShock(10),true)
    expect(low(1)).toMatchObject({pass:true, baseline:50n, firstBid:10039n, stressed:39n,prefix:13})
    expect(low(13).pass).toBe(true)
    expect(low(14).pass).toBe(false)
    expect(low(100)).toMatchObject({pass:false,closed:20,prefix:13})
    expect(low(100).reasons.join(' ')).toMatch(/80%/)
    expect(assess(signal,1,syntheticShock(60))).toMatchObject({
      pass:false, baseline:50n, firstBid:9989n, stressed:-11n,prefix:0,
    })
    expect(signal).toEqual(before)
  })
  it('floors each bid, merges equal ticks, preserves lots and fees', () => {
    const signal = sample('Flash','crossing',{feeBps:30})
    signal.exit.bids = [{price:'10001',size:'1'},{price:'10000',size:'1'}]
    expect(assess(signal,2,syntheticShock(10))).toMatchObject({
      firstBid:9990n, stressed:-140n, closed:2, pass:false,
    })
  })
  it('honors exactly 80% when stressed net is positive', () => {
    const capped = sample('Flash','crossing',{cap:'10000'})
    const badge = prepare(capped, syntheticShock(10))
    expect(badge(10)).toMatchObject({pass:true,prefix:10})
    expect(badge(11).pass).toBe(false)
  })
  it('fails unknown depth, open inventory, unconfigured assets and unavailable inputs', () => {
    const shock = syntheticShock(10)
    for (const scenario of ['thin','truncated','unknown-exit'] as const) {
      const result = assess(sample('Flash',scenario),21,shock)
      expect(result.pass).toBe(false)
      expect(result.reasons.join(' ')).toMatch(/held|unknown/)
    }
    expect(assess(asImport(sample()),1,shock).stressed).toBeNull()
    expect(assess(sample(),1,unavailable('Offline')).stressed).toBeNull()
    expect(assess(sample(),1,{...shock,bps:10_000}).pass).toBe(false)
    expect(() => assess(sample('Flash','stale'),1,shock)).toThrow(/stale/i)
  })
  it('keeps present conditions out of historical mode', () => {
    const current = {...syntheticShock(10), status:'observed' as const, source:'Global HYPE', cutoff:'2026-12-18T00:00:00.000Z'}
    expect(assess(sample(),1,current).basis).toMatch(/current conditions/)
    expect(assess(sample(),1,current,true).pass).toBe(false)
    expect(assess(sample(),1,{...syntheticShock(10),status:'observed'}).pass).toBe(false)
    const lookalike = sample()
    lookalike.issuer = 'Another issuer'
    expect(assess(lookalike,1,current).pass).toBe(false)
  })
})

describe('CoinGecko provider contract', () => {
  it('checks addresses, IDs, direction and relationships on both endpoints', () => {
    expect(poolSide(pool(usd,wrap))).toBe('quote')
    expect(poolSide(pool(wrap,usd))).toBe('base')
    const correct = pool(usd,wrap)
    const wrong = {...correct, included: [
      correct.included[0],
      {...correct.included[1],attributes:{...wrap,coingecko_coin_id:'lookalike'}},
    ]}
    expect(() => poolSide(wrong)).toThrow(/mapping/)
    expect(() => poolHistory(candles,'base')).toThrow(/direction/)
    const other = {...candles,meta:{base:usd,quote:{...wrap,address:'0x1234'}}}
    expect(() => poolHistory(other,'quote')).toThrow(/mapping/)
  })
  it('uses the higher estimate, deduplicates requests and caches briefly', async () => {
    let now = cutoff
    const transport = fakeProvider()
    const read = createProvider(access,transport,() => now)
    const [a,b] = await Promise.all([read(),read()])
    expect(a).toEqual(b)
    expect(a).toMatchObject({status:'observed',bps:60,source:'Elysium mainnet WHYPE'})
    expect(assess(sample(),1,a).pass).toBe(false)
    await read()
    expect(transport).toHaveBeenCalledTimes(4)
    for (const [url, options] of transport.mock.calls) {
      expect(String(url)).toMatch(/^https:\/\/api\.coingecko\.com\/api\/v3\//)
      expect(options?.headers).toMatchObject({'x-cg-demo-api-key':'fixture'})
      expect(options?.redirect).toBe('error')
    }
    expect(transport.mock.calls[3][0]).toContain('currency=usd&token=quote')
    now += 61_000
    await read()
    expect(transport).toHaveBeenCalledTimes(8)
  })
  it('supports the other fallback direction and a stale or unverified source',async () => {
    const noGlobal = fakeProvider(path => path.includes('/market_chart') ? respond({},503) : undefined)
    const noNetwork = fakeProvider(path => path.includes('/networks?') ? respond({data:[]}) : undefined)
    expect(await createProvider(access,noGlobal,fixed)()).toMatchObject({bps:60,coverage:expect.stringMatching(/Degraded/)})
    const low = await createProvider(access,noNetwork,fixed)()
    expect(low).toMatchObject({bps:10,source:'Global HYPE'})
    expect(assess(sample(),1,low).pass).toBe(true)
    expect(await createProvider(access,fakeProvider(),() => cutoff + HOUR * 3)()).toMatchObject({status:'stale',bps:null})
    expect(await createProvider(access,fakeProvider(() => respond({},500)),fixed)()).toMatchObject({status:'unavailable',bps:null})
  })
  it.each([401,403,429])('stops after HTTP %d and never relays upstream error contents', async code => {
    const transport = fakeProvider(() => respond('arbitrary upstream message',code))
    const result = await createProvider(access,transport,fixed)()
    expect(result.bps).toBeNull()
    expect(result.details.join(' ')).toContain(String(code))
    expect(JSON.stringify(result)).not.toContain('arbitrary')
    expect(transport).toHaveBeenCalledTimes(1)
  })
  it('enforces missing credentials, approval, byte limit and per-process budget', async () => {
    const transport = fakeProvider()
    expect((await createProvider({approved:true},transport,fixed)()).details[0]).toMatch(/Missing/)
    expect((await createProvider({...access,approved:false},transport,fixed)()).details[0]).toMatch(/approved/)
    expect(transport).not.toHaveBeenCalled()
    await expect(decode(new Response(' '.repeat(262145)))).rejects.toThrow(/KiB/)
    let now = cutoff
    const read = createProvider(access,transport,() => now)
    for(let i = 0; i < 7; i++) { await read(); now += 61_000 }
    expect(transport).toHaveBeenCalledTimes(24)
    expect((await read()).details.join(' ')).toMatch(/budget/)
  })
  it('accepts only the expected route, method, origin and explicit header',async () => {
    const get = vi.fn(async () => unavailable('Offline'))
    const server = createRelay(get).listen(0,'127.0.0.1')
    await once(server,'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Loopback did not start.')
      const url = 'http://127.0.0.1:' + address.port + '/v1/shock'
      const headers = {origin:'http://127.0.0.1:5173','X-Mirage-Context':'v1'}
      expect((await fetch(url,{headers,method:'OPTIONS'})).status).toBe(204)
      expect((await fetch(url,{headers,method:'POST'})).status).toBe(403)
      expect((await fetch(url,{headers:{origin:headers.origin}})).status).toBe(403)
      expect((await fetch(url,{headers:{...headers,origin:'https://example.invalid'}})).status).toBe(403)
      expect((await fetch(url + '?url=other',{headers})).status).toBe(403)
      expect(get).not.toHaveBeenCalled()
      const data = await fetch(url,{headers})
      expect(await data.json()).toMatchObject({status:'unavailable'})
      expect(get).toHaveBeenCalledTimes(1)
    } finally { server.closeAllConnections(); server.close() }
  })
  it('does not accept synthetic or stale relay results, and reports a timeout',async () => {
    const body = (value:unknown) => {
      const text = JSON.stringify(value)
      return new Response(text,{headers:{'Content-Length':String(Buffer.byteLength(text))}})
    }
    try {
      const observation = {...await createProvider(access,fakeProvider(),fixed)(),cutoff:new Date().toISOString()}
      vi.stubGlobal('fetch', async () => body(observation))
      expect(await fetchObservedShock()).toEqual(observation)
      vi.stubGlobal('fetch', async () => body(syntheticShock(10)))
      expect((await fetchObservedShock()).status).toBe('unavailable')
      vi.stubGlobal('fetch', async () => body({...syntheticShock(10),source:'Global HYPE',status:'observed',cutoff:'2001-01-01T00:00:00.000Z'}))
      expect((await fetchObservedShock()).status).toBe('stale')
      vi.stubGlobal('fetch', async () => {throw new DOMException('Abort','TimeoutError')})
      expect((await fetchObservedShock()).details[0]).toMatch(/timed out/)
    } finally { vi.unstubAllGlobals() }
  })
})
