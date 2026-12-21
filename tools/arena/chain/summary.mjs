// Produce a shareable summary from the local program check. No raw log output.
import { strict as assert } from 'node:assert'
import { readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'

const log = process.argv[2]
const source = readFileSync(log, 'utf8').replaceAll('\r', '')
const suites = [...source.matchAll(/test result: ok\. (\d+) passed; (\d+) failed; (\d+) ignored/g)]
assert.equal(suites.length, 3)
const tests = suites.map((m, i) => ({
  suite: ['Anchor / IDL / feed', 'Rules', 'MagicSVM'][i],
  passed: Number(m[1]),
  failed: Number(m[2]),
  ignored: Number(m[3]),
}))
assert.deepEqual(
  tests.map((t) => t.passed),
  [6, 5, 4],
)
assert(tests.every((t) => t.failed === 0 && t.ignored === 0))
const scenarios = {}
let scenario
for (const line of source.split('\n')) {
  const test = /^test (\w+) \.\.\. Base/.exec(line)
  if (test) {
    scenario = {}
    scenarios[test[1]] = scenario
  }
  const hit = /(Base|Ephemeral) mirage_arena::instruction::(\w+) (\d+) CU/.exec(line)
  if (!hit) continue
  const label = hit[1] + ' ' + hit[2]
  const values = (scenario[label] ??= [])
  values.push(Number(hit[3]))
}
assert.equal(Object.keys(scenarios).length, 4)
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const deployed = JSON.parse(readFileSync('evidence/arena/program-devnet.json'))
assert(source.includes(deployed.sha256))
console.log(
  JSON.stringify(
    {
      finished: statSync(log).mtime.toISOString(),
      command: 'npm run arena:test:program',
      environment:
        'WSL2 Ubuntu x86_64, Anchor 1.1.2, cargo-build-sbf 3.1.10, tools v1.57, sBPF v3, MagicSVM 0.3.1',
      program: deployed.program,
      artifactSHA256: deployed.sha256,
      idlSHA256: hash('solana/idl/mirage_arena.json'),
      coreDevnetSHA256: '7e033fd24ce189d9e7dc2600152c6c88ce80d662deeeb7ecc64f0c8437867cf7',
      vectors: 1226,
      vectorGeneratorSHA256: hash('tools/arena/vectors.ts'),
      tests,
      measurement:
        'Successful local MagicSVM instructions including idempotent retries. Failed negative controls excluded from CU samples.',
      computeUnits: scenarios,
    },
    null,
    2,
  ),
)
