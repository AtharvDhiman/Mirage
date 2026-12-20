import { readFileSync, statSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { sample, verifyReceipt } from '../data/index.ts'
import { MAX_FILE, parseJson } from '../engine/index.ts'
import { assess, syntheticShock, syntheticHistory } from './index.ts'

// Example for an operator running a paper leaderboard. Never submits an order.
function localFile(file: string) {
  const info = statSync(file)
  if (!info.isFile() || info.size > MAX_FILE) throw new Error('Expected a local file up to 64 KiB.')
  return readFileSync(file,'utf8')
}

function replayDownloads() {
  const result = verifyReceipt(localFile(process.argv[3]))
  if (!result.fixtureMatch) throw new Error('Expected a built-in benchmark receipt.')
  const calibration = parseJson(localFile(process.argv[4]))
  const bps = ([10,60] as const).find(n => isDeepStrictEqual(calibration,{
    shock:syntheticShock(n), history:syntheticHistory(n),
  }))
  if (!bps) throw new Error('Calibration mismatch. Choose an original synthetic history export.')
  const {signal,n} = result.receipt
  const verdict = assess(signal,n,syntheticShock(bps),true)
  console.log(signal.name + ' · ' + n + ' followers · ' + bps + ' bps synthetic replay')
  console.log('Net cents ' + verdict.baseline + ' → ' + verdict.stressed + ' · ' + (verdict.pass?'Pass':'Fail'))
  console.log(verdict.reasons.join(' ') + ' Passing prefix ' + verdict.prefix + '.')
}

function leaderboard() {
  const n = Number(process.argv[2] ?? '1')
  const bps = Number(process.argv[3] ?? '10')
  if (bps !== 10 && bps !== 60) throw new Error('Select the 10 or 60 bps synthetic calibration.')
  const shock = syntheticShock(bps)
  console.log('Synthetic HYPE replay · ' + n + ' followers per strategy · ' + shock.bps + ' bps stress')
  console.table((['Flash','Harbor'] as const).map(name => {
    const decision = assess(sample(name), n, shock, true)
    return {
      name, netCents: String(decision.baseline), stressedCents: String(decision.stressed),
      closed: decision.closed, badge: decision.pass ? 'Pass' : 'Fail',
      through: decision.prefix, reason: decision.reasons.join(' '),
    }
  }))
}

try {
  if (process.argv[2] === '--replay') replayDownloads()
  else leaderboard()
} catch {
  console.error('Check the follower count and calibration, or provide an intact receipt and synthetic history export.')
  process.exitCode = 1
}
