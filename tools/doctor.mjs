import { execSync, spawnSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const version = /^\d+\.\d+\.\d+(?:\.\d+)?$/
const [major, minor] = process.versions.node.split('.').map(Number)
let failures = 0

async function check(label, run, remedy) {
  try {
    const message = await run()
    if (!message) throw new Error()
    console.log('PASS  ' + label + ' · ' + message)
  } catch {
    failures++
    // Avoid paths, credentials and process output from third-party tools.
    console.log('FAIL  ' + label + ' · ' + remedy)
  }
}

console.log('Mirage doctor · local checks only')
await check('Node', () => (
  ((major === 22 && minor >= 13) || major === 24) && version.test(process.versions.node) &&
  process.versions.node + ' · ' + process.platform + ' / ' + process.arch
), 'Use Node 22.13+ within 22.x or Node 24.x.')
await check('npm', () => {
  const npm = execSync('npm --version', {
    encoding:'utf8', stdio:['ignore','pipe','pipe'], timeout:15_000, windowsHide:true,
  }).trim()
  const pin = json('package.json').packageManager
  return version.test(npm) && 'npm@' + npm === pin && npm
}, 'Use the npm release pinned in package.json.')
await check('Offline packages', () => {
  const pkg = json('package.json')
  const lock = json('package-lock.json')
  const direct = Object.entries({...pkg.dependencies, ...pkg.devDependencies})
  for (const [name, target] of direct) {
    const path = 'node_modules/' + name
    const installed = json(path + '/package.json')
    const entry = lock.packages[path]
    if (!version.test(target) || installed.version !== target || entry.version !== target ||
        !entry.integrity?.startsWith('sha512-')) return false
  }
  const compiler = require('solc').version()
  if (!compiler.startsWith(pkg.devDependencies.solc + '+')) return false
  return direct.length + ' pinned versions match · solc ' + pkg.devDependencies.solc
}, 'Restore the original lockfile and run npm ci before going offline.')
await check('Chromium', async () => {
  const {chromium} = await import('@playwright/test')
  const browser = await chromium.launch({headless:true, timeout:25_000})
  try {
    const context = await browser.newContext({offline:true})
    const page = await context.newPage()
    await page.setContent('<main>Mirage</main>')
    const v = browser.version()
    return version.test(v) && (await page.locator('main').innerText()) === 'Mirage' &&
      v + ' launched in an offline context'
  } finally { await browser.close() }
}, 'Install the matching Chromium with npx playwright install chromium.')
await check('Static assets', () => {
  const paths = ['apps/web/public/mirage.svg','apps/web/public/Inter-LICENSE.txt',
    'apps/web/public/Manrope-LICENSE.txt','docs/NOTICES.md']
  return paths.every(p => statSync(p).size > 0) && 'mark and license notices available'
}, 'Restore the web assets and third-party notices.')
await check('Paper replay', () => {
  for (const name of ['flash','harbor']) {
    const child = spawnSync(process.execPath, ['--import','tsx','tools/receipt.ts',
      'evidence/mirage-' + name + '-100.json'], {timeout:25_000, windowsHide:true})
    if (child.status !== 0) return false
  }
  return 'both 100-person receipts matched'
}, 'Check the sample JSON and run npm run verify:receipt -- --examples.')
await check('Local EVM', () => {
  for (const artifact of ['ISpotBook','LocalRegistry','MirageRegistry']) {
    const abi = json('contracts/' + artifact + '.abi.json')
    const names = artifact === 'ISpotBook' ? ['snapshot'] : ['preview','registerSignal','captureEntry','captureExit']
    if (!Array.isArray(abi) || !names.every(name => abi.some(v => v.type === 'function' && v.name === name))) return false
  }
  const data = json('evidence/chain-local.json')
  const history = json('evidence/chain-history.json')
  if (data.mode !== 'Local contract rehearsal' || data.chainId !== 31337 ||
      history.chainId !== data.chainId || !history.rounds.some(r => r.id === data.signalId && r.complete)) return false
  const check = spawnSync(process.execPath,['--import','tsx','contracts/check.ts'],{timeout:25_000,windowsHide:true})
  return check.status === 0 && '3 ABIs, local history and replayed logs on 31337'
}, 'Regenerate local artifacts with npm run test:contracts.')

console.log('External gates · no requests, signing or uploads')
try {
  const probe = json('evidence/chain-probe.json')
  const time = new Date(probe.checkedAt).toISOString()
  const healthy = probe.rpcHealth?.healthy && probe.rpcHealth?.id === 99801
  console.log('INFO  Elysium · stored RPC ' + (healthy ? 'healthy' : 'unconfirmed') + ' at ' + time)
  console.log('INFO  Native recording · ' + (probe.native === 'blocked' ? 'blocked' : 'requires independent verification'))
} catch {
  console.log('INFO  Elysium · no usable probe record. Run npm run probe:elysium separately.')
}
console.log('INFO  CoinGecko · untested by doctor. An approved free Demo key is required for the opt-in probe.')
console.log('INFO  Publication and contest eligibility · independent operator checks required.')
console.log(failures ? failures + ' local checks failed.' : 'All local checks passed.')
if (failures) process.exitCode = 1
