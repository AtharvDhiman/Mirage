import { closeSync, mkdirSync, openSync, readSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { MAX_FILE } from '../packages/engine/index.ts'
import { asImport, parseSignal, receipt, sample, summary, verifyReceipt } from '../packages/data/index.ts'

function boundedRead(path: string): string {
  const fd = openSync(path, 'r')
  try {
    const bytes = Buffer.alloc(MAX_FILE + 1)
    let used = 0
    while (used < bytes.length) {
      const n = readSync(fd, bytes, used, bytes.length - used, null)
      if (!n) break
      used += n
    }
    if (used > MAX_FILE) throw new Error('File exceeds the 64 KiB import limit.')
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(0, used))
  } finally { closeSync(fd) }
}

function run() {
  const [action = 'evidence/mirage-flash-100.json', input, rawN = '100'] = process.argv.slice(2)
  if (action === '--examples') {
    const git = spawnSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'})
    const changes = spawnSync('git', ['status', '--porcelain', '--', 'packages/data', 'packages/engine', 'tools/receipt.ts'], {encoding: 'utf8'})
    const revision = git.status === 0 && changes.status === 0 && !changes.stdout.trim() ? git.stdout.trim() : null
    mkdirSync('evidence', {recursive: true})
    const paper = {...asImport(sample()), issuer: 'Sample agent', id: 'paper-1', name: 'Paper one'}
    writeFileSync('evidence/mirage-agent.json', JSON.stringify(paper, null, 2) + '\n')
    for (const name of ['Flash', 'Harbor'] as const) {
      const path = 'evidence/mirage-' + name.toLowerCase() + '-100.json'
      const record = receipt(sample(name), 100, revision)
      writeFileSync(path, JSON.stringify(record, null, 2) + '\n')
      console.log(path + ' ' + verifyReceipt(boundedRead(path)).receipt.digest)
    }
  } else if (action === '--signal' || action === '--sample') {
    if (!/^[1-9]\d{0,4}$/.test(rawN)) throw new Error('Provide an integer follower count.')
    if (action === '--signal' && !input) throw new Error('Usage: --signal FILE [N]')
    if (action === '--sample' && input && input !== 'Flash' && input !== 'Harbor') throw new Error('Choose Flash or Harbor.')
    const signal = action === '--signal' ? parseSignal(boundedRead(input)) : sample(input === 'Harbor' ? 'Harbor' : 'Flash')
    console.log(JSON.stringify(receipt(signal, Number(rawN)), null, 2))
  } else {
    const result = verifyReceipt(boundedRead(action))
    console.log('Local replay matched. ' + (result.fixtureMatch ? 'Bundled fixture matched.' : 'Imported data, provenance unverified.'))
    console.log(summary(result.receipt))
  }
}

try { run() } catch (error) {
  const message = error instanceof Error && !('code' in error) ? error.message : 'Unable to read the selected file.'
  console.error('Verification failed. ' + message)
  process.exitCode = 1
}
