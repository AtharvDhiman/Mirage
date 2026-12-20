import { z } from 'zod'
import { createPublicClient, http, keccak256, type Hex, type PublicClient } from 'viem'
import { capacity, captureId, captured, configId, decodeBook, encodeBook, localMarket, reasons, registered, signalId, tag, type Book } from './canonical.ts'
import { ELYSIUM, guard, blocked } from './network.ts'
import { unpack } from './unpack.ts'

const word = z.string().regex(/^0x[a-fA-F0-9]{64}$/).transform(s=>s as Hex)
const address = z.string().regex(/^0x[a-fA-F0-9]{40}$/).transform(s=>s.toLowerCase() as Hex)
const integer = z.number().int().min(0).safe()
const ref = z.object({tx:word,block:integer,blockHash:word,time:integer,gas:integer}).strict()
const log = z.object({
  topics:z.tuple([word,word,word]),
  data:z.string().max(8194).regex(/^0x([0-9a-f]{2})+$/).transform(s=>s as Hex)
}).strict()
const event = ref.extend({log})
const capture = event.extend({accepted:integer})
const cap = z.object({priceCents:integer.positive(),units:integer,accepted:integer,complete:z.boolean(),reason:z.string().max(32)}).strict()
const amount = z.string().max(48).regex(/^-?(0|[1-9][0-9]*)$/)
const schema = z.object({
  schema:z.literal('mirage.capture.v1'),
  model:z.literal('mirage.queue.v1'),
  mode:z.enum(['Local contract rehearsal','Recorded testnet run']),
  chainId:integer,registry:address,adapter:address,signalId:word,
  compiler:z.string().max(80),runtimeBytes:integer,codeHash:word,adapterCodeHash:word,
  deployment:ref,adapterDeployment:ref,registration:event,entry:capture,exit:capture,
  closedLowerBound:integer,
  replay:z.object({n:integer,filled:integer,closed:integer,net:amount,spent:amount,proceeds:amount,fees:amount}).strict(),
  preview:z.object({sourceBlock:z.string().max(20),caps:z.tuple([cap,cap])}).strict(),
  checks:z.array(z.string().max(120)).max(100),checksum:word
}).strict()
export type Proof = z.infer<typeof schema>
type Report = {status:string;reason:string}
const mismatch = (reason:string): Report => ({status:'Mismatch',reason})
const incomplete = (reason:string): Report => ({status:'Incomplete',reason})

// This file checksum only detects edits. Contract identity comes from the pinned
// deployment manifest plus fresh RPC reads, never from a file's own checksum.
function canonical(input:unknown):string {
  if (Array.isArray(input)) return '['+input.map(canonical).join(',')+']'
  if (input === null || typeof input !== 'object') return JSON.stringify(input)
  const obj = input as Record<string,unknown>
  return '{'+Object.keys(obj).sort().map(k=>JSON.stringify(k)+':'+canonical(obj[k])).join(',')+'}'
}
export function checksum(data:Omit<Proof,'checksum'>) { return tag(canonical(data)) }

function validateBook(b:Book) {
  if (b.sourceBlock === 0n || !b.stamp || !b.adapterVersion || b.priceDecimals > 18 || b.sizeDecimals > 18) return false
  for (const [side,asc,complete] of [[b.asks,true,b.asksComplete],[b.bids,false,b.bidsComplete]] as const) {
    if (side.length > 16 || (!side.length && !complete)) return false
    if (side.some(({price,size},i) => price < 1n || size < 1n || (i > 0 && (asc ? price < side[i-1].price : price > side[i-1].price)))) return false
  }
  return !b.asks.length || !b.bids.length || b.asks[0].price > b.bids[0].price
}

function replay(d:Proof):Report {
  const local = d.mode === 'Local contract rehearsal'
  if (d.chainId !== (local ? 31337 : ELYSIUM.id)) return mismatch('Wrong network for this source.')
  if (d.registry === d.adapter || !BigInt(d.adapter) || !BigInt(d.registry)) return mismatch('Invalid deployment.')
  if (d.preview.caps[0].priceCents > d.preview.caps[1].priceCents) return mismatch('Reversed preview limits.')
  const {checksum:seal,...payload} = d
  const refs = [d.adapterDeployment,d.deployment,d.registration,d.entry,d.exit]
  if (new Set(refs.map(r=>r.tx)).size !== refs.length ||
    refs.some((r,i)=>!r.gas || !r.block || (i > 0 && (r.block <= refs[i-1].block || r.time < refs[i-1].time))))
    return mismatch('Missing transaction or inconsistent block order.')
  const r = registered(d.registration.log)
  const p = r.policy
  if (p.entryAt <= d.registration.time || !p.window || p.window > 86400 || !p.maxAge || p.maxAge > 86400 ||
      p.entryAt + p.window > p.exitAt || p.exitAt + p.window > 4294967295 || p.feeBps > 10000 ||
      !p.lot || !p.referencePrice || !p.cap || !p.maxN || p.maxN > 10000 || !BigInt(p.strategy))
    return mismatch('Invalid prospective policy.')
  if (r.id !== d.signalId || r.id !== signalId(d.chainId,d.registry,r.issuer,r.config,p)) return mismatch('Signal commitment differs.')
  let previous = 0n
  for (const [phase,record,start] of [[1,d.entry,p.entryAt],[2,d.exit,p.exitAt]] as const) {
    const e = captured(record.log)
    const b = decodeBook(e.canonicalBook)
    const c = e.observation
    if (phase !== e.phase || e.id !== r.id || !validateBook(b) || b.market !== p.market ||
        encodeBook(b) !== e.canonicalBook || configId(d.chainId,d.adapter,b) !== r.config ||
        (local && (b.market !== localMarket || b.priceDecimals !== 2 || b.sizeDecimals !== 0 || b.adapterVersion !== 1)) ||
        c.digest !== captureId(d.chainId,d.registry,r.config,r.id,phase,b))
      return mismatch('Book, market, phase or adapter commitment differs.')
    if (c.sourceBlock !== b.sourceBlock || b.sourceBlock <= previous || c.stamp !== b.stamp || c.observedAt !== record.time ||
        b.stamp < start || b.stamp > record.time || record.time >= start + p.window ||
        c.lag !== record.time - start || record.time - b.stamp > p.maxAge)
      return mismatch('Stale or out-of-window source.')
    previous = b.sourceBlock
    const result = phase === 1 ? capacity(b.asks,b.asksComplete,p.cap,p.lot,p.maxN) : capacity(b.bids,b.bidsComplete,null,p.lot,p.maxN)
    const expectedClosed = phase === 1 ? 0 : Math.min(d.entry.accepted,d.exit.accepted)
    if (record.accepted !== result.accepted || c.result.accepted !== result.accepted || c.result.units !== result.units ||
        c.result.reason !== result.reason || c.result.complete !== result.complete || e.closedLowerBound !== expectedClosed ||
        (phase === 2 && d.closedLowerBound !== expectedClosed)) return mismatch('Recomputed capacity or closure differs.')
    if (phase === 1 && local) {
      if (d.preview.sourceBlock !== b.sourceBlock.toString()) return mismatch('Preview came from another book.')
      for (const item of d.preview.caps) {
        const expected = capacity(b.asks,b.asksComplete,BigInt(item.priceCents),p.lot,p.maxN)
        if (item.accepted !== expected.accepted || BigInt(item.units) !== expected.units ||
            item.complete !== expected.complete || item.reason !== reasons[expected.reason])
          return mismatch('Preview differs from captured book.')
      }
    }
  }
  const {totals} = unpack(d)
  if (totals.filled !== d.entry.accepted || totals.closed !== d.closedLowerBound || canonical(totals) !== canonical(d.replay))
    return mismatch('Queue outcomes disagree with the recorded decision.')
  if (seal !== checksum(payload)) return mismatch('File checksum differs.')
  return {status:local ? d.mode : 'Replayed',reason:'Entry capacity '+d.entry.accepted+', exit capacity '+d.exit.accepted+
    ', closed lower bound '+d.closedLowerBound+'. Recomputed from both logs. '+(local ? 'Local mock only.' : 'RPC confirmation pending.')}
}

export function replayEvidence(input:unknown):Report {
  const result = schema.safeParse(input)
  if (!result.success) return mismatch('Malformed or incomplete capture evidence.')
  try { return replay(result.data) }
  catch { return mismatch('Unable to decode the canonical capture logs.') }
}

// Only reviewed build-time pins belong here. No RPC, chain or artifact loader
// from imported data. See docs/ENABLE_EL1READ.md.
export type Manifest = Pick<Proof,'registry'|'adapter'|'codeHash'|'adapterCodeHash'|'chainId'> & { deploymentTx:Hex; adapterTx:Hex }
function approved():Manifest|null { return null }

export async function verifyTestnet(input:unknown):Promise<Report> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    return {status:'Offline',reason:'Network unavailable. Local replay is still available.'}
  if (!input || typeof input !== 'object' || !('schema' in input) || input.schema !== 'mirage.capture.v1') {
    return incomplete('A paper replay has no recorded testnet transactions.')
  }
  const parsed = schema.safeParse(input)
  if (!parsed.success) return incomplete('A deployment, registration or capture record is missing or malformed.')
  const d = parsed.data
  const local = replayEvidence(d)
  if (local.status === 'Mismatch') return local
  if (d.chainId !== ELYSIUM.id) return incomplete('This recording used the local adapter on chain 31337.')
  const trusted = approved()
  if (!trusted) return incomplete(blocked)
  guard(trusted.chainId)
  const client = createPublicClient({transport:http(ELYSIUM.rpcUrls.default.http[0],{
    retryCount:0,timeout:6000,fetchOptions:{redirect:'error'}
  })})
  const issue = await rpcIssue(d,trusted,client)
  return issue ?? {status:'Recorded testnet run',reason:'Registry code, transactions, logs and capacities agree. Execution remains hypothetical.'}
}

// A successful RPC comparison alone is insufficient to establish a live claim.
// The caller must also pin the network, approved adapter and deployment above.
export async function rpcIssue(d:Proof,trusted:Manifest,client:PublicClient):Promise<Report|null> {
  if (d.registry !== trusted.registry || d.adapter !== trusted.adapter || d.codeHash !== trusted.codeHash ||
      d.chainId !== trusted.chainId || d.adapterCodeHash !== trusted.adapterCodeHash || d.deployment.tx !== trusted.deploymentTx || d.adapterDeployment.tx !== trusted.adapterTx)
    return mismatch('Unapproved registry, adapter or deployment.')
  try {
    const id = await client.getChainId()
    if (id !== trusted.chainId) return mismatch('Wrong network.')
    for (const [address,hash] of [[trusted.registry,trusted.codeHash],[trusted.adapter,trusted.adapterCodeHash]] as const) {
      const code = await client.getCode({address})
      if (!code || keccak256(code) !== hash) return mismatch('Deployment code differs.')
    }
    for (const ref of [d.adapterDeployment,d.deployment,d.registration,d.entry,d.exit]) {
      const [receipt,block] = await Promise.all([
        client.getTransactionReceipt({hash:ref.tx}),client.getBlock({blockNumber:BigInt(ref.block)})
      ])
      if (receipt.blockHash !== block.hash || block.hash !== ref.blockHash)
        return {status:'Reorg',reason:'Canonical block hash differs. Retry after finality.'}
      if (receipt.transactionHash !== ref.tx || receipt.status !== 'success' || receipt.blockNumber !== block.number ||
          block.timestamp !== BigInt(ref.time) || receipt.gasUsed !== BigInt(ref.gas)) return mismatch('Transaction reference differs.')
      if ('log' in ref) {
        const expected = (ref as Proof['registration']).log
        const logs = receipt.logs.filter(l=>l.address.toLowerCase() === trusted.registry && !l.removed)
        if (receipt.to?.toLowerCase() !== trusted.registry || logs.length !== 1 || logs[0].data !== expected.data ||
            logs[0].topics.join() !== expected.topics.join()) return mismatch('Canonical log differs.')
      } else if (receipt.contractAddress?.toLowerCase() !== (ref === d.deployment ? trusted.registry : trusted.adapter)) {
        return mismatch('Deployment address differs.')
      }
    }
    return null
  } catch (error) {
    if (error instanceof Error && error.name.includes('NotFound')) return incomplete('Block or receipt unavailable.')
    return {status:'RPC unavailable',reason:'Read failed or timed out. Retry later.'}
  }
}
