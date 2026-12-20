import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { stripVTControlCharacters } from 'node:util'
import assert from 'node:assert/strict'

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const hash = (path) =>
  createHash('sha256').update(readFileSync(path)).digest('hex')
const revision = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })
const report = {
  revision: revision.status === 0 ? revision.stdout.trim() : null,
  started: new Date().toISOString(),
  node: process.version,
  npm: json('package.json').packageManager,
  checks: [],
}
const save = (path, data) =>
  writeFileSync(
    'evidence/' + path + '.json',
    JSON.stringify(data, null, 2) + '\n',
  )
function run(name, detail) {
  // Only local, enumerated npm scripts. Do not persist subprocess logs with user paths.
  const [script, ...params] = name.split(' ')
  const command = ['run', script, ...(params.length ? ['--', ...params] : [])]
  const check = {
    command: 'npm ' + command.join(' '),
    utc: new Date().toISOString(),
  }
  const r = spawnSync(
    process.execPath,
    [process.env.npm_execpath, ...command],
    {
      encoding: 'utf8',
      // Run browser journeys sequentially, including the software graphics fallback.
      timeout: script === 'test:e2e' ? 900000 : 300000,
      windowsHide: true,
      maxBuffer: 10_000_000,
      env: { ...process.env, npm_config_offline: 'true', NO_COLOR: '1', MIRAGE_UPDATE_EVIDENCE: '1' },
    },
  )
  const out = stripVTControlCharacters(r.stdout ?? '')
  check.exit = r.status
  check.ms = Date.now() - Date.parse(check.utc)
  check.result = r.status === 0 ? detail(out) : 'Failed'
  report.checks.push(check)
  console.log(check.utc, check.command, check.exit, check.result)
  save('verification', report)
  if (r.status !== 0) {
    console.error(out.slice(-2200), r.stderr?.slice(-1200))
    process.exit(r.status ?? 1)
  }
}
function passed(out) {
  const count =
    out.match(/Tests\s+(\d+) passed/)?.[1] ?? out.match(/(\d+) passed \(/)?.[1]
  assert(count && Number(count) > 0, 'No test count found')
  return count + ' passed'
}
run('doctor', (out) => out.match(/^PASS/gm).length + ' checks')
run('typecheck', () => 'Strict TypeScript')
run('lint', () => 'ESLint')
run('test', passed)
run(
  'test:contracts',
  () => json('evidence/chain-local.json').checks.length + ' groups',
)
const original = hash('evidence/chain-local.json')
run('deploy:dry-run', () => {
  assert.equal(hash('evidence/chain-local.json'), original)
  return 'Identical log evidence'
})
run('verify:receipt --examples', () => 'Regenerated public examples')
for (const bot of ['flash', 'harbor'])
  run(
    'verify:receipt evidence/mirage-' + bot + '-100.json',
    () => 'Matched synthetic receipt',
  )
run('leaderboard 1 10', () => 'Synthetic calibration')
run('leaderboard 1 60', () => 'Synthetic calibration')
run('benchmark', () => 'Two scenarios, nine timed runs each')
run('build', () => {
  const standalone = readFileSync('dist/Mirage.html','utf8')
  assert(standalone.includes('Synthetic market replay'), 'Missing the Mirage story')
  assert((standalone.match(/data:image\/png;base64,/g) ?? []).length >= 3, 'Missing offline Lens cards')
  assert(!/\.\/(journal|north)\//.test(standalone), 'Unexpected legacy media reference')
  assert(!readdirSync('dist').some(name=>['north','journal'].includes(name)), 'Unexpected media cache')
  return 'Static site and standalone HTML with procedural 3D scenes'
})
run('test:e2e', passed)
run('deck', () => '5 slides and share image')
const files = [
  'dist/Mirage.html',
  'submission/REHEARSAL.webm',
  'submission/PITCH.html',
  'evidence/chain-local.json',
  'evidence/chain-history.json',
  'evidence/mirage-agent.json',
  'evidence/mirage-flash-100.json',
  'evidence/mirage-harbor-100.json',
  'evidence/benchmark.json',
  'evidence/recording.json',
]
for (const base of [
  'desktop',
  'mobile',
  'comparison',
  'mobile-100',
  'stress',
  'rank-9',
  'share',
])
  files.push('submission/ASSETS/' + base + '.png')
const hashes = Object.fromEntries(files.map((p) => [p, hash(p)]))
const rec = json('evidence/recording.json')
assert.equal(rec.sha256, hashes['submission/REHEARSAL.webm'])
assert(rec.duration >= 145 && rec.duration < 180)
const opening = rec.opening === 'Casebook' && rec.replayOpenedAtMs > 0
  ? 'Casebook → Open replay'
  : 'Earlier walkthrough without Casebook'
console.log('Recording · ' + opening)
for (const file of readdirSync('dist/assets').filter((p) =>
  p.endsWith('.js'),
)) {
  const code = readFileSync('dist/assets/' + file, 'utf8')
  assert(
    !/COINGECKO_DEMO_KEY|MIRAGE_CG_FREE_APPROVED|PRIVATE KEY-----|x-cg-demo-api-key|[a-z]:[\\/]Users[\\/]/i.test(
      code,
    ),
    'Investigate sensitive bundle material',
  )
}
report.finished = new Date().toISOString()
save('verification', report)
save('manifest', {
  version: json('package.json').version,
  revision: report.revision,
  utc: report.finished,
  mode: 'Synthetic replay',
  recording: { opening, replayOpenedAtMs: rec.replayOpenedAtMs ?? null },
  chain: 'Local contract rehearsal',
  sponsor: 'Synthetic calibration',
  results: ['flash', 'harbor'].map(
    (b) => json('evidence/mirage-' + b + '-100.json').aggregate,
  ),
  sha256: hashes,
})
console.log(
  'Checked ' +
    files.length +
    ' files. See evidence/manifest.json and evidence/verification.json.',
)
