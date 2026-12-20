import { writeFile } from 'node:fs/promises'
import { ELYSIUM, blocked, guard } from './network.ts'

const host = 'https://elysium.kinetiq.xyz'
const rpcURL = ELYSIUM.rpcUrls.default.http[0]
const explorer = ELYSIUM.blockExplorers.default.url
const paths = ['building-on-elysium','connecting-to-elysium','hypercore-market-data','contract-addresses','el1read']
const urls = [...paths.map(path => host + '/docs/' + path), host + '/testnet-faucet', explorer]

async function bounded(response: Response, limit: number) {
  const stream = response.body?.getReader()
  if (!stream) throw new Error('Empty response')
  const decoder = new TextDecoder()
  let total = 0, body = ''
  for (;;) {
    const {done,value} = await stream.read()
    if (done) break
    total += value.length
    if (total > limit) {
      await stream.cancel()
      throw new Error('Oversized response')
    }
    body += decoder.decode(value, {stream:true})
  }
  return body + decoder.decode()
}

async function inspect(url: string) {
  try {
    let target = url
    const signal = AbortSignal.timeout(9000)
    for (let i=0; i<4; ++i) {
      const res = await fetch(target,{signal,redirect:'manual'})
      if (res.status >= 300 && res.status < 400) {
        const next = new URL(res.headers.get('location') ?? '', target)
        await res.body?.cancel()
        if (next.origin !== host || next.search || next.hash) break
        target = next.href
        continue
      }
      const html = await bounded(res, 1_000_000)
      const visible = html.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
      const title = html.match(/<title>([a-z0-9 |.:_-]{1,100})<\/title>/i)?.[1] ?? null
      const revised = visible.match(/Last updated (\d{1,2} [a-z]+ \d{4})/i)?.[1] ?? null
      const usable = res.ok && !!title && !/checkpoint|not found|what is elysium/i.test(title)
      const network = url.endsWith('/connecting-to-elysium') && usable ?
        {id:visible.includes('99801'),rpc:visible.includes(rpcURL),gas:visible.includes('HYPE'),explorer:visible.includes(explorer.slice(8))} : undefined
      return {url,resolved:target,http:res.status,title,revised,usable,network}
    }
    return {url,error:'Redirect rejected'}
  } catch { return {url,error:'Request failed, timed out or exceeded size limit'} }
}

async function rpc(method: string, params: unknown[]=[]) {
  const res = await fetch(rpcURL,{
    method:'POST',headers:{'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(6000),
    body: JSON.stringify({jsonrpc:'2.0',id:1,method,params})
  })
  if (!res.ok) throw new Error('RPC unavailable')
  const reply = JSON.parse(await bounded(res,1_000_000))
  if (reply.jsonrpc !== '2.0' || reply.id !== 1 || !reply.result || reply.error) throw new Error('Empty RPC')
  return reply.result
}

async function health() {
  let id: number | null = null
  try {
    const raw = await rpc('eth_chainId')
    if (!/^0x[\da-f]{1,8}$/i.test(raw)) throw new Error()
    id = Number(raw)
    guard(id)
    const first = await rpc('eth_getBlockByNumber',['latest',false])
    await new Promise(resolve => setTimeout(resolve,1000))
    const last = await rpc('eth_getBlockByNumber',['latest',false])
    if (![first,last].every(b=>/^0x[\da-f]{1,16}$/i.test(b.number) && /^0x[\da-f]{1,10}$/i.test(b.timestamp) && /^0x[\da-f]{64}$/i.test(b.hash))) throw new Error()
    const ageSeconds = Math.floor(Date.now()/1000) - Number(last.timestamp)
    const advanced = BigInt(last.number) > BigInt(first.number)
    return {id,healthy:advanced && ageSeconds >= -5 && ageSeconds < 120,first:BigInt(first.number).toString(),
      last:BigInt(last.number).toString(),ageSeconds,advanced}
  } catch {
    return {id,healthy:false,error:id !== null && id !== ELYSIUM.id ? 'Wrong network' : 'RPC unavailable, malformed or timed out'}
  }
}

const [rpcHealth, documents] = await Promise.all([health(),Promise.all(urls.map(inspect))])
const report = { checkedAt:new Date().toISOString(), rpcURL, rpcHealth, documents,
  native:'blocked',reason:blocked,callAttempted:false,deployment:null }
await writeFile('evidence/chain-probe.json', JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report,null,2))
process.exitCode = 2
