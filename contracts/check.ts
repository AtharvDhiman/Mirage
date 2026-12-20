import { readFileSync, statSync } from 'node:fs'
import { replayEvidence, verifyTestnet } from './verify.ts'

const file = process.argv.slice(2).find(arg=>!arg.startsWith('--')) ?? 'evidence/chain-local.json'
try {
  if (statSync(file).size > 65536) throw new Error()
  const data:unknown = JSON.parse(readFileSync(file,'utf8'))
  const result = process.argv.includes('--testnet') ? await verifyTestnet(data) : replayEvidence(data)
  console.log(result.status+' · '+result.reason)
  if (!['Local contract rehearsal','Replayed','Recorded testnet run'].includes(result.status)) process.exitCode = 1
} catch {
  console.error('Unable to read capture JSON. Limit 64 KiB.')
  process.exitCode = 1
}
