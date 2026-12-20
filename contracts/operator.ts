import { parseArgs } from 'node:util'
import { readFileSync, statSync } from 'node:fs'
import { parseJson } from '../packages/engine/schema.ts'
import { blocked, ELYSIUM, guard } from './network.ts'
import { replayEvidence,type Proof } from './verify.ts'
import { unpack } from './unpack.ts'

const print = (result:unknown) => console.log(JSON.stringify(result,null,2))

function localEvidence() {
  const file = 'evidence/chain-local.json'
  if (statSync(file).size > 65536) throw new Error('Invalid local evidence size')
  const data = parseJson(readFileSync(file,'utf8')) as Proof
  if (replayEvidence(data).status !== 'Local contract rehearsal') throw new Error('Local evidence mismatch. Rerun npm run test:contracts.')
  return data
}

function schedule(value:string|undefined) {
  const now = Math.floor(Date.now()/1000)
  if (value && !/^[1-9][0-9]{0,9}$/.test(value)) throw new Error('Expected Unix seconds for --entry.')
  const entry = Number(value ?? now+120)
  if (entry > 4294966815) throw new Error('Out-of-range timestamp.')
  const exit = entry+300
  const window = 180
  const iso = (unix:number) => new Date(unix*1000).toISOString()
  const slot = (start:number) => ({
    from:iso(start),untilExclusive:iso(start+window),
    clock:now < start ? 'upcoming' : now < start+window ? 'open' : 'expired'
  })
  return {now:iso(now),entry,registration:now<entry?'before entry':'too late',entryWindow:slot(entry),exitWindow:slot(exit)}
}

function run() {
  const {positionals,values} = parseArgs({
    allowPositionals:true,
    options:{chain:{type:'string'},approve:{type:'string'},entry:{type:'string'},cap:{type:'string'}}
  })
  const action = positionals[0] ?? 'inspect'
  if (positionals.length > 1) throw new Error('Unexpected arguments')
  if (values.chain !== undefined) {
    if (!/^\d+$/.test(values.chain)) throw new Error('Invalid chain ID')
    guard(Number(values.chain))
  }
  if (action === 'inspect' || action === 'plan') {
    const d = localEvidence()
    const {signal,totals} = unpack(d)
    if (action === 'inspect') {
      print({mode:d.mode,clock:'Simulated UTC seconds',chainId:d.chainId,registry:d.registry,
        localBlocks:{registration:d.registration.block,entry:d.entry.block,exit:d.exit.block},
        model:d.model,signalId:d.signalId,policy:signal.policy,preview:d.preview,entry:signal.entry,exit:signal.exit,
        quote:'Synthetic cents',totals,closedLowerBound:d.closedLowerBound})
    } else {
      const selected = d.preview.caps.find(c=>String(c.priceCents)===values.cap)
      if (values.cap && !selected) throw new Error('Select a cap in cents from the local preview.')
      print({mode:d.mode,source:'Local synthetic book, independent of scheduled times',preview:d.preview,
        selected: selected ?? 'Choose --cap from the preview to model a limit',
        hypotheticalWindows:schedule(values.entry),stored:false,value:'0',broadcast:false,
        next:'Use npm run deploy:dry-run to rehearse registration and captures against a simulated clock.'})
    }
    return
  }
  if (!['deploy','register','captureEntry','captureExit'].includes(action)) throw new Error('Unknown operator action')
  print({intent:action,chainId:ELYSIUM.id,value:'0',approvedTarget:null,broadcast:false,reason:blocked})
  if (!values.chain || values.approve !== action) throw new Error('Action-specific approval and explicit testnet chain ID required.')
  throw new Error(blocked+' See docs/ENABLE_EL1READ.md.')
}
try { run() }
catch (error) {
  console.error(error instanceof Error && !('code' in error) ? error.message : 'Invalid command or missing evidence.')
  process.exitCode = 2
}
