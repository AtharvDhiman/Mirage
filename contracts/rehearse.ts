import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { type Hex } from 'viem'
import fc from 'fast-check'
import { compile, emitAbis } from './compile.ts'
import { start } from './local/evm.ts'
import {
  type Book,type Policy,capacity,captured,configId,encodeBook,localMarket,reasons,registered,signalId,tag
} from './canonical.ts'
import { guard } from './network.ts'
import { checksum,replayEvidence,rpcIssue,verifyTestnet,type Manifest,type Proof } from './verify.ts'
import { unpack } from './unpack.ts'

type Decision = ReturnType<typeof capacity>
type Preview = readonly [Book,Decision,Decision]
const dryRun = process.argv.includes('--dry-run')
const checks:string[] = []
const pass = (label:string) => { checks.push(label); console.log('PASS',label) }
const {artifacts,version} = compile()
const {LocalRegistry:registry,LocalFeed:feed,MirageRegistry:live} = artifacts
assert(registry.runtimeBytes > 0 && registry.runtimeBytes <= 24576)
emitAbis(artifacts)
pass('Compile with pinned local solc and enforce runtime size')

const evm = await start()
const source = await evm.deploy(feed)
const deployed = await evm.deploy(registry,[source.address])
const adapter = evm.bind(feed,source.address)
const local = evm.bind(registry,deployed.address)
const load = async (data:Hex,fail=false) => evm.send(adapter.intent('load',[data,fail]))
const reject = (name:string,args:unknown[],reason:string) => evm.reject(registry,local.intent(name,args),reason)
for (const id of [31337,998,99901,1,0]) assert.throws(()=>guard(id))
guard(99801)
await evm.reject(live,evm.create(live,[source.address,localMarket,2,0,1]),'WrongNetwork')
pass('Production constructor and CLI reject other networks')
const initial = await evm.latest()
const p:Policy = {
  nonce:1n,strategy:tag('Flash'),market:localMarket,referencePrice:10000n,lot:1n,cap:10100n,
  entryAt:initial+30,exitAt:initial+300,window:200,maxAge:35,feeBps:0,maxN:100
}
const level = (price:number,size:number) => ({price:BigInt(price),size:BigInt(size)})
const first:Book = {
  market:localMarket,adapterVersion:1,priceDecimals:2,sizeDecimals:0,sourceBlock:703n,stamp:p.entryAt,
  asksComplete:false,bidsComplete:true,asks:[level(10000,8),level(10100,12),level(10200,10000)],bids:[level(9900,100)]
}
const later:Book = {...first,sourceBlock:704n,stamp:p.exitAt,asks:[level(10200,500)],bids:[level(10050,20)]}
const config = configId(31337,source.address,first)
assert.equal(await local.read('config'),config)
const registration = await local.write('registerSignal',[p])
const id = registered(registration.log).id
assert.equal(id,signalId(31337,deployed.address,evm.issuer,config,p))
assert.equal(await local.read('status',[id]),1)
pass('Prospective signal and domain-separated config agree with TypeScript')
await reject('registerSignal',[p],'DuplicateNonce')
await reject('registerSignal',[{...p,nonce:2n,entryAt:initial}],'LateCommitment')
await reject('registerSignal',[{...p,nonce:2n,market:tag('wrong')}],'InvalidMarket')
for (const change of [{maxN:10001},{maxAge:0},{lot:0n},{cap:0n},{feeBps:10001},{exitAt:p.entryAt+1}])
  await reject('registerSignal',[{...p,nonce:2n,...change}],'InvalidPolicy')
await reject('captureEntry',[id],'WrongPhase')
await reject('captureExit',[id],'WrongPhase')
pass('Reject duplicate, late, wrong market, invalid bounds and early capture')

async function another(nonce:bigint,change:Partial<Policy>={}) {
  return registered((await local.write('registerSignal',[{...p,nonce,...change}])).log).id
}
const missedEntry = await another(2n)
const missedExit = await another(3n)
const reduced = await another(4n)
const exact = await another(5n)
const incomplete = await another(6n)
const maxDepth = await another(7n)
const thinner = await another(8n)

await load(encodeBook(first))
await local.write('captureEntry',[exact],evm.observer,p.entryAt)
assert.equal(await local.read('status',[exact]),4)
await reject('registerSignal',[{...p,nonce:9n}],'LateCommitment')
pass('First second included, registration at start rejected, observer can capture')

for (const [data,fail,reason] of [
  ['0x',false,'EmptyRead'],['0x',true,'FailedRead'],['0x0102',false,'MalformedBook'],
  [encodeBook(first)+'00'.repeat(32),false,'MalformedBook']
] as const) {
  await load(data as Hex,fail)
  await reject('captureEntry',[id],reason)
  assert.equal(await local.read('status',[id]),2)
}
pass('Empty successful staticcall, reverted read and malformed ABI preserve retry window')

const invalid: [Partial<Book>,string][] = [
  [{market:tag('wrong')},'InvalidMarket'],[{stamp:p.entryAt-1},'InvalidTime'],
  [{stamp:p.entryAt+100},'InvalidTime'],[{sourceBlock:0n},'InvalidSequence'],
  [{priceDecimals:4},'UnsupportedUnits'],[{sizeDecimals:8},'UnsupportedUnits'],[{adapterVersion:2},'UnsupportedUnits'],
  [{asks:[level(10000,0)]},'MalformedBook'],[{asks:[level(9900,2)]},'MalformedBook'],
  [{asks:[level(10100,2),level(10000,1)]},'MalformedBook'],[{bids:[level(1,1),level(2,1)]},'MalformedBook'],
  [{asks:[]},'MalformedBook'],[{asks:Array(17).fill(level(10001,1))},'MalformedBook'],
  [{asks:[{price:10000n,size:(1n<<64n)-1n},level(10000,1)]},'MalformedBook']
]
for (const [change,reason] of invalid) {
  await load(encodeBook({...first,...change}))
  await reject('captureEntry',[id],reason)
}
pass('Reject stale phase, future stamp, precision, order, crossed, zero, unconfirmed empty and oversized books')
await load(encodeBook({...first,asks:[level(10000,1),level(10000,2)]}))
const [,merged] = await local.read<Preview>('preview',[10000n,10100n,1n,10,35])
assert.equal(merged.accepted,3)
await load(encodeBook({...first,asks:[],asksComplete:true}))
const [,empty] = await local.read<Preview>('preview',[10000n,10100n,1n,10,35])
assert.deepEqual(empty,{units:0n,accepted:0,complete:true,reason:2})
await reject('preview',[10100n,10000n,1n,10,35],'InvalidPolicy')
await reject('preview',[0n,10000n,1n,10,35],'InvalidPolicy')
pass('Bound equal-price runs, accept confirmed empty depth and reject invalid preview limits')
await load(encodeBook(first))
await evm.mine(p.entryAt+p.maxAge+1)
await reject('captureEntry',[id],'Stale')
assert.equal(await local.read('status',[id]),2)
pass('Age limit enforced without recording a failed read')
const sample = {...first,stamp:await evm.latest()}
await load(encodeBook(sample))
const [raw,low,high] = await local.read<Preview>('preview',[10000n,p.cap,p.lot,p.maxN,p.maxAge])
assert.deepEqual(raw,sample)
assert.deepEqual(low,capacity(sample.asks,false,10000n,p.lot,p.maxN))
assert.deepEqual(high,capacity(sample.asks,false,p.cap,p.lot,p.maxN))
assert.equal(low.accepted,8)
assert.equal(high.accepted,20)
const cap = (priceCents:number,d:Decision) => ({priceCents,units:Number(d.units),accepted:d.accepted,complete:d.complete,reason:reasons[d.reason]})
const preview:Proof['preview'] = {sourceBlock:raw.sourceBlock.toString(),caps:[cap(10000,low),cap(10100,high)]}
pass('Single-call two-cap counterfactual proves 8 versus 20')

async function capture(name:'captureEntry'|'captureExit',signal:Hex,at?:number) {
  const record = await local.write(name,[signal],evm.observer,at)
  const event = captured(record.log)
  assert.equal(event.id,signal)
  return {...record,accepted:event.observation.result.accepted}
}
const entry = await capture('captureEntry',id)
const stored = async (signal:Hex) => local.read<{entry:{result:Decision};exit:{result:Decision};closedLowerBound:number}>('round',[signal])
assert.deepEqual((await stored(id)).entry.result,high)
await reject('captureEntry',[id],'WrongPhase')
await reject('captureExit',[id],'WrongPhase')
await capture('captureEntry',missedExit)
await capture('captureEntry',thinner)
const less = {...sample,asks:[level(10000,2),...sample.asks.slice(1)]}
await load(encodeBook(less))
await capture('captureEntry',reduced)
assert.equal((await stored(reduced)).entry.result.accepted,14)
assert.equal((await stored(id)).entry.result.accepted,20)
pass('Fixed cap, changing one level changes stored capacity 20 to 14 without altering original')
await load(encodeBook({...sample,asks:sample.asks.slice(0,2)}))
await capture('captureEntry',incomplete)
assert.deepEqual((await stored(incomplete)).entry.result,{units:20n,accepted:20,complete:false,reason:3})
pass('Truncation yields an incomplete lower bound')
const deep:Book = {...sample,
  asks:Array.from({length:16},(_,i)=>level(10000+i,1)),bids:Array.from({length:16},(_,i)=>level(9900-i,1))}
await load(encodeBook(deep))
const deepEntry = await capture('captureEntry',maxDepth)
assert.equal(deepEntry.accepted,16)
await evm.mine(p.entryAt+p.window)
assert.equal(await local.read('status',[missedEntry]),3)
await reject('captureEntry',[missedEntry],'WrongPhase')
pass('Entry deadline exclusive with deterministic MissedEntry')

await load(encodeBook(later))
await capture('captureExit',exact,p.exitAt)
for (const sourceBlock of [702n,703n]) {
  await load(encodeBook({...later,sourceBlock}))
  await reject('captureExit',[id],'InvalidSequence')
}
assert.equal(await local.read('status',[id]),5)
await load(encodeBook(later))
const exit = await capture('captureExit',id)
const settled = await stored(id)
assert.equal(settled.closedLowerBound,20)
assert.equal(settled.exit.result.reason,2)
assert.equal(await local.read('status',[id]),7)
await reject('captureExit',[id],'WrongPhase')
await reject('captureEntry',[id],'WrongPhase')
await capture('captureExit',reduced)
await capture('captureExit',incomplete)
await load(encodeBook({...later,bids:[level(10050,15)]}))
await capture('captureExit',thinner)
assert.equal((await stored(thinner)).closedLowerBound,15)
assert.deepEqual(await stored(id),settled)
pass('Increasing source height, one capture per phase, thin exit and immutable settlement')
await load(encodeBook({...deep,stamp:p.exitAt,sourceBlock:704n}))
const deepExit = await capture('captureExit',maxDepth)
assert.equal(deepExit.accepted,16)
await evm.mine(p.exitAt+p.window)
assert.equal(await local.read('status',[missedExit]),6)
await reject('captureExit',[missedExit],'WrongPhase')
pass('Exit deadline exclusive with deterministic MissedExit')

const uint64 = (1n<<64n)-1n
await fc.assert(fc.asyncProperty(
  fc.array(fc.bigInt({min:1n,max:uint64}),{minLength:1,maxLength:16}),fc.integer({min:1,max:10000}),
  fc.bigInt({min:1n,max:uint64}),fc.boolean(),fc.integer({min:0,max:16}),
  async (sizes,n,lot,complete,index) => {
    const asks = sizes.map((size,i)=>({price:BigInt(10000+i),size}))
    await load(encodeBook({...sample,asks,stamp:await evm.latest(),asksComplete:complete}))
    const limit = 9999n + BigInt(index)
    const [,a,b] = await local.read<Preview>('preview',[limit,uint64,lot,n,35])
    assert.deepEqual(a,capacity(asks,complete,limit,lot,n))
    assert.deepEqual(b,capacity(asks,complete,uint64,lot,n))
  }),{seed:99801,numRuns:96})
pass('96 seeded whole-lot capacity comparisons, two caps each, up to 16 uint64 levels')

const {totals} = unpack({registration,entry,exit,mode:'Local contract rehearsal'})
assert.deepEqual(totals,{n:100,filled:20,closed:20,net:'-200',spent:'201200',proceeds:'201000',fees:'0'})
pass('Replay actual ABI events through public queue engine, reproducing both cash flows and group result')
const data:Omit<Proof,'checksum'> = {
  schema:'mirage.capture.v1',model:'mirage.queue.v1',mode:'Local contract rehearsal',chainId:31337,
  registry:deployed.address,adapter:source.address,signalId:id,compiler:version,runtimeBytes:registry.runtimeBytes,
  codeHash:await evm.codeHash(deployed.address),adapterCodeHash:await evm.codeHash(source.address),
  deployment:deployed.ref,adapterDeployment:source.ref,registration,entry,exit,
  closedLowerBound:settled.closedLowerBound,preview,checks,replay:totals
}
const proof = ():Proof => ({...data,checksum:checksum(data)})
const report = replayEvidence(proof())
assert.equal(report.status,'Local contract rehearsal',report.reason)
assert.equal((await verifyTestnet(proof())).status,'Incomplete')
for (const alter of [
  (d:Proof)=>{ d.entry.tx = d.exit.tx },(d:Proof)=>{ d.signalId = tag('changed') },
  (d:Proof)=>{ d.registry = d.adapter },(d:Proof)=>{ d.adapter = d.registry },(d:Proof)=>{ d.chainId = 99801 },
  (d:Proof)=>{ d.mode = 'Recorded testnet run' },(d:Proof)=>{ d.entry.time -= 40 },
  (d:Proof)=>{ d.entry.accepted++ },(d:Proof)=>{ d.preview.caps[0].units++ },
  (d:Proof)=>{ d.exit.blockHash = tag('changed') },(d:Proof)=>{ d.entry.log.data = d.exit.log.data },
  (d:Proof)=>{ d.replay.net='0' },(d:Proof)=>{ d.preview.caps.reverse() }
]) {
  const d = structuredClone(proof())
  alter(d)
  assert.equal(replayEvidence(d).status,'Mismatch')
}
pass('Canonical log replay and rejection of altered evidence, wrong source and incomplete claims')
const manifest:Manifest = {
  registry:deployed.address,adapter:source.address,codeHash:data.codeHash,adapterCodeHash:data.adapterCodeHash,
  chainId:31337,deploymentTx:deployed.ref.tx,adapterTx:source.ref.tx
}
assert.equal(await rpcIssue(proof(),manifest,evm.publicClient),null)
const reorg = structuredClone(proof())
reorg.exit.blockHash = tag('changed')
assert.equal((await rpcIssue(reorg,manifest,evm.publicClient))?.status,'Reorg')
const tampered = structuredClone(proof())
tampered.registration.log.data = '0x00'
assert.equal((await rpcIssue(tampered,manifest,evm.publicClient))?.status,'Mismatch')
assert.equal((await rpcIssue(proof(),{...manifest,registry:source.address},evm.publicClient))?.status,'Mismatch')
const missing = structuredClone(proof())
missing.entry.tx = tag('absent')
assert.equal((await rpcIssue(missing,manifest,evm.publicClient))?.status,'Incomplete')
pass('Fresh canonical local RPC reads, wrong registry, replaced block, altered log and missing transaction')

// Enumerate the registry instead of curating a list of successful examples.
const labels = new Map<Hex,string>([
  [id,'Flash'],[missedEntry,'Skipped entry'],[missedExit,'Skipped exit'],[reduced,'Less liquidity'],
  [exact,'Window boundary'],[incomplete,'Truncated asks'],[maxDepth,'16 levels per side'],[thinner,'Thin exit']
])
const logs = await evm.publicClient.getLogs({address:deployed.address,fromBlock:0n,toBlock:'latest'})
const registeredIds = logs.filter(l=>l.topics[0] === registration.log.topics[0]).map(l=>l.topics[1] as Hex)
assert.equal(registeredIds.length,labels.size)
const rounds = await Promise.all(registeredIds.map(async roundId=>{
  const label = labels.get(roundId)
  assert(label)
  const phase = await local.read<number>('status',[roundId])
  const r = await stored(roundId)
  const entered = phase === 3 ? null : r.entry.result.accepted
  const closed = phase === 7 ? r.closedLowerBound : null
  const status = phase === 3 ? 'Missed entry' : phase === 6 ? 'Missed exit' :
    !r.entry.result.complete ? 'Unknown entry depth' : closed === entered ? 'Complete' :
    r.exit.result.complete ? 'Open inventory' : 'Unknown exit depth'
  return {id:roundId,label,status,entered,closed,complete:status === 'Complete'}
}))
const complete = rounds.filter(r=>r.complete).length
assert.equal(complete,3)
pass('All eight registrations discovered from logs, including five incomplete rounds')
writeFileSync('evidence/chain-history.json',JSON.stringify({mode:data.mode,chainId:31337,complete,rounds},null,2)+'\n')
writeFileSync('evidence/chain-local.json',JSON.stringify(proof(),null,2)+'\n')
console.log(JSON.stringify({mode:dryRun?'Local deployment dry run':'In-memory Hardhat',checks:checks.length,
  registryRuntimeBytes:registry.runtimeBytes,entryGas:entry.gas,exitGas:exit.gas,
  full16x16:{entryGas:deepEntry.gas,exitGas:deepExit.gas},externalWrites:0}))
